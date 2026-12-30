import { AppError } from '../../src/errors';
import { isUuidV4, parse, todayInVietnam } from '../../src/validation/common';
import { createEquipmentSchema, updateEquipmentSchema } from '../../src/validation/schemas';

const valid = {
  code: ' TT-1 ', name: 'Máy in', type: 'Máy in', countryOfOrigin: 'Việt Nam', receivedAt: '2022-06-01',
  location: 'Tầng 2', scope: 'DUNG_CHUNG', departmentId: 1, initialStatus: 'HOAT_DONG',
};

function fieldsOf(run: () => unknown): Record<string, string> {
  try {
    run();
  } catch (error) {
    return (error as AppError).fields ?? {};
  }
  throw new Error('Phải báo lỗi');
}

describe('Kiểm tra dữ liệu hồ sơ', () => {
  test('ngày hôm nay tính theo giờ Việt Nam', () => {
    expect(todayInVietnam(new Date('2026-12-30T16:59:00Z'))).toBe('2026-12-30');
    expect(todayInVietnam(new Date('2026-12-30T17:00:00Z'))).toBe('2026-12-31');
  });

  test('cắt khoảng trắng, chuẩn hóa dấu tiếng Việt, ô trống tùy chọn thành null', () => {
    const data = parse(createEquipmentSchema, { ...valid, name: 'Máy in'.normalize('NFD'), model: '  ' });
    expect(data).toMatchObject({ code: 'TT-1', name: 'Máy in'.normalize('NFC'), model: null, manufacturer: null });
  });

  test('chỉ rõ mọi trường bắt buộc còn thiếu', () => {
    expect(Object.keys(fieldsOf(() => parse(createEquipmentSchema, {}))).sort()).toEqual(
      ['code', 'countryOfOrigin', 'departmentId', 'initialStatus', 'location', 'name', 'receivedAt', 'scope', 'type']);
  });

  test.each([
    ['receivedAt', '2999-01-01'], ['receivedAt', '2023-02-30'], ['receivedAt', ''], ['type', 'Tủ lạnh'],
    ['scope', 'KHAC'], ['name', '   '], ['name', 'a\u0000b'], ['name', 'x'.repeat(201)], ['departmentId', '1'],
  ])('từ chối %s = %j', (field, value) => {
    expect(fieldsOf(() => parse(createEquipmentSchema, { ...valid, [field]: value }))).toHaveProperty(field);
  });

  test.each(['code', 'qrCodeUuid', 'status', 'initialStatus', 'createdBy'])('không cho sửa %s', (field) => {
    expect(fieldsOf(() => parse(updateEquipmentSchema, { reason: 'Lý do', [field]: 'x' }))).toHaveProperty(field);
  });

  test('chỉ nhận UUID phiên bản 4', () => {
    expect(isUuidV4('3f2a9c1e-1111-4222-8333-444455556666')).toBe(true);
    expect(isUuidV4('3f2a9c1e-1111-1222-8333-444455556666')).toBe(false);
    expect(isUuidV4('abc')).toBe(false);
  });
});
