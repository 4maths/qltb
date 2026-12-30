# Triển khai thật

Làm theo thứ tự. Mục 1 đến 4 làm trên máy chủ, Mục 5 và 6 làm trên máy tính dùng để dựng app. Lệnh trên máy chủ viết cho Linux.

## 1. Chuẩn bị

- Máy chủ có Docker Engine và Docker Compose **2.24.4 trở lên**, mở cổng 80 và 443.
- Một **tên miền** trỏ tới địa chỉ IP của máy chủ. Tên miền này nằm trong mọi mã QR, chọn xong thì không đổi: đổi là phải in lại toàn bộ tem.
- Tạo `.env` theo README, Mục 2, và đặt `QR_DOMAIN` bằng tên miền thật. `JWT_SECRET`, `DB_PASSWORD` phải là giá trị mới, không dùng lại của máy thử.

Để lệnh ngắn hơn, đặt tên tắt cho phiên làm việc hiện tại:

```bash
alias qltb='docker compose --env-file .env -f deploy/docker-compose.yml -f deploy/docker-compose.https.yml'
```

## 2. Chứng chỉ HTTPS

Nginx đọc hai tệp `certs/fullchain.pem` và `certs/privkey.pem`. Chọn một trong hai cách.

**Cách 1, chứng chỉ của cơ quan:** chép hai tệp vào thư mục `certs` với đúng tên trên. `fullchain.pem` gồm chứng chỉ của tên miền và chứng chỉ trung gian.

**Cách 2, Let's Encrypt miễn phí** (máy chủ phải truy cập được từ Internet ở cổng 80). Thay tên miền và email rồi chạy khi chưa bật hệ thống:

```bash
qltb run --rm -p 80:80 certbot certonly --standalone -d qltb.example.vn -m quantri@example.vn --agree-tos --no-eff-email --deploy-hook 'cp -L $RENEWED_LINEAGE/fullchain.pem $RENEWED_LINEAGE/privkey.pem /certs/'
```

Chứng chỉ Let's Encrypt có hạn ngắn. Gia hạn bằng hai lệnh sau; lệnh thứ nhất không làm gì nếu chưa tới hạn:

```bash
qltb run --rm --no-deps certbot renew --webroot -w /var/www/acme
```

```bash
qltb exec nginx nginx -s reload
```

Đặt lịch chạy hằng ngày bằng `crontab -e`. Tên tắt `qltb` không dùng được trong crontab nên phải ghi đủ, thay `/opt/qltb` bằng thư mục dự án:

```
17 3 * * * cd /opt/qltb && C="docker compose --env-file .env -f deploy/docker-compose.yml -f deploy/docker-compose.https.yml" && $C run --rm -T --no-deps certbot renew --webroot -w /var/www/acme && $C exec -T nginx nginx -s reload
```

## 3. Chạy hệ thống

```bash
qltb up -d --build
```

Mở `https://{tên miền}/admin/`. Địa chỉ `http://` tự chuyển sang `https://`. Chỉ Nginx mở cổng ra ngoài.

Cập nhật phiên bản mới: sao lưu (Mục 4), chép mã mới đè lên, giữ `.env`, `secrets`, `certs`, rồi chạy lại lệnh trên. Cấu trúc cơ sở dữ liệu tự nâng cấp khi API khởi động.

### Người dùng thật

Hệ thống không có màn hình quản lý tài khoản. Dữ liệu mẫu chỉ có người hư cấu, **không nạp dữ liệu mẫu trên máy chủ thật**. Mở cơ sở dữ liệu:

```bash
qltb exec postgres sh -c 'psql -U $POSTGRES_USER $POSTGRES_DB'
```

Thêm đơn vị và nhân viên. Số điện thoại gồm 10 chữ số, bắt đầu bằng 0:

```sql
INSERT INTO departments (name) VALUES ('Văn phòng Cục');
INSERT INTO users (employee_code, full_name, phone, role, is_active, department_id)
VALUES ('NV-1001', 'Họ và tên', '0912345678', 'NHAN_VIEN', true, (SELECT id FROM departments WHERE name = 'Văn phòng Cục'));
```

Cán bộ quản lý cần thêm tài khoản và mật khẩu đã băm. Tạo chuỗi băm (đặt mật khẩu của bạn trong dấu nháy đơn, sau đó xóa lệnh khỏi lịch sử dòng lệnh):

```bash
qltb exec api node -e "require('bcryptjs').hash(process.argv[1], 12).then(console.log)" 'mật khẩu mới'
```

```sql
INSERT INTO users (employee_code, full_name, phone, role, is_active, username, password_hash, department_id)
VALUES ('CB-1001', 'Họ và tên', '0912345679', 'CBQL', true, 'ten.dangnhap', 'chuỗi băm vừa tạo', (SELECT id FROM departments WHERE name = 'Văn phòng Cục'));
```

Đổi mật khẩu: `UPDATE users SET password_hash = 'chuỗi băm' WHERE username = 'ten.dangnhap';`
Khóa một người, phiên đang mở của họ hết tác dụng ngay: `UPDATE users SET is_active = false WHERE employee_code = 'NV-1001';`

## 4. Sao lưu và khôi phục

Phải sao lưu **cả hai**: cơ sở dữ liệu và ảnh. Chép bản sao sang máy khác.

```bash
mkdir -p backup/uploads
qltb exec -T postgres sh -c 'pg_dump -U $POSTGRES_USER -Fc $POSTGRES_DB -f /tmp/qltb.dump'
qltb cp postgres:/tmp/qltb.dump backup/qltb.dump
qltb cp api:/data/uploads/. backup/uploads
```

Khôi phục sẽ **ghi đè dữ liệu hiện có**:

```bash
qltb stop api notification-worker
qltb cp backup/qltb.dump postgres:/tmp/qltb.dump
qltb exec -T postgres sh -c 'pg_restore -U $POSTGRES_USER -d $POSTGRES_DB --clean --if-exists --no-owner /tmp/qltb.dump'
qltb start api notification-worker
qltb cp backup/uploads/. api:/data/uploads
qltb exec -u root api chown -R node:node /data/uploads
```

## 5. Dựng app Android và iOS

Dùng EAS, dịch vụ dựng app của Expo. Máy tính Windows dựng được cả bản iOS vì việc dựng chạy trên máy của Expo; **bản iOS cần tài khoản Apple Developer trả phí**.

1. Trong `mobile/.env`: `EXPO_PUBLIC_API_URL=https://{tên miền}` và `EXPO_PUBLIC_QR_DOMAIN={tên miền}`. Bản `preview` và `production` **không kết nối được địa chỉ `http://`**. Hai giá trị này nằm luôn trong bản app, đổi thì phải dựng lại.
2. Muốn có thông báo đẩy: đặt tệp Firebase vào `mobile` trước ([FCM.md](FCM.md)).
3. Đăng nhập và tạo dự án (PowerShell):

   ```powershell
   cd mobile
   npm ci
   $env:EAS_NO_VCS = "1"
   npx eas-cli@latest login
   npx eas-cli@latest init
   ```

   `EAS_NO_VCS` cho phép dựng khi thư mục không phải kho Git. Nếu lệnh cuối báo không tự ghi được mã dự án thì chép mã đó vào `EAS_PROJECT_ID` trong `mobile/.env`.
4. Dựng app. Lần đầu, đồng ý để EAS tạo và giữ khóa ký:

   ```powershell
   npx eas-cli@latest build --profile preview --platform android
   ```

| Hồ sơ | Dùng để | Kết quả |
|---|---|---|
| `development` | Lập trình, thử thông báo đẩy và đường dẫn `qltb://`. Kết nối được `http://` trong Wi-Fi. Mở bằng `npm run start:dev-client` | `.apk` hoặc bản iOS cho máy đã đăng ký |
| `preview` | Phát nội bộ cho nhân viên | như trên |
| `production` | Đưa lên Google Play, App Store | `.aab`, `.ipa` |

Đặt đường dẫn tải app vào `ANDROID_APP_URL`, `IOS_APP_URL` trong `.env` của máy chủ để trang `/qr/{mã}` hiện nút tải.

**Giữ khóa ký Android.** Mất khóa thì không cập nhật được app đã cài. Tải bản sao bằng `npx eas-cli@latest credentials`.

## 6. Quét bằng camera để mở thẳng app

Cần tên miền thật, HTTPS (Mục 2) và bản app đã dựng với đúng tên miền (Mục 5).

1. **Android:** chạy `npx eas-cli@latest credentials --platform android`, chép dòng SHA256 Fingerprint vào `ANDROID_CERT_SHA256` trong `.env` của máy chủ. Nếu phát hành qua Google Play thì thêm dấu vân tay ở Play Console, mục App signing, cách nhau bằng dấu phẩy.
2. **iPhone:** chép Team ID (developer.apple.com, mục Membership) vào `APPLE_TEAM_ID`.
3. Chạy lại `qltb up -d`, rồi mở hai địa chỉ sau. Cả hai phải trả về JSON, không phải lỗi 404:
   - `https://{tên miền}/.well-known/assetlinks.json`
   - `https://{tên miền}/.well-known/apple-app-site-association`
4. **Gỡ app rồi cài lại**, vì điện thoại chỉ đọc hai tệp này lúc cài. iPhone lấy tệp qua máy chủ của Apple nên có thể chậm tới một ngày.
5. Quét một tem bằng camera của điện thoại: app mở đúng máy. Điện thoại chưa cài app thì mở trang hướng dẫn.
