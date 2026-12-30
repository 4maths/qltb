import type { Database } from './db/database';
import type { NotificationGateway } from './notifications/notificationGateway';
import { PgDeviceTokenRepository } from './repositories/deviceTokenRepository';
import { PgEquipmentRepository } from './repositories/equipmentRepository';
import { PgIncidentRepository } from './repositories/incidentRepository';
import { PgNotificationRepository } from './repositories/notificationRepository';
import { PgOutboxRepository } from './repositories/outboxRepository';
import { PgUserRepository } from './repositories/userRepository';
import { NotificationWorker } from './services/notificationWorker';

export const createNotificationWorker = (db: Database, gateway: NotificationGateway): NotificationWorker =>
  new NotificationWorker(db, {
    outbox: new PgOutboxRepository(db),
    equipment: new PgEquipmentRepository(db),
    incidents: new PgIncidentRepository(db),
    users: new PgUserRepository(db),
    notifications: new PgNotificationRepository(db),
    devices: new PgDeviceTokenRepository(db),
  }, gateway);
