import request from 'supertest';
import { createApp } from '../../src/app';
import { CONFIG, startHarness, type Harness } from '../helpers/harness';

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(() => h.db.close());

describe('Trang /qr/{uuid}', () => {
  test('có nút mở app, không lộ thông tin thiết bị, mã có thật hay không đều trả giống nhau', async () => {
    const { rows } = await h.db.query<{ uuid: string }>(`SELECT qr_code_uuid AS uuid FROM equipment WHERE code = 'TT-2022-015'`);
    const real = rows[0]!.uuid;
    const fake = '3f2a9c1e-1111-4222-8333-444455556666';
    const [known, unknown] = await Promise.all([request(h.app).get(`/qr/${real}`), request(h.app).get(`/qr/${fake}`)]);
    expect(known.status).toBe(200);
    expect(known.type).toBe('text/html');
    expect(known.text).toContain(`href="qltb://qr/${real}"`);
    expect(known.text).toContain('liên hệ Văn phòng Cục');
    for (const secret of ['HP LaserJet', 'TT-2022-015', 'Hành lang', 'Có sự cố']) expect(known.text).not.toContain(secret);
    expect(unknown.text.replace(fake, real)).toBe(known.text);
  });

  test('mã sai dạng trả 404 và không chép nội dung lạ vào trang', async () => {
    const res = await request(h.app).get(`/qr/${encodeURIComponent('<script>alert(1)</script>')}`);
    expect(res.status).toBe(404);
    expect(res.text).toContain('Mã QR không hợp lệ hoặc đã hết hiệu lực.');
    expect(res.text).not.toContain('alert(1)');
  });

  test('hiện nút tải khi đã cấu hình đường dẫn', async () => {
    const app = createApp(h.db, { ...CONFIG, appDownloadLinks: { android: 'https://tai.vn/app?a=1&b="x"', ios: null } });
    const res = await request(app).get('/qr/3f2a9c1e-1111-4222-8333-444455556666');
    expect(res.text).toContain('href="https://tai.vn/app?a=1&#38;b=&#34;x&#34;"');
    expect(res.text).toContain('Tải app cho Android');
    expect(res.text).not.toContain('Tải app cho iPhone');
  });
});

describe('Tệp xác minh để camera mở thẳng app', () => {
  const ANDROID = '/.well-known/assetlinks.json';
  const APPLE = '/.well-known/apple-app-site-association';

  test('đã cấu hình: đúng mã ứng dụng, khóa ký và chỉ nhận đường dẫn /qr/', async () => {
    const certificate = Array(32).fill('AB').join(':');
    const app = createApp(h.db, { ...CONFIG, appLinks: { appId: 'vn.qltb.mobile', androidCertificates: [certificate], appleTeamId: 'ABCDE12345' } });
    const [android, apple] = await Promise.all([request(app).get(ANDROID), request(app).get(APPLE)]);
    expect([android.type, apple.type]).toEqual(['application/json', 'application/json']);
    expect(android.body).toEqual([{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: 'vn.qltb.mobile', sha256_cert_fingerprints: [certificate] },
    }]);
    expect(apple.body).toEqual({ applinks: { details: [{ appIDs: ['ABCDE12345.vn.qltb.mobile'], components: [{ '/': '/qr/*' }] }] } });
  });

  test('chưa cấu hình: 404', async () => {
    expect((await request(h.app).get(ANDROID)).status).toBe(404);
    expect((await request(h.app).get(APPLE)).status).toBe(404);
  });
});
