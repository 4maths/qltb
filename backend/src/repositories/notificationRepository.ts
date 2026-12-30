import type { Queryable } from '../db/database';
import type { EquipmentStatus } from '../domain/equipment';
import { PAGE_SIZE } from '../domain/pagination';

export interface NotificationView {
  id: number;
  content: string;
  createdAt: Date;
  readAt: Date | null;
  equipment: { name: string; departmentName: string; location: string; status: EquipmentStatus };
}

export interface PendingPush {
  notificationId: number;
  content: string;
  tokens: string[];
}

export interface NotificationRepository {
  existsForEvent(tx: Queryable, eventId: string): Promise<boolean>;
  addForEvent(tx: Queryable, eventId: string, equipmentId: number, content: string, userIds: number[]): Promise<void>;
  /** Thông báo chưa đẩy của người có ít nhất một điện thoại đã đăng ký. */
  pendingPushes(eventId: string): Promise<PendingPush[]>;
  markPushed(ids: number[]): Promise<void>;
  list(userId: number, page: number): Promise<{ items: NotificationView[]; total: number; unreadCount: number }>;
  /** Trả về null nếu thông báo không phải của người này. */
  markRead(userId: number, id: number): Promise<NotificationView | null>;
}

const SELECT = `
  SELECT n.id, n.content, n.created_at AS "createdAt", n.read_at AS "readAt",
         json_build_object('name', e.name, 'departmentName', d.name, 'location', e.location, 'status', e.status) AS equipment
  FROM notifications n JOIN equipment e ON e.id = n.equipment_id JOIN departments d ON d.id = e.department_id`;

export class PgNotificationRepository implements NotificationRepository {
  constructor(private readonly db: Queryable) {}

  async existsForEvent(tx: Queryable, eventId: string): Promise<boolean> {
    const { rowCount } = await tx.query('SELECT 1 FROM notifications WHERE event_id = $1 LIMIT 1', [eventId]);
    return Boolean(rowCount);
  }

  async addForEvent(tx: Queryable, eventId: string, equipmentId: number, content: string, userIds: number[]): Promise<void> {
    await tx.query(
      `INSERT INTO notifications (event_id, user_id, equipment_id, content)
       SELECT $1, user_id, $2, $3 FROM unnest($4::bigint[]) AS user_id
       ON CONFLICT (event_id, user_id) DO NOTHING`, [eventId, equipmentId, content, userIds]);
  }

  async pendingPushes(eventId: string): Promise<PendingPush[]> {
    const { rows } = await this.db.query<PendingPush>(
      `SELECT n.id AS "notificationId", n.content, array_agg(t.token::text) AS tokens
       FROM notifications n JOIN device_tokens t ON t.user_id = n.user_id
       WHERE n.event_id = $1 AND n.pushed_at IS NULL GROUP BY n.id ORDER BY n.id`, [eventId]);
    return rows;
  }

  async markPushed(ids: number[]): Promise<void> {
    await this.db.query('UPDATE notifications SET pushed_at = now() WHERE id = ANY($1::bigint[])', [ids]);
  }

  async list(userId: number, page: number): Promise<{ items: NotificationView[]; total: number; unreadCount: number }> {
    const [items, count] = await Promise.all([
      this.db.query<NotificationView>(
        `${SELECT} WHERE n.user_id = $1 ORDER BY n.created_at DESC, n.id DESC LIMIT $2 OFFSET $3`,
        [userId, PAGE_SIZE, (page - 1) * PAGE_SIZE]),
      this.db.query<{ total: number; unreadCount: number }>(
        `SELECT count(*) AS total, count(*) FILTER (WHERE read_at IS NULL) AS "unreadCount"
         FROM notifications WHERE user_id = $1`, [userId]),
    ]);
    return { items: items.rows, ...count.rows[0]! };
  }

  async markRead(userId: number, id: number): Promise<NotificationView | null> {
    await this.db.query(
      'UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL', [id, userId]);
    const { rows } = await this.db.query<NotificationView>(`${SELECT} WHERE n.id = $1 AND n.user_id = $2`, [id, userId]);
    return rows[0] ?? null;
  }
}
