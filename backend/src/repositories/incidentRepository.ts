import type { Queryable } from '../db/database';
import type { ImageMimeType } from '../domain/image';
import type { EquipmentStatus } from '../domain/equipment';
import {
  Incident, REPORT_WINDOW_MINUTES,
  type IncidentProps, type IncidentResult, type IncidentStatus, type IssueType,
} from '../domain/incident';
import { PAGE_SIZE } from '../domain/pagination';

export interface NewIncident {
  requestId: string;
  equipmentId: number;
  reportedBy: number;
  issueType: IssueType;
  description: string;
  detectedAt: Date;
}

export interface IncidentReceipt {
  code: string;
  reportedBy: number;
}

export interface IncidentFilter {
  department?: number;
  equipment?: number;
  status?: IncidentStatus;
  /** Ngày gửi phiếu theo giờ Việt Nam, tính cả hai đầu. */
  from?: string;
  to?: string;
  page: number;
}

export interface IncidentSummary {
  id: number;
  code: string;
  status: IncidentStatus;
  issueType: IssueType;
  createdAt: Date;
  equipment: { id: number; code: string; name: string; departmentName: string };
  reporterName: string;
  handlerName: string | null;
}

export interface IncidentDetail extends IncidentResult {
  id: number;
  code: string;
  status: IncidentStatus;
  issueType: IssueType;
  description: string;
  detectedAt: Date;
  createdAt: Date;
  equipment: { id: number; code: string; name: string; departmentName: string; location: string; status: EquipmentStatus };
  reporter: { fullName: string; phone: string; departmentName: string };
  handlerName: string | null;
  attachments: { id: number }[];
}

export interface AttachmentFile {
  storageKey: string;
  mimeType: ImageMimeType;
}

export interface IncidentRepository {
  findByRequestId(requestId: string, tx?: Queryable): Promise<IncidentReceipt | null>;
  /** Thời điểm gửi các phiếu của một người cho một thiết bị trong 10 phút gần nhất, mới nhất trước. */
  recentReportTimes(tx: Queryable, reportedBy: number, equipmentId: number): Promise<Date[]>;
  /** Cấp mã SC-YYYY-XXXX và thêm phiếu. Trả về null nếu requestId đã có phiếu. */
  insert(tx: Queryable, incident: NewIncident): Promise<{ id: number; code: string } | null>;
  addAttachment(tx: Queryable, incidentId: number, storageKey: string, mimeType: ImageMimeType, size: number): Promise<void>;

  findById(id: number, tx?: Queryable): Promise<Incident | null>;
  lockById(tx: Queryable, id: number): Promise<Incident | null>;
  handlerName(tx: Queryable, id: number): Promise<string | null>;
  // Các thao tác đổi trạng thái trả về false nếu phiếu không còn ở trạng thái mong đợi.
  accept(tx: Queryable, id: number, handlerId: number): Promise<boolean>;
  saveResult(id: number, changes: Partial<IncidentResult>): Promise<boolean>;
  close(tx: Queryable, id: number): Promise<boolean>;
  reopen(tx: Queryable, id: number): Promise<boolean>;
  countOpen(tx: Queryable, equipmentId: number): Promise<number>;

  /** Người báo có phiếu đã đóng mà chưa được báo lại. */
  unnotifiedReporters(tx: Queryable, equipmentId: number): Promise<number[]>;
  markNotified(tx: Queryable, equipmentId: number): Promise<void>;

  list(filter: IncidentFilter): Promise<{ items: IncidentSummary[]; total: number }>;
  findDetail(id: number): Promise<IncidentDetail | null>;
  findAttachment(incidentId: number, attachmentId: number): Promise<AttachmentFile | null>;
}

// Khóa chung cho việc cấp mã phiếu, tự nhả khi giao dịch kết thúc.
const CODE_LOCK = 720_301;

const RESULT_COLUMNS: Record<keyof IncidentResult, string> = {
  cause: 'cause',
  severity: 'severity',
  handlingDirection: 'handling_direction',
  performedAt: 'performed_at',
  content: 'content',
  performedBy: 'performed_by',
  result: 'result',
};
const RESULT_SELECT = Object.entries(RESULT_COLUMNS).map(([key, column]) => `i.${column} AS "${key}"`).join(', ');

const SELECT = `
  SELECT i.id, i.equipment_id AS "equipmentId", i.status, ${RESULT_SELECT},
         to_char(i.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "sentOn"
  FROM incidents i WHERE i.id = $1`;

export class PgIncidentRepository implements IncidentRepository {
  constructor(private readonly db: Queryable) {}

  async findByRequestId(requestId: string, tx: Queryable = this.db): Promise<IncidentReceipt | null> {
    const { rows } = await tx.query<IncidentReceipt>(
      'SELECT code, reported_by AS "reportedBy" FROM incidents WHERE request_id = $1', [requestId]);
    return rows[0] ?? null;
  }

  async recentReportTimes(tx: Queryable, reportedBy: number, equipmentId: number): Promise<Date[]> {
    const { rows } = await tx.query<{ createdAt: Date }>(
      `SELECT created_at AS "createdAt" FROM incidents
       WHERE equipment_id = $1 AND reported_by = $2 AND created_at > clock_timestamp() - make_interval(mins => $3)
       ORDER BY created_at DESC`, [equipmentId, reportedBy, REPORT_WINDOW_MINUTES]);
    return rows.map((row) => row.createdAt);
  }

  async insert(tx: Queryable, incident: NewIncident): Promise<{ id: number; code: string } | null> {
    // Mỗi lúc chỉ một giao dịch được cấp mã, nên mã không trùng và không nhảy số khi giao dịch bị hủy.
    await tx.query('SELECT pg_advisory_xact_lock($1)', [CODE_LOCK]);
    const { rows: [clock] } = await tx.query<{ sentAt: Date; year: string }>(
      `SELECT t.now AS "sentAt", to_char(t.now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY') AS year
       FROM (SELECT clock_timestamp() AS now) t`);
    const { sentAt, year } = clock!;
    const prefix = `SC-${year}-`;
    const { rows: [last] } = await tx.query<{ serial: number | null }>(
      'SELECT max(substr(code, 9)::int) AS serial FROM incidents WHERE code LIKE $1', [`${prefix}%`]);
    const code = prefix + String((last?.serial ?? 0) + 1).padStart(4, '0');

    // Đồng hồ điện thoại có thể nhanh hơn máy chủ vài phút: thời điểm phát hiện không được sau lúc gửi.
    const { rows } = await tx.query<{ id: number; code: string }>(
      `INSERT INTO incidents (code, request_id, equipment_id, reported_by, issue_type, description, detected_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, LEAST($7::timestamptz, $8::timestamptz), $8)
       ON CONFLICT (request_id) DO NOTHING RETURNING id, code`,
      [code, incident.requestId, incident.equipmentId, incident.reportedBy, incident.issueType,
        incident.description, incident.detectedAt, sentAt]);
    return rows[0] ?? null;
  }

  async addAttachment(
    tx: Queryable, incidentId: number, storageKey: string, mimeType: ImageMimeType, size: number,
  ): Promise<void> {
    await tx.query('INSERT INTO attachments (incident_id, storage_key, mime_type, size) VALUES ($1, $2, $3, $4)',
      [incidentId, storageKey, mimeType, size]);
  }

  async findById(id: number, tx: Queryable = this.db): Promise<Incident | null> {
    const { rows } = await tx.query<IncidentProps>(SELECT, [id]);
    return rows[0] ? new Incident(rows[0]) : null;
  }

  async lockById(tx: Queryable, id: number): Promise<Incident | null> {
    const { rows } = await tx.query<IncidentProps>(`${SELECT} FOR UPDATE`, [id]);
    return rows[0] ? new Incident(rows[0]) : null;
  }

  async handlerName(tx: Queryable, id: number): Promise<string | null> {
    const { rows } = await tx.query<{ name: string }>(
      'SELECT u.full_name AS name FROM incidents i JOIN users u ON u.id = i.handled_by WHERE i.id = $1', [id]);
    return rows[0]?.name ?? null;
  }

  async accept(tx: Queryable, id: number, handlerId: number): Promise<boolean> {
    const { rowCount } = await tx.query(
      `UPDATE incidents SET status = 'DANG_SUA', handled_by = $2 WHERE id = $1 AND status = 'MOI_TIEP_NHAN'`, [id, handlerId]);
    return rowCount === 1;
  }

  async saveResult(id: number, changes: Partial<IncidentResult>): Promise<boolean> {
    // Tên cột lấy từ bảng cố định ở trên, giá trị luôn đi qua tham số.
    const keys = Object.keys(changes) as (keyof IncidentResult)[];
    const assignments = keys.map((key, index) => `${RESULT_COLUMNS[key]} = $${index + 2}`).join(', ');
    const { rowCount } = await this.db.query(
      `UPDATE incidents SET ${assignments} WHERE id = $1 AND status = 'DANG_SUA'`, [id, ...keys.map((key) => changes[key])]);
    return rowCount === 1;
  }

  async close(tx: Queryable, id: number): Promise<boolean> {
    const { rowCount } = await tx.query(`UPDATE incidents SET status = 'DONG' WHERE id = $1 AND status = 'DANG_SUA'`, [id]);
    return rowCount === 1;
  }

  async reopen(tx: Queryable, id: number): Promise<boolean> {
    // Giữ người tiếp nhận và phần đánh giá, xóa phần kết quả.
    const { rowCount } = await tx.query(
      `UPDATE incidents SET status = 'DANG_SUA', performed_at = NULL, content = NULL, performed_by = NULL,
         result = NULL, notified_at = NULL
       WHERE id = $1 AND status = 'DONG'`, [id]);
    return rowCount === 1;
  }

  async countOpen(tx: Queryable, equipmentId: number): Promise<number> {
    const { rows } = await tx.query<{ total: number }>(
      `SELECT count(*) AS total FROM incidents WHERE equipment_id = $1 AND status <> 'DONG'`, [equipmentId]);
    return rows[0]!.total;
  }

  async unnotifiedReporters(tx: Queryable, equipmentId: number): Promise<number[]> {
    const { rows } = await tx.query<{ id: number }>(
      `SELECT DISTINCT reported_by AS id FROM incidents
       WHERE equipment_id = $1 AND status = 'DONG' AND notified_at IS NULL`, [equipmentId]);
    return rows.map((row) => row.id);
  }

  async markNotified(tx: Queryable, equipmentId: number): Promise<void> {
    await tx.query(
      `UPDATE incidents SET notified_at = now() WHERE equipment_id = $1 AND status = 'DONG' AND notified_at IS NULL`,
      [equipmentId]);
  }

  async list({ department, equipment, status, from, to, page }: IncidentFilter): Promise<{ items: IncidentSummary[]; total: number }> {
    const source = `
      FROM incidents i
      JOIN equipment e ON e.id = i.equipment_id
      WHERE ($1::bigint IS NULL OR e.department_id = $1)
        AND ($2::bigint IS NULL OR i.equipment_id = $2)
        AND ($3::incident_status IS NULL OR i.status = $3)
        AND ($4::date IS NULL OR i.created_at >= $4::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
        AND ($5::date IS NULL OR i.created_at < ($5::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
    const params = [department ?? null, equipment ?? null, status ?? null, from ?? null, to ?? null];
    const [items, count] = await Promise.all([
      this.db.query<IncidentSummary>(
        `SELECT i.id, i.code, i.status, i.issue_type AS "issueType", i.created_at AS "createdAt",
                json_build_object('id', e.id, 'code', e.code, 'name', e.name,
                  'departmentName', (SELECT name FROM departments WHERE id = e.department_id)) AS equipment,
                (SELECT full_name FROM users WHERE id = i.reported_by) AS "reporterName",
                (SELECT full_name FROM users WHERE id = i.handled_by) AS "handlerName"
         ${source} ORDER BY i.created_at DESC, i.id DESC LIMIT $6 OFFSET $7`,
        [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
      this.db.query<{ total: number }>(`SELECT count(*) AS total ${source}`, params),
    ]);
    return { items: items.rows, total: count.rows[0]!.total };
  }

  async findDetail(id: number): Promise<IncidentDetail | null> {
    const { rows } = await this.db.query<IncidentDetail>(
      `SELECT i.id, i.code, i.status, i.issue_type AS "issueType", i.description, i.detected_at AS "detectedAt",
              i.created_at AS "createdAt", ${RESULT_SELECT},
              json_build_object('id', e.id, 'code', e.code, 'name', e.name, 'departmentName', d.name,
                'location', e.location, 'status', e.status) AS equipment,
              json_build_object('fullName', r.full_name, 'phone', r.phone, 'departmentName', rd.name) AS reporter,
              h.full_name AS "handlerName",
              (SELECT coalesce(json_agg(json_build_object('id', a.id) ORDER BY a.id), '[]')
               FROM attachments a WHERE a.incident_id = i.id) AS attachments
       FROM incidents i
       JOIN equipment e ON e.id = i.equipment_id
       JOIN departments d ON d.id = e.department_id
       JOIN users r ON r.id = i.reported_by
       JOIN departments rd ON rd.id = r.department_id
       LEFT JOIN users h ON h.id = i.handled_by
       WHERE i.id = $1`, [id]);
    return rows[0] ?? null;
  }

  async findAttachment(incidentId: number, attachmentId: number): Promise<AttachmentFile | null> {
    const { rows } = await this.db.query<AttachmentFile>(
      'SELECT storage_key AS "storageKey", mime_type AS "mimeType" FROM attachments WHERE id = $1 AND incident_id = $2',
      [attachmentId, incidentId]);
    return rows[0] ?? null;
  }
}
