import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config';
import { appLinks } from './controllers/appLinksController';
import { AuthController } from './controllers/authController';
import { EquipmentController } from './controllers/equipmentController';
import { IncidentController } from './controllers/incidentController';
import { NotificationController } from './controllers/notificationController';
import { qrPage } from './controllers/qrPageController';
import type { Database } from './db/database';
import { requireAdmin, requireApp } from './middleware/auth';
import { errorHandler, unknownRoute } from './middleware/errorHandler';
import { loginRateLimit } from './middleware/rateLimit';
import { receiveImage } from './middleware/upload';
import { PgAuditLogRepository } from './repositories/auditLogRepository';
import { PgDepartmentRepository } from './repositories/departmentRepository';
import { PgDeviceTokenRepository } from './repositories/deviceTokenRepository';
import { PgEquipmentLogRepository } from './repositories/equipmentLogRepository';
import { PgEquipmentRepository } from './repositories/equipmentRepository';
import { PgIncidentRepository } from './repositories/incidentRepository';
import { PgNotificationRepository } from './repositories/notificationRepository';
import { PgOutboxRepository } from './repositories/outboxRepository';
import { PgUserRepository } from './repositories/userRepository';
import { AuthService } from './services/authService';
import { DispatchService } from './services/dispatchService';
import { EquipmentService } from './services/equipmentService';
import { IncidentService } from './services/incidentService';
import { LabelPipeline } from './services/labelPipeline';
import { NotificationService } from './services/notificationService';
import { PublicLookupService } from './services/publicLookupService';
import { createFileStorage } from './storage/fileStorage';

const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

export function createApp(db: Database, config: AppConfig): Express {
  const equipmentRepository = new PgEquipmentRepository(db);
  const incidentRepository = new PgIncidentRepository(db);
  const auditLogRepository = new PgAuditLogRepository(db);
  const equipmentLogRepository = new PgEquipmentLogRepository(db);
  const authService = new AuthService(new PgUserRepository(db), config);
  const equipmentService = new EquipmentService(
    db, equipmentRepository, new PgDepartmentRepository(db), auditLogRepository, equipmentLogRepository);

  const auth = new AuthController(authService);
  const equipment = new EquipmentController(
    equipmentService, new PublicLookupService(equipmentRepository), new LabelPipeline(equipmentRepository, config.qrDomain), config.qrDomain);

  const incidents = new IncidentController(
    new IncidentService(db, incidentRepository, equipmentRepository, createFileStorage(config.fileStorage), auditLogRepository),
    new DispatchService(
      db, incidentRepository, equipmentRepository, equipmentLogRepository, new PgOutboxRepository(db), auditLogRepository));
  const notifications = new NotificationController(
    new NotificationService(new PgNotificationRepository(db), new PgDeviceTokenRepository(db)));

  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.use(helmet());
  app.use('/api', noStore);

  // Dùng cho Docker kiểm tra API và cơ sở dữ liệu còn sống.
  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.get('/qr/:qrUuid', noStore, qrPage(config.appDownloadLinks));
  const links = appLinks(config.appLinks);
  app.get('/.well-known/assetlinks.json', links.android);
  app.get('/.well-known/apple-app-site-association', links.apple);
  app.get('/api/public/equipment/:qrUuid', equipment.publicLookup);
  app.post('/api/auth/login', loginRateLimit(config.loginMaxFailures), express.json(), auth.login);

  app.post('/api/auth/phone-login', loginRateLimit(config.loginMaxFailures), express.json(), auth.phoneLogin);

  const mobile = express.Router();
  mobile.use(requireApp(authService));
  mobile.post('/incidents', receiveImage, incidents.report);
  mobile.get('/notifications', notifications.list);
  mobile.patch('/notifications/:id/read', notifications.markRead);
  mobile.post('/devices', express.json(), notifications.registerDevice);
  mobile.delete('/devices', express.json(), notifications.unregisterDevice);
  app.use('/api/app', mobile);

  const admin = express.Router();
  admin.use(requireAdmin(authService), express.json());
  admin.get('/departments', equipment.listDepartments);
  admin.get('/equipment', equipment.list);
  admin.post('/equipment', equipment.create);
  // Phải đứng trước /equipment/:id, nếu không "labels.pdf" bị hiểu là mã thiết bị.
  admin.get('/equipment/labels.pdf', equipment.exportLabels);
  admin.get('/equipment/:id', equipment.get);
  admin.get('/equipment/:id/logs', equipment.listLogs);
  admin.patch('/equipment/:id', equipment.update);
  admin.get('/equipment/:id/changes', equipment.listChanges);
  admin.patch('/equipment/:id/rotate-qr', equipment.rotateQr);
  admin.get('/incidents', incidents.list);
  admin.get('/incidents/:id', incidents.get);
  admin.get('/incidents/:id/attachments/:attachmentId', incidents.attachment);
  admin.patch('/incidents/:id/accept', incidents.accept);
  admin.patch('/incidents/:id/result', incidents.saveResult);
  admin.patch('/incidents/:id/status', incidents.changeStatus);
  app.use('/api/admin', admin);

  app.use(unknownRoute);
  app.use(errorHandler);
  return app;
}
