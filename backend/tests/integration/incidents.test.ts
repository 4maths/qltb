import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { bearer, CONFIG, signToken, startHarness, type Harness } from '../helpers/harness';
import { exe, jpeg, MB, webp } from '../helpers/images';

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(() => h.db.close());
afterEach(() => jest.restoreAllMocks());

const phoneLogin = (phone: unknown, ip = '10.2.0.1') =>
  request(h.app).post('/api/auth/phone-login').set('X-Forwarded-For', ip).send({ phone });

const storedFiles = () => readdirSync(CONFIG.fileStorage.directory);
const incidentCount = async () => (await h.db.query<{ n: number }>('SELECT count(*) AS n FROM incidents')).rows[0]!.n;

let machineSerial = 0;
async function newMachine(): Promise<{ id: number; qr: string }> {
  machineSerial += 1;
  const res = await request(h.app).post('/api/admin/equipment').set(...bearer(h.adminToken)).send({
    code: `BH-${machineSerial}`, name: 'Máy in thử', type: 'Máy in', countryOfOrigin: 'Việt Nam', receivedAt: '2025-01-01',
    location: 'Phòng 1', scope: 'DUNG_CHUNG', initialStatus: 'HOAT_DONG', departmentId: await h.departmentId('Văn phòng Cục'),
  });
  expect(res.status).toBe(201);
  return { id: res.body.id, qr: res.body.qrCodeUuid };
}

const fields = (qrUuid: string, extra: Record<string, string> = {}): Record<string, string> => ({
  qrUuid, requestId: randomUUID(), issueType: 'CO_KHI', description: 'Kẹt giấy liên tục',
  detectedAt: new Date(Date.now() - 60_000).toISOString(), ...extra,
});

function send(token: string | null, body: Record<string, string>, image?: Buffer, filename = 'anh.jpg') {
  const req = request(h.app).post('/api/app/incidents');
  if (token) void req.set(...bearer(token));
  void req.field(body);
  if (image) void req.attach('image', image, { filename, contentType: 'image/jpeg' });
  return req;
}

const appToken = async (code: string) => signToken(await h.userId(code), 'app');

describe('TC-I3-05 Đăng nhập bằng số điện thoại', () => {
  test('số trong danh sách nhận token app và họ tên; token gửi được phiếu', async () => {
    const res = await phoneLogin('0900000201');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['token', 'user']);
    expect(Object.keys(res.body.user)).toEqual(['fullName']);
    const machine = await newMachine();
    expect((await send(res.body.token, fields(machine.qr))).status).toBe(201);
  });

  test('số lạ và số của người đã khóa đều trả 401 với cùng thông báo', async () => {
    const unknown = await phoneLogin('0999999999', '10.2.0.2');
    const locked = await phoneLogin('0900000402', '10.2.0.2');
    expect([unknown.status, locked.status]).toEqual([401, 401]);
    expect(unknown.body.error.message)
      .toBe('Số điện thoại chưa có trong danh sách của cơ quan. Vui lòng kiểm tra lại hoặc liên hệ Văn phòng Cục.');
    expect(locked.body).toEqual(unknown.body);
  });

  test.each(['090000020', '09000002011', '1900000201', '+84900000201', '0900 000 201', '', null, 900000201])(
    'sai định dạng %j trả 400', async (phone) => {
      const res = await phoneLogin(phone);
      expect(res.status).toBe(400);
      expect(res.body.error.fields.phone).toContain('10 chữ số');
    });

  test('thử sai quá nhiều lần từ một IP thì nhận 429', async () => {
    for (let i = 0; i < 3; i += 1) expect((await phoneLogin('0999999999', '10.2.0.3')).status).toBe(401);
    expect((await phoneLogin('0900000201', '10.2.0.3')).status).toBe(429);
  });

  test('cán bộ quản lý đăng nhập app được nhưng phiên đó không vào được phần quản trị', async () => {
    const res = await phoneLogin('0900000001');
    expect(res.status).toBe(200);
    expect((await request(h.app).get('/api/admin/equipment').set(...bearer(res.body.token))).status).toBe(403);
  });
});

describe('TC-I3-06 Phân quyền gửi phiếu', () => {
  test('thiếu token, người bị khóa 401; token web 403; không phiếu nào được tạo', async () => {
    const machine = await newMachine();
    const before = await incidentCount();
    const files = storedFiles().length;
    expect((await send(null, fields(machine.qr), jpeg())).status).toBe(401);
    expect((await send(await appToken('NV-0402'), fields(machine.qr), jpeg())).status).toBe(401);
    expect((await send(h.adminToken, fields(machine.qr), jpeg())).status).toBe(403);
    expect(await incidentCount()).toBe(before);
    expect(storedFiles()).toHaveLength(files);
  });
});

describe('TC-I3-03 Gửi phiếu', () => {
  test('phiếu có ảnh: một phiếu mới, một ảnh, đúng người báo, máy chuyển sang có sự cố', async () => {
    const machine = await newMachine();
    const image = webp(3000);
    const other = await h.userId('NV-0101');
    // Khai người báo khác trong nội dung gửi: phải bị bỏ qua.
    const res = await send(await appToken('NV-0201'), fields(machine.qr, { reportedBy: String(other), status: 'DONG' }), image);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ code: expect.stringMatching(/^SC-\d{4}-\d{4}$/) });

    const { rows } = await h.db.query<Record<string, unknown>>(
      `SELECT i.code, i.status, i.reported_by, i.issue_type, e.status AS machine, a.storage_key, a.mime_type, a.size
       FROM incidents i JOIN equipment e ON e.id = i.equipment_id LEFT JOIN attachments a ON a.incident_id = i.id
       WHERE i.equipment_id = $1`, [machine.id]);
    expect(rows).toEqual([{
      code: res.body.code, status: 'MOI_TIEP_NHAN', reported_by: await h.userId('NV-0201'), issue_type: 'CO_KHI',
      machine: 'SU_CO', storage_key: expect.stringMatching(/\.webp$/), mime_type: 'image/webp', size: 3000,
    }]);
    expect(readFileSync(path.join(CONFIG.fileStorage.directory, rows[0]!.storage_key as string)).equals(image)).toBe(true);
    const lookup = await request(h.app).get(`/api/public/equipment/${machine.qr}`);
    expect(lookup.body.status).toBe('SU_CO');
  });

  test('phiếu không ảnh vẫn gửi được; máy đang sự cố vẫn nhận phiếu khác', async () => {
    const machine = await newMachine();
    expect((await send(await appToken('NV-0201'), fields(machine.qr))).status).toBe(201);
    expect((await send(await appToken('NV-0101'), fields(machine.qr))).status).toBe(201);
  });

  test('ảnh quá 5 MB hoặc tệp .exe đổi tên: 400, không tạo phiếu, không để lại tệp', async () => {
    const machine = await newMachine();
    const token = await appToken('NV-0201');
    const files = storedFiles().length;
    const before = await incidentCount();
    for (const image of [jpeg(5 * MB + 1), jpeg(8 * MB), exe()]) {
      const res = await send(token, fields(machine.qr), image);
      expect(res.status).toBe(400);
      expect(res.body.error.fields.image).toBe('Ảnh phải là JPG, PNG hoặc WEBP và không quá 5 MB. Vui lòng chọn ảnh khác.');
    }
    expect((await send(token, fields(machine.qr)).attach('image', jpeg(), 'a.jpg').attach('image', jpeg(), 'b.jpg')).status).toBe(400);
    expect(await incidentCount()).toBe(before);
    expect(storedFiles()).toHaveLength(files);
    const lookup = await request(h.app).get(`/api/public/equipment/${machine.qr}`);
    expect(lookup.body.status).toBe('HOAT_DONG');
  });

  test('thiếu trường, loại sự cố lạ, thời điểm tương lai: 400 và chỉ rõ trường', async () => {
    const machine = await newMachine();
    const token = await appToken('NV-0201');
    const empty = await request(h.app).post('/api/app/incidents').set(...bearer(token)).field('x', '1');
    expect(empty.status).toBe(400);
    expect(Object.keys(empty.body.error.fields).sort()).toEqual(['description', 'detectedAt', 'issueType', 'qrUuid', 'requestId']);
    const cases: [string, string][] = [
      ['issueType', 'Cơ khí'], ['description', '   '], ['requestId', 'abc'], ['detectedAt', '04/05/2026'],
      ['detectedAt', new Date(Date.now() + 6 * 60_000).toISOString()],
    ];
    for (const [field, value] of cases) {
      const res = await send(token, fields(machine.qr, { [field]: value }));
      expect(res.status).toBe(400);
      expect(Object.keys(res.body.error.fields)).toEqual([field]);
    }
  });

  test('đồng hồ điện thoại nhanh vài phút: lấy giờ máy chủ làm thời điểm phát hiện', async () => {
    const machine = await newMachine();
    const res = await send(await appToken('NV-0201'), fields(machine.qr, { detectedAt: new Date(Date.now() + 3 * 60_000).toISOString() }));
    expect(res.status).toBe(201);
    const { rows } = await h.db.query<{ same: boolean }>('SELECT detected_at = created_at AS same FROM incidents WHERE code = $1', [res.body.code]);
    expect(rows[0]!.same).toBe(true);
  });

  test('mã QR lạ, sai dạng hoặc đã bị thay: 404', async () => {
    const machine = await newMachine();
    const token = await appToken('NV-0201');
    await request(h.app).patch(`/api/admin/equipment/${machine.id}/rotate-qr`).set(...bearer(h.adminToken));
    for (const qr of [randomUUID(), 'abc', machine.qr]) {
      const res = await send(token, fields(qr), jpeg());
      expect(res.status).toBe(404);
      expect(res.body.error.message).toContain('Mã QR không hợp lệ');
    }
  });

  test('lỗi cơ sở dữ liệu giữa chừng: không có phiếu, máy giữ nguyên, ảnh bị xóa', async () => {
    const machine = await newMachine();
    const files = storedFiles().length;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await h.db.query(`CREATE FUNCTION loi_thu() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'lỗi thử'; END; $$`);
    await h.db.query('CREATE TRIGGER loi_thu BEFORE INSERT ON attachments FOR EACH ROW EXECUTE FUNCTION loi_thu()');
    try {
      const res = await send(await appToken('NV-0201'), fields(machine.qr), jpeg());
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('lỗi thử');
    } finally {
      await h.db.query('DROP TRIGGER loi_thu ON attachments');
    }
    const { rows } = await h.db.query('SELECT 1 FROM incidents WHERE equipment_id = $1', [machine.id]);
    expect(rows).toHaveLength(0);
    expect(storedFiles()).toHaveLength(files);
    expect((await request(h.app).get(`/api/public/equipment/${machine.qr}`)).body.status).toBe('HOAT_DONG');
  });
});

describe('TC-I3-04 Gửi lại và gửi đồng thời', () => {
  test('gửi 10 lần cùng requestId, vừa đồng thời vừa lần lượt: một phiếu, một ảnh, cùng mã, không bị 429', async () => {
    const machine = await newMachine();
    const token = await appToken('NV-0201');
    const files = storedFiles().length;
    const body = fields(machine.qr);
    const results = await Promise.all(Array.from({ length: 6 }, () => send(token, body, jpeg())));
    for (let i = 0; i < 4; i += 1) results.push(await send(token, body, jpeg()));
    expect(results.map((res) => res.status).sort()).toEqual([...Array(9).fill(200), 201]);
    expect(new Set(results.map((res) => res.body.code)).size).toBe(1);
    const { rows } = await h.db.query('SELECT 1 FROM incidents WHERE equipment_id = $1', [machine.id]);
    expect(rows).toHaveLength(1);
    expect(storedFiles()).toHaveLength(files + 1);
  });

  test('gửi lại vẫn nhận mã cũ dù mã QR vừa bị thay', async () => {
    const machine = await newMachine();
    const token = await appToken('NV-0201');
    const body = fields(machine.qr);
    const first = await send(token, body);
    await request(h.app).patch(`/api/admin/equipment/${machine.id}/rotate-qr`).set(...bearer(h.adminToken));
    const again = await send(token, body);
    expect([again.status, again.body.code]).toEqual([200, first.body.code]);
  });

  test('requestId của người khác: 400, không lộ mã phiếu', async () => {
    const machine = await newMachine();
    const body = fields(machine.qr);
    const first = await send(await appToken('NV-0201'), body);
    const res = await send(await appToken('NV-0101'), body);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain(first.body.code);
  });

  test('5 phiếu khác nhau gửi cùng lúc cho một máy: đúng 3 phiếu được nhận, 2 lần 429 kèm giờ gửi lại', async () => {
    const machine = await newMachine();
    const token = await appToken('NV-0201');
    const results = await Promise.all(Array.from({ length: 5 }, () => send(token, fields(machine.qr))));
    expect(results.map((res) => res.status).sort()).toEqual([201, 201, 201, 429, 429]);
    const blocked = results.find((res) => res.status === 429)!;
    const wait = Date.parse(blocked.body.error.fields.retryAt) - Date.now();
    expect(wait).toBeGreaterThan(9 * 60_000);
    expect(wait).toBeLessThanOrEqual(10 * 60_000);
    // Người khác vẫn báo được cho máy này.
    expect((await send(await appToken('NV-0101'), fields(machine.qr))).status).toBe(201);
  });

  test('12 phiếu của 12 máy gửi cùng lúc: mã liên tiếp, không trùng, theo năm hiện tại', async () => {
    const machines = await Promise.all(Array.from({ length: 12 }, () => newMachine()));
    const token = await appToken('NV-0201');
    const results = await Promise.all(machines.map((machine) => send(token, fields(machine.qr))));
    expect(results.every((res) => res.status === 201)).toBe(true);
    const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(new Date());
    const serials = results.map((res) => {
      expect(res.body.code.startsWith(`SC-${year}-`)).toBe(true);
      return Number(res.body.code.slice(8));
    }).sort((a, b) => a - b);
    expect(serials).toEqual(serials.map((_, index) => serials[0]! + index));
  });
});
