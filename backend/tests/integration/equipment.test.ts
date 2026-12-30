import request from 'supertest';
import { bearer, startHarness, type Harness } from '../helpers/harness';

let h: Harness;
let base: Record<string, unknown>;
let serial = 0;

beforeAll(async () => {
  h = await startHarness();
  base = {
    name: 'Máy in thử', type: 'Máy in', countryOfOrigin: 'Việt Nam', receivedAt: '2025-06-01',
    location: 'Phòng 101', scope: 'RIENG_DON_VI', departmentId: await h.departmentId('Phòng Pháp chế'),
    initialStatus: 'HOAT_DONG',
  };
});
afterAll(() => h.db.close());

const api = (method: 'get' | 'post' | 'patch', path: string, body?: object) => {
  const call = request(h.app)[method](`/api/admin${path}`).set(...bearer(h.adminToken));
  return body ? call.send(body) : call;
};
const lookup = (uuid: string) => request(h.app).get(`/api/public/equipment/${uuid}`);
const create = async () => (await api('post', '/equipment', { ...base, code: `KT-${(serial += 1)}` })).body;
const logs = async (id: number) =>
  (await h.db.query<{ action: string; reason: string | null; diff_json: any; actor_id: number }>(
    `SELECT * FROM audit_logs WHERE entity_type = 'EQUIPMENT' AND entity_id = $1 ORDER BY id`, [id])).rows;

describe('Lập hồ sơ', () => {
  test('lưu hồ sơ, cấp mã QR và ghi đúng 1 dòng nhật ký', async () => {
    const res = await api('post', '/equipment', { ...base, code: 'KT-MOI', manufacturer: 'HP' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      code: 'KT-MOI', status: 'HOAT_DONG', manufacturer: 'HP', model: null, receivedAt: '2025-06-01',
      departmentName: 'Phòng Pháp chế', createdBy: { fullName: 'Nguyễn Minh Quân' },
    });
    expect(res.body.qrUrl).toBe(`https://qltb.example.vn/qr/${res.body.qrCodeUuid}`);
    expect((await logs(res.body.id)).map((row) => row.action)).toEqual(['CREATE_EQUIPMENT']);
    expect((await api('get', `/equipment/${res.body.id}`)).body).toEqual(res.body);
  });

  test('máy nhận về đã hỏng thì tình trạng hiện tại là Có sự cố', async () => {
    const res = await api('post', '/equipment', { ...base, code: 'KT-HONG', initialStatus: 'SU_CO' });
    expect(res.body.status).toBe('SU_CO');
  });

  test('thiếu trường trả 400, đơn vị không có thật trả 400, không lưu gì', async () => {
    const before = await h.db.query('SELECT 1 FROM equipment');
    const missing = await api('post', '/equipment', { code: 'KT-THIEU' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.fields).toHaveProperty('name');
    const badDepartment = await api('post', '/equipment', { ...base, code: 'KT-THIEU', departmentId: 9999 });
    expect(badDepartment.status).toBe(400);
    expect(badDepartment.body.error.fields).toHaveProperty('departmentId');
    expect((await h.db.query('SELECT 1 FROM equipment')).rowCount).toBe(before.rowCount);
  });

  test('trùng mã số trả 409; gửi cùng lúc chỉ một hồ sơ được lưu', async () => {
    const duplicate = await api('post', '/equipment', { ...base, code: 'TT-2022-015' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.fields).toHaveProperty('code');
    const results = await Promise.all([1, 2, 3, 4].map(() => api('post', '/equipment', { ...base, code: 'KT-DONG-THOI' })));
    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409, 409]);
  });
});

describe('Danh mục', () => {
  test('lọc theo đơn vị, tìm theo tên, mã số, vị trí', async () => {
    const department = await h.departmentId('Phòng Đăng ký thuốc');
    const byDepartment = await api('get', `/equipment?department=${department}`);
    expect(byDepartment.body.total).toBe(3);
    const codes = async (q: string) =>
      (await api('get', `/equipment?q=${encodeURIComponent(q)}`)).body.items.map((item: { code: string }) => item.code);
    expect(await codes('laserjet')).toEqual(['TT-2022-015']);
    expect(await codes('ĐIỀU HÒA')).toEqual(['TT-2023-003']);
    expect(await codes('tt-2024-009')).toEqual(['TT-2024-009']);
    expect(await codes('hành lang')).toEqual(['TT-2022-015']);
    // Ký tự đại diện của SQL được coi là chữ thường.
    expect(await codes('%')).toEqual([]);
    expect(await codes("' OR 1=1 --")).toEqual([]);
  });

  test('mỗi trang 20 dòng, mới nhất ở trên', async () => {
    for (let i = 0; i < 21; i += 1) await create();
    const first = (await api('get', '/equipment')).body;
    const second = (await api('get', '/equipment?page=2')).body;
    expect(first.items).toHaveLength(20);
    expect(first).toMatchObject({ page: 1, pageSize: 20 });
    expect(first.items[0].code).toBe(`KT-${serial}`);
    expect(second.items).toHaveLength(Math.min(20, first.total - 20));
    const ids = [...first.items, ...second.items].map((item: { id: number }) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect((await api('get', '/equipment?page=0')).status).toBe(400);
  });

  test('mã hồ sơ không có hoặc sai dạng trả 404', async () => {
    for (const id of ['999999', 'abc', '0', '-1', '99999999999999999999']) {
      expect((await api('get', `/equipment/${id}`)).status).toBe(404);
    }
  });
});

describe('Sửa hồ sơ', () => {
  test('TC-I5-04: sửa có lý do ghi 1 dòng nhật ký trước và sau; sửa, xóa audit_logs bị từ chối', async () => {
    const item = await create();
    const department = await h.departmentId('Văn phòng Cục');
    const res = await api('patch', `/equipment/${item.id}`, { location: 'Phòng 202', name: item.name, departmentId: department, reason: 'Chuyển phòng' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ location: 'Phòng 202', departmentName: 'Văn phòng Cục', qrCodeUuid: item.qrCodeUuid });

    const updates = (await logs(item.id)).filter((row) => row.action === 'UPDATE_EQUIPMENT');
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      reason: 'Chuyển phòng', actor_id: await h.userId('CB-0001'),
      diff_json: {
        before: { location: 'Phòng 101', departmentName: 'Phòng Pháp chế' },
        after: { location: 'Phòng 202', departmentName: 'Văn phòng Cục' },
      },
    });
    expect(updates[0]!.diff_json.after).not.toHaveProperty('name');

    const changes = (await api('get', `/equipment/${item.id}/changes`)).body;
    expect(changes).toMatchObject({ total: 1, items: [{ reason: 'Chuyển phòng', actorName: 'Nguyễn Minh Quân', before: { location: 'Phòng 101' } }] });

    await expect(h.db.query(`UPDATE audit_logs SET reason = 'x' WHERE entity_id = $1`, [item.id])).rejects.toThrow('audit_logs');
    await expect(h.db.query('DELETE FROM audit_logs')).rejects.toThrow('audit_logs');
  });

  test('thiếu lý do, không đổi gì, hoặc sửa trường bị cấm đều trả 400 và giữ nguyên hồ sơ', async () => {
    const item = await create();
    const bodies = [
      { location: 'Nơi khác' }, { location: 'Nơi khác', reason: '  ' }, { location: item.location, reason: 'Không đổi' },
      { reason: 'x', code: 'DOI-MA' }, { reason: 'x', status: 'SU_CO' }, { reason: 'x', initialStatus: 'SU_CO' }, { reason: 'x', qrCodeUuid: 'x' },
    ];
    for (const body of bodies) expect((await api('patch', `/equipment/${item.id}`, body)).status).toBe(400);
    expect((await api('get', `/equipment/${item.id}`)).body).toEqual(item);
    expect(await logs(item.id)).toHaveLength(1);
    expect((await api('patch', '/equipment/999999', { location: 'x', reason: 'x' })).status).toBe(404);
  });
});

describe('Mã QR và tra cứu công khai', () => {
  test('phản hồi công khai có đúng 4 trường, không cần đăng nhập', async () => {
    const item = await create();
    const res = await lookup(item.qrCodeUuid);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: 'Máy in thử', departmentName: 'Phòng Pháp chế', location: 'Phòng 101', status: 'HOAT_DONG' });
  });

  test('thay mã: mã cũ 404 ngay, mã mới dùng được, 1 dòng nhật ký', async () => {
    const item = await create();
    const rotated = await api('patch', `/equipment/${item.id}/rotate-qr`);
    expect(rotated.status).toBe(200);
    expect(rotated.body.qrCodeUuid).not.toBe(item.qrCodeUuid);
    const old = await lookup(item.qrCodeUuid);
    expect(old.status).toBe(404);
    expect(old.body.error.message).toBe('Mã QR không hợp lệ hoặc đã hết hiệu lực. Vui lòng liên hệ cán bộ quản lý thiết bị.');
    expect((await lookup(rotated.body.qrCodeUuid)).status).toBe(200);
    expect((await logs(item.id)).filter((row) => row.action === 'ROTATE_QR')).toMatchObject([
      { diff_json: { before: { qrCodeUuid: item.qrCodeUuid }, after: { qrCodeUuid: rotated.body.qrCodeUuid } } }]);
  });

  test('thay mã cùng lúc nhiều lần: nhật ký nối tiếp nhau, chỉ mã cuối còn hiệu lực', async () => {
    const item = await create();
    await Promise.all([1, 2, 3, 4, 5].map(() => api('patch', `/equipment/${item.id}/rotate-qr`)));
    const rotations = (await logs(item.id)).filter((row) => row.action === 'ROTATE_QR').map((row) => row.diff_json);
    expect(rotations).toHaveLength(5);
    let current = item.qrCodeUuid;
    for (const { before, after } of rotations) {
      expect(before.qrCodeUuid).toBe(current);
      expect((await lookup(current)).status).toBe(404);
      current = after.qrCodeUuid;
    }
    expect((await lookup(current)).status).toBe(200);
  });

  test('mã sai định dạng hoặc không tồn tại trả 404', async () => {
    for (const uuid of ['abc', '3f2a9c1e-1111-4222-8333-444455556666', "'%20OR%201=1"]) {
      expect((await lookup(uuid)).status).toBe(404);
    }
  });

  test('NFR-01: 1.000 thiết bị qua API, không mã QR nào trùng', async () => {
    const codes = new Set<string>();
    for (let batch = 0; batch < 50; batch += 1) {
      const created = await Promise.all(Array.from({ length: 20 }, (_, i) =>
        api('post', '/equipment', { ...base, code: `NFR-${batch}-${i}` })));
      for (const res of created) {
        expect(res.status).toBe(201);
        codes.add(res.body.qrCodeUuid);
      }
    }
    expect(codes.size).toBe(1000);
  }, 60000);
});

describe('Lỗi giữa giao dịch', () => {
  test('ghi nhật ký lỗi thì hồ sơ và mã QR giữ nguyên, trả 500 không lộ chi tiết', async () => {
    const item = await create();
    const silence = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await h.db.query('ALTER TABLE audit_logs RENAME TO audit_logs_off');
    try {
      const failed = await Promise.all([
        api('patch', `/equipment/${item.id}/rotate-qr`),
        api('patch', `/equipment/${item.id}`, { location: 'Khác', reason: 'x' }),
        api('post', '/equipment', { ...base, code: 'KT-DO-DANG' }),
      ]);
      for (const res of failed) {
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Hệ thống gặp lỗi. Vui lòng thử lại sau.' } });
      }
    } finally {
      await h.db.query('ALTER TABLE audit_logs_off RENAME TO audit_logs');
      silence.mockRestore();
    }
    expect((await api('get', `/equipment/${item.id}`)).body).toEqual(item);
    expect((await api('get', '/equipment?q=KT-DO-DANG')).body.total).toBe(0);
  });
});
