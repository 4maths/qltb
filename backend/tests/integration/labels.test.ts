import request from 'supertest';
import { bearer, startHarness, type Harness } from '../helpers/harness';
import { decodeQrCodes } from '../helpers/pdfLabels';

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(() => h.db.close());

const print = (search: string) => request(h.app).get(`/api/admin/equipment/labels.pdf?${search}`).set(...bearer(h.adminToken));
const machine = async (id: number) => (await request(h.app).get(`/api/admin/equipment/${id}`).set(...bearer(h.adminToken))).body;

test('TC-I5-02 in lại tem: mã QR giữ nguyên, không có dòng nhật ký thay mã', async () => {
  const before = await machine(1);
  const audits = async () => (await h.db.query('SELECT count(*) AS n FROM audit_logs')).rows[0];
  const auditsBefore = await audits();
  for (const layout of ['SMALL', 'LARGE', 'SMALL']) {
    const res = await print(`ids=1&layout=${layout}`);
    expect([res.status, res.type]).toEqual([200, 'application/pdf']);
    expect(decodeQrCodes(res.body)).toEqual([before.qrUrl]);
  }
  expect(await machine(1)).toEqual(before);
  expect(await audits()).toEqual(auditsBefore);

  // Thay mã rồi in thì tem mang mã mới.
  const rotated = (await request(h.app).patch('/api/admin/equipment/1/rotate-qr').set(...bearer(h.adminToken))).body;
  expect(decodeQrCodes((await print('ids=1&layout=SMALL')).body)).toEqual([rotated.qrUrl]);
  expect(rotated.qrUrl).not.toBe(before.qrUrl);
});

test('khổ tem sai 400, máy không tồn tại 404', async () => {
  const wrong = await print('ids=1&layout=A5');
  expect([wrong.status, wrong.body.error.fields]).toEqual([400, { layout: 'Khổ tem không hợp lệ.' }]);
  expect((await print('ids=999999&layout=SMALL')).status).toBe(404);
});
