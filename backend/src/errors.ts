export type FieldErrors = Record<string, string>;

/** Lỗi có thể báo cho người dùng. Mọi lỗi khác được trả về dưới dạng 500 chung. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: FieldErrors,
  ) {
    super(message);
  }
}

export const MESSAGES = {
  qrInvalid: 'Mã QR không hợp lệ hoặc đã hết hiệu lực. Vui lòng liên hệ cán bộ quản lý thiết bị.',
  phoneUnknown: 'Số điện thoại chưa có trong danh sách của cơ quan. Vui lòng kiểm tra lại hoặc liên hệ Văn phòng Cục.',
  imageInvalid: 'Ảnh phải là JPG, PNG hoặc WEBP và không quá 5 MB. Vui lòng chọn ảnh khác.',
  tooManyReports: 'Bạn đã gửi nhiều báo hỏng cho thiết bị này. Vui lòng thử lại sau ít phút.',
  incidentChanged: 'Phiếu vừa được người khác cập nhật. Dữ liệu mới nhất đã được tải lại, vui lòng kiểm tra trước khi thao tác.',
  sessionExpired: 'Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.',
} as const;

export const validationError = (fields: FieldErrors, message = 'Thông tin chưa hợp lệ. Vui lòng kiểm tra các ô được đánh dấu.') =>
  new AppError(400, 'VALIDATION_ERROR', message, fields);
export const unauthorized = (message: string = MESSAGES.sessionExpired) => new AppError(401, 'UNAUTHORIZED', message);
export const forbidden = () => new AppError(403, 'FORBIDDEN', 'Bạn không có quyền dùng chức năng này.');
export const notFound = (message: string) => new AppError(404, 'NOT_FOUND', message);
export const conflict = (code: string, message: string, fields?: FieldErrors) => new AppError(409, code, message, fields);
