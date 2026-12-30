import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api, errorMessage } from '../api/client';
import type { Department, Equipment, EquipmentInput, EquipmentScope, EquipmentStatus } from '../api/types';
import { Alert, ErrorState, Field, Loading } from '../components/ui';
import { EQUIPMENT_TYPES, FIELD_LABELS, SCOPE_LABELS, STATUS_LABELS, todayInVietnam } from '../lib/format';
import { useLoad } from '../lib/useLoad';

type Values = Record<keyof EquipmentInput, string>;

const EMPTY: Values = {
  code: '', name: '', type: '', manufacturer: '', model: '', serialNumber: '', countryOfOrigin: '', receivedAt: '',
  acquisitionNote: '', location: '', initialStatus: 'HOAT_DONG', scope: '', departmentId: '',
};
const REQUIRED: (keyof EquipmentInput)[] = ['code', 'name', 'type', 'countryOfOrigin', 'receivedAt', 'location', 'initialStatus', 'scope', 'departmentId'];
const FIELDS = Object.keys(EMPTY) as (keyof EquipmentInput)[];

const toValues = (equipment: Equipment): Values =>
  Object.fromEntries(FIELDS.map((key) => [key, String(equipment[key] ?? '')])) as Values;

function toInput(values: Values): EquipmentInput {
  const optional = (value: string) => value.trim() || null;
  return {
    code: values.code.trim(),
    name: values.name.trim(),
    type: values.type,
    manufacturer: optional(values.manufacturer),
    model: optional(values.model),
    serialNumber: optional(values.serialNumber),
    countryOfOrigin: values.countryOfOrigin.trim(),
    receivedAt: values.receivedAt,
    acquisitionNote: optional(values.acquisitionNote),
    location: values.location.trim(),
    initialStatus: values.initialStatus as EquipmentStatus,
    scope: values.scope as EquipmentScope,
    departmentId: Number(values.departmentId),
  };
}

export function EquipmentFormPage() {
  const { id } = useParams();
  const loaded = useLoad(useCallback(async (signal: AbortSignal) => {
    const [departments, equipment] = await Promise.all([api.departments(signal), id ? api.equipment(id, signal) : null]);
    return { departments, equipment };
  }, [id]));

  if (loaded.error) return <ErrorState message={loaded.error} onRetry={loaded.reload} />;
  if (!loaded.data) return <Loading />;
  return <EquipmentForm key={id ?? 'new'} {...loaded.data} />;
}

function EquipmentForm({ departments, equipment }: { departments: Department[]; equipment: Equipment | null }) {
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const [initial] = useState<Values>(() => (equipment ? toValues(equipment) : EMPTY));
  const [values, setValues] = useState(initial);
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof Values, value: string) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setFields(({ [key]: _removed, ...rest }) => rest);
  };

  function showErrors(next: Record<string, string>, message: string) {
    setFields(next);
    setError(message);
    // Đưa con trỏ tới ô sai đầu tiên.
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const missing: Record<string, string> = {};
    for (const key of REQUIRED) {
      if (!values[key].trim()) missing[key] = 'Trường này là bắt buộc.';
    }
    if (values.receivedAt > todayInVietnam()) missing.receivedAt = 'Ngày không được sau hôm nay.';
    if (equipment && !reason.trim()) missing.reason = 'Vui lòng nhập lý do sửa hồ sơ.';
    if (Object.keys(missing).length) return showErrors(missing, 'Vui lòng kiểm tra các ô được đánh dấu.');

    setBusy(true);
    setError(null);
    try {
      const input = toInput(values);
      let saved: Equipment;
      if (equipment) {
        // Chỉ gửi những ô đã sửa, không ghi đè phần người khác vừa cập nhật.
        const before = toInput(initial);
        const changes = Object.fromEntries(FIELDS.filter((key) => input[key] !== before[key]).map((key) => [key, input[key]]));
        saved = await api.updateEquipment(equipment.id, changes, reason.trim());
      } else {
        saved = await api.createEquipment(input);
      }
      navigate(`/equipment/${saved.id}`, {
        replace: true,
        state: { message: equipment ? 'Đã lưu thay đổi hồ sơ.' : 'Đã lưu hồ sơ và cấp mã QR.' },
      });
    } catch (caught) {
      showErrors(caught instanceof ApiError ? caught.fields : {}, errorMessage(caught));
      setBusy(false);
    }
  }

  const text = (key: keyof Values, options: { max: number; disabled?: boolean; hint?: string }) => (
    <Field label={FIELD_LABELS[key]!} required={REQUIRED.includes(key)} error={fields[key]} hint={options.hint}>
      {(props) => (
        <input {...props} value={values[key]} maxLength={options.max} disabled={options.disabled} onChange={(e) => set(key, e.target.value)} />
      )}
    </Field>
  );

  return (
    <>
      <div className="page-header"><h1>{equipment ? `Sửa hồ sơ: ${equipment.name}` : 'Thêm thiết bị'}</h1></div>
      <form ref={formRef} className="card" onSubmit={submit} noValidate>
        <p className="hint">Các ô có dấu <span className="required">*</span> là bắt buộc.</p>
        {error && <Alert kind="error">{error}</Alert>}
        <div className="form-grid">
          {text('code', { max: 50, disabled: Boolean(equipment), hint: equipment ? undefined : 'Không sửa được sau khi lưu.' })}
          {text('name', { max: 200 })}
          <Field label={FIELD_LABELS.type!} required error={fields.type}>
            {(props) => (
              <select {...props} value={values.type} onChange={(e) => set('type', e.target.value)}>
                <option value="">Chọn loại thiết bị</option>
                {EQUIPMENT_TYPES.map((type) => <option key={type}>{type}</option>)}
              </select>
            )}
          </Field>
          <Field label={FIELD_LABELS.departmentName!} required error={fields.departmentId}>
            {(props) => (
              <select {...props} value={values.departmentId} onChange={(e) => set('departmentId', e.target.value)}>
                <option value="">Chọn đơn vị</option>
                {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            )}
          </Field>
          {text('location', { max: 200 })}
          {text('countryOfOrigin', { max: 100 })}
          <Field label={FIELD_LABELS.receivedAt!} required error={fields.receivedAt}>
            {(props) => (
              <input {...props} type="date" max={todayInVietnam()} value={values.receivedAt} onChange={(e) => set('receivedAt', e.target.value)} />
            )}
          </Field>
          <Field label={FIELD_LABELS.initialStatus!} required error={fields.initialStatus}>
            {(props) => (
              <select {...props} value={values.initialStatus} disabled={Boolean(equipment)} onChange={(e) => set('initialStatus', e.target.value)}>
                {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            )}
          </Field>
          {text('manufacturer', { max: 100 })}
          {text('model', { max: 100 })}
          {text('serialNumber', { max: 100 })}
        </div>

        <Field label={FIELD_LABELS.acquisitionNote!} error={fields.acquisitionNote}>
          {(props) => (
            <textarea {...props} rows={2} maxLength={2000} value={values.acquisitionNote} onChange={(e) => set('acquisitionNote', e.target.value)} />
          )}
        </Field>

        <fieldset aria-describedby="scope-note">
          <legend>{FIELD_LABELS.scope}<span className="required"> *</span></legend>
          {Object.entries(SCOPE_LABELS).map(([value, label]) => (
            <label key={value} className="radio">
              <input type="radio" name="scope" value={value} checked={values.scope === value}
                aria-invalid={Boolean(fields.scope)} onChange={() => set('scope', value)} />
              {label}
            </label>
          ))}
          <p id="scope-note" className="hint">Phạm vi quyết định ai nhận thông báo sửa xong</p>
          {fields.scope && <p className="field-error">{fields.scope}</p>}
        </fieldset>

        {equipment && (
          <Field label="Lý do sửa" required error={fields.reason}>
            {(props) => (
              <textarea {...props} rows={2} maxLength={1000} value={reason}
                onChange={(e) => { setReason(e.target.value); setFields(({ reason: _removed, ...rest }) => rest); }} />
            )}
          </Field>
        )}

        <div className="actions">
          <Link className="button" to={equipment ? `/equipment/${equipment.id}` : '/equipment'}>Hủy</Link>
          <button className="button button-primary" disabled={busy}>
            {busy ? 'Đang lưu…' : equipment ? 'Lưu thay đổi' : 'Lưu và cấp mã QR'}
          </button>
        </div>
      </form>
    </>
  );
}
