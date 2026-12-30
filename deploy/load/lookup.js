// NFR-05: 20 người dùng ảo tra cứu thiết bị cùng lúc, 95% lượt phải dưới 3 giây. Cách chạy: README.md, Mục 8.
import { check, sleep } from 'k6';
import http from 'k6/http';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:18080';

export const options = {
  vus: 20,
  duration: __ENV.DURATION || '5m',
  thresholds: {
    'http_req_duration{name:lookup}': ['p(95)<3000'],
    'checks{name:lookup}': ['rate>0.99'],
  },
};

/** Đăng nhập một lần để lấy mã QR của các thiết bị đang có. */
export function setup() {
  const login = http.post(`${BASE_URL}/api/auth/login`,
    JSON.stringify({ username: __ENV.ADMIN_USERNAME || 'vpc.quanly', password: __ENV.ADMIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } });
  if (login.status !== 200) throw new Error('Không đăng nhập được, kiểm tra ADMIN_PASSWORD.');
  const list = http.get(`${BASE_URL}/api/admin/equipment`, { headers: { Authorization: `Bearer ${login.json('token')}` } });
  return list.json('items').map((item) => item.qrCodeUuid);
}

export default function lookup(codes) {
  const code = codes[Math.floor(Math.random() * codes.length)];
  const tags = { name: 'lookup' };
  const response = http.get(`${BASE_URL}/api/public/equipment/${code}`, { tags });
  check(response, {
    'trả đúng 4 trường': (res) => res.status === 200 && Object.keys(res.json()).sort().join() === 'departmentName,location,name,status',
  }, tags);
  // Người dùng thật quét xong còn đọc kết quả.
  sleep(0.5 + Math.random());
}
