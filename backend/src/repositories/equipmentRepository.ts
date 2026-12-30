import type { Queryable } from '../db/database';
import {
  Equipment, type EditableEquipmentFields, type EquipmentProps, type EquipmentStatus, type NewEquipment,
} from '../domain/equipment';
import { PAGE_SIZE } from '../domain/pagination';

export interface EquipmentFilter {
  department?: number;
  q?: string;
  page: number;
}

export interface PublicEquipment {
  name: string;
  departmentName: string;
  location: string;
  status: EquipmentStatus;
}

export interface EquipmentRepository {
  list(filter: EquipmentFilter): Promise<{ items: Equipment[]; total: number }>;
  findById(id: number, tx?: Queryable): Promise<Equipment | null>;
  findByIds(ids: number[]): Promise<Equipment[]>;
  /** Khóa dòng thiết bị tới hết giao dịch. */
  lockById(tx: Queryable, id: number): Promise<Equipment | null>;
  /** Khóa thiết bị đang mang mã QR này và trả về id; null nếu mã không còn hiệu lực. */
  lockByQr(tx: Queryable, uuid: string): Promise<number | null>;
  findPublicByQr(uuid: string): Promise<PublicEquipment | null>;
  /** Trả về null nếu mã số đã tồn tại. */
  insert(tx: Queryable, data: NewEquipment, qrCodeUuid: string, createdBy: number): Promise<number | null>;
  update(tx: Queryable, id: number, changes: Partial<EditableEquipmentFields>): Promise<void>;
  setQrCode(tx: Queryable, id: number, uuid: string): Promise<void>;
  setStatus(tx: Queryable, id: number, status: EquipmentStatus): Promise<void>;
}

const EDITABLE_COLUMNS: Record<keyof EditableEquipmentFields, string> = {
  name: 'name',
  type: 'type',
  manufacturer: 'manufacturer',
  model: 'model',
  serialNumber: 'serial_number',
  countryOfOrigin: 'country_of_origin',
  receivedAt: 'received_at',
  acquisitionNote: 'acquisition_note',
  location: 'location',
  scope: 'scope',
  departmentId: 'department_id',
};

const SELECT = `
  SELECT e.id, e.code, e.qr_code_uuid AS "qrCodeUuid", e.qr_issued_at AS "qrIssuedAt", e.name, e.type,
         e.manufacturer, e.model, e.serial_number AS "serialNumber", e.country_of_origin AS "countryOfOrigin",
         e.received_at AS "receivedAt", e.acquisition_note AS "acquisitionNote", e.location,
         e.initial_status AS "initialStatus", e.status, e.scope, e.department_id AS "departmentId",
         d.name AS "departmentName", e.created_at AS "createdAt",
         json_build_object('id', u.id, 'fullName', u.full_name) AS "createdBy"
  FROM equipment e
  JOIN departments d ON d.id = e.department_id
  JOIN users u ON u.id = e.created_by`;

export class PgEquipmentRepository implements EquipmentRepository {
  constructor(private readonly db: Queryable) {}

  async list({ department, q, page }: EquipmentFilter): Promise<{ items: Equipment[]; total: number }> {
    const where = `
      WHERE ($1::bigint IS NULL OR e.department_id = $1)
        AND ($2::text IS NULL OR e.name ILIKE $2 OR e.code ILIKE $2 OR e.location ILIKE $2)`;
    const pattern = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null;
    const params = [department ?? null, pattern];
    const [items, count] = await Promise.all([
      this.db.query<EquipmentProps>(
        `${SELECT} ${where} ORDER BY e.created_at DESC, e.id DESC LIMIT $3 OFFSET $4`,
        [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
      this.db.query<{ total: number }>(`SELECT count(*) AS total FROM equipment e ${where}`, params),
    ]);
    return { items: items.rows.map((row) => new Equipment(row)), total: count.rows[0]!.total };
  }

  async findById(id: number, tx: Queryable = this.db): Promise<Equipment | null> {
    const { rows } = await tx.query<EquipmentProps>(`${SELECT} WHERE e.id = $1`, [id]);
    return rows[0] ? new Equipment(rows[0]) : null;
  }

  async findByIds(ids: number[]): Promise<Equipment[]> {
    const { rows } = await this.db.query<EquipmentProps>(`${SELECT} WHERE e.id = ANY($1::bigint[])`, [ids]);
    return rows.map((row) => new Equipment(row));
  }

  async lockById(tx: Queryable, id: number): Promise<Equipment | null> {
    // Khóa trước rồi mới đọc, để luôn thấy dữ liệu mới nhất sau khi chờ khóa.
    await tx.query('SELECT id FROM equipment WHERE id = $1 FOR UPDATE', [id]);
    return this.findById(id, tx);
  }

  async lockByQr(tx: Queryable, uuid: string): Promise<number | null> {
    const { rows } = await tx.query<{ id: number }>('SELECT id FROM equipment WHERE qr_code_uuid = $1 FOR UPDATE', [uuid]);
    return rows[0]?.id ?? null;
  }

  async findPublicByQr(uuid: string): Promise<PublicEquipment | null> {
    const { rows } = await this.db.query<PublicEquipment>(
      `SELECT e.name, d.name AS "departmentName", e.location, e.status
       FROM equipment e JOIN departments d ON d.id = e.department_id
       WHERE e.qr_code_uuid = $1`, [uuid]);
    return rows[0] ?? null;
  }

  async insert(tx: Queryable, data: NewEquipment, qrCodeUuid: string, createdBy: number): Promise<number | null> {
    const { rows } = await tx.query<{ id: number }>(
      `INSERT INTO equipment (code, qr_code_uuid, name, type, manufacturer, model, serial_number, country_of_origin,
         received_at, acquisition_note, location, scope, department_id, initial_status, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14, $15)
       ON CONFLICT (code) DO NOTHING RETURNING id`,
      [data.code, qrCodeUuid, data.name, data.type, data.manufacturer, data.model, data.serialNumber,
        data.countryOfOrigin, data.receivedAt, data.acquisitionNote, data.location, data.scope,
        data.departmentId, data.initialStatus, createdBy]);
    return rows[0]?.id ?? null;
  }

  async update(tx: Queryable, id: number, changes: Partial<EditableEquipmentFields>): Promise<void> {
    // Tên cột lấy từ bảng cố định ở trên, giá trị luôn đi qua tham số.
    const keys = Object.keys(changes) as (keyof EditableEquipmentFields)[];
    const assignments = keys.map((key, index) => `${EDITABLE_COLUMNS[key]} = $${index + 2}`).join(', ');
    await tx.query(`UPDATE equipment SET ${assignments} WHERE id = $1`, [id, ...keys.map((key) => changes[key])]);
  }

  async setQrCode(tx: Queryable, id: number, uuid: string): Promise<void> {
    await tx.query('UPDATE equipment SET qr_code_uuid = $2, qr_issued_at = now() WHERE id = $1', [id, uuid]);
  }

  async setStatus(tx: Queryable, id: number, status: EquipmentStatus): Promise<void> {
    await tx.query('UPDATE equipment SET status = $2 WHERE id = $1', [id, status]);
  }
}
