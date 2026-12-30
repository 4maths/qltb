import { sessionStore, type Session } from './session';
import type {
  Department, Equipment, EquipmentChange, EquipmentInput, EquipmentLogEntry, Incident, IncidentFilter, IncidentResult,
  IncidentSummary, LabelSize, Page,
} from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const errorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : 'Hệ thống gặp lỗi. Vui lòng thử lại sau.';

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  signal?: AbortSignal;
}

async function send<T>(path: string, read: (response: Response) => Promise<T | null>, { method = 'GET', body, signal }: RequestOptions = {}): Promise<T> {
  const token = sessionStore.get()?.token;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, 'Không kết nối được máy chủ. Vui lòng kiểm tra mạng rồi thử lại.');
  }

  if (response.ok) {
    const data = await read(response).catch(() => null);
    if (data !== null) return data;
  }
  const failure = await response.json().catch(() => null);

  // Chỉ kết thúc phiên nếu chính token vừa dùng bị từ chối.
  if (response.status === 401 && token && sessionStore.get()?.token === token) sessionStore.end('expired');
  throw new ApiError(
    response.status,
    failure?.error?.message ?? 'Hệ thống gặp lỗi. Vui lòng thử lại sau.',
    failure?.error?.fields,
  );
}

const request = <T>(path: string, options?: RequestOptions): Promise<T> =>
  send(path, (response) => response.json() as Promise<T>, options);

export const api = {
  login: (username: string, password: string) =>
    request<Session>('/auth/login', { method: 'POST', body: { username, password } }),
  departments: (signal?: AbortSignal) =>
    request<{ items: Department[] }>('/admin/departments', { signal }).then((data) => data.items),
  equipmentList: (filter: { department: string; q: string; page: number }, signal?: AbortSignal) => {
    const query = new URLSearchParams({ page: String(filter.page) });
    if (filter.department) query.set('department', filter.department);
    if (filter.q) query.set('q', filter.q);
    return request<Page<Equipment>>(`/admin/equipment?${query}`, { signal });
  },
  equipment: (id: string, signal?: AbortSignal) =>
    request<Equipment>(`/admin/equipment/${encodeURIComponent(id)}`, { signal }),
  createEquipment: (data: EquipmentInput) => request<Equipment>('/admin/equipment', { method: 'POST', body: data }),
  updateEquipment: (id: number, changes: Partial<EquipmentInput>, reason: string) =>
    request<Equipment>(`/admin/equipment/${id}`, { method: 'PATCH', body: { ...changes, reason } }),
  rotateQr: (id: number) => request<Equipment>(`/admin/equipment/${id}/rotate-qr`, { method: 'PATCH' }),
  equipmentChanges: (id: number, page: number, signal?: AbortSignal) =>
    request<Page<EquipmentChange>>(`/admin/equipment/${id}/changes?page=${page}`, { signal }),
  equipmentLogs: (id: number, page: number, signal?: AbortSignal) =>
    request<Page<EquipmentLogEntry>>(`/admin/equipment/${id}/logs?page=${page}`, { signal }),
  labels: (ids: number[], layout: LabelSize) =>
    send(`/admin/equipment/labels.pdf?ids=${ids.join()}&layout=${layout}`, (response) => response.blob()),
  incidents: (filter: IncidentFilter, signal?: AbortSignal) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filter)) if (value) query.set(key, String(value));
    return request<Page<IncidentSummary>>(`/admin/incidents?${query}`, { signal });
  },
  incident: (id: string, signal?: AbortSignal) => request<Incident>(`/admin/incidents/${encodeURIComponent(id)}`, { signal }),
  attachment: (incidentId: number, attachmentId: number, signal?: AbortSignal) =>
    send(`/admin/incidents/${incidentId}/attachments/${attachmentId}`, (response) => response.blob(), { signal }),
  acceptIncident: (id: number) => request<Incident>(`/admin/incidents/${id}/accept`, { method: 'PATCH' }),
  saveIncidentResult: (id: number, result: IncidentResult) =>
    request<Incident>(`/admin/incidents/${id}/result`, { method: 'PATCH', body: result }),
  closeIncident: (id: number) => request<Incident>(`/admin/incidents/${id}/status`, { method: 'PATCH', body: { to: 'DONG' } }),
  reopenIncident: (id: number, reason: string) =>
    request<Incident>(`/admin/incidents/${id}/status`, { method: 'PATCH', body: { to: 'DANG_SUA', reason } }),
};
