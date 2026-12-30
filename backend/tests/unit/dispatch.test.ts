import type { Queryable } from '../../src/db/database';
import { Equipment, type EquipmentProps, type EquipmentStatus } from '../../src/domain/equipment';
import { Incident, INCIDENT_STATUSES, type IncidentProps, type IncidentStatus } from '../../src/domain/incident';
import { retryDelaySeconds } from '../../src/domain/outbox';
import type { NotificationGateway, PushMessage } from '../../src/notifications/notificationGateway';
import { DispatchService } from '../../src/services/dispatchService';
import { NotificationWorker, type WorkerRepositories } from '../../src/services/notificationWorker';

const incidentWith = (extra: Partial<IncidentProps> = {}) => new Incident({
  id: 1, equipmentId: 9, status: 'DANG_SUA', sentOn: '2026-05-04', cause: 'Mòn trục', severity: 'NHO', handlingDirection: 'Tự sửa',
  performedAt: '2026-05-05', content: 'Thay trục', performedBy: 'Lê Thu Hà', result: 'Đạt', ...extra,
});
const equipmentWith = (extra: Partial<EquipmentProps> = {}) =>
  new Equipment({ id: 9, name: 'Máy in', status: 'SU_CO', scope: 'RIENG_DON_VI', departmentId: 2, ...extra } as EquipmentProps);

describe('TC-I4-01 Quy tắc nghiệp vụ', () => {
  test('canTransitionTo cho mọi cặp trạng thái', () => {
    const allowed = INCIDENT_STATUSES.flatMap((from) => INCIDENT_STATUSES
      .filter((to) => incidentWith({ status: from }).canTransitionTo(to)).map((to) => `${from}→${to}`));
    expect(allowed).toEqual(['MOI_TIEP_NHAN→DANG_SUA', 'DANG_SUA→DONG', 'DONG→DANG_SUA']);
  });

  test('canRestore chỉ đúng khi máy đang sự cố và không còn phiếu mở', () => {
    expect(equipmentWith().canRestore(0)).toBe(true);
    expect(equipmentWith().canRestore(1)).toBe(false);
    expect(equipmentWith({ status: 'HOAT_DONG' }).canRestore(0)).toBe(false);
  });

  test('isInScope theo phạm vi sử dụng', () => {
    expect(equipmentWith().isInScope({ departmentId: 2 })).toBe(true);
    expect(equipmentWith().isInScope({ departmentId: 3 })).toBe(false);
    expect(equipmentWith({ scope: 'DUNG_CHUNG' }).isInScope({ departmentId: 3 })).toBe(true);
  });

  test('thời gian chờ giữa các lần gửi tăng dần, tối đa 5 lần', () => {
    expect([1, 2, 3, 4, 5].map(retryDelaySeconds)).toEqual([30, 60, 120, 240, null]);
  });
});

describe('TC-I4-02 close() với kho dữ liệu và kênh đẩy giả', () => {
  test('ghi đúng một sự kiện; kênh đẩy chỉ được gọi khi giao dịch đóng phiếu đã xong', async () => {
    let inTransaction = false;
    let incidentStatus: IncidentStatus = 'DANG_SUA';
    let machineStatus: EquipmentStatus = 'SU_CO';
    const events: { id: string; equipmentId: number }[] = [];
    const log: string[] = [];
    const sent: PushMessage[] = [];

    const db = { transaction: async <T>(work: (tx: Queryable) => Promise<T>) => {
      inTransaction = true;
      try { return await work({ query: jest.fn() }); } finally { inTransaction = false; }
    } };
    const gateway: NotificationGateway = { send: async (messages) => {
      expect(inTransaction).toBe(false);
      sent.push(...messages);
      return messages.map(() => 'sent');
    } };
    const repositories = {
      incidents: {
        findById: async () => incidentWith({ status: incidentStatus }),
        lockById: async () => incidentWith({ status: incidentStatus }),
        close: async () => { incidentStatus = 'DONG'; return true; },
        countOpen: async () => 0,
        unnotifiedReporters: async () => [],
        markNotified: async () => undefined,
      },
      equipment: {
        lockById: async () => equipmentWith({ status: machineStatus }),
        setStatus: async (_tx: unknown, _id: number, status: EquipmentStatus) => { machineStatus = status; },
      },
      outbox: {
        add: async (_tx: unknown, event: { id: string; equipmentId: number }) => { events.push(event); },
        claimDue: async () => (events[0] ? { ...events[0], retries: 0 } : null),
        markSent: async () => { log.push('SENT'); },
      },
      users: { listActive: async () => [{ id: 5, departmentId: 2 }, { id: 6, departmentId: 3 }] },
      notifications: {
        existsForEvent: async () => false,
        addForEvent: async (_tx: unknown, _event: string, _equipment: number, content: string, users: number[]) => {
          log.push(`${content} → ${users.join()}`);
        },
        pendingPushes: async () => [{ notificationId: 1, content: 'Máy in đã dùng lại được', tokens: ['dien-thoai'] }],
        markPushed: async () => undefined,
      },
      devices: {},
    } as unknown as WorkerRepositories;
    const auditLogs = { add: jest.fn() };
    const service = new DispatchService(db, repositories.incidents, repositories.equipment,
      { copyFromIncident: jest.fn(), deleteByIncident: jest.fn(), list: jest.fn() }, repositories.outbox, auditLogs as never);

    await service.close(1, { id: 3 } as never);
    expect(events).toEqual([{ id: expect.any(String), equipmentId: 9 }]);
    expect(machineStatus).toBe('HOAT_DONG');
    expect(auditLogs.add).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(0);

    await new NotificationWorker(db, repositories, gateway).processNext();
    expect(sent).toHaveLength(1);
    expect(log).toEqual(['Máy in đã dùng lại được → 5', 'SENT']);
  });
});
