import { randomUUID } from 'node:crypto';
import { Equipment, type EquipmentProps } from '../../src/domain/equipment';
import { LabelPipeline } from '../../src/services/labelPipeline';
import { parse } from '../../src/validation/common';
import { labelsSchema } from '../../src/validation/schemas';
import { decodeQrCodes, pageCount } from '../helpers/pdfLabels';

const machines = Array.from({ length: 25 }, (_, index) => new Equipment({
  id: index + 1, name: `Máy số ${index + 1}`, departmentName: 'Phòng Quản lý chất lượng thuốc', qrCodeUuid: randomUUID(),
} as EquipmentProps));
const urlOf = (id: number) => `https://qltb.example.vn/qr/${machines[id - 1]!.props.qrCodeUuid}`;
// Kho dữ liệu trả về không theo thứ tự yêu cầu.
const pipeline = new LabelPipeline(
  { findByIds: async (ids) => machines.filter((machine) => ids.includes(machine.props.id)).reverse() }, 'qltb.example.vn');
const allIds = machines.map((machine) => machine.props.id);

describe('TC-I5-01 Xuất tem', () => {
  test.each(['SMALL', 'LARGE'] as const)('3 thiết bị khổ %s: PDF có 3 mã QR đúng đường dẫn, đúng thứ tự chọn', async (size) => {
    const pdf = await pipeline.export([3, 1, 2, 1], size);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(decodeQrCodes(pdf)).toEqual([3, 1, 2].map(urlOf));
    expect(pageCount(pdf)).toBe(1);
  });

  test('nhiều tem tự sang trang: 21 tem nhỏ hoặc 8 tem lớn một trang A4', async () => {
    const [small, large] = await Promise.all([pipeline.export(allIds, 'SMALL'), pipeline.export(allIds, 'LARGE')]);
    expect([pageCount(small), pageCount(large)]).toEqual([2, 4]);
    expect(large.toString('latin1')).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(decodeQrCodes(small)).toEqual(allIds.map(urlOf));
  });

  test('tên rất dài không làm tràn sang trang khác', async () => {
    const long = new Equipment({ ...machines[0]!.props, name: 'Hệ thống máy quang phổ '.repeat(9), departmentName: 'Phòng '.repeat(30) });
    for (const size of ['SMALL', 'LARGE'] as const) {
      expect(pageCount(await new LabelPipeline({ findByIds: async () => [long] }, 'x.vn').export([1], size))).toBe(1);
    }
  });

  test('khổ không tồn tại, thiếu máy, quá nhiều máy: 400; máy không có trong danh mục: 404', async () => {
    const fieldsOf = (input: object) => {
      try { return parse(labelsSchema, input); } catch (error) { return error; }
    };
    expect(fieldsOf({ ids: '1', layout: 'A5' })).toMatchObject({ status: 400, fields: { layout: 'Khổ tem không hợp lệ.' } });
    expect(fieldsOf({ layout: 'SMALL' })).toMatchObject({ status: 400 });
    expect(fieldsOf({ ids: '1,x', layout: 'SMALL' })).toMatchObject({ status: 400 });
    expect(fieldsOf({ ids: Array(201).fill(1).join(), layout: 'SMALL' })).toMatchObject({ status: 400 });
    expect(fieldsOf({ ids: '1,2', layout: 'LARGE' })).toEqual({ ids: [1, 2], layout: 'LARGE' });
    await expect(pipeline.export([1, 99], 'SMALL')).rejects.toMatchObject({ status: 404 });
  });
});
