import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { LabelSize } from '../api/types';
import { ConfirmDialog } from './ui';

const SIZES: { value: LabelSize; label: string }[] = [
  { value: 'SMALL', label: 'Tem nhỏ, 63,5 × 38,1 mm, 21 tem một trang A4' },
  { value: 'LARGE', label: 'Tem lớn, 99,1 × 67,7 mm, 8 tem một trang A4' },
];

export function PrintLabelsDialog({ ids, onClose }: { ids: number[]; onClose: () => void }) {
  const [layout, setLayout] = useState<LabelSize>('SMALL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const url = URL.createObjectURL(await api.labels(ids, layout));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'tem-qr.pdf';
      link.click();
      // Chờ trình duyệt bắt đầu tải rồi mới giải phóng bộ nhớ.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog title={`In tem cho ${ids.length} thiết bị`} confirmLabel="Tải tệp PDF" busy={busy} error={error} onConfirm={download} onCancel={onClose}>
      <fieldset className="choices">
        <legend>Chọn khổ tem</legend>
        {SIZES.map(({ value, label }) => (
          <label key={value}><input type="radio" name="layout" checked={layout === value} onChange={() => setLayout(value)} />{label}</label>
        ))}
      </fieldset>
      <p>Khi in, chọn khổ giấy A4 và tỷ lệ 100% (kích thước thật).</p>
    </ConfirmDialog>
  );
}
