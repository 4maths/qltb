import { loadDbConfig } from '../config';
import { Database } from './database';
import { migrate } from './migrate';

async function main(): Promise<void> {
  const db = new Database(loadDbConfig());
  try {
    const executed = await migrate(db);
    console.log(executed.length ? `Đã chạy migration: ${executed.join(', ')}` : 'Cơ sở dữ liệu đã ở bản mới nhất.');
  } finally {
    await db.close();
  }
}

main().catch((error: Error) => {
  console.error('Migration thất bại:', error.message);
  process.exitCode = 1;
});
