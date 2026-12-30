import type { Queryable, TransactionManager } from '../db/database';
import { checkImage, type ImageMimeType } from '../domain/image';
import { reportBlockedUntil, type IssueType } from '../domain/incident';
import { AppError, MESSAGES, notFound, validationError } from '../errors';
import { toPage, type Page } from '../domain/pagination';
import type { AuditLogRepository, Reopening } from '../repositories/auditLogRepository';
import type { EquipmentRepository } from '../repositories/equipmentRepository';
import type {
  IncidentDetail, IncidentFilter, IncidentReceipt, IncidentRepository, IncidentSummary,
} from '../repositories/incidentRepository';
import type { FileStorage } from '../storage/fileStorage';
import { isUuidV4 } from '../validation/common';
import { INCIDENT_NOT_FOUND } from './dispatchService';

export interface ReportInput {
  qrUuid: string;
  requestId: string;
  issueType: IssueType;
  description: string;
  detectedAt: Date;
}

export interface ReportResult {
  code: string;
  /** false: yêu cầu này đã được nhận từ trước, trả lại mã phiếu cũ. */
  created: boolean;
}

export class IncidentService {
  constructor(
    private readonly db: TransactionManager,
    private readonly incidents: IncidentRepository,
    private readonly equipment: EquipmentRepository,
    private readonly files: FileStorage,
    private readonly auditLogs: AuditLogRepository,
  ) {}

  async list(filter: IncidentFilter): Promise<Page<IncidentSummary>> {
    const { items, total } = await this.incidents.list(filter);
    return toPage(items, total, filter.page);
  }

  async get(id: number): Promise<IncidentDetail & { reopenings: Reopening[] }> {
    const [detail, reopenings] = await Promise.all([this.incidents.findDetail(id), this.auditLogs.listReopenings(id)]);
    if (!detail) throw notFound(INCIDENT_NOT_FOUND);
    return { ...detail, reopenings };
  }

  async getAttachment(incidentId: number, attachmentId: number): Promise<{ data: Buffer; mimeType: ImageMimeType }> {
    const attachment = await this.incidents.findAttachment(incidentId, attachmentId);
    const data = attachment && await this.files.read(attachment.storageKey);
    if (!data) throw notFound('Không tìm thấy ảnh của phiếu này.');
    return { data, mimeType: attachment.mimeType };
  }

  async report(reporterId: number, input: ReportInput, image: Buffer | null): Promise<ReportResult> {
    const previous = await this.incidents.findByRequestId(input.requestId);
    if (previous) return this.resent(previous, reporterId);

    if (!isUuidV4(input.qrUuid) || !(await this.equipment.findPublicByQr(input.qrUuid))) throw notFound(MESSAGES.qrInvalid);
    const mimeType = image && checkImage(image);
    if (image && !mimeType) throw validationError({ image: MESSAGES.imageInvalid }, MESSAGES.imageInvalid);

    // Lưu ảnh trước giao dịch để không giữ khóa thiết bị trong lúc ghi tệp.
    const attachment = image && mimeType
      ? { key: await this.files.save(image, mimeType), mimeType, size: image.length } : null;
    let created = false;
    try {
      const result = await this.db.transaction((tx) => this.insertReport(tx, reporterId, input, attachment));
      created = result.created;
      return result;
    } finally {
      // Không tạo được phiếu mới thì ảnh vừa lưu không thuộc về phiếu nào.
      if (!created && attachment) await this.discard(attachment.key);
    }
  }

  private async insertReport(
    tx: Queryable, reporterId: number, input: ReportInput,
    attachment: { key: string; mimeType: ImageMimeType; size: number } | null,
  ): Promise<ReportResult> {
    const equipmentId = await this.equipment.lockByQr(tx, input.qrUuid);
    if (equipmentId === null) throw notFound(MESSAGES.qrInvalid);

    // Kiểm tra lại sau khi có khóa: yêu cầu gửi trùng có thể vừa tạo xong phiếu.
    const previous = await this.incidents.findByRequestId(input.requestId, tx);
    if (previous) return this.resent(previous, reporterId);

    const blockedUntil = reportBlockedUntil(await this.incidents.recentReportTimes(tx, reporterId, equipmentId));
    if (blockedUntil) {
      throw new AppError(429, 'TOO_MANY_REPORTS', MESSAGES.tooManyReports, { retryAt: blockedUntil.toISOString() });
    }

    const { requestId, issueType, description, detectedAt } = input;
    const incident = await this.incidents.insert(
      tx, { requestId, equipmentId, reportedBy: reporterId, issueType, description, detectedAt });
    if (!incident) {
      const existing = await this.incidents.findByRequestId(requestId, tx);
      if (!existing) throw new Error(`Không đọc lại được phiếu của yêu cầu ${requestId}`);
      return this.resent(existing, reporterId);
    }
    if (attachment) {
      await this.incidents.addAttachment(tx, incident.id, attachment.key, attachment.mimeType, attachment.size);
    }
    await this.equipment.setStatus(tx, equipmentId, 'SU_CO');
    return { code: incident.code, created: true };
  }

  private resent(previous: IncidentReceipt, reporterId: number): ReportResult {
    // Không trả mã phiếu của người khác.
    if (previous.reportedBy !== reporterId) {
      throw validationError({ requestId: 'Mã yêu cầu đã được dùng.' }, 'Không gửi được phiếu này. Vui lòng mở lại trang báo hỏng rồi gửi lại.');
    }
    return { code: previous.code, created: false };
  }

  private async discard(key: string): Promise<void> {
    try {
      await this.files.delete(key);
    } catch (error) {
      console.error(`Không xóa được tệp thừa ${key}:`, error);
    }
  }
}
