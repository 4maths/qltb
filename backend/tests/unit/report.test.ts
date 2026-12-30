import { checkImage } from '../../src/domain/image';
import type { AuditLogRepository } from '../../src/repositories/auditLogRepository';
import type { EquipmentRepository } from '../../src/repositories/equipmentRepository';
import type { IncidentRepository, NewIncident } from '../../src/repositories/incidentRepository';
import { IncidentService } from '../../src/services/incidentService';
import type { FileStorage } from '../../src/storage/fileStorage';
import { exe, jpeg, MB, png, webp } from '../helpers/images';

describe('TC-I3-01 Kiểm tra ảnh', () => {
  test('nhận JPG 2 MB, PNG, WEBP và ảnh đúng 5 MB', () => {
    expect(checkImage(jpeg(2 * MB))).toBe('image/jpeg');
    expect(checkImage(png())).toBe('image/png');
    expect(checkImage(webp())).toBe('image/webp');
    expect(checkImage(jpeg(5 * MB))).toBe('image/jpeg');
  });

  test('từ chối ảnh quá 5 MB, tệp .exe đổi tên và tệp rỗng', () => {
    expect(checkImage(jpeg(5 * MB + 1))).toBeNull();
    expect(checkImage(exe())).toBeNull();
    expect(checkImage(Buffer.alloc(0))).toBeNull();
    expect(checkImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
  });
});

describe('TC-I3-02 Giới hạn 3 phiếu trong 10 phút', () => {
  const MACHINE_A = '11111111-1111-4111-8111-111111111111';
  const MACHINE_B = '22222222-2222-4222-8222-222222222222';
  const REPORTER = 7;
  let clock = new Date('2026-05-04T08:00:00Z').getTime();
  const saved: (NewIncident & { createdAt: Date })[] = [];
  const files = new Set<string>();

  const incidents = {
    findByRequestId: async (id: string) => {
      const index = saved.findIndex((item) => item.requestId === id);
      return index < 0 ? null : { code: `SC-${index}`, reportedBy: saved[index]!.reportedBy };
    },
    recentReportTimes: async (_tx: unknown, reportedBy: number, equipmentId: number) => saved
      .filter((item) => item.reportedBy === reportedBy && item.equipmentId === equipmentId
        && item.createdAt.getTime() > clock - 10 * 60_000)
      .map((item) => item.createdAt).reverse(),
    insert: async (_tx: unknown, incident: NewIncident) => {
      saved.push({ ...incident, createdAt: new Date(clock) });
      return { id: saved.length, code: `SC-${saved.length - 1}` };
    },
    addAttachment: async () => undefined,
  } as unknown as IncidentRepository;
  const equipment = {
    findPublicByQr: async () => ({}),
    lockByQr: async (_tx: unknown, uuid: string) => (uuid === MACHINE_A ? 1 : 2),
    setStatus: async () => undefined,
  } as unknown as EquipmentRepository;
  const storage: FileStorage = {
    save: async () => { const key = `tep-${files.size}`; files.add(key); return key; },
    read: async () => null,
    delete: async (key) => { files.delete(key); },
  };
  const service = new IncidentService({ transaction: (work) => work({ query: jest.fn() }) }, incidents, equipment, storage, {} as AuditLogRepository);
  const report = (qrUuid: string, requestId: string) => service.report(REPORTER, {
    qrUuid, requestId, issueType: 'KHAC', description: 'Hỏng', detectedAt: new Date(clock),
  }, jpeg());

  test('phiếu thứ tư bị từ chối kèm giờ được gửi lại; máy khác và lần gửi trùng không bị ảnh hưởng', async () => {
    for (const id of ['a', 'b', 'c']) {
      expect((await report(MACHINE_A, id)).created).toBe(true);
      clock += 60_000;
    }
    await expect(report(MACHINE_A, 'd')).rejects.toMatchObject({
      status: 429, fields: { retryAt: '2026-05-04T08:10:00.000Z' },
      message: 'Bạn đã gửi nhiều báo hỏng cho thiết bị này. Vui lòng thử lại sau ít phút.',
    });
    // Ảnh của lần bị từ chối không được để lại.
    expect(files.size).toBe(3);
    expect(await report(MACHINE_A, 'a')).toEqual({ code: 'SC-0', created: false });
    expect((await report(MACHINE_B, 'e')).created).toBe(true);
    clock = new Date('2026-05-04T08:10:00Z').getTime();
    expect((await report(MACHINE_A, 'd')).created).toBe(true);
  });
});
