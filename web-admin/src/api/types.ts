export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface Department {
  id: number;
  name: string;
}

export type EquipmentStatus = 'HOAT_DONG' | 'SU_CO';
export type EquipmentScope = 'DUNG_CHUNG' | 'RIENG_DON_VI';

export interface EquipmentInput {
  code: string;
  name: string;
  type: string;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  countryOfOrigin: string;
  receivedAt: string;
  acquisitionNote: string | null;
  location: string;
  initialStatus: EquipmentStatus;
  scope: EquipmentScope;
  departmentId: number;
}

export interface Equipment extends EquipmentInput {
  id: number;
  qrCodeUuid: string;
  qrUrl: string;
  qrIssuedAt: string;
  status: EquipmentStatus;
  departmentName: string;
  createdBy: { id: number; fullName: string };
  createdAt: string;
}

export interface EquipmentChange {
  id: number;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  reason: string;
  actorName: string;
  createdAt: string;
}

export type IncidentStatus = 'MOI_TIEP_NHAN' | 'DANG_SUA' | 'DONG';
export type IssueType = 'CO_KHI' | 'DIEN_TU' | 'PHAN_MEM' | 'MANG_KET_NOI' | 'KHAC';
export type Severity = 'NHO' | 'LON';

export interface IncidentResult {
  cause: string | null;
  severity: Severity | null;
  handlingDirection: string | null;
  performedAt: string | null;
  content: string | null;
  performedBy: string | null;
  result: string | null;
}

export interface IncidentSummary {
  id: number;
  code: string;
  status: IncidentStatus;
  issueType: IssueType;
  createdAt: string;
  equipment: { id: number; code: string; name: string; departmentName: string };
  reporterName: string;
  handlerName: string | null;
}

export interface Reopening {
  id: number;
  createdAt: string;
  actorName: string;
  reason: string;
  previous: { performedAt: string; content: string; performedBy: string; result: string };
}

export interface Incident extends IncidentResult {
  id: number;
  code: string;
  status: IncidentStatus;
  issueType: IssueType;
  description: string;
  detectedAt: string;
  createdAt: string;
  equipment: { id: number; code: string; name: string; departmentName: string; location: string; status: EquipmentStatus };
  reporter: { fullName: string; phone: string; departmentName: string };
  handlerName: string | null;
  attachments: { id: number }[];
  reopenings: Reopening[];
}

export interface IncidentFilter {
  department?: string;
  equipment?: string;
  status?: string;
  from?: string;
  to?: string;
  page: number;
}

export type LabelSize = 'SMALL' | 'LARGE';

/** Một dòng lý lịch, lấy từ một phiếu đã đóng. */
export interface EquipmentLogEntry {
  id: number;
  performedAt: string;
  content: string;
  result: string;
  performedBy: string;
  incidentId: number;
  incidentCode: string;
}
