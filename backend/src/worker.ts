import { setTimeout as sleep } from 'node:timers/promises';
import { loadDbConfig, loadWorkerConfig } from './config';
import { Database } from './db/database';
import { createNotificationGateway } from './notifications/notificationGateway';
import { createNotificationWorker } from './workerFactory';

/** Tiến trình riêng, chạy song song với API: đọc outbox_events và gửi thông báo. */
async function main(): Promise<void> {
  const config = loadWorkerConfig();
  const db = new Database(loadDbConfig());
  const worker = createNotificationWorker(db, createNotificationGateway(config.gateway));
  const stop = new AbortController();
  process.on('SIGTERM', () => stop.abort());
  process.on('SIGINT', () => stop.abort());
  console.log(`Tiến trình gửi thông báo đang chạy, kênh đẩy: ${config.gateway.kind}`);

  while (!stop.signal.aborted) {
    let busy = false;
    try {
      busy = await worker.processNext();
    } catch (error) {
      // Mất kết nối cơ sở dữ liệu: chờ rồi thử lại, không dừng tiến trình.
      console.error('Tiến trình gửi thông báo gặp lỗi:', (error as Error).message);
    }
    if (!busy) await sleep(config.pollSeconds * 1000, undefined, { signal: stop.signal }).catch(() => undefined);
  }
  await db.close();
}

main().catch((error) => {
  console.error('Không khởi động được tiến trình gửi thông báo:', (error as Error).message);
  process.exit(1);
});
