import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api/client';
import { PrintLabelsDialog } from '../components/PrintLabelsDialog';
import { ErrorState, Loading, Pagination, StatusBadge } from '../components/ui';
import { SCOPE_LABELS } from '../lib/format';
import { useLoad } from '../lib/useLoad';

export function EquipmentListPage() {
  // Bộ lọc nằm trên thanh địa chỉ để bấm quay lại vẫn giữ nguyên danh sách.
  const [params, setParams] = useSearchParams();
  const department = params.get('department') ?? '';
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const [keyword, setKeyword] = useState(q);
  useEffect(() => setKeyword(q), [q]);

  // Giữ máy đã chọn khi chuyển trang hoặc đổi bộ lọc, để gom tem của nhiều đơn vị vào một lần in.
  const [selected, setSelected] = useState<number[]>([]);
  const [printing, setPrinting] = useState(false);

  const departments = useLoad(api.departments);
  const list = useLoad(useCallback((signal) => api.equipmentList({ department, q, page }, signal), [department, q, page]));

  function applyFilter(next: { department?: string; q?: string; page?: number }) {
    const merged = { department, q, page: 1, ...next };
    const query = new URLSearchParams();
    if (merged.department) query.set('department', merged.department);
    if (merged.q) query.set('q', merged.q);
    if (merged.page > 1) query.set('page', String(merged.page));
    setParams(query);
  }

  function search(event: FormEvent) {
    event.preventDefault();
    applyFilter({ q: keyword.trim() });
  }

  const pageIds = list.data?.items.map((item) => item.id) ?? [];
  const chosenOnPage = pageIds.filter((id) => selected.includes(id)).length;
  function select(ids: number[], on: boolean) {
    setSelected((current) => [...current.filter((id) => !ids.includes(id)), ...(on ? ids : [])]);
  }

  const filtered = Boolean(department || q);
  return (
    <>
      <div className="page-header">
        <h1>Danh mục thiết bị</h1>
        <Link className="button button-primary" to="/equipment/new">+ Thêm thiết bị</Link>
      </div>

      <form className="filters" onSubmit={search} role="search">
        <select aria-label="Lọc theo đơn vị" value={department} onChange={(e) => applyFilter({ department: e.target.value })}>
          <option value="">Tất cả đơn vị</option>
          {departments.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <input type="search" aria-label="Tìm thiết bị" placeholder="Tìm theo tên, mã số, vị trí…" maxLength={200}
          value={keyword} onChange={(e) => setKeyword(e.target.value)} />
        <button className="button">Tìm</button>
        {filtered && <button type="button" className="button" onClick={() => setParams({})}>Xóa bộ lọc</button>}
      </form>
      {departments.error && <ErrorState message={`Không tải được danh sách đơn vị. ${departments.error}`} onRetry={departments.reload} />}

      <div className="selection">
        <span role="status">{selected.length ? `Đã chọn ${selected.length} thiết bị` : 'Đánh dấu các thiết bị cần in tem'}</span>
        <button type="button" className="button" disabled={!selected.length} onClick={() => setPrinting(true)}>In tem</button>
        {selected.length > 0 && <button type="button" className="button" onClick={() => setSelected([])}>Bỏ chọn</button>}
      </div>
      {printing && <PrintLabelsDialog ids={selected} onClose={() => setPrinting(false)} />}

      {list.error ? <ErrorState message={list.error} onRetry={list.reload} />
        : !list.data ? <Loading />
        : list.data.total === 0 ? (
          <p className="state">{filtered ? 'Không có thiết bị nào khớp với bộ lọc.' : 'Danh mục chưa có thiết bị nào.'}</p>
        ) : (
          <div aria-busy={list.loading} className={list.loading ? 'refreshing' : undefined}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th className="check">
                      <label><input type="checkbox" aria-label="Chọn tất cả thiết bị trong trang" checked={chosenOnPage === pageIds.length}
                        ref={(box) => { if (box) box.indeterminate = chosenOnPage > 0 && chosenOnPage < pageIds.length; }}
                        onChange={(e) => select(pageIds, e.target.checked)} /></label>
                    </th>
                    <th>Mã số</th><th>Tên thiết bị</th><th>Đơn vị</th><th>Vị trí</th><th>Phạm vi</th><th>Tình trạng</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="check">
                        <label><input type="checkbox" aria-label={`Chọn ${item.name}, mã ${item.code}`} checked={selected.includes(item.id)}
                          onChange={(e) => select([item.id], e.target.checked)} /></label>
                      </td>
                      <td className="nowrap">{item.code}</td>
                      <td><Link to={`/equipment/${item.id}`}>{item.name}</Link></td>
                      <td>{item.departmentName}</td>
                      <td>{item.location}</td>
                      <td>{SCOPE_LABELS[item.scope]}</td>
                      <td className="nowrap"><StatusBadge status={item.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination {...list.data} onChange={(next) => applyFilter({ page: next })} />
          </div>
        )}
    </>
  );
}
