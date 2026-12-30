import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { NotificationGateway, PushMessage, PushOutcome } from '../../src/notifications/notificationGateway';
import { createNotificationWorker } from '../../src/workerFactory';
import { bearer, signToken, startHarness, type Harness } from '../helpers/harness';
import { jpeg } from '../helpers/images';

class FakeGateway implements NotificationGateway {
  sent: PushMessage[] = [];
  calls = 0;
  answer: (message: PushMessage, call: number) => PushOutcome | 'throw' = () => 'sent';

  async send(messages: PushMessage[]): Promise<PushOutcome[]> {
    this.calls += 1;
    return messages.map((message) => {
      const outcome = this.answer(message, this.calls);
      if (outcome === 'throw') throw new Error('kênh đẩy hỏng');
      if (outcome === 'sent') this.sent.push(message);
      return outcome;
    });
  }
}

let h: Harness;
let secondAdmin: string;
let gateway: FakeGateway;
beforeAll(async () => {
  h = await startHarness();
  secondAdmin = signToken(await h.userId('CB-0002'), 'admin');
});
afterAll(() => h.db.close());
beforeEach(() => {
  gateway = new FakeGateway();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const RESULT = {
  cause: 'Trục cuốn giấy mòn', severity: 'NHO', handlingDirection: 'Tự khắc phục', content: 'Thay trục cuốn giấy',
  performedBy: 'Tổ kỹ thuật', result: 'In thử 20 trang, đạt',
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

const query = async <T extends object>(sql: string, ...params: unknown[]): Promise<T[]> =>
  (await h.db.query<T & Record<string, unknown>>(sql, params)).rows;
const count = async (from: string, ...params: unknown[]) =>
  (await query<{ n: number }>(`SELECT count(*) AS n FROM ${from}`, ...params))[0]!.n;

const patch = (path: string, body?: object, token = h.adminToken) =>
  request(h.app).patch(`/api/admin/incidents/${path}`).set(...bearer(token)).send(body);
const accept = (id: number, token?: string) => patch(`${id}/accept`, undefined, token);
const save = (id: number, body: object, token?: string) => patch(`${id}/result`, body, token);
const close = (id: number, token?: string) => patch(`${id}/status`, { to: 'DONG' }, token);
const reopen = (id: number, reason?: string) => patch(`${id}/status`, { to: 'DANG_SUA', reason });
const get = (path: string, token = h.adminToken) => request(h.app).get(path).set(...bearer(token));

let serial = 0;
interface Machine { id: number; qr: string }
async function newMachine(scope = 'DUNG_CHUNG', department = 'Văn phòng Cục'): Promise<Machine> {
  serial += 1;
  const res = await request(h.app).post('/api/admin/equipment').set(...bearer(h.adminToken)).send({
    code: `XL-${serial}`, name: `Máy thử ${serial}`, type: 'Máy in', countryOfOrigin: 'Việt Nam', receivedAt: '2025-01-01',
    location: 'Phòng 1', scope, initialStatus: 'HOAT_DONG', departmentId: await h.departmentId(department),
  });
  return { id: res.body.id, qr: res.body.qrCodeUuid };
}

async function report(machine: Machine, employee = 'NV-0201', image?: Buffer): Promise<number> {
  const req = request(h.app).post('/api/app/incidents').set(...bearer(signToken(await h.userId(employee), 'app'))).field({
    qrUuid: machine.qr, requestId: randomUUID(), issueType: 'CO_KHI', description: 'Kẹt giấy', detectedAt: new Date().toISOString(),
  });
  if (image) void req.attach('image', image, 'anh.jpg');
  const res = await req;
  expect(res.status).toBe(201);
  return (await query<{ id: number }>('SELECT id FROM incidents WHERE code = $1', res.body.code))[0]!.id;
}

/** Phiếu đã tiếp nhận và ghi đủ kết quả, chỉ còn đóng. */
async function readyToClose(machine: Machine, employee?: string): Promise<number> {
  const id = await report(machine, employee);
  expect((await accept(id)).status).toBe(200);
  expect((await save(id, { ...RESULT, performedAt: today() })).status).toBe(200);
  return id;
}

const machineStatus = async (id: number) => (await query<{ status: string }>('SELECT status FROM equipment WHERE id = $1', id))[0]!.status;
const eventsOf = (id: number) => query<{ id: string; status: string; retries: number }>(
  `SELECT id, status, retries FROM outbox_events WHERE (payload->>'equipmentId')::bigint = $1 ORDER BY created_at`, id);
const auditsOf = (id: number) => query<{ action: string; reason: string | null; diff_json: { before: Record<string, unknown> } }>(
  `SELECT action, reason, diff_json FROM audit_logs WHERE entity_type = 'INCIDENT' AND entity_id = $1 ORDER BY id`, id);
const recipientsOf = async (machine: Machine) => (await query<{ code: string }>(
  `SELECT u.employee_code AS code FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.equipment_id = $1 ORDER BY 1`,
  machine.id)).map((row) => row.code);

/** Chạy tới khi hết sự kiện tới hạn. */
async function runWorker(): Promise<void> {
  const worker = createNotificationWorker(h.db, gateway);
  while (await worker.processNext()) { /* tiếp tục */ }
}
/** Coi như đã hết thời gian chờ giữa hai lần gửi. */
const skipDelay = () => query(`UPDATE outbox_events SET next_attempt_at = now() WHERE status = 'PENDING'`);

describe('TC-I4-03 Tiếp nhận', () => {
  test('hai cán bộ tiếp nhận cùng lúc: một người được, người kia nhận 409 kèm tên người đã nhận', async () => {
    const id = await report(await newMachine());
    const results = await Promise.all([accept(id), accept(id, secondAdmin)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const winner = results.find((res) => res.status === 200)!;
    const loser = results.find((res) => res.status === 409)!;
    expect(winner.body).toMatchObject({ status: 'DANG_SUA' });
    expect(loser.body.error.message).toBe(`Phiếu đã được ${winner.body.handlerName} tiếp nhận.`);
    expect((await auditsOf(id)).map((row) => row.action)).toEqual(['ACCEPT_INCIDENT']);
  });
});

describe('TC-I4-04 Ghi kết quả và đóng phiếu', () => {
  test('thiếu kết quả 400, đủ thì đóng được, đóng lần nữa 409; lý lịch có đúng một dòng', async () => {
    const machine = await newMachine();
    const id = await report(machine);
    expect((await close(id)).status).toBe(409);
    expect((await save(id, { cause: 'x' })).status).toBe(409);
    await accept(id);

    const partial = await save(id, { cause: 'Mòn trục', severity: 'LON' }, secondAdmin);
    expect(partial.body).toMatchObject({ cause: 'Mòn trục', severity: 'LON', content: null });
    const missing = await close(id);
    expect(missing.status).toBe(400);
    expect(Object.keys(missing.body.error.fields)).toEqual(['handlingDirection', 'performedAt', 'content', 'performedBy', 'result']);
    expect(await count('equipment_logs WHERE related_incident_id = $1', id)).toBe(0);

    await save(id, { ...RESULT, performedAt: today() });
    // Cán bộ khác với người tiếp nhận vẫn đóng được.
    const closed = await close(id, secondAdmin);
    expect(closed.status).toBe(200);
    expect(closed.body).toMatchObject({ status: 'DONG', equipment: { status: 'HOAT_DONG' } });
    const again = await close(id);
    expect(again.status).toBe(409);
    expect(again.body.error.message).toContain('Phiếu vừa được người khác cập nhật.');
    expect(await query('SELECT content, performed_by, performed_at FROM equipment_logs WHERE related_incident_id = $1', id))
      .toEqual([{ content: RESULT.content, performed_by: RESULT.performedBy, performed_at: today() }]);
    expect((await auditsOf(id)).map((row) => row.action)).toEqual(['ACCEPT_INCIDENT', 'CLOSE_INCIDENT']);
  });

  test('hai người đóng cùng lúc: một lần thành công, một dòng lý lịch, một sự kiện', async () => {
    const machine = await newMachine();
    const id = await readyToClose(machine);
    expect((await Promise.all([close(id), close(id, secondAdmin)])).map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await count('equipment_logs WHERE related_incident_id = $1', id)).toBe(1);
    expect(await eventsOf(machine.id)).toHaveLength(1);
  });

  test('kết quả không hợp lệ: ngày trước ngày gửi, ngày tương lai, mức độ lạ, trường lạ, không có gì', async () => {
    const id = await report(await newMachine());
    await accept(id);
    const cases: [object, string][] = [
      [{ performedAt: '2020-01-01' }, 'performedAt'], [{ performedAt: '2999-01-01' }, 'performedAt'],
      [{ severity: 'VUA' }, 'severity'], [{ status: 'DONG', cause: 'x' }, 'status'], [{}, '_'],
    ];
    for (const [body, field] of cases) {
      const res = await save(id, body);
      expect(res.status).toBe(400);
      expect(Object.keys(res.body.error.fields)).toEqual([field]);
    }
    // Xóa nội dung đã ghi bằng cách gửi ô trống.
    await save(id, { cause: 'Nháp', performedAt: today() });
    expect((await save(id, { cause: '  ', performedAt: '' })).body).toMatchObject({ cause: null, performedAt: null });
  });
});

describe('TC-I4-05 Lỗi giữa chừng', () => {
  test('lỗi sau khi đã ghi lý lịch: phiếu vẫn đang sửa, không dòng nào sót lại', async () => {
    const machine = await newMachine();
    const id = await readyToClose(machine);
    await h.db.query(`CREATE FUNCTION loi_dong() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'lỗi thử'; END; $$`);
    await h.db.query('CREATE TRIGGER loi_dong BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION loi_dong()');
    try {
      const res = await close(id);
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('lỗi thử');
    } finally {
      await h.db.query('DROP TRIGGER loi_dong ON audit_logs');
    }
    expect((await get(`/api/admin/incidents/${id}`)).body.status).toBe('DANG_SUA');
    expect(await count('equipment_logs WHERE related_incident_id = $1', id)).toBe(0);
    expect(await eventsOf(machine.id)).toHaveLength(0);
    expect(await machineStatus(machine.id)).toBe('SU_CO');
    expect((await close(id)).status).toBe(200);
  });
});

describe('NFR-01 Ngắt ở từng bước đóng phiếu', () => {
  test.each([
    ['đổi phiếu', 'incidents', 'UPDATE'], ['ghi lý lịch', 'equipment_logs', 'INSERT'], ['đổi tình trạng máy', 'equipment', 'UPDATE'],
    ['ghi sự kiện thông báo', 'outbox_events', 'INSERT'], ['ghi nhật ký', 'audit_logs', 'INSERT'],
  ])('lỗi ngay sau bước %s: không bước nào được giữ lại', async (_step, table, operation) => {
    const machine = await newMachine();
    const id = await readyToClose(machine);
    await h.db.query(`CREATE OR REPLACE FUNCTION loi_buoc() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'ngắt'; END; $$`);
    await h.db.query(`CREATE TRIGGER loi_buoc AFTER ${operation} ON ${table} FOR EACH ROW EXECUTE FUNCTION loi_buoc()`);
    try {
      expect((await close(id)).status).toBe(500);
    } finally {
      await h.db.query(`DROP TRIGGER loi_buoc ON ${table}`);
    }
    expect((await get(`/api/admin/incidents/${id}`)).body).toMatchObject({ status: 'DANG_SUA', equipment: { status: 'SU_CO' } });
    expect(await count('equipment_logs WHERE related_incident_id = $1', id)).toBe(0);
    expect(await eventsOf(machine.id)).toHaveLength(0);
    expect((await auditsOf(id)).map((row) => row.action)).toEqual(['ACCEPT_INCIDENT']);
  });
});

describe('TC-I4-06 Máy có nhiều phiếu', () => {
  test('còn phiếu mở thì máy vẫn có sự cố; hai phiếu cuối đóng cùng lúc thì máy hoạt động và có đúng một sự kiện', async () => {
    const [a, b] = [await newMachine(), await newMachine()];
    const [first] = [await readyToClose(a), await report(a, 'NV-0101')];
    expect((await close(first)).status).toBe(200);
    expect(await machineStatus(a.id)).toBe('SU_CO');
    expect(await eventsOf(a.id)).toHaveLength(0);

    const [x, y] = [await readyToClose(b), await readyToClose(b, 'NV-0101')];
    const results = await Promise.all([close(x), close(y, secondAdmin)]);
    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect(await machineStatus(b.id)).toBe('HOAT_DONG');
    expect(await eventsOf(b.id)).toHaveLength(1);
  });

  test('báo hỏng mới đúng lúc đóng phiếu cuối: tình trạng máy luôn khớp với số phiếu mở', async () => {
    for (let i = 0; i < 5; i += 1) {
      const machine = await newMachine();
      const id = await readyToClose(machine);
      const [closed] = await Promise.all([close(id), report(machine, 'NV-0101')]);
      expect(closed.status).toBe(200);
      expect(await machineStatus(machine.id)).toBe('SU_CO');
    }
  });
});

describe('Thông báo', () => {
  beforeEach(async () => {
    await query('DELETE FROM device_tokens');
    await runWorker();
    gateway = new FakeGateway();
  });
  const addDevice = async (employee: string, token: string) =>
    expect((await request(h.app).post('/api/app/devices').set(...bearer(signToken(await h.userId(employee), 'app')))
      .send({ token, platform: 'IOS' })).status).toBe(204);

  test('TC-I4-07 kênh đẩy lỗi hai lần rồi được: sự kiện SENT ở lần thứ ba, mỗi người một thông báo', async () => {
    const machine = await newMachine();
    await addDevice('NV-0201', 'may-a');
    await addDevice('NV-0101', 'may-b');
    gateway.answer = (_message, call) => (call <= 2 ? 'throw' : 'sent');
    const id = await readyToClose(machine);
    expect((await close(id)).status).toBe(200);

    await runWorker();
    expect(await eventsOf(machine.id)).toMatchObject([{ status: 'PENDING', retries: 1 }]);
    // Kênh đẩy đang hỏng nhưng trong app đã có thông báo.
    const active = await count('users WHERE is_active');
    expect(await recipientsOf(machine)).toHaveLength(active);
    // Chưa hết thời gian chờ thì chưa gửi lại.
    await runWorker();
    expect(gateway.calls).toBe(1);

    await skipDelay();
    await runWorker();
    expect(await eventsOf(machine.id)).toMatchObject([{ status: 'PENDING', retries: 2 }]);
    await skipDelay();
    await runWorker();
    expect(await eventsOf(machine.id)).toMatchObject([{ status: 'SENT', retries: 2 }]);
    expect(gateway.sent.map((message) => message.token).sort()).toEqual(['may-a', 'may-b']);
    expect(await recipientsOf(machine)).toHaveLength(active);
  });

  test('lỗi mãi thì dừng ở FAILED sau 5 lần; người đã nhận không bị gửi lại; điện thoại đã gỡ app bị xóa', async () => {
    const machine = await newMachine();
    await addDevice('NV-0201', 'tot');
    await addDevice('NV-0101', 'hong');
    await addDevice('NV-0102', 'da-go');
    gateway.answer = ({ token }) => (token === 'tot' ? 'sent' : token === 'da-go' ? 'invalid' : 'failed');
    await close(await readyToClose(machine));
    for (let i = 0; i < 7; i += 1) {
      await runWorker();
      await skipDelay();
    }
    expect(gateway.calls).toBe(5);
    expect(await eventsOf(machine.id)).toMatchObject([{ status: 'FAILED', retries: 5 }]);
    expect(gateway.sent.map((message) => message.token)).toEqual(['tot']);
    expect(await count(`device_tokens WHERE token = 'da-go'`)).toBe(0);
  });

  test('hai tiến trình chạy cùng lúc không gửi trùng', async () => {
    const machine = await newMachine();
    await addDevice('NV-0201', 'mot');
    await close(await readyToClose(machine));
    await Promise.all([runWorker(), runWorker(), runWorker()]);
    expect(gateway.sent).toHaveLength(1);
    expect(await recipientsOf(machine)).toHaveLength(await count('users WHERE is_active'));
  });

  test('TC-I4-09 máy riêng: người của đơn vị và người báo; máy dùng chung: mọi người đang hoạt động; mỗi người một', async () => {
    const own = await newMachine('RIENG_DON_VI', 'Phòng Đăng ký thuốc');
    const shared = await newMachine();
    await close(await readyToClose(own, 'NV-0401'));
    await close(await readyToClose(shared, 'NV-0401'));
    await runWorker();
    expect(await recipientsOf(own)).toEqual(['NV-0201', 'NV-0202', 'NV-0203', 'NV-0401']);
    expect(await recipientsOf(shared)).toEqual(
      (await query<{ code: string }>('SELECT employee_code AS code FROM users WHERE is_active ORDER BY 1')).map((row) => row.code));
    expect(await count('incidents WHERE equipment_id = $1 AND notified_at IS NULL', own.id)).toBe(0);

    // Lần hỏng sau do người khác báo: người báo lần trước đã được báo rồi, không nhận nữa.
    await close(await readyToClose(own, 'NV-0301'));
    await runWorker();
    expect(await recipientsOf(own)).toEqual(
      ['NV-0201', 'NV-0201', 'NV-0202', 'NV-0202', 'NV-0203', 'NV-0203', 'NV-0301', 'NV-0401']);
  });

  test('máy hỏng lại trước khi kịp gửi: bỏ tin cũ, lần phục hồi sau báo đủ người', async () => {
    const machine = await newMachine('RIENG_DON_VI', 'Phòng Đăng ký thuốc');
    await close(await readyToClose(machine, 'NV-0401'));
    const second = await readyToClose(machine, 'NV-0301');
    await runWorker();
    expect(await recipientsOf(machine)).toEqual([]);
    await close(second);
    await runWorker();
    expect(await recipientsOf(machine)).toEqual(['NV-0201', 'NV-0202', 'NV-0203', 'NV-0301', 'NV-0401']);
  });

  test('app xem, đánh dấu đã đọc; không đụng được tới thông báo của người khác', async () => {
    const machine = await newMachine();
    await close(await readyToClose(machine));
    await runWorker();
    const mine = signToken(await h.userId('NV-0201'), 'app');
    const other = signToken(await h.userId('NV-0202'), 'app');
    const before = (await get('/api/app/notifications', mine)).body;
    const [first] = before.items;
    expect(first).toEqual({
      id: expect.any(Number), content: `Máy thử ${serial} đã dùng lại được`, createdAt: expect.any(String), readAt: null,
      equipment: { name: `Máy thử ${serial}`, departmentName: 'Văn phòng Cục', location: 'Phòng 1', status: 'HOAT_DONG' },
    });
    expect(before).toMatchObject({ page: 1, pageSize: 20, total: expect.any(Number) });

    const read = (token: string, id: unknown) => request(h.app).patch(`/api/app/notifications/${id}/read`).set(...bearer(token));
    expect((await read(other, first.id)).status).toBe(404);
    expect((await read(mine, 'abc')).status).toBe(404);
    const done = await read(mine, first.id);
    expect(done.status).toBe(200);
    expect(done.body.readAt).not.toBeNull();
    // Đọc lại không đổi thời điểm đọc đầu tiên.
    expect((await read(mine, first.id)).body.readAt).toBe(done.body.readAt);
    expect((await get('/api/app/notifications', mine)).body.unreadCount).toBe(before.unreadCount - 1);
  });

  test('điện thoại đổi người đăng nhập thì thuộc về người mới; đăng xuất thì thôi nhận', async () => {
    await addDevice('NV-0201', 'dung-chung');
    await addDevice('NV-0202', 'dung-chung');
    expect(await query('SELECT u.employee_code AS code FROM device_tokens t JOIN users u ON u.id = t.user_id')).toEqual([{ code: 'NV-0202' }]);
    const remove = async (employee: string) => (await request(h.app).delete('/api/app/devices')
      .set(...bearer(signToken(await h.userId(employee), 'app'))).send({ token: 'dung-chung' })).status;
    expect(await remove('NV-0201')).toBe(204);
    expect(await count('device_tokens')).toBe(1);
    expect(await remove('NV-0202')).toBe(204);
    expect(await count('device_tokens')).toBe(0);
    const bad = await request(h.app).post('/api/app/devices').set(...bearer(signToken(await h.userId('NV-0201'), 'app')))
      .send({ token: '', platform: 'WEB' });
    expect(Object.keys(bad.body.error.fields)).toEqual(['token', 'platform']);
  });
});

describe('TC-I4-08 Mở lại phiếu', () => {
  test('thiếu lý do 400; có lý do thì máy có sự cố, mất dòng lý lịch cũ; đóng lại có đúng một dòng mới', async () => {
    const machine = await newMachine();
    const id = await readyToClose(machine);
    expect((await reopen(id, 'Chưa đóng')).status).toBe(409);
    await close(id);
    await runWorker();
    for (const reason of [undefined, '  ']) {
      const res = await reopen(id, reason);
      expect(res.status).toBe(400);
      expect(res.body.error.fields.reason).toBe('Vui lòng nhập lý do mở lại phiếu.');
    }

    const res = await reopen(id, 'Vẫn kẹt giấy');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'DANG_SUA', handlerName: 'Nguyễn Minh Quân', cause: RESULT.cause, severity: 'NHO', handlingDirection: RESULT.handlingDirection,
      performedAt: null, content: null, performedBy: null, result: null, equipment: { status: 'SU_CO' },
      reopenings: [{ actorName: 'Nguyễn Minh Quân', reason: 'Vẫn kẹt giấy', previous: {
        performedAt: today(), content: RESULT.content, performedBy: RESULT.performedBy, result: RESULT.result,
      } }],
    });
    expect(await count('equipment_logs WHERE related_incident_id = $1', id)).toBe(0);
    expect(await count('incidents WHERE id = $1 AND notified_at IS NULL', id)).toBe(1);
    expect((await close(id)).status).toBe(400);

    await save(id, { performedAt: today(), content: 'Thay cả cụm kéo giấy', performedBy: 'Hãng', result: 'Đạt' });
    expect((await close(id)).status).toBe(200);
    expect(await query('SELECT content FROM equipment_logs WHERE related_incident_id = $1', id)).toEqual([{ content: 'Thay cả cụm kéo giấy' }]);
    const audits = await auditsOf(id);
    expect(audits.map((row) => row.action)).toEqual(['ACCEPT_INCIDENT', 'CLOSE_INCIDENT', 'REOPEN_INCIDENT', 'CLOSE_INCIDENT']);
    expect(audits[2]!.diff_json.before).toMatchObject({ content: RESULT.content, result: RESULT.result });
  });
});

describe('TC-I5-03 Lý lịch thiết bị', () => {
  test('2 phiếu đã đóng, 1 phiếu đang sửa: có 2 dòng theo thời gian, mỗi dòng kèm mã phiếu; mở lại thì dòng đó rời lý lịch', async () => {
    const machine = await newMachine();
    const closeOn = async (day: string, content: string) => {
      const id = await report(machine);
      await query('UPDATE incidents SET detected_at = $2, created_at = $2 WHERE id = $1', id, `${day}T01:00:00Z`);
      await accept(id);
      await save(id, { ...RESULT, content, performedAt: day });
      expect((await close(id)).status).toBe(200);
      return id;
    };
    // Đóng phiếu sửa ngày muộn hơn trước, để thấy thứ tự theo ngày thực hiện chứ không theo lúc đóng.
    const later = await closeOn('2025-06-10', 'Thay nguồn');
    const earlier = await closeOn('2025-03-02', 'Vệ sinh máy');
    await accept(await report(machine, 'NV-0101'));

    const codeOf = async (id: number) => (await query<{ code: string }>('SELECT code FROM incidents WHERE id = $1', id))[0]!.code;
    const logs = async () => (await get(`/api/admin/equipment/${machine.id}/logs`)).body;
    expect(await logs()).toEqual({
      page: 1, pageSize: 20, total: 2, items: [
        { id: expect.any(Number), performedAt: '2025-06-10', content: 'Thay nguồn', result: RESULT.result, performedBy: RESULT.performedBy,
          incidentId: later, incidentCode: await codeOf(later) },
        { id: expect.any(Number), performedAt: '2025-03-02', content: 'Vệ sinh máy', result: RESULT.result, performedBy: RESULT.performedBy,
          incidentId: earlier, incidentCode: await codeOf(earlier) },
      ],
    });
    await reopen(later, 'Hỏng lại');
    expect((await logs()).items.map((item: { content: string }) => item.content)).toEqual(['Vệ sinh máy']);
    expect((await get('/api/admin/equipment/999999/logs')).status).toBe(404);
  });

  test('VĐ3: số dòng lý lịch bằng số phiếu đã đóng', async () => {
    expect(await count('equipment_logs')).toBe(await count(`incidents WHERE status = 'DONG'`));
  });
});

describe('Xem phiếu trên web', () => {
  test('danh sách: mới nhất trước, lọc theo đơn vị, trạng thái, thời gian, thiết bị', async () => {
    const list = async (search: string) => (await get(`/api/admin/incidents?${search}`)).body;
    const all = await list('');
    expect(all).toMatchObject({ page: 1, pageSize: 20, total: await count('incidents') });
    const times = all.items.map((item: { createdAt: string }) => item.createdAt);
    expect(times).toEqual([...times].sort().reverse());

    expect((await list('status=DANG_SUA')).items.every((item: { status: string }) => item.status === 'DANG_SUA')).toBe(true);
    const legal = await h.departmentId('Phòng Đăng ký thuốc');
    const own = await list(`department=${legal}`);
    expect(own.total).toBe(await count('incidents i JOIN equipment e ON e.id = i.equipment_id WHERE e.department_id = $1', legal));
    expect((await list('equipment=2')).total).toBe(2);
    expect((await list(`from=${today()}&to=${today()}`)).total).toBe(
      await count(`incidents WHERE (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $1`, today()));
    expect((await list('to=2020-01-01')).total).toBe(0);
    for (const bad of ['status=X', 'from=2026-02-30', 'from=2026-05-02&to=2026-05-01', 'page=0', 'department=a']) {
      expect((await get(`/api/admin/incidents?${bad}`)).status).toBe(400);
    }
  });

  test('lọc theo ngày Việt Nam, không theo ngày UTC', async () => {
    const id = await report(await newMachine());
    // 23:30 ngày 9/3 giờ UTC là 06:30 ngày 10/3 ở Việt Nam.
    await query(`UPDATE incidents SET detected_at = '2024-03-09T23:00:00Z', created_at = '2024-03-09T23:30:00Z' WHERE id = $1`, id);
    const ids = async (day: string) => (await get(`/api/admin/incidents?from=${day}&to=${day}`)).body.items.map((item: { id: number }) => item.id);
    expect(await ids('2024-03-10')).toEqual([id]);
    expect(await ids('2024-03-09')).toEqual([]);
  });

  test('chi tiết có người báo, số điện thoại, ảnh; ảnh chỉ mở được khi đăng nhập web', async () => {
    const image = jpeg(4000);
    const id = await report(await newMachine(), 'NV-0201', image);
    const detail = (await get(`/api/admin/incidents/${id}`)).body;
    expect(detail).toMatchObject({
      status: 'MOI_TIEP_NHAN', description: 'Kẹt giấy', handlerName: null, reopenings: [],
      reporter: { fullName: 'Hoàng Đức Cường', phone: '0900000201', departmentName: 'Phòng Đăng ký thuốc' },
    });
    const url = `/api/admin/incidents/${id}/attachments/${detail.attachments[0].id}`;
    const res = await get(url);
    expect([res.status, res.type, res.headers['x-content-type-options']]).toEqual([200, 'image/jpeg', 'nosniff']);
    expect(image.equals(res.body)).toBe(true);
    expect((await request(h.app).get(url)).status).toBe(401);
    expect((await get(url, signToken(await h.userId('CB-0001'), 'app'))).status).toBe(403);
    // Ảnh của phiếu này không mở được qua địa chỉ của phiếu khác.
    expect((await get(`/api/admin/incidents/1/attachments/${detail.attachments[0].id}`)).status).toBe(404);
  });

  test('phiếu không tồn tại: 404 ở mọi thao tác', async () => {
    const results = await Promise.all([
      get('/api/admin/incidents/999999'), accept(999999), save(999999, { cause: 'x' }), close(999999), reopen(999999, 'x'), accept(0)]);
    expect(results.map((res) => res.status)).toEqual(Array(6).fill(404));
  });
});
