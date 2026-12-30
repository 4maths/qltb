import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

const UUID = '3f2a9c1e-1111-4222-8333-444455556666';
const SESSION = JSON.stringify({ token: 'token-cu', fullName: 'Trần Thu Trang' });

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

let mockUuidCount = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `yeu-cau-${mockUuidCount += 1}` }));

const mockCopy = jest.fn(async (_text: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockCopy(text) }));

const mockSizes: Record<string, number> = {};
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(mockUri: string) { this.uri = mockUri; }
    get size() { return mockSizes[this.uri] ?? 0; }
  },
}));

const mockResize = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: mockResize,
      renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///nen.jpg' }) }),
    }),
  },
}));

const mockPicker = { camera: jest.fn(), library: jest.fn(), granted: true };
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: async () => ({ granted: mockPicker.granted }),
  launchCameraAsync: () => mockPicker.camera(),
  launchImageLibraryAsync: () => mockPicker.library(),
}));

const mockDate = { pick: undefined as undefined | ((event: unknown, date: Date) => void) };
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: (props: { onValueChange: (event: unknown, date: Date) => void }) => {
    mockDate.pick = props.onValueChange;
    return null;
  },
}));

// FormData của Node không nhận File của Expo như trên điện thoại nên thay bằng bản ghi lại các trường.
class FakeFormData {
  readonly parts: [string, unknown][] = [];
  append(name: string, value: unknown) { this.parts.push([name, value]); }
}
globalThis.FormData = FakeFormData as unknown as typeof FormData;

const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const equipment = { name: 'Máy in HP LaserJet M404', departmentName: 'Văn phòng Cục', location: 'Hành lang tầng 2', status: 'HOAT_DONG' };

interface Sent { url: string; headers: Record<string, string>; form: Record<string, unknown> }
const sent: Sent[] = [];
let answerReport: () => Promise<unknown>;
let answerLogin: () => Promise<unknown>;

beforeEach(() => {
  mockStore.clear();
  mockStore.set('session', SESSION);
  sent.length = 0;
  mockPicker.granted = true;
  mockCopy.mockClear();
  mockResize.mockClear();
  answerReport = async () => reply(201, { code: 'SC-2026-0042' });
  answerLogin = async () => reply(200, { token: 'token-moi', user: { fullName: 'Lê Văn Bình' } });
  globalThis.fetch = (async (url: string, init: { headers: Record<string, string>; body?: unknown }) => {
    if (url.includes('/public/equipment/')) return reply(200, equipment);
    if (url.endsWith('/auth/phone-login')) {
      sent.push({ url, headers: init.headers, form: JSON.parse(init.body as string) });
      return answerLogin();
    }
    sent.push({ url, headers: init.headers, form: Object.fromEntries((init.body as FakeFormData).parts) });
    return answerReport();
  }) as unknown as typeof fetch;
});

const open = (initialUrl: string) => renderRouter('./src/app', { initialUrl });

async function openForm() {
  await open(`/report/${UUID}`);
  await screen.findByText('Gửi báo hỏng');
}

async function fill(description = 'Máy kẹt giấy') {
  await fireEvent.press(screen.getByText('Cơ khí'));
  await fireEvent.changeText(screen.getByLabelText('Mô tả sự cố'), description);
}

describe('Đăng nhập', () => {
  test('chưa đăng nhập: bấm báo hỏng thì đăng nhập, xong mở đúng phiếu của máy đó', async () => {
    mockStore.clear();
    await open(`/qr/${UUID}`);
    await fireEvent.press(await screen.findByText('Báo hỏng thiết bị này'));
    const input = await screen.findByLabelText('Số điện thoại');
    expect(input.props.keyboardType).toBe('number-pad');
    await fireEvent.changeText(input, '0900 000 201');
    await fireEvent(input, 'submitEditing');
    await screen.findByText('Người báo: Lê Văn Bình');
    expect(screen).toHavePathname(`/report/${UUID}`);
    expect(sent[0]!.form).toEqual({ phone: '0900000201' });
    expect(JSON.parse(mockStore.get('session')!)).toEqual({ token: 'token-moi', fullName: 'Lê Văn Bình' });
  });

  test('sai định dạng thì không gọi máy chủ; số lạ hiện thông báo của cơ quan', async () => {
    mockStore.clear();
    await open('/login');
    const input = await screen.findByLabelText('Số điện thoại');
    await fireEvent.changeText(input, '12345');
    await fireEvent(input, 'submitEditing');
    expect(screen.getByText(/phải gồm 10 chữ số/)).toBeTruthy();
    expect(sent).toHaveLength(0);

    const message = 'Số điện thoại chưa có trong danh sách của cơ quan. Vui lòng kiểm tra lại hoặc liên hệ Văn phòng Cục.';
    answerLogin = async () => reply(401, { error: { code: 'PHONE_UNKNOWN', message } });
    await fireEvent.changeText(input, '0999999999');
    await fireEvent(input, 'submitEditing');
    await screen.findByText(message);
    expect(mockStore.has('session')).toBe(false);
  });

  test('tài khoản: hiện họ tên, đăng xuất xóa phiên trong máy', async () => {
    await open('/account');
    await screen.findByText('Trần Thu Trang');
    await fireEvent.press(screen.getByText('Đăng xuất'));
    await screen.findByText('Bạn chưa đăng nhập');
    expect(mockStore.has('session')).toBe(false);
  });
});

describe('Phiếu báo hỏng', () => {
  test('điền sẵn máy và người báo; gửi đủ trường, không gửi người báo; hiện mã phiếu và sao chép được', async () => {
    await openForm();
    expect(screen.getByText('Máy in HP LaserJet M404')).toBeTruthy();
    expect(screen.getByText('Người báo: Trần Thu Trang')).toBeTruthy();
    await fill();
    await fireEvent.press(screen.getByText('Gửi báo hỏng'));
    await screen.findByText('SC-2026-0042');

    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe('http://api.test/api/app/incidents');
    expect(sent[0]!.headers).toEqual({ Authorization: 'Bearer token-cu' });
    expect(Object.keys(sent[0]!.form).sort()).toEqual(['description', 'detectedAt', 'issueType', 'qrUuid', 'requestId']);
    expect(sent[0]!.form).toMatchObject({ qrUuid: UUID, issueType: 'CO_KHI', description: 'Máy kẹt giấy' });

    await fireEvent.press(screen.getByText('Sao chép mã phiếu'));
    await screen.findByText('Đã sao chép');
    expect(mockCopy).toHaveBeenCalledWith('SC-2026-0042');
  });

  test('thiếu loại sự cố và mô tả: báo từng ô, không gửi', async () => {
    await openForm();
    await fireEvent.press(screen.getByText('Gửi báo hỏng'));
    expect(screen.getByText('Vui lòng chọn loại sự cố.')).toBeTruthy();
    expect(screen.getByText('Vui lòng nhập mô tả sự cố.')).toBeTruthy();
    expect(sent).toHaveLength(0);
    // Điền xong ô nào thì dòng báo lỗi của ô đó biến mất.
    await fill();
    expect(screen.queryByText('Vui lòng chọn loại sự cố.')).toBeNull();
    expect(screen.queryByText('Vui lòng nhập mô tả sự cố.')).toBeNull();
  });

  test('mất mạng: giữ nội dung, gửi lại dùng đúng requestId cũ', async () => {
    answerReport = async () => { throw new TypeError('Network request failed'); };
    await openForm();
    await fill('Đèn đỏ nhấp nháy');
    await fireEvent.press(screen.getByText('Gửi báo hỏng'));
    await screen.findByText(/Nội dung vẫn được giữ nguyên/);
    expect(screen.getByLabelText('Mô tả sự cố').props.value).toBe('Đèn đỏ nhấp nháy');

    answerReport = async () => reply(200, { code: 'SC-2026-0043' });
    await fireEvent.press(screen.getByText('Gửi lại'));
    await screen.findByText('SC-2026-0043');
    expect(sent).toHaveLength(2);
    expect(sent[1]!.form).toEqual(sent[0]!.form);
    expect(sent[0]!.form.requestId).toMatch(/^yeu-cau-/);
  });

  test('đang gửi thì khóa nút, bấm nhiều lần chỉ gửi một phiếu', async () => {
    let finish!: (value: unknown) => void;
    answerReport = () => new Promise((resolve) => { finish = resolve; });
    await openForm();
    await fill();
    const button = screen.getByText('Gửi báo hỏng');
    await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
    await fireEvent.press(await screen.findByText('Đang gửi…'));
    expect(sent).toHaveLength(1);
    await act(async () => finish(reply(201, { code: 'SC-2026-0044' })));
    await screen.findByText('SC-2026-0044');
  });

  test('gửi quá nhiều: hiện thông báo kèm giờ được gửi lại', async () => {
    answerReport = async () => reply(429, { error: {
      code: 'TOO_MANY_REPORTS', message: 'Bạn đã gửi nhiều báo hỏng cho thiết bị này. Vui lòng thử lại sau ít phút.',
      fields: { retryAt: '2026-05-04T08:09:30.000Z' },
    } });
    await openForm();
    await fill();
    await fireEvent.press(screen.getByText('Gửi báo hỏng'));
    await screen.findByText(/Vui lòng thử lại sau ít phút\. Bạn có thể gửi lại từ 15:10\./);
  });

  test('hết phiên khi gửi: đăng nhập lại rồi quay về phiếu còn nguyên nội dung và requestId', async () => {
    answerReport = async () => reply(401, { error: { code: 'UNAUTHORIZED', message: 'x' } });
    await openForm();
    await fill('Không lên nguồn');
    await fireEvent.press(screen.getByText('Gửi báo hỏng'));
    await screen.findByText('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.');
    await fireEvent.press(screen.getByText('Đăng nhập lại'));
    const input = await screen.findByLabelText('Số điện thoại');
    await fireEvent.changeText(input, '0900000201');
    await fireEvent(input, 'submitEditing');
    await waitFor(() => expect(screen).toHavePathname(`/report/${UUID}`));
    answerReport = async () => reply(201, { code: 'SC-2026-0045' });
    await fireEvent.press(await screen.findByText('Gửi lại'));
    await screen.findByText('SC-2026-0045');
    const [first, , second] = sent;
    expect(second!.form).toEqual(first!.form);
    expect(second!.headers.Authorization).toBe('Bearer token-moi');
  });

  test('chọn thời điểm trong tương lai thì không gửi; chọn lại quá khứ thì gửi đúng giờ đó', async () => {
    await openForm();
    await fill();
    await fireEvent.press(screen.getByText('Đổi giờ'));
    await act(async () => mockDate.pick!({}, new Date(Date.now() + 3_600_000)));
    await fireEvent.press(screen.getByText('Gửi báo hỏng'));
    expect(screen.getByText('Thời điểm phát hiện không được sau hiện tại.')).toBeTruthy();
    expect(sent).toHaveLength(0);

    await act(async () => mockDate.pick!({}, new Date('2026-05-04T01:30:00Z')));
    expect(screen.getByText('08:30 ngày 04/05/2026')).toBeTruthy();
    await fireEvent.press(screen.getByText('Gửi báo hỏng'));
    await screen.findByText('SC-2026-0042');
    expect(sent[0]!.form.detectedAt).toBe('2026-05-04T01:30:00.000Z');
  });
});

describe('Ảnh kèm phiếu', () => {
  const MB = 1024 * 1024;
  const asset = (uri: string, mimeType: string) => async () => ({ canceled: false, assets: [{ uri, mimeType, width: 4000, height: 3000 }] });
  const sendAndGetImage = async () => {
    await fill();
    await fireEvent.press(screen.getByText('Gửi báo hỏng'));
    await screen.findByText('SC-2026-0042');
    return (sent[0]!.form.image as { uri: string } | undefined)?.uri;
  };

  test('ảnh JPG 2 MB gửi nguyên bản', async () => {
    mockSizes['file:///goc.jpg'] = 2 * MB;
    mockPicker.camera.mockImplementation(asset('file:///goc.jpg', 'image/jpeg'));
    await openForm();
    await fireEvent.press(screen.getByText('Chụp ảnh'));
    await screen.findByLabelText('Ảnh sẽ gửi kèm');
    expect(mockResize).not.toHaveBeenCalled();
    expect(await sendAndGetImage()).toBe('file:///goc.jpg');
  });

  test.each([['quá lớn', 'image/jpeg', 9 * MB], ['HEIC', 'image/heic', 1 * MB]])('ảnh %s được thu nhỏ và đổi sang JPG', async (_name, type, size) => {
    mockSizes['file:///lon'] = size;
    mockSizes['file:///nen.jpg'] = 1 * MB;
    mockPicker.library.mockImplementation(asset('file:///lon', type));
    await openForm();
    await fireEvent.press(screen.getByText('Chọn ảnh có sẵn'));
    await screen.findByLabelText('Ảnh sẽ gửi kèm');
    expect(mockResize).toHaveBeenCalledWith({ width: 2000 });
    expect(await sendAndGetImage()).toBe('file:///nen.jpg');
  });

  test('nén rồi vẫn quá 5 MB thì báo lỗi; bỏ ảnh thì phiếu gửi không kèm ảnh', async () => {
    mockSizes['file:///lon'] = 9 * MB;
    mockSizes['file:///nen.jpg'] = 6 * MB;
    mockPicker.library.mockImplementation(asset('file:///lon', 'image/jpeg'));
    await openForm();
    await fireEvent.press(screen.getByText('Chọn ảnh có sẵn'));
    await screen.findByText('Ảnh phải là JPG, PNG hoặc WEBP và không quá 5 MB. Vui lòng chọn ảnh khác.');

    mockSizes['file:///goc.jpg'] = 1 * MB;
    mockPicker.library.mockImplementation(asset('file:///goc.jpg', 'image/jpeg'));
    await fireEvent.press(screen.getByText('Chọn ảnh có sẵn'));
    await fireEvent.press(await screen.findByText('Bỏ ảnh'));
    expect(await sendAndGetImage()).toBeUndefined();
  });

  test('không cho dùng camera: hướng dẫn, vẫn gửi được phiếu', async () => {
    mockPicker.granted = false;
    await openForm();
    await fireEvent.press(screen.getByText('Chụp ảnh'));
    await screen.findByText(/App chưa được phép dùng camera/);
    expect(await sendAndGetImage()).toBeUndefined();
  });
});
