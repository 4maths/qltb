import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api/client';
import { IncidentTable } from '../components/IncidentTable';
import { ErrorState, Loading, Pagination } from '../components/ui';
import { INCIDENT_STATUS_LABELS } from '../lib/format';
import { useLoad } from '../lib/useLoad';

export function IncidentListPage() {
  // Bộ lọc nằm trên thanh địa chỉ để bấm quay lại vẫn giữ nguyên danh sách.
  const [params, setParams] = useSearchParams();
  const department = params.get('department') ?? '';
  const status = params.get('status') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const departments = useLoad(api.departments);
  const list = useLoad(useCallback(
    (signal: AbortSignal) => api.incidents({ department, status, from, to, page }, signal), [department, status, from, to, page]));

  function applyFilter(next: Record<string, string>) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ department, status, from, to, ...next })) if (value) query.set(key, value);
    setParams(query);
  }

  const filtered = Boolean(department || status || from || to);
  return (
    <>
      <div className="page-header"><h1>Phiếu báo hỏng</h1></div>
      <div className="filters" role="search">
        <select aria-label="Lọc theo đơn vị" value={department} onChange={(e) => applyFilter({ department: e.target.value })}>
          <option value="">Tất cả đơn vị</option>
          {departments.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select aria-label="Lọc theo trạng thái" value={status} onChange={(e) => applyFilter({ status: e.target.value })}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(INCIDENT_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <label className="date">Từ ngày <input type="date" value={from} max={to || undefined} onChange={(e) => applyFilter({ from: e.target.value })} /></label>
        <label className="date">Đến ngày <input type="date" value={to} min={from || undefined} onChange={(e) => applyFilter({ to: e.target.value })} /></label>
        {filtered && <button type="button" className="button" onClick={() => setParams({})}>Xóa bộ lọc</button>}
      </div>
      {departments.error && <ErrorState message={`Không tải được danh sách đơn vị. ${departments.error}`} onRetry={departments.reload} />}

      {list.error ? <ErrorState message={list.error} onRetry={list.reload} />
        : !list.data ? <Loading />
        : list.data.total === 0 ? (
          <p className="state">{filtered ? 'Không có phiếu nào khớp với bộ lọc.' : 'Chưa có phiếu báo hỏng nào.'}</p>
        ) : (
          <div aria-busy={list.loading} className={list.loading ? 'refreshing' : undefined}>
            <IncidentTable items={list.data.items} />
            <Pagination {...list.data} onChange={(next) => applyFilter({ page: next > 1 ? String(next) : '' })} />
          </div>
        )}
    </>
  );
}
