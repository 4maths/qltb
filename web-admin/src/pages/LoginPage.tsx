import { useState, type FormEvent } from 'react';
import { ApiError, api, errorMessage } from '../api/client';
import { sessionStore } from '../api/session';
import { Alert, Field } from '../components/ui';

export function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    sessionStore.hasExpired() ? 'Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.' : null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(event: FormEvent) {
    event.preventDefault();
    const missing: Record<string, string> = {};
    if (!username.trim()) missing.username = 'Vui lòng nhập tài khoản.';
    if (!password) missing.password = 'Vui lòng nhập mật khẩu.';
    setFields(missing);
    setError(null);
    if (Object.keys(missing).length) return;

    setBusy(true);
    try {
      sessionStore.start(await api.login(username, password));
    } catch (caught) {
      setError(errorMessage(caught));
      if (caught instanceof ApiError) setFields(caught.fields);
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form className="card" onSubmit={submit} noValidate>
        <h1>Quản lý thiết bị</h1>
        <p className="hint">Dành cho cán bộ quản lý thiết bị của Cục Quản lý Dược</p>
        {error && <Alert kind="error">{error}</Alert>}
        <Field label="Tài khoản" required error={fields.username}>
          {(props) => (
            <input {...props} autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
          )}
        </Field>
        <Field label="Mật khẩu" required error={fields.password}>
          {(props) => (
            <div className="password">
              <input {...props} type={visible ? 'text' : 'password'} autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>
                {visible ? 'Ẩn' : 'Hiện'} mật khẩu
              </button>
            </div>
          )}
        </Field>
        <button className="button button-primary button-wide" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
    </main>
  );
}
