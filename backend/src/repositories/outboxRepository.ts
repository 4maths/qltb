import type { Queryable } from '../db/database';
import { EQUIPMENT_RESTORED, type OutboxEvent } from '../domain/outbox';

export interface OutboxRepository {
  add(tx: Queryable, event: { id: string; equipmentId: number }): Promise<void>;
  /** Nhận một sự kiện tới hạn. Nếu tiến trình dừng giữa chừng, sự kiện được nhận lại sau `leaseSeconds`. */
  claimDue(leaseSeconds: number): Promise<OutboxEvent | null>;
  markSent(id: string): Promise<void>;
  /** delaySeconds = null: không thử lại nữa. */
  markAttemptFailed(id: string, delaySeconds: number | null): Promise<void>;
}

export class PgOutboxRepository implements OutboxRepository {
  constructor(private readonly db: Queryable) {}

  async add(tx: Queryable, event: { id: string; equipmentId: number }): Promise<void> {
    await tx.query('INSERT INTO outbox_events (id, event_type, payload) VALUES ($1, $2, $3)',
      [event.id, EQUIPMENT_RESTORED, JSON.stringify({ equipmentId: event.equipmentId })]);
  }

  async claimDue(leaseSeconds: number): Promise<OutboxEvent | null> {
    const { rows } = await this.db.query<OutboxEvent>(
      `UPDATE outbox_events SET next_attempt_at = now() + make_interval(secs => $1)
       WHERE id = (
         SELECT id FROM outbox_events
         WHERE status = 'PENDING' AND event_type = $2 AND (next_attempt_at IS NULL OR next_attempt_at <= now())
         ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING id, (payload->>'equipmentId')::bigint AS "equipmentId", retries`, [leaseSeconds, EQUIPMENT_RESTORED]);
    return rows[0] ?? null;
  }

  async markSent(id: string): Promise<void> {
    await this.db.query(`UPDATE outbox_events SET status = 'SENT', next_attempt_at = NULL WHERE id = $1`, [id]);
  }

  async markAttemptFailed(id: string, delaySeconds: number | null): Promise<void> {
    await this.db.query(
      `UPDATE outbox_events SET retries = retries + 1,
         status = CASE WHEN $2::int IS NULL THEN 'FAILED' ELSE 'PENDING' END::outbox_status,
         next_attempt_at = now() + make_interval(secs => $2::int)
       WHERE id = $1`, [id, delaySeconds]);
  }
}
