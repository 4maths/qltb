import type { Queryable } from '../db/database';
import { PAGE_SIZE } from '../domain/pagination';

/** Một dòng lý lịch, lấy từ một phiếu đã đóng. */
export interface EquipmentLogEntry {
  id: number;
  performedAt: string;
  content: string;
  result: string;
  performedBy: string;
  incidentId: number;
  incidentCode: string;
}

export interface EquipmentLogRepository {
  /** Chép kết quả của phiếu vào lý lịch thiết bị. */
  copyFromIncident(tx: Queryable, incidentId: number): Promise<void>;
  deleteByIncident(tx: Queryable, incidentId: number): Promise<void>;
  /** Ngày thực hiện mới nhất trước. */
  list(equipmentId: number, page: number): Promise<{ items: EquipmentLogEntry[]; total: number }>;
}

export class PgEquipmentLogRepository implements EquipmentLogRepository {
  constructor(private readonly db: Queryable) {}

  async copyFromIncident(tx: Queryable, incidentId: number): Promise<void> {
    await tx.query(
      `INSERT INTO equipment_logs (equipment_id, related_incident_id, performed_at, content, result, performed_by)
       SELECT equipment_id, id, performed_at, content, result, performed_by FROM incidents WHERE id = $1`, [incidentId]);
  }

  async deleteByIncident(tx: Queryable, incidentId: number): Promise<void> {
    await tx.query('DELETE FROM equipment_logs WHERE related_incident_id = $1', [incidentId]);
  }

  async list(equipmentId: number, page: number): Promise<{ items: EquipmentLogEntry[]; total: number }> {
    const [items, count] = await Promise.all([
      this.db.query<EquipmentLogEntry>(
        `SELECT l.id, l.performed_at AS "performedAt", l.content, l.result, l.performed_by AS "performedBy",
                i.id AS "incidentId", i.code AS "incidentCode"
         FROM equipment_logs l JOIN incidents i ON i.id = l.related_incident_id
         WHERE l.equipment_id = $1 ORDER BY l.performed_at DESC, l.id DESC LIMIT $2 OFFSET $3`,
        [equipmentId, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
      this.db.query<{ total: number }>('SELECT count(*) AS total FROM equipment_logs WHERE equipment_id = $1', [equipmentId]),
    ]);
    return { items: items.rows, total: count.rows[0]!.total };
  }
}
