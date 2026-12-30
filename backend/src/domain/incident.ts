export const ISSUE_TYPES = ['CO_KHI', 'DIEN_TU', 'PHAN_MEM', 'MANG_KET_NOI', 'KHAC'] as const;
export const INCIDENT_STATUSES = ['MOI_TIEP_NHAN', 'DANG_SUA', 'DONG'] as const;
export const SEVERITIES = ['NHO', 'LON'] as const;

export type IssueType = (typeof ISSUE_TYPES)[number];
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export type Severity = (typeof SEVERITIES)[number];

/** Đánh giá và kết quả do cán bộ quản lý ghi, có thể ghi dần từng phần. */
export interface IncidentResult {
  cause: string | null;
  severity: Severity | null;
  handlingDirection: string | null;
  performedAt: string | null;
  content: string | null;
  performedBy: string | null;
  result: string | null;
}

export interface IncidentProps extends IncidentResult {
  id: number;
  equipmentId: number;
  status: IncidentStatus;
  /** Ngày gửi phiếu theo giờ Việt Nam, dạng YYYY-MM-DD. */
  sentOn: string;
}

const NEXT: Record<IncidentStatus, IncidentStatus> = {
  MOI_TIEP_NHAN: 'DANG_SUA',
  DANG_SUA: 'DONG',
  DONG: 'DANG_SUA',
};

const RESULT_FIELDS = ['cause', 'severity', 'handlingDirection', 'performedAt', 'content', 'performedBy', 'result'] as const;

export class Incident {
  constructor(readonly props: IncidentProps) {}

  canTransitionTo(status: IncidentStatus): boolean {
    return NEXT[this.props.status] === status;
  }

  /** Các mục còn thiếu, phải ghi đủ mới đóng được phiếu. */
  missingResults(): (keyof IncidentResult)[] {
    return RESULT_FIELDS.filter((field) => !this.props[field]);
  }
}

/** Mỗi người gửi tối đa 3 phiếu khác nhau cho một thiết bị trong 10 phút. */
export const REPORT_LIMIT = 3;
export const REPORT_WINDOW_MINUTES = 10;

/**
 * Thời điểm được gửi tiếp, hoặc null nếu gửi được ngay.
 * @param recent thời điểm gửi các phiếu trong 10 phút gần nhất, mới nhất trước.
 */
export function reportBlockedUntil(recent: Date[]): Date | null {
  const oldestCounted = recent[REPORT_LIMIT - 1];
  return oldestCounted ? new Date(oldestCounted.getTime() + REPORT_WINDOW_MINUTES * 60_000) : null;
}
