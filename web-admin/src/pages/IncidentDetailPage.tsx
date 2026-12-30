import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError, api, errorMessage } from '../api/client';
import type { Incident, IncidentResult, Severity } from '../api/types';
import { Alert, ConfirmDialog, ErrorState, Field, IncidentBadge, Loading, Row, StatusBadge } from '../components/ui';
import { ISSUE_TYPE_LABELS, SEVERITY_LABELS, dateInVietnam, formatDate, formatDateTime, todayInVietnam } from '../lib/format';
import { useLoad } from '../lib/useLoad';

type Notice = { kind: 'error' | 'success'; text: string } | null;

export function IncidentDetailPage() {
  const id = useParams().id!;
  const loaded = useLoad(useCallback((signal: AbortSignal) => api.incident(id, signal), [id]));
  const [notice, setNotice] = useState<Notice>(null);
  const { setData, reload } = loaded;

  if (loaded.error) return <ErrorState message={loaded.error} onRetry={reload} />;
  if (!loaded.data) return <Loading />;
  const incident = loaded.data;

  function done(next: Incident, text: string) {
    setData(next);
    setNotice({ kind: 'success', text });
  }

  /** Người khác vừa đổi phiếu: báo cho người dùng và tải lại. Trả về true nếu đã xử lý lỗi. */
  function handleConflict(error: unknown): boolean {
    if (!(error instanceof ApiError) || error.status !== 409) return false;
    const reloaded = 'Dữ liệu mới nhất đã được tải lại';
    setNotice({ kind: 'error', text: error.message.includes(reloaded) ? error.message : `${error.message} ${reloaded}.` });
    reload();
    return true;
  }

  const actions = { done, handleConflict, fail: (text: string) => setNotice({ kind: 'error', text }), clear: () => setNotice(null) };
  // Kết quả trên máy chủ đổi thì biểu mẫu nạp lại theo giá trị mới.
  const formKey = JSON.stringify([incident.id, incident.status, toResult(incident)]);
  return (
    <>
      <Link to="/incidents">← Phiếu báo hỏng</Link>
      <div className="page-header"><h1>{incident.code} <IncidentBadge status={incident.status} /></h1></div>
      {notice && <Alert kind={notice.kind}>{notice.text}</Alert>}

      <div className="incident">
        <div>
          <section className="card">
            <h2>Nội dung báo hỏng</h2>
            <dl>
              <Row label="Thiết bị"><Link to={`/equipment/${incident.equipment.id}`}>{incident.equipment.name}</Link></Row>
              <Row label="Mã số">{incident.equipment.code}</Row>
              <Row label="Tình trạng máy"><StatusBadge status={incident.equipment.status} /></Row>
              <Row label="Đơn vị">{incident.equipment.departmentName}</Row>
              <Row label="Vị trí">{incident.equipment.location}</Row>
              <Row label="Loại sự cố">{ISSUE_TYPE_LABELS[incident.issueType]}</Row>
              <Row label="Mô tả"><span className="prewrap">{incident.description}</span></Row>
              <Row label="Phát hiện lúc">{formatDateTime(incident.detectedAt)}</Row>
              <Row label="Gửi lúc">{formatDateTime(incident.createdAt)}</Row>
              <Row label="Người báo">{incident.reporter.fullName}, {incident.reporter.departmentName}</Row>
              <Row label="Số điện thoại"><a href={`tel:${incident.reporter.phone}`}>{incident.reporter.phone}</a></Row>
            </dl>
          </section>
          <section className="card">
            <h2>Ảnh</h2>
            {incident.attachments.length
              ? incident.attachments.map((item) => <Photo key={item.id} incidentId={incident.id} attachmentId={item.id} />)
              : <p className="state">Người báo không gửi ảnh.</p>}
          </section>
        </div>

        <div>
          <section className="card">
            <h2>Xử lý</h2>
            {incident.status === 'MOI_TIEP_NHAN' && <AcceptPanel incident={incident} {...actions} />}
            {incident.status === 'DANG_SUA' && <ResultForm key={formKey} incident={incident} {...actions} />}
            {incident.status === 'DONG' && <ClosedPanel incident={incident} {...actions} />}
          </section>
          {incident.reopenings.length > 0 && <ReopenHistory incident={incident} />}
        </div>
      </div>
    </>
  );
}

interface PanelProps {
  incident: Incident;
  done: (next: Incident, text: string) => void;
  handleConflict: (error: unknown) => boolean;
  fail: (text: string) => void;
  clear: () => void;
}

function AcceptPanel({ incident, done, handleConflict, fail, clear }: PanelProps) {
  const [busy, setBusy] = useState(false);
  async function accept() {
    setBusy(true);
    clear();
    try {
      done(await api.acceptIncident(incident.id), 'Bạn đã tiếp nhận phiếu này.');
    } catch (error) {
      if (!handleConflict(error)) fail(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>Phiếu chưa có người tiếp nhận.</p>
      <button type="button" className="button button-primary" disabled={busy} onClick={accept}>{busy ? 'Đang xử lý…' : 'Tiếp nhận'}</button>
    </>
  );
}

const toResult = ({ cause, severity, handlingDirection, performedAt, content, performedBy, result }: Incident): IncidentResult =>
  ({ cause, severity, handlingDirection, performedAt, content, performedBy, result });

function ResultForm({ incident, done, handleConflict, fail, clear }: PanelProps) {
  const [form, setForm] = useState(() => toResult(incident));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  function change<K extends keyof IncidentResult>(field: K, value: string) {
    setForm((current) => ({ ...current, [field]: value || null }));
    setErrors(({ [field]: _old, ...rest }) => rest);
  }

  async function run(work: () => Promise<Incident>, message: string) {
    setBusy(true);
    clear();
    setErrors({});
    try {
      done(await work(), message);
    } catch (error) {
      setAsking(false);
      setBusy(false);
      if (handleConflict(error)) return;
      if (error instanceof ApiError) setErrors(error.fields);
      fail(errorMessage(error));
      return;
    }
    setBusy(false);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run(() => api.saveIncidentResult(incident.id, form), 'Đã lưu nội dung xử lý.');
  }

  // Lưu nội dung đang nhập rồi mới đóng, để không mất phần chưa bấm Lưu.
  const close = () => run(async () => {
    await api.saveIncidentResult(incident.id, form);
    return api.closeIncident(incident.id);
  }, 'Đã đóng phiếu.');

  return (
    <form onSubmit={save} noValidate>
      <p>Người tiếp nhận: <strong>{incident.handlerName}</strong>. Có thể lưu từng phần, ghi đủ các mục thì đóng được phiếu.</p>
      <Field label="Nguyên nhân" error={errors.cause}>
        {(props) => <textarea {...props} rows={2} maxLength={2000} value={form.cause ?? ''} onChange={(e) => change('cause', e.target.value)} />}
      </Field>
      <Field label="Mức độ" error={errors.severity}>
        {(props) => (
          <select {...props} value={form.severity ?? ''} onChange={(e) => change('severity', e.target.value)}>
            <option value="">Chọn mức độ</option>
            {(Object.keys(SEVERITY_LABELS) as Severity[]).map((value) => <option key={value} value={value}>{SEVERITY_LABELS[value]}</option>)}
          </select>
        )}
      </Field>
      <Field label="Hướng xử lý" error={errors.handlingDirection}>
        {(props) => <textarea {...props} rows={2} maxLength={2000} value={form.handlingDirection ?? ''} onChange={(e) => change('handlingDirection', e.target.value)} />}
      </Field>
      <Field label="Ngày thực hiện" error={errors.performedAt}>
        {(props) => (
          <input {...props} type="date" min={dateInVietnam(new Date(incident.createdAt))} max={todayInVietnam()}
            value={form.performedAt ?? ''} onChange={(e) => change('performedAt', e.target.value)} />
        )}
      </Field>
      <Field label="Nội dung sửa chữa" error={errors.content}>
        {(props) => <textarea {...props} rows={3} maxLength={5000} value={form.content ?? ''} onChange={(e) => change('content', e.target.value)} />}
      </Field>
      <Field label="Người thực hiện" error={errors.performedBy} hint="Tên cán bộ hoặc đơn vị sửa chữa">
        {(props) => <input {...props} maxLength={150} value={form.performedBy ?? ''} onChange={(e) => change('performedBy', e.target.value)} />}
      </Field>
      <Field label="Kết quả" error={errors.result}>
        {(props) => <textarea {...props} rows={2} maxLength={5000} value={form.result ?? ''} onChange={(e) => change('result', e.target.value)} />}
      </Field>
      <div className="actions">
        <button className="button" disabled={busy}>{busy ? 'Đang xử lý…' : 'Lưu'}</button>
        <button type="button" className="button button-primary" disabled={busy} onClick={() => setAsking(true)}>Đóng phiếu</button>
      </div>
      {asking && (
        <ConfirmDialog title="Đóng phiếu?" confirmLabel="Xác nhận đóng" busy={busy} error={null} onConfirm={close} onCancel={() => setAsking(false)}>
          <p>Nội dung đang nhập sẽ được lưu và ghi vào lý lịch của <strong>{incident.equipment.name}</strong>. Nếu máy không còn phiếu nào đang mở, máy trở lại "Hoạt động" và người dùng nhận được thông báo.</p>
        </ConfirmDialog>
      )}
    </form>
  );
}

function ClosedPanel({ incident, done, handleConflict, fail, clear }: PanelProps) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [reasonError, setReasonError] = useState<string>();

  async function reopen() {
    if (!reason.trim()) {
      setReasonError('Vui lòng nhập lý do mở lại phiếu.');
      return;
    }
    setBusy(true);
    clear();
    try {
      done(await api.reopenIncident(incident.id, reason), 'Đã mở lại phiếu.');
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && error.fields.reason) {
        setReasonError(error.fields.reason);
        return;
      }
      setAsking(false);
      if (!handleConflict(error)) fail(errorMessage(error));
    }
  }

  return (
    <>
      <dl>
        <Row label="Người tiếp nhận">{incident.handlerName}</Row>
        <Row label="Nguyên nhân"><span className="prewrap">{incident.cause}</span></Row>
        <Row label="Mức độ">{incident.severity && SEVERITY_LABELS[incident.severity]}</Row>
        <Row label="Hướng xử lý"><span className="prewrap">{incident.handlingDirection}</span></Row>
        <Row label="Ngày thực hiện">{incident.performedAt && formatDate(incident.performedAt)}</Row>
        <Row label="Nội dung sửa chữa"><span className="prewrap">{incident.content}</span></Row>
        <Row label="Người thực hiện">{incident.performedBy}</Row>
        <Row label="Kết quả"><span className="prewrap">{incident.result}</span></Row>
      </dl>
      <div className="actions">
        <button type="button" className="button button-warning" onClick={() => { setReasonError(undefined); setAsking(true); }}>Mở lại</button>
      </div>
      {asking && (
        <ConfirmDialog title="Mở lại phiếu?" confirmLabel="Xác nhận mở lại" busy={busy} error={null} onConfirm={reopen} onCancel={() => setAsking(false)}>
          <p>Máy sẽ chuyển sang "Có sự cố" và phần kết quả phải ghi lại. Kết quả cũ vẫn xem được trong lịch sử mở lại.</p>
          <Field label="Lý do mở lại" required error={reasonError}>
            {(props) => <textarea {...props} rows={3} maxLength={1000} value={reason} onChange={(e) => { setReason(e.target.value); setReasonError(undefined); }} />}
          </Field>
        </ConfirmDialog>
      )}
    </>
  );
}

const ReopenHistory = ({ incident }: { incident: Incident }) => (
  <section className="card">
    <h2>Lịch sử mở lại</h2>
    <ol className="history">
      {incident.reopenings.map((item) => (
        <li key={item.id}>
          <p><strong>{formatDateTime(item.createdAt)}</strong>, {item.actorName}</p>
          <dl>
            <Row label="Lý do"><span className="prewrap">{item.reason}</span></Row>
            <Row label="Kết quả trước đó">
              <span className="prewrap">{formatDate(item.previous.performedAt)}, {item.previous.performedBy}: {item.previous.content}. {item.previous.result}</span>
            </Row>
          </dl>
        </li>
      ))}
    </ol>
  </section>
);

/** Ảnh là dữ liệu nội bộ nên phải tải kèm phiên đăng nhập, không đặt thẳng địa chỉ vào thẻ img. */
function Photo({ incidentId, attachmentId }: { incidentId: number; attachmentId: number }) {
  const photo = useLoad(useCallback((signal: AbortSignal) => api.attachment(incidentId, attachmentId, signal), [incidentId, attachmentId]));
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!photo.data) return;
    const next = URL.createObjectURL(photo.data);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo.data]);

  if (photo.error) return <ErrorState message={photo.error} onRetry={photo.reload} />;
  if (!url) return <Loading />;
  return (
    <a className="photo" href={url} target="_blank" rel="noreferrer" title="Mở ảnh lớn">
      <img src={url} alt="Ảnh người báo gửi kèm" />
    </a>
  );
}
