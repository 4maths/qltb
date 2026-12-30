import { FcmGateway, readServiceAccount } from './fcmGateway';

export interface PushMessage {
  token: string;
  title: string;
  body: string;
  notificationId: number;
}

/** sent: đã nhận; invalid: điện thoại không còn cài app; failed: lỗi tạm thời, nên thử lại. */
export type PushOutcome = 'sent' | 'invalid' | 'failed';

/** Kênh đẩy thông báo tới điện thoại. Chọn qua NOTIFICATION_GATEWAY. */
export interface NotificationGateway {
  /** Trả về kết quả theo đúng thứ tự tin gửi vào. Ném lỗi nếu không gửi được tin nào. */
  send(messages: PushMessage[]): Promise<PushOutcome[]>;
}

/** Không gửi ra ngoài, chỉ ghi số lượng. Người dùng vẫn xem được thông báo trong app. */
export class MockGateway implements NotificationGateway {
  async send(messages: PushMessage[]): Promise<PushOutcome[]> {
    console.log(`[gateway giả lập] nhận ${messages.length} thông báo đẩy`);
    return messages.map(() => 'sent');
  }
}

export type GatewayConfig = { kind: 'mock' } | { kind: 'fcm'; serviceAccountFile: string };

export function createNotificationGateway(config: GatewayConfig): NotificationGateway {
  switch (config.kind) {
    case 'mock': return new MockGateway();
    case 'fcm': return new FcmGateway(readServiceAccount(config.serviceAccountFile));
  }
}
