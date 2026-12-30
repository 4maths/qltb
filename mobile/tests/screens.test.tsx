import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { AppState, Linking } from 'react-native';

const UUID = '3f2a9c1e-1111-4222-8333-444455556666';
const INVALID = 'Mã QR không hợp lệ hoặc đã hết hiệu lực. Vui lòng liên hệ cán bộ quản lý thiết bị.';

jest.mock('../src/config', () => ({ API_URL: 'http://api.test', QR_DOMAIN: 'qltb.example.vn' }));

const mockCamera = {
  permission: { granted: true, canAskAgain: true },
  request: jest.fn(),
  refresh: jest.fn(),
  scan: undefined as undefined | ((event: { data: string }) => void),
};
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [mockCamera.permission, mockCamera.request, mockCamera.refresh],
  CameraView: (props: { onBarcodeScanned?: (event: { data: string }) => void }) => {
    mockCamera.scan = props.onBarcodeScanned;
    return null;
  },
}));

const fetchMock = jest.fn();
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const equipment = { name: 'Máy in HP LaserJet M404', departmentName: 'Văn phòng Cục', location: 'Hành lang tầng 2', status: 'HOAT_DONG' };

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  mockCamera.permission = { granted: true, canAskAgain: true };
  mockCamera.request.mockReset();
  mockCamera.refresh.mockReset();
});

const open = (initialUrl: string) => renderRouter('./src/app', { initialUrl });
const scan = (data: string) => act(async () => mockCamera.scan?.({ data }));

describe('Màn hình quét mã', () => {
  test('quét mã đúng mở trang thiết bị, chỉ gọi API một lần dù camera báo nhiều lần', async () => {
    fetchMock.mockResolvedValue(reply(200, equipment));
    await open('/');
    const onScan = mockCamera.scan!;
    await act(async () => {
      onScan({ data: `https://qltb.example.vn/qr/${UUID}` });
      onScan({ data: `https://qltb.example.vn/qr/${UUID}` });
    });
    await screen.findByText('Máy in HP LaserJet M404');
    expect(screen).toHavePathname(`/qr/${UUID}`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`http://api.test/api/public/equipment/${UUID}`);

    // Quay lại quét được máy khác.
    await fireEvent.press(screen.getByText('Quét mã khác'));
    await waitFor(() => expect(screen).toHavePathname('/'));
    await scan(`qltb://qr/${UUID}`);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  test('mã không phải của hệ thống: báo lỗi, không gọi API, quét lại được', async () => {
    await open('/');
    await scan('https://trang-khac.vn');
    expect(screen.getByText(INVALID)).toBeTruthy();
    expect(mockCamera.scan).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Quét lại'));
    expect(screen.queryByText(INVALID)).toBeNull();
    expect(mockCamera.scan).toBeDefined();
  });

  test('chưa cấp quyền: giải thích trước rồi mới hỏi', async () => {
    mockCamera.permission = { granted: false, canAskAgain: true };
    await open('/');
    expect(screen.getByText(/App cần camera để quét mã QR/)).toBeTruthy();
    expect(mockCamera.request).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Tiếp tục'));
    expect(mockCamera.request).toHaveBeenCalledTimes(1);
  });

  test('đã từ chối hẳn: hướng dẫn mở Cài đặt và đọc lại quyền khi quay về app', async () => {
    mockCamera.permission = { granted: false, canAskAgain: false };
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const listen = jest.spyOn(AppState, 'addEventListener');
    await open('/');
    await fireEvent.press(screen.getByText('Mở Cài đặt'));
    expect(openSettings).toHaveBeenCalled();
    const handlers = listen.mock.calls.filter(([event]) => event === 'change').map(([, handler]) => handler);
    await act(async () => handlers.forEach((handler) => handler('active')));
    expect(mockCamera.refresh).toHaveBeenCalled();
  });
});

describe('Trang thiết bị', () => {
  test('máy hoạt động: hiện 4 thông tin, không có cảnh báo', async () => {
    fetchMock.mockResolvedValue(reply(200, equipment));
    await open(`/qr/${UUID}`);
    await screen.findByText('Máy in HP LaserJet M404');
    expect(screen.getByText('Đơn vị: Văn phòng Cục')).toBeTruthy();
    expect(screen.getByText('Vị trí: Hành lang tầng 2')).toBeTruthy();
    expect(screen.getByText('Tình trạng: Hoạt động')).toBeTruthy();
    expect(screen.queryByText(/Máy này đang có sự cố/)).toBeNull();
  });

  test('máy có sự cố: hiện cảnh báo', async () => {
    fetchMock.mockResolvedValue(reply(200, { ...equipment, status: 'SU_CO' }));
    await open(`/qr/${UUID}`);
    await screen.findByText('Tình trạng: Có sự cố');
    expect(screen.getByText(/Máy này đang có sự cố/)).toBeTruthy();
    expect(screen.getByText('Thông báo gửi cho người dùng chung máy này')).toBeTruthy();
  });

  test('mở app thẳng từ đường dẫn: bấm Quét mã khác về được màn hình quét', async () => {
    fetchMock.mockResolvedValue(reply(200, equipment));
    await open(`/qr/${UUID}`);
    await fireEvent.press(await screen.findByText('Quét mã khác'));
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(screen.getByText(/Đưa mã QR dán trên thiết bị/)).toBeTruthy();
  });

  test('đường dẫn lạ: hiện hướng dẫn quét lại', async () => {
    await open('/khong-co');
    expect(screen.getByText('Không mở được đường dẫn')).toBeTruthy();
  });

  test('mã đã bị thay (404) và đường dẫn sai dạng', async () => {
    fetchMock.mockResolvedValue(reply(404, { error: { message: 'x' } }));
    const view = await open(`/qr/${UUID}`);
    await screen.findByText(INVALID);
    await view.unmount();
    fetchMock.mockClear();
    await open('/qr/abc');
    await screen.findByText(INVALID);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('mất mạng: báo lỗi, bấm Thử lại thì tải được', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed')).mockResolvedValue(reply(200, equipment));
    await open(`/qr/${UUID}`);
    await screen.findByText('Chưa lấy được dữ liệu. Vui lòng kiểm tra kết nối mạng rồi thử lại.');
    await fireEvent.press(screen.getByText('Thử lại'));
    await screen.findByText('Máy in HP LaserJet M404');
  });
});
