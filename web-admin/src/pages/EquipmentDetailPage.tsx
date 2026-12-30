import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { api, errorMessage } from '../api/client';
import type { Equipment } from '../api/types';
import { IncidentTable } from '../components/IncidentTable';
import { PrintLabelsDialog } from '../components/PrintLabelsDialog';
import { Alert, ConfirmDialog, ErrorState, Loading, Pagination, Row, StatusBadge } from '../components/ui';
import { FIELD_LABELS, SCOPE_LABELS, STATUS_LABELS, formatDate, formatDateTime, formatField } from '../lib/format';
import { useLoad } from '../lib/useLoad';

type Tab = 'logs' | 'changes' | 'incidents';
const TABS: { key: Tab; label: string }[] = [
  { key: 'logs', label: 'Lý lịch' },
  { key: 'changes', label: 'Các lần sửa hồ sơ' },
  { key: 'incidents', label: 'Phiếu báo hỏng' },
];

export function EquipmentDetailPage() {
  const [tab, setTab] = useState<Tab>('logs');
  const id = useParams().id!;
  const location = useLocation();
  const navigate = useNavigate();
  const [message, setMessage] = useState<string | null>((location.state as { message?: string } | null)?.message ?? null);
  const loaded = useLoad(useCallback((signal: AbortSignal) => api.equipment(id, signal), [id]));

  // Bỏ thông báo khỏi lịch sử trình duyệt để tải lại trang không hiện lại.
  useEffect(() => {
    if (location.state) navigate('.', { replace: true, state: null });
  }, [location.state, navigate]);

  if (loaded.error) return <ErrorState message={loaded.error} onRetry={loaded.reload} />;
  if (!loaded.data) return <Loading />;
  const item = loaded.data;

  return (
    <>
      <Link to="/equipment">← Danh mục thiết bị</Link>
      <div className="page-header">
        <h1>{item.name} <StatusBadge status={item.status} /></h1>
        <Link className="button button-primary" to={`/equipment/${item.id}/edit`}>Sửa hồ sơ</Link>
      </div>
      {message && <Alert kind="success">{message}</Alert>}

      <div className="detail">
        <section className="card">
          <h2>Thông tin hồ sơ</h2>
          <dl>
            <Row label={FIELD_LABELS.code!}>{item.code}</Row>
            <Row label={FIELD_LABELS.type!}>{item.type}</Row>
            <Row label={FIELD_LABELS.departmentName!}>{item.departmentName}</Row>
            <Row label={FIELD_LABELS.location!}>{item.location}</Row>
            <Row label={FIELD_LABELS.scope!}>{SCOPE_LABELS[item.scope]}</Row>
            <Row label={FIELD_LABELS.manufacturer!}>{item.manufacturer}</Row>
            <Row label={FIELD_LABELS.model!}>{item.model}</Row>
            <Row label={FIELD_LABELS.serialNumber!}>{item.serialNumber}</Row>
            <Row label={FIELD_LABELS.countryOfOrigin!}>{item.countryOfOrigin}</Row>
            <Row label={FIELD_LABELS.receivedAt!}>{formatDate(item.receivedAt)}</Row>
            <Row label={FIELD_LABELS.initialStatus!}>{STATUS_LABELS[item.initialStatus]}</Row>
            <Row label={FIELD_LABELS.acquisitionNote!}>{item.acquisitionNote}</Row>
            <Row label="Người lập hồ sơ">{item.createdBy.fullName}, {formatDateTime(item.createdAt)}</Row>
          </dl>
        </section>
        <QrCard equipment={item} onRotated={(next) => { loaded.setData(next); setMessage('Đã thay mã QR. Mã cũ không còn dùng được.'); }} />
      </div>

      <div className="tabs" role="tablist" aria-label="Lịch sử của thiết bị">
        {TABS.map(({ key, label }) => (
          <button key={key} type="button" role="tab" id={`tab-${key}`} aria-controls="tab-panel" aria-selected={tab === key}
            onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      <section className="card tab-panel" role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
        {tab === 'logs' && <EquipmentLog equipmentId={item.id} />}
        {tab === 'changes' && <ChangeHistory equipmentId={item.id} />}
        {tab === 'incidents' && <EquipmentIncidents equipmentId={item.id} />}
      </section>
    </>
  );
}

function QrCard({ equipment, onRotated }: { equipment: Equipment; onRotated: (next: Equipment) => void }) {
  const [image, setImage] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setImage(null);
    void QRCode.toDataURL(equipment.qrUrl, { width: 480, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => active && setImage(url));
    return () => { active = false; };
  }, [equipment.qrUrl]);

  async function rotate() {
    setBusy(true);
    setError(null);
    try {
      onRotated(await api.rotateQr(equipment.id));
      setAsking(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card qr">
      <h2>Mã QR</h2>
      {image ? <img src={image} alt={`Mã QR của ${equipment.name}`} data-qr-url={equipment.qrUrl} /> : <Loading />}
      <p className="qr-code">{equipment.qrCodeUuid}</p>
      <p>Cấp lúc {formatDateTime(equipment.qrIssuedAt)}</p>
      <div className="actions">
        <button type="button" className="button" onClick={() => setPrinting(true)}>In tem</button>
        <button type="button" className="button button-warning" onClick={() => { setError(null); setAsking(true); }}>Thay mã QR</button>
      </div>
      {printing && <PrintLabelsDialog ids={[equipment.id]} onClose={() => setPrinting(false)} />}
      {asking && (
        <ConfirmDialog title="Thay mã QR?" confirmLabel="Thay mã" busy={busy} error={error}
          onConfirm={rotate} onCancel={() => setAsking(false)}>
          <p>Mã đang dán trên máy sẽ hết hiệu lực ngay. Bạn cần in và dán tem mới cho <strong>{equipment.name}</strong>.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function EquipmentLog({ equipmentId }: { equipmentId: number }) {
  const [page, setPage] = useState(1);
  const logs = useLoad(useCallback((signal: AbortSignal) => api.equipmentLogs(equipmentId, page, signal), [equipmentId, page]));

  if (logs.error) return <ErrorState message={logs.error} onRetry={logs.reload} />;
  if (!logs.data) return <Loading />;
  if (logs.data.total === 0) return <p className="state">Thiết bị chưa có lần sửa chữa nào. Lý lịch được ghi khi đóng phiếu báo hỏng.</p>;
  return (
    <>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Ngày thực hiện</th><th>Nội dung</th><th>Kết quả</th><th>Người thực hiện</th><th>Mã phiếu</th></tr></thead>
          <tbody>
            {logs.data.items.map((item) => (
              <tr key={item.id}>
                <td className="nowrap">{formatDate(item.performedAt)}</td>
                <td className="prewrap">{item.content}</td>
                <td className="prewrap">{item.result}</td>
                <td>{item.performedBy}</td>
                <td className="nowrap"><Link to={`/incidents/${item.incidentId}`}>{item.incidentCode}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination {...logs.data} onChange={setPage} />
    </>
  );
}

function EquipmentIncidents({ equipmentId }: { equipmentId: number }) {
  const [page, setPage] = useState(1);
  const list = useLoad(useCallback(
    (signal: AbortSignal) => api.incidents({ equipment: String(equipmentId), page }, signal), [equipmentId, page]));

  if (list.error) return <ErrorState message={list.error} onRetry={list.reload} />;
  if (!list.data) return <Loading />;
  if (list.data.total === 0) return <p className="state">Thiết bị chưa có phiếu báo hỏng nào.</p>;
  return (
    <>
      <IncidentTable items={list.data.items} showEquipment={false} />
      <Pagination {...list.data} onChange={setPage} />
    </>
  );
}

function ChangeHistory({ equipmentId }: { equipmentId: number }) {
  const [page, setPage] = useState(1);
  const changes = useLoad(useCallback((signal: AbortSignal) => api.equipmentChanges(equipmentId, page, signal), [equipmentId, page]));

  if (changes.error) return <ErrorState message={changes.error} onRetry={changes.reload} />;
  if (!changes.data) return <Loading />;
  if (changes.data.total === 0) return <p className="state">Hồ sơ chưa được sửa lần nào.</p>;
  return (
    <>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Thời điểm</th><th>Người sửa</th><th>Nội dung</th><th>Lý do</th></tr></thead>
          <tbody>
            {changes.data.items.map((change) => (
              <tr key={change.id}>
                <td className="nowrap">{formatDateTime(change.createdAt)}</td>
                <td>{change.actorName}</td>
                <td>
                  <ul className="diff">
                    {Object.keys(change.after).filter((field) => FIELD_LABELS[field]).map((field) => (
                      <li key={field}>
                        {FIELD_LABELS[field]}: <del>{formatField(field, change.before[field])}</del> → <ins>{formatField(field, change.after[field])}</ins>
                      </li>
                    ))}
                  </ul>
                </td>
                <td>{change.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination {...changes.data} onChange={setPage} />
    </>
  );
}
