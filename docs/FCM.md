# Thông báo đẩy qua Firebase (FCM)

**Tài liệu này là tùy chọn.** Mặc định hệ thống dùng kênh giả lập: app đang mở thì tự hiện thông báo mới sau khoảng 10 giây, chạy được trong Expo Go và không tốn phí, nhưng điện thoại không kêu khi app đang đóng. Làm theo tài liệu này để điện thoại nhận thông báo cả khi app đang đóng.

**Cần bản app riêng, không dùng được Expo Go.** Expo Go không chứa phần nhận thông báo của Firebase. Cách dựng bản riêng nằm ở [TRIEN-KHAI.md](TRIEN-KHAI.md), Mục 5.

| Cần có | Android | iPhone |
|---|---|---|
| Tài khoản Google, dự án Firebase (miễn phí) | Có | Có |
| Tài khoản Apple Developer (trả phí theo năm) | Không | **Bắt buộc** |
| Khóa APNs | Không | **Bắt buộc** |

## 1. Tạo dự án Firebase

1. Mở <https://console.firebase.google.com>, bấm tạo dự án, đặt tên, ví dụ `qltb`. Không cần bật Google Analytics.
2. Thêm app **Android**: tên gói `vn.qltb.mobile`. Tải tệp `google-services.json`, đặt vào thư mục `mobile`.
3. Thêm app **iOS** (nếu dùng iPhone): mã gói `vn.qltb.mobile`. Tải tệp `GoogleService-Info.plist`, đặt vào thư mục `mobile`.

Giữ đúng tên tệp. `app.config.ts` tự nhận ra hai tệp này; thiếu tệp nào thì bản app của hệ điều hành đó không nhận thông báo đẩy, các phần khác vẫn chạy.

## 2. Đặt khóa cho máy chủ

1. Trong Firebase: biểu tượng bánh răng → **Project settings** → **Service accounts** → **Generate new private key**.
2. Đổi tên tệp tải về thành `firebase-service-account.json`, đặt vào thư mục `secrets` ở thư mục gốc của dự án (chưa có thì tạo).
3. Trong `.env` ở thư mục gốc, sửa thành:

   ```
   NOTIFICATION_GATEWAY=fcm
   ```

4. Khởi động lại. Cách A (Docker):

   ```bash
   docker compose --env-file .env -f deploy/docker-compose.yml up -d
   ```

   Nếu đang dùng bản HTTPS thì thêm `-f deploy/docker-compose.https.yml` vào sau tệp thứ nhất. Cách B: dừng rồi chạy lại `npm run worker`.
5. Xem nhật ký, phải có dòng `kênh đẩy: fcm`:

   ```bash
   docker compose --env-file .env -f deploy/docker-compose.yml logs notification-worker
   ```

**Tệp khóa cho phép gửi thông báo thay cho cơ quan.** Không gửi qua email hay chat, không đưa lên kho mã. `secrets/` đã nằm trong `.gitignore`. Lỡ lộ thì xóa khóa đó trong Google Cloud Console → IAM → Service accounts → Keys rồi tạo khóa mới. Trên máy chủ Linux, tài khoản `node` trong container phải đọc được tệp: `chmod 644 secrets/firebase-service-account.json` và hạn chế quyền ở thư mục chứa dự án.

## 3. Thêm cho iPhone

1. Đăng ký [Apple Developer Program](https://developer.apple.com/programs/).
2. Vào **Certificates, Identifiers & Profiles** → **Keys**, tạo khóa mới, chọn **Apple Push Notifications service (APNs)**, tải tệp `.p8` (chỉ tải được một lần).
3. Trong Firebase: **Project settings** → **Cloud Messaging** → app iOS → **APNs Authentication Key**: tải tệp `.p8` lên, nhập Key ID và Team ID.
4. Dựng lại app iOS. Quyền nhận thông báo đẩy được `app.config.ts` khai báo tự động khi có `GoogleService-Info.plist`.

## 4. Dựng lại app và thử

Đổi tệp Firebase thì phải **dựng lại bản app**, khởi động lại máy chủ phát triển là không đủ.

1. Cài bản app mới lên điện thoại thật, đăng nhập, bấm cho phép thông báo.
2. Đóng hẳn app.
3. Trên web, đóng phiếu cuối cùng của một máy mà người này thuộc diện được báo.
4. Trong vài giây điện thoại hiện "… đã dùng lại được". Bấm vào thì app mở đúng nội dung.

Khi app đang mở, hệ điều hành không hiện thông báo; số chưa đọc ở màn hình quét tăng lên.

## 5. Khi có lỗi

| Nhật ký hoặc hiện tượng | Cách xử lý |
|---|---|
| `Không đọc được tệp khóa Firebase` | Sai tên hoặc sai chỗ đặt tệp, hoặc tệp không đọc được |
| `không phải khóa tài khoản dịch vụ` | Đặt nhầm `google-services.json`. Cần tệp tải ở mục Service accounts |
| `Google từ chối khóa Firebase` | Khóa đã bị xóa, hoặc đồng hồ máy chủ lệch nhiều phút |
| `FCM từ chối … 403 SENDER_ID_MISMATCH` | Khóa máy chủ và tệp cấu hình trong app thuộc hai dự án Firebase khác nhau |
| `FCM từ chối … THIRD_PARTY_AUTH_ERROR` | Chưa tải khóa APNs lên Firebase, hoặc khóa sai |
| Không có lỗi mà điện thoại không kêu | Người dùng đã tắt thông báo của app trong Cài đặt, hoặc chưa đăng nhập lại sau khi cài bản mới |

Đẩy lỗi thì hệ thống thử lại sau 30 giây, 1, 2 và 4 phút, tổng cộng 5 lần. Phiếu vẫn đóng bình thường và thông báo vẫn có trong app.
