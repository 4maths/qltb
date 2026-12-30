import { randomUUID } from 'node:crypto';
import { migrate } from '../../src/db/migrate';
import { seed } from '../../src/db/seed';
import { startHarness, type Harness } from '../helpers/harness';

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(() => h.db.close());

const count = async (sql: string): Promise<number> =>
  (await h.db.query<{ n: number }>(`SELECT count(*) AS n FROM ${sql}`)).rows[0]!.n;

describe('Dữ liệu mẫu', () => {
  test('đủ số lượng yêu cầu', async () => {
    expect(await count('departments')).toBe(4);
    expect(await count(`users WHERE role = 'CBQL'`)).toBe(2);
    expect(await count(`users WHERE role = 'NHAN_VIEN'`)).toBeGreaterThanOrEqual(8);
    expect(await count('users WHERE NOT is_active')).toBe(1);
    expect(await count('equipment')).toBe(10);
    expect(await count('incidents')).toBe(5);
    expect(await count(`users u JOIN departments d ON d.id = u.department_id WHERE u.role = 'CBQL' AND d.name <> 'Văn phòng Cục'`)).toBe(0);
  });

  test('nhất quán: máy có phiếu mở thì Có sự cố, lý lịch khớp phiếu đã đóng', async () => {
    expect(await count(`equipment e WHERE status = 'HOAT_DONG' AND EXISTS
      (SELECT 1 FROM incidents i WHERE i.equipment_id = e.id AND i.status <> 'DONG')`)).toBe(0);
    expect(await count('equipment_logs')).toBe(await count(`incidents WHERE status = 'DONG'`));
    expect(await count(`incidents i JOIN equipment_logs l ON l.related_incident_id = i.id
      WHERE i.status = 'DONG' AND (i.content, i.result, i.performed_at) = (l.content, l.result, l.performed_at)`)).toBe(2);
    expect(await count(`incidents WHERE performed_at < (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`)).toBe(0);
  });

  test('chạy lại migration và seed không làm đổi dữ liệu', async () => {
    expect(await migrate(h.db)).toEqual([]);
    expect(await seed(h.db, 'mat-khau-khac')).toBe(false);
    expect(await count('users')).toBe(11);
  });
});

describe('Ràng buộc của cơ sở dữ liệu', () => {
  const incident = (overrides: string) => h.db.query(
    `INSERT INTO incidents (code, request_id, equipment_id, reported_by, issue_type, description, detected_at, created_at, status)
     SELECT 'X-${randomUUID().slice(0, 8)}', gen_random_uuid(), 1, 1, 'KHAC', 'mô tả', ${overrides}`);

  test('phát hiện sau thời điểm gửi, đóng phiếu thiếu kết quả', async () => {
    await expect(incident(`now() + interval '1 minute', now(), 'DANG_SUA'`)).rejects.toThrow('incidents_detected_before_created');
    await expect(incident(`now(), now(), 'DONG'`)).rejects.toThrow('incidents_closed_is_complete');
  });

  test('ảnh sai loại, rỗng hoặc quá 5 MB', async () => {
    const attach = (mime: string, size: number) => h.db.query(
      `INSERT INTO attachments (incident_id, storage_key, mime_type, size) VALUES (1, 'k', $1, $2)`, [mime, size]);
    await expect(attach('image/gif', 10)).rejects.toThrow('check constraint');
    await expect(attach('image/png', 0)).rejects.toThrow('check constraint');
    await expect(attach('image/png', 5242881)).rejects.toThrow('check constraint');
    await attach('image/png', 5242880);
  });

  test('cán bộ quản lý không có tài khoản; hai dòng lý lịch cho một phiếu', async () => {
    await expect(h.db.query(`INSERT INTO users (employee_code, full_name, phone, role, department_id)
      VALUES ('CB-9', 'Thử', '0999999999', 'CBQL', 1)`)).rejects.toThrow('users_cbql_has_account');
    await expect(h.db.query(`INSERT INTO equipment_logs (equipment_id, related_incident_id, performed_at, content, result, performed_by)
      SELECT equipment_id, related_incident_id, performed_at, content, result, performed_by FROM equipment_logs LIMIT 1`)).rejects.toThrow('duplicate key');
  });
});
