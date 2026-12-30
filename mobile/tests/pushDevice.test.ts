import { Platform } from 'react-native';
import { registerThisDevice, unregisterThisDevice, watchPush } from '../src/lib/pushDevice';

jest.mock('../src/config', () => ({ API_URL: 'http://api.test', QR_DOMAIN: 'qltb.example.vn' }));
interface Message { data?: Record<string, unknown> }
const mockPhone = {
  expoGo: false, allowed: false, answer: true, noFirebase: false, broken: false, asked: 0,
  initial: null as Message | null, open: null as ((message: Message) => void) | null, receive: null as (() => void) | null,
};
jest.mock('expo', () => ({ isRunningInExpoGo: () => mockPhone.expoGo }));
jest.mock('@react-native-firebase/messaging', () => ({
  AuthorizationStatus: { DENIED: 0, AUTHORIZED: 1, PROVISIONAL: 2 },
  getMessaging: () => {
    if (mockPhone.noFirebase) throw new Error('No Firebase App has been created');
    return {};
  },
  hasPermission: async () => (mockPhone.allowed ? 1 : 0),
  requestPermission: async () => {
    if (!mockPhone.allowed) { mockPhone.asked += 1; mockPhone.allowed = mockPhone.answer; }
    return mockPhone.allowed ? 1 : 0;
  },
  getToken: async () => {
    if (mockPhone.broken) throw new Error('chưa nhận được mã APNs');
    return 'ma-dien-thoai';
  },
  onNotificationOpenedApp: (_: object, listener: (message: Message) => void) => { mockPhone.open = listener; return () => { mockPhone.open = null; }; },
  onMessage: (_: object, listener: () => void) => { mockPhone.receive = listener; return () => { mockPhone.receive = null; }; },
  getInitialNotification: async () => mockPhone.initial,
}));

const RESET = { expoGo: false, allowed: false, answer: true, noFirebase: false, broken: false, asked: 0, initial: null, open: null, receive: null };
const calls: { method: string; url: string; body: string; auth: string }[] = [];
let offline = false;
beforeEach(() => {
  Object.assign(mockPhone, RESET);
  calls.length = 0;
  offline = false;
  globalThis.fetch = (async (url: string, init: { method: string; body: string; headers: Record<string, string> }) => {
    calls.push({ method: init.method, url, body: init.body, auth: init.headers.Authorization! });
    if (offline) throw new TypeError('Network request failed');
    return { ok: true, status: 204, json: async () => { throw new SyntaxError('rỗng'); } };
  }) as unknown as typeof fetch;
});
afterEach(() => jest.restoreAllMocks());

test('đăng nhập: hỏi quyền rồi đăng ký; đăng xuất: gỡ đúng điện thoại này', async () => {
  await registerThisDevice('phien');
  await unregisterThisDevice('phien');
  expect(mockPhone.asked).toBe(1);
  expect(calls).toEqual([
    { method: 'POST', url: 'http://api.test/api/app/devices', auth: 'Bearer phien', body: '{"token":"ma-dien-thoai","platform":"IOS"}' },
    { method: 'DELETE', url: 'http://api.test/api/app/devices', auth: 'Bearer phien', body: '{"token":"ma-dien-thoai"}' },
  ]);
});

test('Android dưới 13 không cần xin quyền', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue(31 as never);
  await registerThisDevice('phien');
  expect(mockPhone.asked).toBe(0);
  expect(JSON.parse(calls[0]!.body)).toEqual({ token: 'ma-dien-thoai', platform: 'ANDROID' });
});

test('Expo Go, từ chối quyền, chưa có Firebase, không lấy được mã: bỏ qua, không lỗi', async () => {
  for (const state of [{ expoGo: true }, { answer: false }, { noFirebase: true }, { broken: true }]) {
    Object.assign(mockPhone, RESET, state);
    await registerThisDevice('phien');
    await unregisterThisDevice('phien');
  }
  Object.assign(mockPhone, RESET, { noFirebase: true });
  expect(() => watchPush({ onOpen: jest.fn(), onReceive: jest.fn() })()).not.toThrow();
  expect(calls).toHaveLength(0);
});

test('mất mạng không làm hỏng việc đăng nhập, đăng xuất', async () => {
  offline = true;
  await expect(registerThisDevice('phien')).resolves.toBeUndefined();
  await expect(unregisterThisDevice('phien')).resolves.toBeUndefined();
  expect(calls).toHaveLength(2);
});

test('bấm thông báo thì mở đúng nội dung, kể cả khi app đang đóng hẳn; bỏ qua dữ liệu lạ', async () => {
  mockPhone.initial = { data: { notificationId: '12' } };
  const onOpen = jest.fn();
  const onReceive = jest.fn();
  const stop = watchPush({ onOpen, onReceive });
  await Promise.resolve();
  expect(onOpen).toHaveBeenLastCalledWith('12');
  mockPhone.open!({ data: { notificationId: '15' } });
  mockPhone.open!({ data: { notificationId: '../account' } });
  mockPhone.open!({});
  mockPhone.receive!();
  expect(onOpen.mock.calls).toEqual([['12'], ['15']]);
  expect(onReceive).toHaveBeenCalledTimes(1);
  stop();
  expect(mockPhone.open).toBeNull();
});
