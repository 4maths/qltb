import type { EquipmentScope, EquipmentStatus, IncidentStatus, IssueType, Severity } from '../api/types';

export const EQUIPMENT_TYPES = ['Máy tính', 'Máy in', 'Máy photocopy', 'Điện thoại', 'Điều hòa', 'Đèn điện', 'Khác'];
export const STATUS_LABELS: Record<EquipmentStatus, string> = { HOAT_DONG: 'Hoạt động', SU_CO: 'Có sự cố' };
export const SCOPE_LABELS: Record<EquipmentScope, string> = {
  DUNG_CHUNG: 'Dùng chung toàn Cục',
  RIENG_DON_VI: 'Riêng của đơn vị',
};

export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = {
  MOI_TIEP_NHAN: 'Mới tiếp nhận',
  DANG_SUA: 'Đang sửa',
  DONG: 'Đã đóng',
};
export const ISSUE_TYPE_LABELS: Record<IssueType, string> = {
  CO_KHI: 'Cơ khí',
  DIEN_TU: 'Điện tử',
  PHAN_MEM: 'Phần mềm',
  MANG_KET_NOI: 'Mạng và kết nối',
  KHAC: 'Khác',
};
export const SEVERITY_LABELS: Record<Severity, string> = { NHO: 'Nhỏ', LON: 'Lớn' };

export const FIELD_LABELS: Record<string, string> = {
  code: 'Mã số',
  name: 'Tên thiết bị',
  type: 'Loại thiết bị',
  manufacturer: 'Hãng sản xuất',
  model: 'Model',
  serialNumber: 'Số sê-ri',
  countryOfOrigin: 'Nước sản xuất',
  receivedAt: 'Ngày nhận',
  acquisitionNote: 'Nguồn tiếp nhận, số chứng từ',
  location: 'Vị trí đặt',
  initialStatus: 'Tình trạng khi nhận',
  scope: 'Phạm vi sử dụng',
  departmentName: 'Đơn vị chịu trách nhiệm',
};

const dateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function formatDateTime(iso: string): string {
  const part = Object.fromEntries(dateTime.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  return `${part.day}/${part.month}/${part.year} ${part.hour}:${part.minute}`;
}

/** 'YYYY-MM-DD' thành 'DD/MM/YYYY', không đi qua múi giờ. */
export const formatDate = (value: string): string => value.split('-').reverse().join('/');

/** Ngày theo giờ Việt Nam, dạng YYYY-MM-DD. */
export const dateInVietnam = (value: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(value);
export const todayInVietnam = (): string => dateInVietnam(new Date());

export function formatField(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '(trống)';
  if (field === 'scope') return SCOPE_LABELS[value as EquipmentScope] ?? String(value);
  if (field === 'receivedAt') return formatDate(String(value));
  return String(value);
}
