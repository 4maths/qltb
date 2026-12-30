const DATE = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
});
const TIME = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export const formatDate = (value: Date): string => DATE.format(value);
/** Ví dụ: 15:04 ngày 04/05/2026. */
export const formatDateTime = (value: Date): string => `${formatTime(value)} ngày ${formatDate(value)}`;
export const formatTime = (value: Date): string => TIME.format(value);
