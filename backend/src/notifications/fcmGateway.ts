import { readFileSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import type { NotificationGateway, PushMessage, PushOutcome } from './notificationGateway';

/** Các trường cần dùng trong tệp khóa tài khoản dịch vụ tải từ Firebase. */
interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri: string;
}

interface FcmError {
  error?: {
    status?: string;
    details?: { errorCode?: string; fieldViolations?: { field?: string }[] }[];
  };
}

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const FCM_URL = 'https://fcm.googleapis.com';
/** Mỗi lời gọi FCM gửi được một tin nên gửi song song, tối đa chừng này tin một lúc. */
const CONCURRENCY = 50;
const TIMEOUT_MS = 10_000;

export function readServiceAccount(file: string): ServiceAccount {
  let account: Partial<ServiceAccount>;
  try {
    account = JSON.parse(readFileSync(file, 'utf8')) as Partial<ServiceAccount>;
  } catch {
    // Không kèm lỗi gốc: thông báo của JSON.parse có thể chép một đoạn khóa vào nhật ký.
    throw new Error(`Không đọc được tệp khóa Firebase ${file}. Xem docs/FCM.md.`);
  }
  const { project_id, client_email, private_key, token_uri } = account;
  if (!project_id || !client_email || !private_key || !token_uri) {
    throw new Error(`Tệp ${file} không phải khóa tài khoản dịch vụ của Firebase. Xem docs/FCM.md.`);
  }
  return { project_id, client_email, private_key, token_uri };
}

/** Đẩy thông báo qua Firebase Cloud Messaging, giao thức HTTP v1. */
export class FcmGateway implements NotificationGateway {
  private accessToken: { value: string; expiresAt: number } | null = null;

  constructor(private readonly account: ServiceAccount, private readonly baseUrl = FCM_URL) {}

  async send(messages: PushMessage[]): Promise<PushOutcome[]> {
    // Sai khóa hoặc không tới được Google thì lỗi ngay ở đây, không thử từng tin.
    const token = await this.getAccessToken();
    const outcomes: PushOutcome[] = [];
    for (let start = 0; start < messages.length; start += CONCURRENCY) {
      const batch = messages.slice(start, start + CONCURRENCY);
      outcomes.push(...await Promise.all(batch.map((message) => this.sendOne(message, token))));
    }
    return outcomes;
  }

  private async sendOne({ token, title, body, notificationId }: PushMessage, accessToken: string): Promise<PushOutcome> {
    try {
      const response = await fetch(`${this.baseUrl}/v1/projects/${this.account.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: {
          token,
          notification: { title, body },
          data: { notificationId: String(notificationId) },
          android: { priority: 'HIGH' },
          apns: { payload: { aps: { sound: 'default' } } },
        } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return 'sent';
      if (response.status === 401) this.accessToken = null;
      const failure = await response.json().catch(() => ({})) as FcmError;
      const details = failure.error?.details ?? [];
      const code = details.find((item) => item.errorCode)?.errorCode ?? failure.error?.status ?? '';
      const badToken = details.some((item) => item.fieldViolations?.some(({ field }) => field === 'message.token'));
      if (code === 'UNREGISTERED' || badToken) return 'invalid';
      console.error(`FCM từ chối thông báo ${notificationId}: ${response.status} ${code}`);
      return 'failed';
    } catch (error) {
      console.error(`Không gửi được thông báo ${notificationId} tới FCM: ${(error as Error).message}`);
      return 'failed';
    }
  }

  /** Đổi khóa tài khoản dịch vụ lấy mã truy cập ngắn hạn, dùng lại tới gần lúc hết hạn. */
  private async getAccessToken(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now()) return this.accessToken.value;
    const { client_email, private_key, token_uri } = this.account;
    const assertion = jwt.sign({ scope: SCOPE }, private_key, {
      algorithm: 'RS256', issuer: client_email, audience: token_uri, expiresIn: '1h',
    });
    const response = await fetch(token_uri, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Google từ chối khóa Firebase (mã ${response.status}). Xem docs/FCM.md.`);
    const { access_token, expires_in } = await response.json() as { access_token: string; expires_in: number };
    this.accessToken = { value: access_token, expiresAt: Date.now() + (expires_in - 300) * 1000 };
    return access_token;
  }
}
