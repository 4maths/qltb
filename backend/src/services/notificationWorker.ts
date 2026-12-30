import type { TransactionManager } from '../db/database';
import { retryDelaySeconds, type OutboxEvent } from '../domain/outbox';
import type { NotificationGateway } from '../notifications/notificationGateway';
import type { DeviceTokenRepository } from '../repositories/deviceTokenRepository';
import type { EquipmentRepository } from '../repositories/equipmentRepository';
import type { IncidentRepository } from '../repositories/incidentRepository';
import type { NotificationRepository } from '../repositories/notificationRepository';
import type { OutboxRepository } from '../repositories/outboxRepository';
import type { UserRepository } from '../repositories/userRepository';

const LEASE_SECONDS = 120;

export interface WorkerRepositories {
  outbox: OutboxRepository;
  equipment: EquipmentRepository;
  incidents: IncidentRepository;
  users: UserRepository;
  notifications: NotificationRepository;
  devices: DeviceTokenRepository;
}

/** Đọc sự kiện "máy dùng lại được", ghi thông báo cho từng người rồi đẩy tới điện thoại. */
export class NotificationWorker {
  constructor(
    private readonly db: TransactionManager,
    private readonly repositories: WorkerRepositories,
    private readonly gateway: NotificationGateway,
  ) {}

  /** Xử lý một sự kiện tới hạn. Trả về false nếu không còn sự kiện nào. */
  async processNext(): Promise<boolean> {
    const { outbox } = this.repositories;
    const event = await outbox.claimDue(LEASE_SECONDS);
    if (!event) return false;
    try {
      await this.writeNotifications(event);
      await this.push(event.id);
      await outbox.markSent(event.id);
    } catch (error) {
      const delay = retryDelaySeconds(event.retries + 1);
      console.error(`Gửi thông báo của sự kiện ${event.id} lỗi lần ${event.retries + 1}`
        + (delay === null ? ', không thử lại nữa:' : `, thử lại sau ${delay} giây:`), (error as Error).message);
      await outbox.markAttemptFailed(event.id, delay);
    }
    return true;
  }

  private async writeNotifications(event: OutboxEvent): Promise<void> {
    const { equipment: machines, incidents, users, notifications } = this.repositories;
    await this.db.transaction(async (tx) => {
      const equipment = await machines.lockById(tx, event.equipmentId);
      if (!equipment || await notifications.existsForEvent(tx, event.id)) return;
      // Máy đã hỏng lại trước khi kịp báo: không báo tin cũ. Lần phục hồi sau sẽ báo cho đủ người.
      if (equipment.props.status !== 'HOAT_DONG') return;

      const reporters = new Set(await incidents.unnotifiedReporters(tx, event.equipmentId));
      const recipients = (await users.listActive(tx))
        .filter((user) => equipment.isInScope(user) || reporters.has(user.id))
        .map((user) => user.id);
      await notifications.addForEvent(tx, event.id, event.equipmentId, `${equipment.props.name} đã dùng lại được`, recipients);
      await incidents.markNotified(tx, event.equipmentId);
    });
  }

  private async push(eventId: string): Promise<void> {
    const { notifications, devices } = this.repositories;
    const pending = await notifications.pendingPushes(eventId);
    if (!pending.length) return;

    const messages = pending.flatMap(({ notificationId, content, tokens }) =>
      tokens.map((token) => ({ token, notificationId, title: 'Quản lý thiết bị', body: content })));
    const outcomes = await this.gateway.send(messages);

    const pushed = new Set<number>();
    const failed = new Set<number>();
    const invalid: string[] = [];
    messages.forEach((message, index) => {
      const outcome = outcomes[index] ?? 'failed';
      if (outcome === 'sent') pushed.add(message.notificationId);
      else if (outcome === 'invalid') invalid.push(message.token);
      else failed.add(message.notificationId);
    });
    if (invalid.length) await devices.deleteInvalid(invalid);
    if (pushed.size) await notifications.markPushed([...pushed]);
    // Người đã nhận trên ít nhất một điện thoại thì không gửi lại.
    const remaining = [...failed].filter((id) => !pushed.has(id)).length;
    if (remaining) throw new Error(`Còn ${remaining} thông báo chưa đẩy được`);
  }
}
