# Hệ thống quản lý thiết bị bằng mã QR

Cán bộ quản lý lập hồ sơ thiết bị, in tem QR và xử lý phiếu trên web. Nhân viên quét mã bằng app để xem thiết bị, báo hỏng kèm ảnh và nhận thông báo khi máy dùng lại được.

Người mới: làm lần lượt Mục 1, 2, 3, 5. Các tài liệu khác:

- [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md): đưa lên máy chủ thật với tên miền và HTTPS, sao lưu, dựng app Android và iOS.
- [docs/FCM.md](docs/FCM.md): bật thông báo đẩy qua Firebase, phần thêm cho iPhone.
- [docs/DOI-CHIEU.md](docs/DOI-CHIEU.md): từng yêu cầu nằm ở tệp nào, ca kiểm thử nào, và những gì chưa kiểm thử được.

| Thư mục | Nội dung |
|---|---|
| `backend` | API, tiến trình gửi thông báo, migration, dữ liệu mẫu, kiểm thử |
| `web-admin` | Web quản trị cho cán bộ quản lý |
| `mobile` | App điện thoại Android và iOS (Expo) |
| `deploy` | Docker Compose, cấu hình Nginx và HTTPS, kịch bản đo tải |
| `docs` | Hướng dẫn triển khai, Firebase, bảng đối chiếu |

## 1. Phần mềm cần cài

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (hoặc Docker Engine kèm Compose), mở lên trước khi chạy lệnh.
- [Node.js](https://nodejs.org) bản 22 LTS trở lên.

Mọi lệnh dưới đây bắt đầu từ thư mục gốc của dự án (thư mục chứa tệp README này).

## 2. Tạo tệp cấu hình

```bash
cp .env.example .env
```

Lệnh này chạy được trong PowerShell, macOS và Linux; Command Prompt cũ của Windows dùng `copy`.

Mở `.env` và điền ba giá trị đang trống:

- `DB_PASSWORD`: mật khẩu cơ sở dữ liệu, tự đặt. Chỉ dùng chữ và số để tránh lỗi ký tự đặc biệt.
- `JWT_SECRET`: tạo bằng lệnh `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
- `SEED_ADMIN_PASSWORD`: mật khẩu của hai tài khoản quản lý mẫu, ít nhất 8 ký tự.

## 3. Cách A: chạy toàn bộ bằng Docker

```bash
docker compose --env-file .env -f deploy/docker-compose.yml up -d --build
```

```bash
docker compose --env-file .env -f deploy/docker-compose.yml exec api node dist/db/seedCli.js
```

Mở <http://localhost:18080/admin/>. Bảng dữ liệu được tạo tự động khi API khởi động; lệnh thứ hai chỉ cần chạy một lần.

**Đang có bản cũ?** Chép `.env` và `mobile/.env` từ thư mục cũ sang, rồi chạy lại lệnh thứ nhất. Dữ liệu và ảnh được giữ nguyên, không cần nạp lại dữ liệu mẫu.

Dừng (vẫn giữ dữ liệu):

```bash
docker compose --env-file .env -f deploy/docker-compose.yml down
```

## 4. Cách B: chạy để phát triển

Chỉ PostgreSQL chạy bằng Docker, API và web chạy trực tiếp để sửa mã là thấy ngay.

```bash
docker compose --env-file .env -f deploy/docker-compose.dev.yml up -d
```

Cửa sổ dòng lệnh thứ nhất, API:

```bash
cd backend
npm ci
npm run db:migrate
npm run db:seed
npm run dev
```

Cửa sổ dòng lệnh thứ hai, web:

```bash
cd web-admin
npm ci
npm run dev
```

Cửa sổ dòng lệnh thứ ba, tiến trình gửi thông báo (thiếu tiến trình này thì vẫn đóng được phiếu nhưng app không có thông báo mới):

```bash
cd backend
npm run worker
```

Mở <http://localhost:5173/admin/>.

## 5. Chạy app trên điện thoại thật

Điện thoại và máy tính phải dùng **cùng một mạng Wi-Fi**. API phải đang chạy theo cách A hoặc B.

1. Cài app **Expo Go** từ Google Play hoặc App Store. Expo Go phải hỗ trợ **SDK 58**. Tạo tài khoản miễn phí tại <https://expo.dev/signup> và đăng nhập tài khoản đó trong Expo Go.
2. Tìm địa chỉ IP của máy tính: Windows chạy `ipconfig` (dòng IPv4 của Wi-Fi), macOS chạy `ipconfig getifaddr en0`, Linux chạy `hostname -I`. Ví dụ `192.168.1.10`.
3. Tạo tệp cấu hình của app:

   ```bash
   cd mobile
   cp .env.example .env
   ```

   Mở `mobile/.env`, sửa `EXPO_PUBLIC_API_URL` thành `http://{IP máy tính}:18080` (cách A) hoặc `http://{IP máy tính}:3000` (cách B).
   `EXPO_PUBLIC_QR_DOMAIN` phải giống `QR_DOMAIN` trong `.env` ở thư mục gốc.
4. Kiểm tra trước: mở `http://{IP máy tính}:18080/api/health` (cách B: cổng 3000) bằng trình duyệt **trên điện thoại**. Phải thấy `{"status":"ok"}`.
5. Chạy app:

   ```bash
   npm ci
   npx expo login
   npm start
   ```

6. Quét mã QR hiện trong cửa sổ dòng lệnh: Android quét trong Expo Go, iPhone quét bằng camera.
   `npx expo login` chỉ cần chạy một lần, dùng **cùng tài khoản** với Expo Go.

### Thử quét

1. Trên web quản trị, mở một thiết bị để hiện mã QR.
2. Quét bằng **màn hình quét trong app**, không dùng camera của điện thoại: `qltb` không phải tên miền có thật trên Internet nên trình duyệt không mở được. Trong app, cho phép dùng camera rồi hướng vào mã trên màn hình. App hiện tên máy, đơn vị, vị trí, tình trạng.
3. Bấm **Thay mã QR** trên web. Giữ ảnh chụp mã cũ để quét lại: app báo mã đã hết hiệu lực.

### Thử báo hỏng

1. Quét một máy, bấm **Báo hỏng thiết bị này**. Chưa đăng nhập thì app hỏi số điện thoại, nhập `0900000201`. Đăng nhập xong app mở lại đúng phiếu của máy đó.
2. Chọn loại sự cố, nhập mô tả, chụp hoặc chọn ảnh, bấm **Gửi báo hỏng**. App hiện mã phiếu dạng `SC-2026-0006`.
3. Bấm mũi tên quay lại: máy chuyển sang "Có sự cố". Trên web, tình trạng máy cũng đổi khi tải lại trang.
4. Thử mất mạng: điền phiếu, tắt Wi-Fi và dữ liệu di động rồi gửi. Nội dung vẫn còn; bật mạng lại và bấm **Gửi lại**.
5. Gửi phiếu thứ tư cho cùng một máy trong 10 phút: app báo giờ được gửi lại.

### Thử thông báo

1. Trên app, đăng nhập `0900000201`. Trên web, xử lý xong và đóng một phiếu theo Mục 7.
2. Để app mở ở màn hình quét. Trong khoảng 10 đến 15 giây, nút góc trái đổi thành **Thông báo (1)**. Bấm vào để xem. Nếu đang mở sẵn danh sách thì thông báo mới tự hiện ở trên cùng.
3. Thông báo chưa đọc in đậm. Bấm vào để xem chi tiết, quay lại thì hết đậm và số chưa đọc giảm.

Trong Expo Go, app **không kêu hay hiện thông báo khi đang đóng**. Thông báo đẩy cần Firebase và bản app riêng: xem [docs/FCM.md](docs/FCM.md).

### Ảnh báo hỏng

Ảnh xem được trên web, ở trang chi tiết phiếu, sau khi đăng nhập. Tệp nằm trong thư mục `uploads` (cách B) hoặc ổ lưu `uploads` của Docker (cách A), không mở được bằng địa chỉ trực tiếp. Khi sao lưu, sao lưu cả ảnh lẫn cơ sở dữ liệu.

### Trang `/qr/{mã}` và mở thẳng app

- Mở `http://{IP máy tính}:18080/qr/{dãy mã}` trên điện thoại để xem trang dành cho người chưa cài app.
- Nút **Mở app** dùng đường dẫn `qltb://`. **Expo Go không nhận đường dẫn này**; cần bản build riêng (development build), xem [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md), Mục 5.
- Quét bằng camera của điện thoại để mở thẳng app còn cần tên miền thật, HTTPS và khóa ký app, xem Mục 6 của tài liệu đó.

## 6. Tài khoản mẫu

| Tài khoản web | Mật khẩu |
|---|---|
| `vpc.quanly` | giá trị `SEED_ADMIN_PASSWORD` trong `.env` |
| `vpc.thietbi` | giá trị `SEED_ADMIN_PASSWORD` trong `.env` |

**Phải đổi mật khẩu trước khi dùng thật** (cách đổi: [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md), Mục 3). Tên người và số điện thoại trong dữ liệu mẫu đều là hư cấu.

| Đăng nhập app (không mật khẩu) | Người dùng |
|---|---|
| `0900000201` | nhân viên |
| `0900000001` | cán bộ quản lý dùng app như nhân viên |
| `0900000402` | nhân viên đã bị khóa, phải bị từ chối |

Danh sách đầy đủ nằm ở `backend/src/db/seed.ts`.

## 7. Thử web quản trị

1. Đăng nhập, bấm **+ Thêm thiết bị**, điền thông tin rồi **Lưu và cấp mã QR**. Trang chi tiết hiện mã QR.
2. Sao chép dãy mã dưới hình QR, mở `http://localhost:18080/api/public/equipment/{dãy mã}` (cách B dùng cổng 5173). Kết quả có đúng 4 trường.
3. Bấm **Thay mã QR**, xác nhận, rồi tải lại địa chỉ ở bước 2: nhận lỗi "Mã QR không hợp lệ hoặc đã hết hiệu lực".
4. Bấm **Sửa hồ sơ**, đổi vị trí, ghi lý do, lưu. Mục **Các lần sửa hồ sơ** hiện nội dung trước và sau.

### Xử lý phiếu báo hỏng

1. Bấm **Phiếu báo hỏng** trên thanh trên cùng, mở một phiếu "Mới tiếp nhận", bấm **Tiếp nhận**.
2. Ghi nguyên nhân, mức độ, hướng xử lý, bấm **Lưu**. Có thể lưu từng phần.
3. Bấm **Đóng phiếu** khi chưa ghi đủ: web báo các mục còn thiếu. Ghi đủ rồi đóng lại: phiếu thành "Đã đóng". Máy trở lại "Hoạt động" khi không còn phiếu nào đang mở.
4. Bấm **Mở lại**, ghi lý do: máy trở lại "Có sự cố", kết quả cũ nằm trong **Lịch sử mở lại**.
5. Thử hai người cùng xử lý: mở cùng một phiếu bằng `vpc.quanly` và `vpc.thietbi` (dùng cửa sổ ẩn danh), cùng bấm **Tiếp nhận**. Người bấm sau được báo tên người đã nhận và thấy dữ liệu mới.

### In tem QR

1. Ở **Danh mục thiết bị**, đánh dấu các máy cần in. Lựa chọn được giữ khi chuyển trang hoặc đổi bộ lọc.
2. Bấm **In tem**, chọn khổ, bấm **Tải tệp PDF**. In lẻ một máy: dùng nút **In tem** ở trang chi tiết.
3. Mở tệp và in trên giấy A4, **tỷ lệ 100%** (Actual size). Chọn "Fit to page" sẽ làm tem lệch khổ decal.

| Khổ | Kích thước | Số tem một trang |
|---|---|---|
| Tem nhỏ | 63,5 × 38,1 mm | 21 (3 × 7) |
| Tem lớn | 99,1 × 67,7 mm | 8 (2 × 4) |

Đây là hai khổ decal A4 cắt sẵn phổ biến. In trên giấy thường thì cắt theo viền xám. Mỗi lần in tối đa 200 tem.

**Chỉ in tem để dán thật sau khi đã chốt `QR_DOMAIN`.** Tên miền nằm trong mã QR; đổi tên miền sau này thì phải in lại toàn bộ tem.

### Xem lý lịch

Mở một thiết bị, mục **Lý lịch** liệt kê các lần sửa của những phiếu đã đóng, ngày thực hiện mới nhất ở trên, bấm mã phiếu để mở phiếu. Mở lại một phiếu thì dòng của phiếu đó rời khỏi lý lịch tới khi đóng lại.

## 8. Chạy kiểm thử

Cần PostgreSQL đang chạy theo cách B. Kiểm thử tự tạo các cơ sở dữ liệu riêng có `_test_` trong tên, không đụng tới dữ liệu của bạn.

```bash
cd backend
npm ci
npm test
```

```bash
cd web-admin
npm ci
npx playwright install chromium
npm run test:e2e
```

Kiểm thử app (không cần điện thoại):

```bash
cd mobile
npm ci
npm test
```

Đo tải tra cứu bằng [k6](https://k6.io) với 20 người dùng ảo trong 5 phút, khi hệ thống đang chạy theo cách A và đã có dữ liệu mẫu. Không cần cài k6; thay cổng và mật khẩu cho đúng với `.env`:

```bash
docker run --rm -i --add-host host.docker.internal:host-gateway -e BASE_URL=http://host.docker.internal:18080 -e ADMIN_PASSWORD=mat-khau-mau grafana/k6 run - < deploy/load/lookup.js
```

PowerShell không có dấu `<`, dùng:

```powershell
Get-Content -Raw deploy/load/lookup.js | docker run --rm -i -e BASE_URL=http://host.docker.internal:18080 -e ADMIN_PASSWORD=mat-khau-mau grafana/k6 run -
```

Đạt khi dòng `p(95)<3000` có dấu ✓. Các kịch bản [Maestro](https://maestro.mobile.dev) trong `mobile/.maestro` cần điện thoại có bản app riêng; cách chạy ghi ở đầu từng tệp.

## 9. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Đóng phiếu rồi mà app không có thông báo | Máy còn phiếu khác đang mở thì chưa báo. Nếu không còn: cách A xem `docker compose --env-file .env -f deploy/docker-compose.yml logs notification-worker`, cách B kiểm tra cửa sổ `npm run worker` |
| `Thiếu biến môi trường …` | Kiểm tra tệp `.env` ở thư mục gốc và các giá trị còn trống |
| `password authentication failed` | `DB_PASSWORD` đã đổi sau lần chạy đầu. Đặt lại giá trị cũ, vì PostgreSQL giữ mật khẩu lúc tạo |
| `port is already allocated` | Cổng đang bị dùng. Đổi `HTTP_PORT` (cách A) hoặc `DB_PORT` (cách B) trong `.env` |
| Web báo "Hệ thống gặp lỗi" ở cách B | API chưa chạy. Xem cửa sổ dòng lệnh của `backend` |
| Đăng nhập báo sai quá nhiều lần | Chờ 15 phút, hoặc khởi động lại API khi đang phát triển |
| App báo "Chưa lấy được dữ liệu" | Làm lại bước 4 của Mục 5. Nếu trình duyệt điện thoại cũng không mở được: sai IP, khác Wi-Fi, hoặc tường lửa máy tính chặn cổng |
| Sửa `mobile/.env` mà app không đổi | Dừng rồi chạy `npx expo start --go --clear` |
| Quét mã trong cửa sổ dòng lệnh, camera báo không có dữ liệu | Điện thoại phải cài Expo Go, và lệnh chạy phải có `--go` (`npm start` đã có sẵn). Dòng dưới mã phải là `exp://`, không phải `exp+qltb://` |
| Expo Go báo không hỗ trợ phiên bản SDK | Cập nhật Expo Go; nếu vẫn không được thì tải bản SDK 58 tại <https://expo.dev/go> |
| App báo gửi quá nhiều khi đang thử | Mỗi người gửi tối đa 3 phiếu cho một máy trong 10 phút. Đổi máy hoặc chờ tới giờ app báo |
| App báo mã không hợp lệ dù mã đúng | `EXPO_PUBLIC_QR_DOMAIN` khác `QR_DOMAIN`, hoặc tem in trước khi đổi tên miền |
| Expo Go báo "You need to be signed in to Expo Go and Expo CLI" | Đăng nhập cùng một tài khoản Expo trong Expo Go và bằng `npx expo login`, rồi chạy lại `npx expo start --go --clear` |
| `/api/health` trả 404 hoặc 501, không có dòng `Server: nginx` | Chương trình khác đang dùng cổng đó. Đổi `HTTP_PORT` trong `.env` (ví dụ 18081) và cổng trong `mobile/.env` |
| Địa chỉ dưới mã QR của Expo không phải IP Wi-Fi | Đặt biến `REACT_NATIVE_PACKAGER_HOSTNAME` bằng IP Wi-Fi trước khi chạy `npx expo start --go` |
