export interface Session {
  token: string;
  user: { fullName: string };
}

const KEY = 'qltb.session';

function read(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();
let current = read();
let expired = false;

const notify = () => listeners.forEach((listener) => listener());

// Đăng xuất hoặc đăng nhập ở thẻ khác của trình duyệt thì thẻ này cập nhật theo.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY && event.key !== null) return;
  current = read();
  notify();
});

export const sessionStore = {
  get: () => current,
  /** Phiên vừa kết thúc vì hết hạn hay do người dùng tự đăng xuất. */
  hasExpired: () => expired,
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  start(session: Session) {
    current = session;
    expired = false;
    localStorage.setItem(KEY, JSON.stringify(session));
    notify();
  },
  end(reason: 'logout' | 'expired') {
    current = null;
    expired = reason === 'expired';
    localStorage.removeItem(KEY);
    notify();
  },
};
