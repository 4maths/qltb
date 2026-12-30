/** Địa chỉ API, không có dấu / ở cuối. Rỗng nếu chưa cấu hình. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
export const QR_DOMAIN = (process.env.EXPO_PUBLIC_QR_DOMAIN?.trim() || 'qltb').toLowerCase();
