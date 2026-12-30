import { randomUUID } from 'node:crypto';
import type { Queryable, TransactionManager } from '../db/database';
import type { EditableEquipmentFields, Equipment, NewEquipment } from '../domain/equipment';
import { toPage, type Page } from '../domain/pagination';
import type { User } from '../domain/user';
import { conflict, notFound, validationError } from '../errors';
import type { AuditLogRepository, EquipmentChange } from '../repositories/auditLogRepository';
import type { Department, DepartmentRepository } from '../repositories/departmentRepository';
import type { EquipmentLogEntry, EquipmentLogRepository } from '../repositories/equipmentLogRepository';
import type { EquipmentFilter, EquipmentRepository } from '../repositories/equipmentRepository';

export const EQUIPMENT_NOT_FOUND = 'Không tìm thấy thiết bị.';

export class EquipmentService {
  constructor(
    private readonly transactions: TransactionManager,
    private readonly equipment: EquipmentRepository,
    private readonly departments: DepartmentRepository,
    private readonly auditLogs: AuditLogRepository,
    private readonly logs: EquipmentLogRepository,
  ) {}

  listDepartments(): Promise<Department[]> {
    return this.departments.list();
  }

  async list(filter: EquipmentFilter): Promise<Page<Equipment>> {
    const { items, total } = await this.equipment.list(filter);
    return toPage(items, total, filter.page);
  }

  async get(id: number): Promise<Equipment> {
    return this.orNotFound(await this.equipment.findById(id));
  }

  async create(data: NewEquipment, actor: User): Promise<Equipment> {
    await this.requireDepartment(data.departmentId);
    return this.transactions.transaction(async (tx) => {
      const id = await this.equipment.insert(tx, data, randomUUID(), actor.id);
      if (id === null) {
        const message = 'Mã số này đã có trong danh mục.';
        throw conflict('DUPLICATE_CODE', message, { code: message });
      }
      const created = this.orNotFound(await this.equipment.findById(id, tx));
      await this.auditLogs.add(tx, {
        actorId: actor.id,
        action: 'CREATE_EQUIPMENT',
        entityType: 'EQUIPMENT',
        entityId: id,
        diff: { before: null, after: { ...data, qrCodeUuid: created.props.qrCodeUuid } },
      });
      return created;
    });
  }

  async update(id: number, changes: Partial<EditableEquipmentFields>, reason: string, actor: User): Promise<Equipment> {
    const nextDepartment = changes.departmentId === undefined ? null : await this.requireDepartment(changes.departmentId);
    return this.transactions.transaction(async (tx) => {
      const current = await this.lock(tx, id);
      const diff = current.diff(changes);
      if (!diff) throw validationError({}, 'Bạn chưa thay đổi thông tin nào.');

      await this.equipment.update(tx, id, diff.after);
      // Lưu kèm tên đơn vị để người xem lại nhật ký đọc được ngay.
      const departmentChanged = nextDepartment && diff.after.departmentId !== undefined;
      await this.auditLogs.add(tx, {
        actorId: actor.id,
        action: 'UPDATE_EQUIPMENT',
        entityType: 'EQUIPMENT',
        entityId: id,
        diff: departmentChanged
          ? {
              before: { ...diff.before, departmentName: current.props.departmentName },
              after: { ...diff.after, departmentName: nextDepartment.name },
            }
          : diff,
        reason,
      });
      return this.orNotFound(await this.equipment.findById(id, tx));
    });
  }

  async rotateQr(id: number, actor: User): Promise<Equipment> {
    return this.transactions.transaction(async (tx) => {
      const current = await this.lock(tx, id);
      const next = randomUUID();
      await this.equipment.setQrCode(tx, id, next);
      await this.auditLogs.add(tx, {
        actorId: actor.id,
        action: 'ROTATE_QR',
        entityType: 'EQUIPMENT',
        entityId: id,
        diff: { before: { qrCodeUuid: current.props.qrCodeUuid }, after: { qrCodeUuid: next } },
      });
      return this.orNotFound(await this.equipment.findById(id, tx));
    });
  }

  async listChanges(id: number, page: number): Promise<Page<EquipmentChange>> {
    await this.get(id);
    const { items, total } = await this.auditLogs.listEquipmentChanges(id, page);
    return toPage(items, total, page);
  }

  async listLogs(id: number, page: number): Promise<Page<EquipmentLogEntry>> {
    await this.get(id);
    const { items, total } = await this.logs.list(id, page);
    return toPage(items, total, page);
  }

  private async lock(tx: Queryable, id: number): Promise<Equipment> {
    return this.orNotFound(await this.equipment.lockById(tx, id));
  }

  private orNotFound(equipment: Equipment | null): Equipment {
    if (!equipment) throw notFound(EQUIPMENT_NOT_FOUND);
    return equipment;
  }

  private async requireDepartment(id: number): Promise<Department> {
    const department = await this.departments.findById(id);
    if (!department) throw validationError({ departmentId: 'Đơn vị không có trong hệ thống.' });
    return department;
  }
}
