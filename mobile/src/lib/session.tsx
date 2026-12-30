import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { registerThisDevice, unregisterThisDevice } from './pushDevice';

export interface Session {
  token: string;
  fullName: string;
}

interface SessionContextValue {
  /** undefined: đang đọc từ bộ nhớ an toàn của máy; null: chưa đăng nhập. */
  session: Session | null | undefined;
  signIn: (session: Session) => Promise<void>;
  signOut: () => Promise<void>;
}

const KEY = 'session';
const SessionContext = createContext<SessionContextValue | null>(null);

async function readSession(): Promise<Session | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    const value = raw ? JSON.parse(raw) as Partial<Session> : null;
    return value?.token && value.fullName ? { token: value.token, fullName: value.fullName } : null;
  } catch {
    // Dữ liệu cũ không đọc được (ví dụ khôi phục từ bản sao lưu): coi như chưa đăng nhập.
    return null;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    // Không ghi đè nếu người dùng đã kịp đăng nhập trong lúc đọc.
    void readSession().then((stored) => active && setSession((current) => (current === undefined ? stored : current)));
    return () => { active = false; };
  }, []);

  // Sau khi đăng nhập và mỗi lần mở app, vì mã nhận thông báo của điện thoại có thể đổi.
  const token = session?.token;
  useEffect(() => {
    if (token) void registerThisDevice(token);
  }, [token]);

  const value = useMemo<SessionContextValue>(() => ({
    session,
    signIn: async (next) => {
      try {
        await SecureStore.setItemAsync(KEY, JSON.stringify(next));
      } catch {
        // Không lưu được thì phiên vẫn dùng được tới khi đóng app.
      }
      setSession(next);
    },
    signOut: async () => {
      if (session) await unregisterThisDevice(session.token);
      await SecureStore.deleteItemAsync(KEY);
      setSession(null);
    },
  }), [session]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession phải nằm trong SessionProvider');
  return value;
}
