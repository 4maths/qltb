import { z } from 'zod';
import { EQUIPMENT_SCOPES, EQUIPMENT_STATUSES, EQUIPMENT_TYPES } from '../domain/equipment';
import { LABEL_SIZES } from '../labels/labelLayout';
import { INCIDENT_STATUSES, ISSUE_TYPES, SEVERITIES } from '../domain/incident';
import { isUuidV4, optionalText, pastDate, queryId, queryPage, requiredText } from './common';

export const loginSchema = z.object({
  username: requiredText('tài khoản', 100),
  password: z.string({ error: 'Vui lòng nhập mật khẩu.' }).min(1, 'Vui lòng nhập mật khẩu.').max(200, 'Mật khẩu quá dài.'),
});

const PHONE_FORMAT = 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng số 0.';
export const phoneLoginSchema = z.object({
  phone: z.string({ error: PHONE_FORMAT }).trim().regex(/^0[0-9]{9}$/, PHONE_FORMAT),
});

// Đồng hồ điện thoại được phép nhanh hơn máy chủ tối đa 5 phút.
const CLOCK_TOLERANCE_MS = 5 * 60_000;

export const reportIncidentSchema = z.object({
  qrUuid: z.string({ error: 'Thiếu mã QR của thiết bị.' }),
  requestId: z.string({ error: 'Thiếu mã yêu cầu.' }).refine(isUuidV4, 'Mã yêu cầu không hợp lệ.'),
  issueType: z.enum(ISSUE_TYPES, { error: 'Vui lòng chọn loại sự cố.' }),
  description: requiredText('mô tả sự cố', 2000),
  detectedAt: z.iso.datetime({ offset: true, error: 'Vui lòng chọn thời điểm phát hiện.' })
    .transform((value) => new Date(value))
    .refine((value) => value.getTime() <= Date.now() + CLOCK_TOLERANCE_MS, 'Thời điểm phát hiện không được sau hiện tại.')
    .refine((value) => value.getUTCFullYear() >= 2000, 'Thời điểm phát hiện không hợp lệ.'),
});

const editable = {
  name: requiredText('tên thiết bị', 200),
  type: z.enum(EQUIPMENT_TYPES, { error: 'Vui lòng chọn loại thiết bị trong danh sách.' }),
  manufacturer: optionalText(100),
  model: optionalText(100),
  serialNumber: optionalText(100),
  countryOfOrigin: requiredText('nước sản xuất', 100),
  receivedAt: pastDate('ngày nhận'),
  acquisitionNote: optionalText(2000),
  location: requiredText('vị trí đặt', 200),
  scope: z.enum(EQUIPMENT_SCOPES, { error: 'Vui lòng chọn phạm vi sử dụng.' }),
  departmentId: z.number({ error: 'Vui lòng chọn đơn vị chịu trách nhiệm.' }).int('Đơn vị không hợp lệ.').positive('Đơn vị không hợp lệ.'),
};

export const createEquipmentSchema = z.strictObject({
  code: requiredText('mã số', 50),
  initialStatus: z.enum(EQUIPMENT_STATUSES, { error: 'Vui lòng chọn tình trạng khi nhận.' }),
  ...editable,
  manufacturer: editable.manufacturer.default(null),
  model: editable.model.default(null),
  serialNumber: editable.serialNumber.default(null),
  acquisitionNote: editable.acquisitionNote.default(null),
});

export const updateEquipmentSchema = z.strictObject(editable).partial().extend({
  reason: requiredText('lý do sửa hồ sơ', 1000),
});

export const equipmentListSchema = z.object({
  department: queryId.optional(),
  q: z.string().max(200, 'Từ khóa quá dài.').regex(/^[^\u0000]*$/, 'Từ khóa không hợp lệ.')
    .transform((value) => value.normalize('NFC').trim()).optional(),
  page: queryPage,
});

export const pageSchema = z.object({ page: queryPage });

const filterDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày lọc không hợp lệ.')
  .refine((value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value), 'Ngày lọc không hợp lệ.');

export const incidentListSchema = z.object({
  department: queryId.optional(),
  equipment: queryId.optional(),
  status: z.enum(INCIDENT_STATUSES, { error: 'Trạng thái lọc không hợp lệ.' }).optional(),
  from: filterDate.optional(),
  to: filterDate.optional(),
  page: queryPage,
}).refine(({ from, to }) => !from || !to || from <= to, { path: ['to'], error: 'Đến ngày phải từ ngày bắt đầu trở đi.' });

export const incidentResultSchema = z.strictObject({
  cause: optionalText(2000),
  severity: z.enum(SEVERITIES, { error: 'Vui lòng chọn mức độ trong danh sách.' }).nullable(),
  handlingDirection: optionalText(2000),
  performedAt: z.preprocess((value) => value || null, pastDate('ngày thực hiện').nullable()),
  content: optionalText(5000),
  performedBy: optionalText(150),
  result: optionalText(5000),
}).partial().refine((value) => Object.keys(value).length > 0, 'Chưa có nội dung nào để lưu.');

export const incidentStatusSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('DONG') }),
  z.object({ to: z.literal('DANG_SUA'), reason: requiredText('lý do mở lại phiếu', 1000) }),
], { error: 'Trạng thái chuyển tới không hợp lệ.' });

const deviceToken = z.string({ error: 'Thiếu mã thiết bị.' }).min(1, 'Thiếu mã thiết bị.').max(255, 'Mã thiết bị quá dài.')
  .regex(/^[\x21-\x7e]+$/, 'Mã thiết bị không hợp lệ.');
export const registerDeviceSchema = z.object({
  token: deviceToken,
  platform: z.enum(['ANDROID', 'IOS'], { error: 'Loại điện thoại không hợp lệ.' }),
});
export const unregisterDeviceSchema = z.object({ token: deviceToken });

export const MAX_LABELS = 200;
export const labelsSchema = z.object({
  ids: z.string({ error: 'Vui lòng chọn ít nhất một thiết bị để in tem.' }).min(1, 'Vui lòng chọn ít nhất một thiết bị để in tem.')
    .transform((value) => value.split(','))
    .pipe(z.array(queryId).max(MAX_LABELS, `Mỗi lần in tối đa ${MAX_LABELS} tem.`)),
  layout: z.enum(LABEL_SIZES, { error: 'Khổ tem không hợp lệ.' }),
});
