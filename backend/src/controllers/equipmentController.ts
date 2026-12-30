import type { RequestHandler, Response } from 'express';
import { qrUrlOf, type Equipment } from '../domain/equipment';
import type { User } from '../domain/user';
import { EQUIPMENT_NOT_FOUND, type EquipmentService } from '../services/equipmentService';
import type { LabelPipeline } from '../services/labelPipeline';
import type { PublicLookupService } from '../services/publicLookupService';
import { parse, parseIdParam } from '../validation/common';
import { createEquipmentSchema, equipmentListSchema, labelsSchema, pageSchema, updateEquipmentSchema } from '../validation/schemas';

const actorOf = (res: Response): User => res.locals.user as User;
const idOf = (raw: unknown): number => parseIdParam(raw, EQUIPMENT_NOT_FOUND);

export class EquipmentController {
  constructor(
    private readonly equipment: EquipmentService,
    private readonly lookup: PublicLookupService,
    private readonly labels: LabelPipeline,
    private readonly qrDomain: string,
  ) {}

  listDepartments: RequestHandler = async (_req, res) => {
    res.json({ items: await this.equipment.listDepartments() });
  };

  list: RequestHandler = async (req, res) => {
    const page = await this.equipment.list(parse(equipmentListSchema, req.query));
    res.json({ ...page, items: page.items.map(this.toDto) });
  };

  get: RequestHandler = async (req, res) => {
    res.json(this.toDto(await this.equipment.get(idOf(req.params.id))));
  };

  create: RequestHandler = async (req, res) => {
    const data = parse(createEquipmentSchema, req.body);
    res.status(201).json(this.toDto(await this.equipment.create(data, actorOf(res))));
  };

  update: RequestHandler = async (req, res) => {
    const id = idOf(req.params.id);
    const { reason, ...changes } = parse(updateEquipmentSchema, req.body);
    res.json(this.toDto(await this.equipment.update(id, changes, reason, actorOf(res))));
  };

  rotateQr: RequestHandler = async (req, res) => {
    res.json(this.toDto(await this.equipment.rotateQr(idOf(req.params.id), actorOf(res))));
  };

  listChanges: RequestHandler = async (req, res) => {
    const id = idOf(req.params.id);
    res.json(await this.equipment.listChanges(id, parse(pageSchema, req.query).page));
  };

  listLogs: RequestHandler = async (req, res) => {
    const id = idOf(req.params.id);
    res.json(await this.equipment.listLogs(id, parse(pageSchema, req.query).page));
  };

  exportLabels: RequestHandler = async (req, res) => {
    const { ids, layout } = parse(labelsSchema, req.query);
    const pdf = await this.labels.export(ids, layout);
    res.type('application/pdf').set('Content-Disposition', 'attachment; filename="tem-qr.pdf"').send(pdf);
  };

  publicLookup: RequestHandler = async (req, res) => {
    res.json(await this.lookup.getByQr(String(req.params.qrUuid)));
  };

  private toDto = (equipment: Equipment) => ({
    ...equipment.props,
    qrUrl: qrUrlOf(this.qrDomain, equipment.props.qrCodeUuid),
  });
}
