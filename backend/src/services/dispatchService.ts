import { randomUUID } from 'node:crypto';
import type { Queryable, TransactionManager } from '../db/database';
import type { Equipment } from '../domain/equipment';
import type { Incident, IncidentResult } from '../domain/incident';
import type { User } from '../domain/user';
import { AppError, conflict, MESSAGES, notFound, validationError, type FieldErrors } from '../errors';
import type { AuditAction, AuditLogRepository } from '../repositories/auditLogRepository';
import type { EquipmentLogRepository } from '../repositories/equipmentLogRepository';
import type { EquipmentRepository } from '../repositories/equipmentRepository';
import type { IncidentRepository } from '../repositories/incidentRepository';
import type { OutboxRepository } from '../repositories/outboxRepository';

export const INCIDENT_NOT_FOUND = 'Không tìm thấy phiếu báo hỏng.';

const RESULT_LABELS: Record<keyof IncidentResult, string> = {
  cause: 'nguyên nhân',
  severity: 'mức độ',
  handlingDirection: 'hướng xử lý',
  performedAt: 'ngày thực hiện',
  content: 'nội dung sửa chữa',
  performedBy: 'người thực hiện',
  result: 'kết quả',
};

const changed = (): AppError => conflict('INCIDENT_CHANGED', MESSAGES.incidentChanged);

/** Đưa phiếu đi hết vòng đời: tiếp nhận, ghi kết quả, đóng, mở lại. */
export class DispatchService {
  constructor(
    private readonly db: TransactionManager,
    private readonly incidents: IncidentRepository,
    private readonly equipment: EquipmentRepository,
    private readonly logs: EquipmentLogRepository,
    private readonly outbox: OutboxRepository,
    private readonly auditLogs: AuditLogRepository,
  ) {}

  async accept(id: number, actor: User): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (!(await this.incidents.accept(tx, id, actor.id))) {
        await this.find(id, tx);
        const handler = await this.incidents.handlerName(tx, id);
        throw conflict('ALREADY_ACCEPTED', `Phiếu đã được ${handler} tiếp nhận.`);
      }
      await this.audit(tx, actor, 'ACCEPT_INCIDENT', id,
        { status: 'MOI_TIEP_NHAN', handledBy: null }, { status: 'DANG_SUA', handledBy: actor.id });
    });
  }

  /** Lưu một phần hoặc toàn bộ kết quả của phiếu đang sửa. */
  async saveResult(id: number, changes: Partial<IncidentResult>): Promise<void> {
    const { sentOn } = (await this.find(id)).props;
    if (changes.performedAt && changes.performedAt < sentOn) {
      throw validationError({ performedAt: 'Ngày thực hiện không được trước ngày gửi phiếu.' });
    }
    if (!(await this.incidents.saveResult(id, changes))) throw changed();
  }

  async close(id: number, actor: User): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { incident, equipment } = await this.lock(tx, id);
      if (!incident.canTransitionTo('DONG')) throw changed();

      const missing = incident.missingResults();
      if (missing.length) {
        const fields: FieldErrors = {};
        for (const field of missing) fields[field] = `Vui lòng ghi ${RESULT_LABELS[field]} trước khi đóng phiếu.`;
        throw validationError(fields, 'Phiếu chưa ghi đủ kết quả nên chưa đóng được.');
      }

      if (!(await this.incidents.close(tx, id))) throw changed();
      await this.logs.copyFromIncident(tx, id);
      if (equipment.canRestore(await this.incidents.countOpen(tx, equipment.props.id))) {
        await this.equipment.setStatus(tx, equipment.props.id, 'HOAT_DONG');
        // Chỉ ghi sự kiện. NotificationWorker gửi thông báo sau, ngoài giao dịch này.
        await this.outbox.add(tx, { id: randomUUID(), equipmentId: equipment.props.id });
      }
      await this.audit(tx, actor, 'CLOSE_INCIDENT', id, { status: 'DANG_SUA' }, { status: 'DONG' });
    });
  }

  async reopen(id: number, reason: string, actor: User): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { incident, equipment } = await this.lock(tx, id);
      if (incident.props.status !== 'DONG' || !(await this.incidents.reopen(tx, id))) throw changed();
      await this.logs.deleteByIncident(tx, id);
      await this.equipment.setStatus(tx, equipment.props.id, 'SU_CO');
      // Kết quả cũ bị xóa khỏi phiếu nên phải giữ lại trong nhật ký.
      const { performedAt, content, performedBy, result } = incident.props;
      await this.audit(tx, actor, 'REOPEN_INCIDENT', id,
        { status: 'DONG', performedAt, content, performedBy, result }, { status: 'DANG_SUA' }, reason);
    });
  }

  /** Khóa thiết bị trước, phiếu sau: cùng thứ tự với lúc gửi phiếu nên không khóa chéo nhau. */
  private async lock(tx: Queryable, id: number): Promise<{ incident: Incident; equipment: Equipment }> {
    const { equipmentId } = (await this.find(id, tx)).props;
    const equipment = await this.equipment.lockById(tx, equipmentId);
    const incident = await this.incidents.lockById(tx, id);
    if (!equipment || !incident) throw notFound(INCIDENT_NOT_FOUND);
    return { incident, equipment };
  }

  private async find(id: number, tx?: Queryable): Promise<Incident> {
    const incident = await this.incidents.findById(id, tx);
    if (!incident) throw notFound(INCIDENT_NOT_FOUND);
    return incident;
  }

  private audit(
    tx: Queryable, actor: User, action: AuditAction, entityId: number, before: object, after: object, reason?: string,
  ): Promise<void> {
    return this.auditLogs.add(tx, { actorId: actor.id, action, entityType: 'INCIDENT', entityId, diff: { before, after }, reason });
  }
}
