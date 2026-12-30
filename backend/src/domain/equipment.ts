import type { User } from './user';

export const EQUIPMENT_TYPES = ['Máy tính', 'Máy in', 'Máy photocopy', 'Điện thoại', 'Điều hòa', 'Đèn điện', 'Khác'] as const;
export const EQUIPMENT_STATUSES = ['HOAT_DONG', 'SU_CO'] as const;
export const EQUIPMENT_SCOPES = ['DUNG_CHUNG', 'RIENG_DON_VI'] as const;

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];
export type EquipmentScope = (typeof EQUIPMENT_SCOPES)[number];

/** Các trường cán bộ quản lý được sửa sau khi lập hồ sơ. */
export interface EditableEquipmentFields {
  name: string;
  type: EquipmentType;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  countryOfOrigin: string;
  receivedAt: string;
  acquisitionNote: string | null;
  location: string;
  scope: EquipmentScope;
  departmentId: number;
}

export interface NewEquipment extends EditableEquipmentFields {
  code: string;
  initialStatus: EquipmentStatus;
}

export interface EquipmentProps extends NewEquipment {
  id: number;
  qrCodeUuid: string;
  qrIssuedAt: Date;
  status: EquipmentStatus;
  departmentName: string;
  createdBy: { id: number; fullName: string };
  createdAt: Date;
}

export interface EquipmentDiff {
  before: Partial<EditableEquipmentFields>;
  after: Partial<EditableEquipmentFields>;
}

export class Equipment {
  constructor(readonly props: EquipmentProps) {}

  /** Máy chỉ trở lại hoạt động khi không còn phiếu nào đang mở. */
  canRestore(openIncidents: number): boolean {
    return this.props.status === 'SU_CO' && openIncidents === 0;
  }

  /** Người này có thuộc phạm vi sử dụng máy, tức là cần được báo khi máy dùng lại được? */
  isInScope(user: Pick<User, 'departmentId'>): boolean {
    return this.props.scope === 'DUNG_CHUNG' || user.departmentId === this.props.departmentId;
  }

  /** Phần thật sự thay đổi giữa hồ sơ hiện tại và nội dung sửa; null nếu không có gì đổi. */
  diff(changes: Partial<EditableEquipmentFields>): EquipmentDiff | null {
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const [key, next] of Object.entries(changes)) {
      const current = this.props[key as keyof EditableEquipmentFields];
      if (next === undefined || next === current) continue;
      before[key] = current;
      after[key] = next;
    }
    return Object.keys(after).length ? ({ before, after } as EquipmentDiff) : null;
  }
}

/** Đường dẫn công khai ghi trong mã QR. */
export const qrUrlOf = (domain: string, qrCodeUuid: string): string => `https://${domain}/qr/${qrCodeUuid}`;
