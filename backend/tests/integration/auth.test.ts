import request from 'supertest';
import { ADMIN_PASSWORD } from '../helpers/testDatabase';
import { bearer, signToken, startHarness, type Harness } from '../helpers/harness';

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(() => h.db.close());

const login = (body: object, ip: string) => request(h.app).post('/api/auth/login').set('X-Forwarded-For', ip).send(body);

const ADMIN_ROUTES = [
  ['get', '/api/admin/departments'], ['get', '/api/admin/equipment'], ['post', '/api/admin/equipment'],
  ['get', '/api/admin/equipment/1'], ['patch', '/api/admin/equipment/1'],
  ['get', '/api/admin/equipment/1/changes'], ['patch', '/api/admin/equipment/1/rotate-qr'],
  ['get', '/api/admin/equipment/labels.pdf?ids=1&layout=SMALL'], ['get', '/api/admin/equipment/1/logs'],
  ['get', '/api/admin/incidents'], ['get', '/api/admin/incidents/1'], ['get', '/api/admin/incidents/1/attachments/1'],
  ['patch', '/api/admin/incidents/4/accept'], ['patch', '/api/admin/incidents/3/result'], ['patch', '/api/admin/incidents/3/status'],
] as const;

describe('Đăng nhập cán bộ quản lý', () => {
  test('đúng tài khoản thì có token dùng được, không lộ mật khẩu băm', async () => {
    const res = await login({ username: 'vpc.quanly', password: ADMIN_PASSWORD }, '10.1.0.1');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['token', 'user']);
    expect(res.body.user).toEqual({ fullName: 'Nguyễn Minh Quân' });
    const list = await request(h.app).get('/api/admin/equipment').set(...bearer(res.body.token));
    expect(list.status).toBe(200);
  });

  test('sai mật khẩu và tài khoản lạ trả cùng một lỗi 401', async () => {
    const wrong = await login({ username: 'vpc.quanly', password: 'sai' }, '10.1.0.2');
    const unknown = await login({ username: 'khong.co', password: 'sai' }, '10.1.0.2');
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });

  test('thiếu dữ liệu trả 400 kèm trường thiếu; JSON hỏng trả 400', async () => {
    const res = await login({}, '10.1.0.3');
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(['username', 'password']);
    const broken = await request(h.app).post('/api/auth/login').set('Content-Type', 'application/json').send('{');
    expect(broken.status).toBe(400);
  });

  test('sai quá số lần thì IP đó nhận 429, IP khác vẫn đăng nhập được', async () => {
    for (let i = 0; i < 3; i += 1) {
      expect((await login({ username: 'vpc.quanly', password: 'sai' }, '10.1.0.4')).status).toBe(401);
    }
    const blocked = await login({ username: 'vpc.quanly', password: ADMIN_PASSWORD }, '10.1.0.4');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.message).toContain('thử lại');
    expect((await login({ username: 'vpc.quanly', password: ADMIN_PASSWORD }, '10.1.0.5')).status).toBe(200);
  });

  test('đăng nhập đúng nhiều lần không bị chặn', async () => {
    for (let i = 0; i < 6; i += 1) {
      expect((await login({ username: 'vpc.quanly', password: ADMIN_PASSWORD }, '10.1.0.6')).status).toBe(200);
    }
  });
});

describe('Phân quyền /api/admin', () => {
  test.each(ADMIN_ROUTES)('%s %s: thiếu token 401, token app 403, nhân viên 403', async (method, path) => {
    const cbql = await h.userId('CB-0001');
    const employee = await h.userId('NV-0101');
    expect((await request(h.app)[method](path)).status).toBe(401);
    // Kể cả cán bộ quản lý, phiên của app cũng không vào được phần quản trị.
    expect((await request(h.app)[method](path).set(...bearer(signToken(cbql, 'app')))).status).toBe(403);
    expect((await request(h.app)[method](path).set(...bearer(signToken(employee, 'admin')))).status).toBe(403);
  });

  test('token hết hạn, sai khóa ký, sai đối tượng đều trả 401', async () => {
    const id = await h.userId('CB-0001');
    for (const token of [signToken(id, 'admin', -10), signToken(id, 'admin', 60, 'k'.repeat(40)), signToken(id, 'khac'), 'abc']) {
      const res = await request(h.app).get('/api/admin/equipment').set(...bearer(token));
      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.');
    }
  });

  test('người vừa bị khóa: token cũ trả 401 và không đăng nhập lại được', async () => {
    const id = await h.userId('CB-0002');
    const token = signToken(id, 'admin');
    expect((await request(h.app).get('/api/admin/departments').set(...bearer(token))).status).toBe(200);
    await h.db.query('UPDATE users SET is_active = FALSE WHERE id = $1', [id]);
    expect((await request(h.app).get('/api/admin/departments').set(...bearer(token))).status).toBe(401);
    expect((await login({ username: 'vpc.thietbi', password: ADMIN_PASSWORD }, '10.1.0.7')).status).toBe(401);
  });
});

describe('Phân quyền /api/app', () => {
  test.each([
    ['post', '/api/app/incidents'], ['get', '/api/app/notifications'], ['patch', '/api/app/notifications/1/read'],
    ['post', '/api/app/devices'], ['delete', '/api/app/devices'],
  ] as const)('%s %s: thiếu token 401, token web 403', async (method, path) => {
    expect((await request(h.app)[method](path)).status).toBe(401);
    expect((await request(h.app)[method](path).set(...bearer(h.adminToken))).status).toBe(403);
  });
});
