import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { FcmGateway, readServiceAccount } from '../../src/notifications/fcmGateway';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const fcmError = (status: string, details: object[]) => ({ error: { status, details } });
/** Trả lời của máy chủ FCM giả theo mã điện thoại. */
const ANSWERS: Record<string, [number, object]> = {
  tot: [200, { name: 'projects/qltb-thu/messages/1' }],
  'go-app': [404, fcmError('NOT_FOUND', [{ errorCode: 'UNREGISTERED' }])],
  'sai-ma': [400, fcmError('INVALID_ARGUMENT', [{ errorCode: 'INVALID_ARGUMENT' }, { fieldViolations: [{ field: 'message.token' }] }])],
  'sai-noi-dung': [400, fcmError('INVALID_ARGUMENT', [{ errorCode: 'INVALID_ARGUMENT' }])],
  'qua-tai': [503, fcmError('UNAVAILABLE', [{ errorCode: 'UNAVAILABLE' }])],
  'het-phien': [401, fcmError('UNAUTHENTICATED', [])],
};

let server: Server;
let base: string;
let keyRejected = false;
const seen: { url: string; auth?: string; body: string }[] = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      seen.push({ url: req.url!, auth: req.headers.authorization, body });
      const [status, answer] = req.url !== '/token' ? ANSWERS[JSON.parse(body).message.token as string]!
        : keyRejected ? [400, { error: 'invalid_grant' }] as const : [200, { access_token: 'ma-truy-cap', expires_in: 3600 }] as const;
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => { server.close(resolve); }));
beforeEach(() => {
  seen.length = 0;
  keyRejected = false;
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const gateway = () => new FcmGateway(
  { project_id: 'qltb-thu', client_email: 'may-chu@qltb-thu.iam', private_key: privateKey, token_uri: `${base}/token` }, base);
const message = (token: string, notificationId = 7) => ({ token, title: 'Quản lý thiết bị', body: 'Máy in đã dùng lại được', notificationId });

test('gửi đúng giao thức HTTP v1, ký bằng khóa tài khoản dịch vụ, dùng lại mã truy cập', async () => {
  const fcm = gateway();
  expect(await fcm.send([message('tot')])).toEqual(['sent']);
  expect(await fcm.send([message('tot', 8)])).toEqual(['sent']);
  expect(seen.map((call) => call.url)).toEqual(['/token', '/v1/projects/qltb-thu/messages:send', '/v1/projects/qltb-thu/messages:send']);

  const form = new URLSearchParams(seen[0]!.body);
  expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
  expect(jwt.verify(form.get('assertion')!, publicKey, { algorithms: ['RS256'], audience: `${base}/token` })).toMatchObject({
    iss: 'may-chu@qltb-thu.iam', scope: 'https://www.googleapis.com/auth/firebase.messaging',
  });
  expect(seen[1]!.auth).toBe('Bearer ma-truy-cap');
  expect(JSON.parse(seen[1]!.body).message).toMatchObject({
    token: 'tot', notification: { title: 'Quản lý thiết bị', body: 'Máy in đã dùng lại được' }, data: { notificationId: '7' },
  });
});

test('phân biệt điện thoại đã gỡ app với lỗi tạm thời, trả kết quả đúng thứ tự', async () => {
  const tokens = ['go-app', 'tot', 'qua-tai', 'sai-ma', 'sai-noi-dung'];
  expect(await gateway().send(tokens.map((token) => message(token)))).toEqual(['invalid', 'sent', 'failed', 'invalid', 'failed']);
});

test('hơn 50 tin vẫn gửi đủ', async () => {
  expect(await gateway().send(Array.from({ length: 120 }, (_, index) => message('tot', index)))).toEqual(Array(120).fill('sent'));
});

test('mã truy cập bị thu hồi thì lần sau xin mã mới', async () => {
  const fcm = gateway();
  expect(await fcm.send([message('het-phien')])).toEqual(['failed']);
  await fcm.send([message('tot')]);
  expect(seen.filter((call) => call.url === '/token')).toHaveLength(2);
});

test('khóa bị từ chối thì báo lỗi, không gửi tin nào', async () => {
  keyRejected = true;
  await expect(gateway().send([message('tot')])).rejects.toThrow('Google từ chối khóa Firebase');
  expect(seen).toHaveLength(1);
});

test('tệp khóa thiếu, hỏng hoặc nhầm loại: báo rõ, không lộ nội dung', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'qltb-fcm-')), 'khoa.json');
  expect(() => readServiceAccount(file)).toThrow('Không đọc được tệp khóa Firebase');
  writeFileSync(file, 'BI-MAT-KHONG-PHAI-JSON');
  expect(() => readServiceAccount(file)).toThrow(expect.objectContaining({ message: expect.not.stringContaining('BI-MAT') }));
  writeFileSync(file, '{"project_info":{}}');
  expect(() => readServiceAccount(file)).toThrow('không phải khóa tài khoản dịch vụ');
});
