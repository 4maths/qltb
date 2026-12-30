import { API_URL } from '../config';
import { MESSAGES } from '../lib/messages';

export interface PublicEquipment {
  name: string;
  departmentName: string;
  location: string;
  status: 'HOAT_DONG' | 'SU_CO';
}

export type IssueType = 'CO_KHI' | 'DIEN_TU' | 'PHAN_MEM' | 'MANG_KET_NOI' | 'KHAC';

export interface IncidentReport {
  qrUuid: string;
  requestId: string;
  issueType: IssueType;
  description: string;
  detectedAt: Date;
  image: Blob | null;
}

export interface AppNotification {
  id: number;
  content: string;
  createdAt: string;
  readAt: string | null;
  equipment: PublicEquipment;
}

export interface NotificationPage {
  items: AppNotification[];
  page: number;
  pageSize: number;
  total: number;
  unreadCount: number;
}

export class ApiError extends Error {
  /** status = 0: không nhận được trả lời từ máy chủ. */
  constructor(readonly status: number, message: string, readonly fields: Record<string, string> = {}) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  token?: string;
  body?: string | FormData;
  timeoutMs?: number;
}

async function request<T>(path: string, { method = 'GET', token, body, timeoutMs = 15_000 }: RequestOptions = {}): Promise<T> {
  if (!API_URL) throw new ApiError(0, MESSAGES.notConfigured);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  // Biểu mẫu kèm ảnh: để fetch tự đặt Content-Type cùng dấu phân cách.
  if (typeof body === 'string') headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_URL}/api${path}`, { method, headers, body, signal: controller.signal });
    if (response.status === 204) return undefined as T;
    const data = await response.json().catch(() => {
      if (controller.signal.aborted) throw new ApiError(0, MESSAGES.network);
      return null;
    });
    if (response.ok && data) return data as T;
    throw new ApiError(response.status, data?.error?.message ?? MESSAGES.server, data?.error?.fields);
  } catch (error) {
    throw error instanceof ApiError ? error : new ApiError(0, MESSAGES.network);
  } finally {
    clearTimeout(timer);
  }
}

export const getPublicEquipment = (uuid: string): Promise<PublicEquipment> =>
  request(`/public/equipment/${encodeURIComponent(uuid)}`);

export const loginByPhone = (phone: string): Promise<{ token: string; user: { fullName: string } }> =>
  request('/auth/phone-login', { method: 'POST', body: JSON.stringify({ phone }) });

export function sendReport(token: string, report: IncidentReport): Promise<{ code: string }> {
  const form = new FormData();
  form.append('qrUuid', report.qrUuid);
  form.append('requestId', report.requestId);
  form.append('issueType', report.issueType);
  form.append('description', report.description);
  form.append('detectedAt', report.detectedAt.toISOString());
  if (report.image) form.append('image', report.image);
  return request('/app/incidents', { method: 'POST', token, body: form, timeoutMs: 60_000 });
}

export const getNotifications = (token: string, page: number): Promise<NotificationPage> =>
  request(`/app/notifications?page=${page}`, { token });

/** Đánh dấu đã đọc và trả về nội dung thông báo cùng tình trạng hiện tại của máy. */
export const readNotification = (token: string, id: string): Promise<AppNotification> =>
  request(`/app/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH', token });

export const registerDevice = (sessionToken: string, token: string, platform: 'ANDROID' | 'IOS'): Promise<void> =>
  request('/app/devices', { method: 'POST', token: sessionToken, body: JSON.stringify({ token, platform }) });

export const unregisterDevice = (sessionToken: string, token: string): Promise<void> =>
  request('/app/devices', { method: 'DELETE', token: sessionToken, body: JSON.stringify({ token }), timeoutMs: 5_000 });
