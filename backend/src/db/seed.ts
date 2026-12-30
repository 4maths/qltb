import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Database, Queryable } from './database';

// Mọi tên người và số điện thoại dưới đây là hư cấu.
const DEPARTMENTS = ['Văn phòng Cục', 'Phòng Đăng ký thuốc', 'Phòng Quản lý chất lượng thuốc', 'Phòng Pháp chế'];

interface SeedUser {
  code: string; name: string; phone: string; dept: string;
  username?: string; active?: boolean;
}
const USERS: SeedUser[] = [
  { code: 'CB-0001', name: 'Nguyễn Minh Quân', phone: '0900000001', dept: 'Văn phòng Cục', username: 'vpc.quanly' },
  { code: 'CB-0002', name: 'Lê Thu Hà', phone: '0900000002', dept: 'Văn phòng Cục', username: 'vpc.thietbi' },
  { code: 'NV-0101', name: 'Trần Văn An', phone: '0900000101', dept: 'Văn phòng Cục' },
  { code: 'NV-0102', name: 'Phạm Thị Bình', phone: '0900000102', dept: 'Văn phòng Cục' },
  { code: 'NV-0201', name: 'Hoàng Đức Cường', phone: '0900000201', dept: 'Phòng Đăng ký thuốc' },
  { code: 'NV-0202', name: 'Vũ Ngọc Diệp', phone: '0900000202', dept: 'Phòng Đăng ký thuốc' },
  { code: 'NV-0203', name: 'Đỗ Quang Huy', phone: '0900000203', dept: 'Phòng Đăng ký thuốc' },
  { code: 'NV-0301', name: 'Bùi Thanh Lam', phone: '0900000301', dept: 'Phòng Quản lý chất lượng thuốc' },
  { code: 'NV-0302', name: 'Ngô Hải Nam', phone: '0900000302', dept: 'Phòng Quản lý chất lượng thuốc' },
  { code: 'NV-0401', name: 'Đặng Thùy Trang', phone: '0900000401', dept: 'Phòng Pháp chế' },
  { code: 'NV-0402', name: 'Phan Văn Khôi', phone: '0900000402', dept: 'Phòng Pháp chế', active: false },
];

type Status = 'HOAT_DONG' | 'SU_CO';
type Scope = 'DUNG_CHUNG' | 'RIENG_DON_VI';
// mã số, tên, loại, hãng, model, sê-ri, nước, ngày nhận, nguồn, vị trí, phạm vi, đơn vị, tình trạng
type SeedEquipment = [string, string, string, string, string, string, string, string, string | null, string, Scope, string, Status];
const EQUIPMENT: SeedEquipment[] = [
  ['TT-2022-014', 'Máy tính Dell OptiPlex 7090', 'Máy tính', 'Dell', 'OptiPlex 7090', 'DL7090-0014', 'Malaysia', '2022-05-10', 'Mua sắm, HĐ-0198', 'Phòng 302, nhà A', 'RIENG_DON_VI', 'Phòng Đăng ký thuốc', 'HOAT_DONG'],
  ['TT-2022-015', 'Máy in HP LaserJet M404', 'Máy in', 'HP', 'M404dn', 'HPM404-0015', 'Việt Nam', '2022-06-01', 'Mua sắm, HĐ-0215', 'Hành lang tầng 2', 'DUNG_CHUNG', 'Văn phòng Cục', 'SU_CO'],
  ['TT-2022-016', 'Máy photocopy Ricoh IM 3500', 'Máy photocopy', 'Ricoh', 'IM 3500', 'RC3500-0016', 'Thái Lan', '2022-06-15', 'Mua sắm, HĐ-0215', 'Phòng in tầng 1', 'DUNG_CHUNG', 'Văn phòng Cục', 'HOAT_DONG'],
  ['TT-2023-003', 'Điều hòa Daikin 18000 BTU', 'Điều hòa', 'Daikin', 'FTKB50', 'DK50-0003', 'Việt Nam', '2023-03-20', 'Mua sắm, HĐ-0031', 'Phòng họp tầng 3', 'DUNG_CHUNG', 'Văn phòng Cục', 'HOAT_DONG'],
  ['TT-2023-008', 'Máy tính HP ProDesk 400', 'Máy tính', 'HP', 'ProDesk 400 G7', 'HP400-0008', 'Trung Quốc', '2023-04-12', null, 'Phòng 305, nhà A', 'RIENG_DON_VI', 'Phòng Quản lý chất lượng thuốc', 'SU_CO'],
  ['TT-2023-011', 'Máy in Canon LBP226', 'Máy in', 'Canon', 'LBP226dw', 'CN226-0011', 'Việt Nam', '2023-08-02', 'Mua sắm, HĐ-0102', 'Phòng 401, nhà A', 'RIENG_DON_VI', 'Phòng Pháp chế', 'HOAT_DONG'],
  ['TT-2024-002', 'Điện thoại bàn Panasonic KX-TS500', 'Điện thoại', 'Panasonic', 'KX-TS500', 'PN500-0002', 'Malaysia', '2024-01-18', 'Điều chuyển, BB-0007', 'Phòng 302, nhà A', 'RIENG_DON_VI', 'Phòng Đăng ký thuốc', 'HOAT_DONG'],
  ['TT-2024-005', 'Máy tính Lenovo ThinkCentre M70', 'Máy tính', 'Lenovo', 'M70s', 'LN70-0005', 'Trung Quốc', '2024-02-26', 'Mua sắm, HĐ-0019', 'Phòng 303, nhà A', 'RIENG_DON_VI', 'Phòng Đăng ký thuốc', 'SU_CO'],
  ['TT-2024-009', 'Đèn điện hội trường Philips', 'Đèn điện', 'Philips', 'RC048B', 'PL048-0009', 'Việt Nam', '2024-05-06', null, 'Hội trường tầng 1', 'DUNG_CHUNG', 'Văn phòng Cục', 'HOAT_DONG'],
  ['TT-2025-001', 'Máy chiếu Epson EB-X51', 'Khác', 'Epson', 'EB-X51', 'EP51-0001', 'Philippines', '2025-01-09', 'Mua sắm, HĐ-0004', 'Phòng họp tầng 3', 'DUNG_CHUNG', 'Văn phòng Cục', 'HOAT_DONG'],
];

interface SeedIncident {
  equipment: string; reporter: string; issue: string; description: string; daysAgo: number;
  status: 'MOI_TIEP_NHAN' | 'DANG_SUA' | 'DONG';
  handler?: string; cause?: string; severity?: 'NHO' | 'LON'; direction?: string;
  content?: string; performedBy?: string; result?: string;
}
const INCIDENTS: SeedIncident[] = [
  { equipment: 'TT-2022-016', reporter: 'NV-0301', issue: 'CO_KHI', description: 'Máy kéo giấy bị lệch, bản sao bị xiên.', daysAgo: 20, status: 'DONG', handler: 'CB-0001', cause: 'Trục cuốn giấy bị mòn', severity: 'NHO', direction: 'Tự khắc phục', content: 'Thay trục cuốn giấy', performedBy: 'Nguyễn Minh Quân', result: 'Sao thử 50 trang, đạt' },
  { equipment: 'TT-2022-014', reporter: 'NV-0201', issue: 'PHAN_MEM', description: 'Máy khởi động rất chậm, hay treo.', daysAgo: 12, status: 'DONG', handler: 'CB-0002', cause: 'Ổ cứng gần đầy, nhiều phần mềm khởi động cùng máy', severity: 'NHO', direction: 'Tự khắc phục', content: 'Dọn ổ đĩa, tắt phần mềm thừa', performedBy: 'Lê Thu Hà', result: 'Máy khởi động dưới 40 giây' },
  { equipment: 'TT-2022-015', reporter: 'NV-0101', issue: 'CO_KHI', description: 'Kẹt giấy khay 2.', daysAgo: 2, status: 'DANG_SUA', handler: 'CB-0001', cause: 'Bánh xe kéo giấy khay 2 bị mòn', severity: 'NHO', direction: 'Chờ linh kiện thay thế' },
  { equipment: 'TT-2022-015', reporter: 'NV-0202', issue: 'MANG_KET_NOI', description: 'Không in được qua mạng.', daysAgo: 1, status: 'MOI_TIEP_NHAN' },
  { equipment: 'TT-2024-005', reporter: 'NV-0203', issue: 'DIEN_TU', description: 'Màn hình nhấp nháy rồi tắt.', daysAgo: 1, status: 'MOI_TIEP_NHAN' },
];

async function insertReturningId(tx: Queryable, sql: string, params: unknown[]): Promise<number> {
  const { rows } = await tx.query<{ id: number }>(sql, params);
  return rows[0]!.id;
}

/** Nạp dữ liệu mẫu vào cơ sở dữ liệu trống. Trả về false nếu đã có dữ liệu. */
export async function seed(db: Database, adminPassword: string): Promise<boolean> {
  const passwordHash = await bcrypt.hash(adminPassword, 10);

  return db.transaction(async (tx) => {
    await tx.query('LOCK TABLE departments IN EXCLUSIVE MODE');
    const existing = await tx.query('SELECT 1 FROM departments LIMIT 1');
    if (existing.rowCount) return false;

    const departments = new Map<string, number>();
    for (const name of DEPARTMENTS) {
      departments.set(name, await insertReturningId(tx, 'INSERT INTO departments (name) VALUES ($1) RETURNING id', [name]));
    }

    const users = new Map<string, number>();
    for (const user of USERS) {
      users.set(user.code, await insertReturningId(tx,
        `INSERT INTO users (employee_code, full_name, phone, role, is_active, username, password_hash, department_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [user.code, user.name, user.phone, user.username ? 'CBQL' : 'NHAN_VIEN', user.active ?? true,
          user.username ?? null, user.username ? passwordHash : null, departments.get(user.dept)]));
    }

    const creator = users.get('CB-0001')!;
    const audit = (actor: number, action: string, type: string, id: number, diff: unknown, daysAgo: number) => tx.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, diff_json, created_at)
       VALUES ($1, $2, $3, $4, $5, now() - make_interval(days => $6))`,
      [actor, action, type, id, JSON.stringify(diff), daysAgo]);

    const equipment = new Map<string, number>();
    for (const [code, name, type, maker, model, serial, country, receivedAt, note, location, scope, dept, status] of EQUIPMENT) {
      const id = await insertReturningId(tx,
        `INSERT INTO equipment (code, qr_code_uuid, qr_issued_at, name, type, manufacturer, model, serial_number,
           country_of_origin, received_at, acquisition_note, location, scope, department_id,
           initial_status, status, created_by, created_at)
         VALUES ($1, $2, now() - interval '30 days', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
           $14, $15, $16, now() - interval '30 days') RETURNING id`,
        [code, randomUUID(), name, type, maker, model, serial, country, receivedAt, note, location, scope,
          departments.get(dept), code === 'TT-2023-008' ? 'SU_CO' : 'HOAT_DONG', status, creator]);
      equipment.set(code, id);
      await audit(creator, 'CREATE_EQUIPMENT', 'EQUIPMENT', id, { before: null, after: { code, name } }, 30);
    }

    const counters = new Map<string, number>();
    for (const item of INCIDENTS) {
      const equipmentId = equipment.get(item.equipment)!;
      const handler = item.handler ? users.get(item.handler)! : null;
      const closed = item.status === 'DONG';
      const { rows } = await tx.query<{ year: string }>(
        `SELECT to_char((now() - make_interval(days => $1)) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY') AS year`, [item.daysAgo]);
      const year = rows[0]!.year;
      const serial = (counters.get(year) ?? 0) + 1;
      counters.set(year, serial);

      const id = await insertReturningId(tx,
        `INSERT INTO incidents (code, request_id, equipment_id, reported_by, issue_type, description,
           detected_at, created_at, status, handled_by, cause, severity, handling_direction,
           performed_at, content, performed_by, result, notified_at)
         SELECT $1, $2, $3, $4, $5, $6, t.sent - interval '10 minutes', t.sent, $8, $9, $10, $11, $12,
           CASE WHEN $13 THEN (t.sent AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1 END,
           $14, $15, $16, CASE WHEN $13 THEN t.sent + interval '1 day' END
         FROM (SELECT now() - make_interval(days => $7) AS sent) t RETURNING id`,
        [`SC-${year}-${String(serial).padStart(4, '0')}`, randomUUID(), equipmentId, users.get(item.reporter),
          item.issue, item.description, item.daysAgo, item.status, handler, item.cause ?? null,
          item.severity ?? null, item.direction ?? null, closed, item.content ?? null,
          item.performedBy ?? null, item.result ?? null]);

      if (handler) {
        await audit(handler, 'ACCEPT_INCIDENT', 'INCIDENT', id,
          { before: { status: 'MOI_TIEP_NHAN' }, after: { status: 'DANG_SUA' } }, item.daysAgo);
      }
      if (closed) {
        await audit(handler!, 'CLOSE_INCIDENT', 'INCIDENT', id,
          { before: { status: 'DANG_SUA' }, after: { status: 'DONG' } }, item.daysAgo - 1);
        await tx.query(
          `INSERT INTO equipment_logs (equipment_id, related_incident_id, performed_at, content, result, performed_by)
           SELECT equipment_id, id, performed_at, content, result, performed_by FROM incidents WHERE id = $1`, [id]);

        // Máy đã phục hồi: sự kiện đã gửi và thông báo cho đúng người trong phạm vi.
        const eventId = randomUUID();
        await tx.query(
          `INSERT INTO outbox_events (id, event_type, payload, status, created_at)
           VALUES ($1, 'EquipmentRestoredToActive', $2, 'SENT', now() - make_interval(days => $3))`,
          [eventId, JSON.stringify({ equipmentId }), item.daysAgo - 1]);
        await tx.query(
          `INSERT INTO notifications (event_id, user_id, equipment_id, content, created_at)
           SELECT $1, u.id, e.id, e.name || ' đã dùng lại được', now() - make_interval(days => $4)
           FROM equipment e JOIN users u ON u.is_active
             AND (e.scope = 'DUNG_CHUNG' OR u.department_id = e.department_id OR u.id = $3)
           WHERE e.id = $2`, [eventId, equipmentId, users.get(item.reporter), item.daysAgo - 1]);
      }
    }
    return true;
  });
}
