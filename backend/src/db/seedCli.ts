import { loadDbConfig } from '../config';
import { Database } from './database';
import { seed } from './seed';

async function main(): Promise<void> {
  const password = process.env.SEED_ADMIN_PASSWORD?.trim();
  if (!password || password.length < 8) {
    throw new Error('Hãy đặt SEED_ADMIN_PASSWORD (ít nhất 8 ký tự) trong tệp .env.');
  }
  const db = new Database(loadDbConfig());
  try {
    const created = await seed(db, password);
    console.log(created
      ? 'Đã nạp dữ liệu mẫu. Tài khoản web: vpc.quanly và vpc.thietbi, mật khẩu là SEED_ADMIN_PASSWORD trong .env.'
      : 'Cơ sở dữ liệu đã có dữ liệu nên không nạp thêm.');
  } finally {
    await db.close();
  }
}

main().catch((error: Error) => {
  console.error('Nạp dữ liệu mẫu thất bại:', error.message);
  process.exitCode = 1;
});
