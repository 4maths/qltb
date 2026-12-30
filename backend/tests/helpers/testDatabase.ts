import { Client } from 'pg';
import { loadDbConfig, type DbConfig } from '../../src/config';
import { Database } from '../../src/db/database';
import { migrate } from '../../src/db/migrate';
import { seed } from '../../src/db/seed';

export const ADMIN_PASSWORD = 'mat-khau-kiem-thu';

/** Cấu hình cơ sở dữ liệu kiểm thử, luôn tách khỏi cơ sở dữ liệu đang dùng. */
export function testDbConfig(suffix: string): DbConfig {
  const base = loadDbConfig();
  return { ...base, database: `${base.database}_test_${suffix}` };
}

export async function ensureDatabase(config: DbConfig): Promise<void> {
  const client = new Client({ ...config, database: 'postgres' });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [config.database]);
    if (!rowCount) await client.query(`CREATE DATABASE ${client.escapeIdentifier(config.database)}`);
  } finally {
    await client.end();
  }
}

/** Xóa sạch, tạo lại bảng và nạp dữ liệu mẫu. Chỉ chạy trên cơ sở dữ liệu có "_test_" trong tên. */
export async function freshDatabase(config: DbConfig, adminPassword = ADMIN_PASSWORD): Promise<Database> {
  if (!config.database.includes('_test_')) throw new Error(`Từ chối xóa cơ sở dữ liệu ${config.database}`);
  const db = new Database(config);
  await db.query('DROP SCHEMA public CASCADE');
  await db.query('CREATE SCHEMA public');
  await migrate(db);
  await seed(db, adminPassword);
  return db;
}
