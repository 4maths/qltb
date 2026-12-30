import { createApp } from './app';
import { loadAppConfig, loadDbConfig } from './config';
import { Database } from './db/database';

function main(): void {
  const config = loadAppConfig();
  const db = new Database(loadDbConfig());
  const server = createApp(db, config).listen(config.port, () => {
    console.log(`API đang chạy ở cổng ${config.port}`);
  });
  server.on('error', (error) => {
    console.error('Không mở được cổng API:', error.message);
    process.exit(1);
  });

  const shutdown = (): void => {
    server.close(() => void db.close().then(() => process.exit(0)));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

try {
  main();
} catch (error) {
  console.error('Không khởi động được API:', (error as Error).message);
  process.exit(1);
}
