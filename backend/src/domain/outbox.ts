export const EQUIPMENT_RESTORED = 'EquipmentRestoredToActive';

/** Tổng số lần gửi, tính cả lần đầu. Hết số lần này sự kiện chuyển FAILED. */
export const MAX_ATTEMPTS = 5;

/** Chờ 30 giây, 1 phút, 2 phút, 4 phút giữa các lần; null nếu đã hết số lần gửi. */
export const retryDelaySeconds = (failedAttempts: number): number | null =>
  (failedAttempts >= MAX_ATTEMPTS ? null : 30 * 2 ** (failedAttempts - 1));

export interface OutboxEvent {
  id: string;
  equipmentId: number;
  /** Số lần gửi đã lỗi. */
  retries: number;
}
