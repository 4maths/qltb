import { QR_DOMAIN } from '../config';

const UUID_V4 = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const escapedDomain = QR_DOMAIN.replace(/[.\\+*?[^\]$(){}=!<>|:-]/g, '\\$&');
const UUID = new RegExp(`^${UUID_V4}$`, 'i');
const QR_CONTENT = new RegExp(`^(?:https://${escapedDomain}/qr/|qltb://qr/)(${UUID_V4})/?$`, 'i');

export const isQrUuid = (value: string): boolean => UUID.test(value);

/** Lấy UUID từ nội dung mã QR. Trả về null nếu không phải mã của hệ thống. */
export const parseQrContent = (content: string): string | null =>
  QR_CONTENT.exec(content.trim())?.[1]?.toLowerCase() ?? null;
