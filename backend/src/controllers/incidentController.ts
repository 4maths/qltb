import type { RequestHandler } from 'express';
import { DispatchService, INCIDENT_NOT_FOUND } from '../services/dispatchService';
import type { IncidentService } from '../services/incidentService';
import { parse, parseIdParam } from '../validation/common';
import { incidentListSchema, incidentResultSchema, incidentStatusSchema, reportIncidentSchema } from '../validation/schemas';

const idOf = (raw: unknown): number => parseIdParam(raw, INCIDENT_NOT_FOUND);

export class IncidentController {
  constructor(
    private readonly incidents: IncidentService,
    private readonly dispatch: DispatchService,
  ) {}

  report: RequestHandler = async (req, res) => {
    const input = parse(reportIncidentSchema, req.body);
    // Người báo luôn lấy từ phiên đăng nhập, không đọc từ nội dung gửi lên.
    const { code, created } = await this.incidents.report(res.locals.user.id, input, req.file?.buffer ?? null);
    res.status(created ? 201 : 200).json({ code });
  };

  list: RequestHandler = async (req, res) => {
    res.json(await this.incidents.list(parse(incidentListSchema, req.query)));
  };

  get: RequestHandler = async (req, res) => {
    res.json(await this.incidents.get(idOf(req.params.id)));
  };

  attachment: RequestHandler = async (req, res) => {
    const { data, mimeType } = await this.incidents.getAttachment(idOf(req.params.id), idOf(req.params.attachmentId));
    res.type(mimeType).set('Content-Disposition', 'inline').send(data);
  };

  accept: RequestHandler = async (req, res) => {
    const id = idOf(req.params.id);
    await this.dispatch.accept(id, res.locals.user);
    res.json(await this.incidents.get(id));
  };

  saveResult: RequestHandler = async (req, res) => {
    const id = idOf(req.params.id);
    await this.dispatch.saveResult(id, parse(incidentResultSchema, req.body));
    res.json(await this.incidents.get(id));
  };

  changeStatus: RequestHandler = async (req, res) => {
    const id = idOf(req.params.id);
    const input = parse(incidentStatusSchema, req.body);
    if (input.to === 'DONG') await this.dispatch.close(id, res.locals.user);
    else await this.dispatch.reopen(id, input.reason, res.locals.user);
    res.json(await this.incidents.get(id));
  };
}
