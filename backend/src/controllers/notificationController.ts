import type { RequestHandler } from 'express';
import { NOTIFICATION_NOT_FOUND, type NotificationService } from '../services/notificationService';
import { parse, parseIdParam } from '../validation/common';
import { pageSchema, registerDeviceSchema, unregisterDeviceSchema } from '../validation/schemas';

export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  list: RequestHandler = async (req, res) => {
    res.json(await this.notifications.list(res.locals.user.id, parse(pageSchema, req.query).page));
  };

  markRead: RequestHandler = async (req, res) => {
    res.json(await this.notifications.markRead(res.locals.user.id, parseIdParam(req.params.id, NOTIFICATION_NOT_FOUND)));
  };

  registerDevice: RequestHandler = async (req, res) => {
    const { token, platform } = parse(registerDeviceSchema, req.body);
    await this.notifications.registerDevice(res.locals.user.id, token, platform);
    res.status(204).end();
  };

  unregisterDevice: RequestHandler = async (req, res) => {
    await this.notifications.unregisterDevice(res.locals.user.id, parse(unregisterDeviceSchema, req.body).token);
    res.status(204).end();
  };
}
