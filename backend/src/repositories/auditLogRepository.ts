import type { Queryable } from '../db/database';
import { PAGE_SIZE } from '../domain/pagination';

export type AuditAction = 'CREATE_EQUIPMENT' | 'UPDATE_EQUIPMENT' | 'ROTATE_QR'
  | 'ACCEPT_INCIDENT' | 'CLOSE_INCIDENT' | 'REOPEN_INCIDENT';

export interface AuditEntry {
  actorId: number;
  action: AuditAction;
  entityType: 'EQUIPMENT' | 'INCIDENT';
  entityId: number;
  diff: { before: object | null; after: object | null };
  reason?: string;
}

export interface EquipmentChange {
  id: number;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  reason: string;
  actorName: string;
  createdAt: Date;
}

/** Một lần mở lại phiếu, kèm kết quả đã ghi trước đó. */
export interface Reopening {
  id: number;
  createdAt: Date;
  actorName: string;
  reason: string;
  previous: { performedAt: string; content: string; performedBy: string; result: string };
}

export interface AuditLogRepository {
  /** Ghi nhật ký trong cùng giao dịch với thao tác được ghi vết. */
  add(tx: Queryable, entry: AuditEntry): Promise<void>;
  listEquipmentChanges(equipmentId: number, page: number): Promise<{ items: EquipmentChange[]; total: number }>;
  listReopenings(incidentId: number): Promise<Reopening[]>;
}

export class PgAuditLogRepository implements AuditLogRepository {
  constructor(private readonly db: Queryable) {}

  async add(tx: Queryable, entry: AuditEntry): Promise<void> {
    await tx.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, diff_json, reason)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [entry.actorId, entry.action, entry.entityType, entry.entityId, JSON.stringify(entry.diff), entry.reason ?? null]);
  }

  async listEquipmentChanges(equipmentId: number, page: number): Promise<{ items: EquipmentChange[]; total: number }> {
    const where = `a.entity_type = 'EQUIPMENT' AND a.entity_id = $1 AND a.action = 'UPDATE_EQUIPMENT'`;
    const [items, count] = await Promise.all([
      this.db.query<EquipmentChange>(
        `SELECT a.id, a.diff_json->'before' AS before, a.diff_json->'after' AS after, a.reason,
                u.full_name AS "actorName", a.created_at AS "createdAt"
         FROM audit_logs a JOIN users u ON u.id = a.actor_id
         WHERE ${where} ORDER BY a.created_at DESC, a.id DESC LIMIT $2 OFFSET $3`,
        [equipmentId, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
      this.db.query<{ total: number }>(`SELECT count(*) AS total FROM audit_logs a WHERE ${where}`, [equipmentId]),
    ]);
    return { items: items.rows, total: count.rows[0]!.total };
  }

  async listReopenings(incidentId: number): Promise<Reopening[]> {
    const { rows } = await this.db.query<Reopening>(
      `SELECT a.id, a.created_at AS "createdAt", u.full_name AS "actorName", a.reason,
              (a.diff_json->'before') - 'status' AS previous
       FROM audit_logs a JOIN users u ON u.id = a.actor_id
       WHERE a.entity_type = 'INCIDENT' AND a.entity_id = $1 AND a.action = 'REOPEN_INCIDENT'
       ORDER BY a.created_at DESC, a.id DESC`, [incidentId]);
    return rows;
  }
}
