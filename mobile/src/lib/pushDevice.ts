import { isRunningInExpoGo } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';
import { registerDevice, unregisterDevice } from '../api/client';

type MessagingApi = typeof import('@react-native-firebase/messaging');
interface Push { api: MessagingApi; messaging: ReturnType<MessagingApi['getMessaging']> }

/** null khi chạy trong Expo Go hoặc bản app chưa có tệp cấu hình Firebase. App vẫn chạy bình thường. */
export function loadPush(): Push | null {
  if (isRunningInExpoGo()) return null;
  try {
    // Expo Go không có sẵn phần này nên chỉ nạp khi chạy bản app riêng.
    const api = require('@react-native-firebase/messaging') as MessagingApi;
    return { api, messaging: api.getMessaging() };
  } catch {
    return null;
  }
}

async function isAllowed({ api, messaging }: Push, ask: boolean): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Từ Android 13 (API 33) mới phải xin quyền.
    if (Number(Platform.Version) < 33) return true;
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (await PermissionsAndroid.check(permission)) return true;
    return ask && await PermissionsAndroid.request(permission) === PermissionsAndroid.RESULTS.GRANTED;
  }
  const { AUTHORIZED, PROVISIONAL } = api.AuthorizationStatus;
  const status = await (ask ? api.requestPermission(messaging) : api.hasPermission(messaging));
  return status === AUTHORIZED || status === PROVISIONAL;
}

/** Mã FCM của điện thoại này, null nếu không nhận được thông báo đẩy. */
async function getPushToken(ask: boolean): Promise<string | null> {
  const push = loadPush();
  try {
    return push && await isAllowed(push, ask) ? await push.api.getToken(push.messaging) : null;
  } catch {
    return null;
  }
}

/** Đăng ký nhận thông báo đẩy. Lỗi không ảnh hưởng tới app: thông báo vẫn xem được trong màn hình Thông báo. */
export async function registerThisDevice(sessionToken: string): Promise<void> {
  const token = await getPushToken(true);
  if (!token) return;
  await registerDevice(sessionToken, token, Platform.OS === 'ios' ? 'IOS' : 'ANDROID').catch(() => undefined);
}

/** Gỡ đăng ký trước khi đăng xuất. Mất mạng thì vẫn cho đăng xuất. */
export async function unregisterThisDevice(sessionToken: string): Promise<void> {
  const token = await getPushToken(false);
  if (token) await unregisterDevice(sessionToken, token).catch(() => undefined);
}

interface PushHandlers {
  /** Người dùng bấm vào thông báo đẩy. */
  onOpen: (notificationId: string) => void;
  /** Thông báo tới khi đang mở app; hệ điều hành không hiện thông báo trong trường hợp này. */
  onReceive: () => void;
}

/** Theo dõi thông báo đẩy. Trả về hàm dừng theo dõi. */
export function watchPush({ onOpen, onReceive }: PushHandlers): () => void {
  const push = loadPush();
  if (!push) return () => undefined;
  const { api, messaging } = push;
  let active = true;
  const open = (message: { data?: Record<string, unknown> } | null) => {
    const id = message?.data?.notificationId;
    if (active && typeof id === 'string' && /^\d+$/.test(id)) onOpen(id);
  };
  const stops = [api.onNotificationOpenedApp(messaging, open), api.onMessage(messaging, onReceive)];
  // App đang đóng hẳn và được mở bằng cách bấm thông báo.
  api.getInitialNotification(messaging).then(open, () => undefined);
  return () => {
    active = false;
    stops.forEach((stop) => stop());
  };
}
