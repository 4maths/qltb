import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';

jest.mock('../src/config', () => ({ API_URL: 'http://api.test', QR_DOMAIN: 'qltb.example.vn' }));
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn(), jest.fn()],
  CameraView: () => null,
}));
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockStore.set(key, value); },
  deleteItemAsync: async (key: string) => { mockStore.delete(key); },
}));

interface Item { id: number; content: string; createdAt: string; readAt: string | null; equipment: object }
const make = (id: number, readAt: string | null = null): Item => ({
  id, content: `Máy số ${id} đã dùng lại được`, createdAt: '2026-05-04T08:04:00.000Z', readAt,
  equipment: { name: `Máy số ${id}`, departmentName: 'Văn phòng Cục', location: 'Tầng 2', status: 'HOAT_DONG' },
});

let stored: Item[] = [];
let failure: { status: number } | 'network' | null = null;
const calls: string[] = [];
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  mockStore.clear();
  mockStore.set('session', JSON.stringify({ token: 'token', fullName: 'Hoàng Đức Cường' }));
  stored = [];
  failure = null;
  calls.length = 0;
  globalThis.fetch = (async (url: string, init: { method: string }) => {
    calls.push(`${init.method} ${url.replace('http://api.test/api', '')}`);
    if (failure === 'network') throw new TypeError('Network request failed');
    if (failure) return reply(failure.status, { error: { message: 'x' } });
    const read = /notifications\/(\d+)\/read$/.exec(url);
    if (read) {
      const item = stored.find((other) => other.id === Number(read[1]));
      if (!item) return reply(404, { error: { message: 'Không tìm thấy thông báo.' } });
      item.readAt ??= '2026-05-04T09:00:00.000Z';
      return reply(200, item);
    }
    const page = Number(/page=(\d+)/.exec(url)![1]);
    return reply(200, {
      items: stored.slice((page - 1) * 20, page * 20).map((item) => ({ ...item })), page, pageSize: 20, total: stored.length,
      unreadCount: stored.filter((item) => !item.readAt).length,
    });
  }) as unknown as typeof fetch;
});

const open = (initialUrl: string) => renderRouter('./src/app', { initialUrl });
const weight = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).fontWeight;

describe('Thông báo', () => {
  test('chưa đọc in đậm kèm số lượng; bấm vào thì đánh dấu đã đọc, mở chi tiết; quay lại thấy đã đọc', async () => {
    stored = [make(2), make(1, '2026-05-04T09:00:00.000Z')];
    await open('/notifications');
    await screen.findByText('1 thông báo chưa đọc');
    expect(weight('Máy số 2 đã dùng lại được')).toBe('700');
    expect(weight('Máy số 1 đã dùng lại được')).toBeUndefined();
    expect(screen.getAllByText('15:04 ngày 04/05/2026')).toHaveLength(2);

    await fireEvent.press(screen.getByText('Máy số 2 đã dùng lại được'));
    await screen.findByText('Tình trạng hiện nay: Hoạt động');
    expect(calls).toContain('PATCH /app/notifications/2/read');
    await act(async () => { const { router } = require('expo-router'); router.back(); });
    await screen.findByText('Đã đọc hết thông báo');
    expect(weight('Máy số 2 đã dùng lại được')).toBeUndefined();
  });

  test('kéo để làm mới thấy thông báo mới nhất ở trên cùng', async () => {
    stored = [make(1)];
    await open('/notifications');
    await screen.findByText('Máy số 1 đã dùng lại được');
    stored = [make(2), make(1)];
    const list = screen.getByTestId('notification-list');
    await act(async () => list.props.refreshControl.props.onRefresh());
    await screen.findByText('2 thông báo chưa đọc');
    const contents = screen.getAllByText(/đã dùng lại được$/).map((node) => node.props.children);
    expect(contents).toEqual(['Máy số 2 đã dùng lại được', 'Máy số 1 đã dùng lại được']);
  });

  test('cuộn tới cuối tải trang sau, không lặp dòng khi có thông báo mới chen vào', async () => {
    stored = Array.from({ length: 25 }, (_, index) => make(25 - index));
    await open('/notifications');
    await screen.findByText('Máy số 25 đã dùng lại được');
    stored = [make(26), ...stored];
    await act(async () => { screen.getByTestId('notification-list').props.onEndReached({ distanceFromEnd: 0 }); });
    await waitFor(() => expect(calls).toContain('GET /app/notifications?page=2'));
    await screen.findByText('26 thông báo chưa đọc');
    expect(screen.getByTestId('notification-list').props.data.map((item: Item) => item.id))
      .toEqual(Array.from({ length: 25 }, (_, index) => 25 - index));
  });

  test('chưa có thông báo; mất mạng thì thử lại được', async () => {
    failure = 'network';
    await open('/notifications');
    await screen.findByText('Chưa lấy được dữ liệu. Vui lòng kiểm tra kết nối mạng rồi thử lại.');
    failure = null;
    await fireEvent.press(screen.getByText('Thử lại'));
    await screen.findByText(/Chưa có thông báo nào/);
  });

  test('chưa đăng nhập và hết phiên đều được mời đăng nhập', async () => {
    mockStore.clear();
    const view = await open('/notifications');
    await screen.findByText('Bạn chưa đăng nhập');
    expect(calls).toHaveLength(0);
    await view.unmount();
    mockStore.set('session', JSON.stringify({ token: 'cu', fullName: 'x' }));
    failure = { status: 401 };
    await open('/notifications');
    await screen.findByText('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.');
  });

  test('màn hình quét hiện số thông báo chưa đọc', async () => {
    stored = [make(3), make(2), make(1, '2026-05-04T09:00:00.000Z')];
    await open('/');
    await screen.findByText('Thông báo (2)');
  });

  test('đang mở app thì thông báo mới tự hiện, ở màn hình quét lẫn trong danh sách', async () => {
    // renderRouter dùng đồng hồ giả nên tua được 10 giây.
    const tick = () => act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    stored = [make(1)];
    const view = await open('/');
    await screen.findByText('Thông báo (1)');
    stored = [make(2), make(1)];
    await tick();
    await screen.findByText('Thông báo (2)');
    await view.unmount();

    await open('/notifications');
    await screen.findByText('2 thông báo chưa đọc');
    stored = [make(3), ...stored];
    await tick();
    await screen.findByText('3 thông báo chưa đọc');
    await screen.findByText('Máy số 3 đã dùng lại được');
  });
});
