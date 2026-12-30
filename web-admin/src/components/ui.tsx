import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { EquipmentStatus, IncidentStatus } from '../api/types';
import { INCIDENT_STATUS_LABELS, STATUS_LABELS } from '../lib/format';

export const Loading = () => <p className="state" role="status">Đang tải dữ liệu…</p>;

export const ErrorState = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div className="state" role="alert">
    <p>{message}</p>
    <button type="button" className="button" onClick={onRetry}>Thử lại</button>
  </div>
);

export const Alert = ({ kind, children }: { kind: 'error' | 'success'; children: ReactNode }) => (
  <p className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>
);

export const StatusBadge = ({ status }: { status: EquipmentStatus }) => (
  <span className={`badge ${status === 'HOAT_DONG' ? 'badge-green' : 'badge-red'}`}>{STATUS_LABELS[status]}</span>
);

const INCIDENT_COLORS: Record<IncidentStatus, string> = { MOI_TIEP_NHAN: 'red', DANG_SUA: 'yellow', DONG: 'green' };
export const IncidentBadge = ({ status }: { status: IncidentStatus }) => (
  <span className={`badge badge-${INCIDENT_COLORS[status]}`}>{INCIDENT_STATUS_LABELS[status]}</span>
);

export const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div><dt>{label}</dt><dd>{children ?? '—'}</dd></div>
);

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, pageSize, total, onChange }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className="pagination" aria-label="Phân trang">
      <span>Tổng số: {total}</span>
      <button type="button" className="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>Trang trước</button>
      <span>Trang {page}/{pages}</span>
      <button type="button" className="button" disabled={page >= pages} onClick={() => onChange(page + 1)}>Trang sau</button>
    </nav>
  );
}

interface FieldProps {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode;
}

export function Field({ label, required, error, hint, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required && <span className="required"> *</span>}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error || hint ? noteId : undefined })}
      {(error || hint) && <p id={noteId} className={error ? 'field-error' : 'hint'}>{error ?? hint}</p>}
    </div>
  );
}

interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}

export function ConfirmDialog({ title, confirmLabel, busy, error, onConfirm, onCancel, children }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
      {error && <Alert kind="error">{error}</Alert>}
      <div className="actions">
        <button type="button" className="button" disabled={busy} onClick={onCancel}>Hủy</button>
        <button type="button" className="button button-primary" disabled={busy} onClick={onConfirm}>
          {busy ? 'Đang xử lý…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
