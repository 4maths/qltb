// Chạy API trên cơ sở dữ liệu riêng cho kiểm thử giao diện (Playwright).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app';
import { createNotificationWorker } from '../src/workerFactory';
import { ensureDatabase, freshDatabase, testDbConfig, ADMIN_PASSWORD } from './helpers/testDatabase';

async function main(): Promise<void> {
  const config = testDbConfig('e2e');
  await ensureDatabase(config);
  const db = await freshDatabase(config, ADMIN_PASSWORD);
  // Playwright cần thông báo được ghi như khi chạy thật nên chạy luôn phần xử lý sự kiện ở đây.
  const worker = createNotificationWorker(db, { send: async (messages) => messages.map(() => 'sent') });
  setInterval(() => void worker.processNext().catch(console.error), 300);
  createApp(db, {
    port: 3100, jwtSecret: 'khoa-chi-dung-cho-kiem-thu-0123456789', adminSessionHours: 8, appSessionDays: 90,
    loginMaxFailures: 100, trustProxy: 0, qrDomain: 'qltb.example.vn', appDownloadLinks: { android: null, ios: null },
    appLinks: { appId: 'vn.qltb.mobile', androidCertificates: [], appleTeamId: null },
    fileStorage: { kind: 'disk', directory: mkdtempSync(path.join(tmpdir(), 'qltb-e2e-')) },
  }).listen(3100, () => console.log('API kiểm thử đang chạy ở cổng 3100'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
