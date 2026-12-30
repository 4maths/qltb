import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { getNotifications } from '../api/client';
import { useSession } from './session';

/** Khi app đang mở, cứ chừng này mili giây lại hỏi máy chủ xem có thông báo mới. */
const CHECK_INTERVAL = 10_000;

interface UnreadContextValue {
  /** Số thông báo chưa đọc, 0 nếu chưa đăng nhập. */
  count: number;
  /** Mã thông báo mới nhất, null nếu chưa có. */
  newestId: number | null;
  setCount: (count: number) => void;
  refresh: () => Promise<void>;
}

const UnreadContext = createContext<UnreadContextValue | null>(null);

export function UnreadProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const token = session?.token;
  const [count, setCount] = useState(0);
  const [newestId, setNewestId] = useState<number | null>(null);
  const currentToken = useRef(token);
  currentToken.current = token;

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const { unreadCount, items } = await getNotifications(token, 1);
      if (currentToken.current !== token) return;
      setCount(unreadCount);
      setNewestId(items[0]?.id ?? null);
    } catch {
      // Chỉ là con số nhắc trên thanh tiêu đề; lỗi được báo rõ khi mở màn hình Thông báo.
    }
  }, [token]);

  // Đổi người đăng nhập thì không giữ số của người trước.
  useEffect(() => {
    setCount(0);
    setNewestId(null);
    void refresh();
    if (!token) return;
    const timer = setInterval(() => { if (AppState.currentState !== 'background') void refresh(); }, CHECK_INTERVAL);
    return () => clearInterval(timer);
  }, [refresh, token]);

  const value = useMemo(() => ({ count, newestId, setCount, refresh }), [count, newestId, refresh]);
  return <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>;
}

export function useUnread(): UnreadContextValue {
  const value = useContext(UnreadContext);
  if (!value) throw new Error('useUnread phải nằm trong UnreadProvider');
  return value;
}
