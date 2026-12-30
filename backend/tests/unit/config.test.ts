import { loadAppConfig, loadWorkerConfig, loadDbConfig } from '../../src/config';

const env = { JWT_SECRET: 'x'.repeat(32), QR_DOMAIN: 'qltb.example.vn' };

describe('Cấu hình', () => {
  test('đọc được cấu hình hợp lệ và giá trị mặc định', () => {
    expect(loadAppConfig(env)).toMatchObject({ port: 3000, adminSessionHours: 8, loginMaxFailures: 10, qrDomain: 'qltb.example.vn' });
  });

  test('nhận tên miền ngắn khi chỉ quét bằng app', () => {
    expect(loadAppConfig({ ...env, QR_DOMAIN: 'qltb' }).qrDomain).toBe('qltb');
  });

  test.each(['192.168.1.5', '10.0.0.1', '::1', 'https://qltb.vn', 'localhost', 'qltb.vn/qr', ''])(
    'từ chối QR_DOMAIN "%s"', (domain) => {
      expect(() => loadAppConfig({ ...env, QR_DOMAIN: domain })).toThrow('QR_DOMAIN');
    });

  test('đường dẫn tải app: để trống được, nhưng phải là https', () => {
    expect(loadAppConfig(env).appDownloadLinks).toEqual({ android: null, ios: null });
    expect(() => loadAppConfig({ ...env, ANDROID_APP_URL: 'javascript:alert(1)' })).toThrow('ANDROID_APP_URL');
  });

  test('nơi lưu ảnh: mặc định là ổ đĩa, từ chối giá trị lạ', () => {
    expect(loadAppConfig(env).fileStorage).toMatchObject({ kind: 'disk' });
    expect(() => loadAppConfig({ ...env, FILE_STORAGE: 's3' })).toThrow('FILE_STORAGE');
  });

  test('tiến trình gửi thông báo: mặc định kênh giả lập, từ chối giá trị lạ', () => {
    expect(loadWorkerConfig({})).toEqual({ gateway: { kind: 'mock' }, pollSeconds: 2 });
    expect(loadWorkerConfig({ NOTIFICATION_GATEWAY: 'fcm', FCM_SERVICE_ACCOUNT_FILE: '/khoa.json' }).gateway)
      .toEqual({ kind: 'fcm', serviceAccountFile: expect.stringMatching(/khoa\.json$/) });
    expect(() => loadWorkerConfig({ NOTIFICATION_GATEWAY: 'fcm' })).toThrow('FCM_SERVICE_ACCOUNT_FILE');
    expect(() => loadWorkerConfig({ NOTIFICATION_GATEWAY: 'sms' })).toThrow('NOTIFICATION_GATEWAY');
  });

  test('từ chối khóa JWT thiếu hoặc quá ngắn, mật khẩu cơ sở dữ liệu để trống', () => {
    expect(() => loadAppConfig({ ...env, JWT_SECRET: '' })).toThrow('JWT_SECRET');
    expect(() => loadAppConfig({ ...env, JWT_SECRET: 'ngan' })).toThrow('32 ký tự');
    expect(() => loadDbConfig({ DB_PASSWORD: '' })).toThrow('DB_PASSWORD');
  });
});
