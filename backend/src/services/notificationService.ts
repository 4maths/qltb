import { toPage, type Page } from '../domain/pagination';
import { notFound } from '../errors';
import type { DevicePlatform, DeviceTokenRepository } from '../repositories/deviceTokenRepository';
import type { NotificationRepository, NotificationView } from '../repositories/notificationRepository';

export const NOTIFICATION_NOT_FOUND = 'Không tìm thấy thông báo.';

export class NotificationService {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly devices: DeviceTokenRepository,
  ) {}

  async list(userId: number, page: number): Promise<Page<NotificationView> & { unreadCount: number }> {
    const { items, total, unreadCount } = await this.notifications.list(userId, page);
    return { ...toPage(items, total, page), unreadCount };
  }

  async markRead(userId: number, id: number): Promise<NotificationView> {
    const notification = await this.notifications.markRead(userId, id);
    if (!notification) throw notFound(NOTIFICATION_NOT_FOUND);
    return notification;
  }

  registerDevice(userId: number, token: string, platform: DevicePlatform): Promise<void> {
    return this.devices.register(userId, token, platform);
  }

  unregisterDevice(userId: number, token: string): Promise<void> {
    return this.devices.unregister(userId, token);
  }
}
