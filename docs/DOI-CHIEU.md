# Đối chiếu yêu cầu với mã nguồn và kiểm thử

Viết tắt đường dẫn: `api/` là `backend/src/`, `web/` là `web-admin/src/pages/`, `app/` là `mobile/src/app/`. Kiểm thử: `BE` là `backend/tests/`, `WEB` là `web-admin/e2e/`, `APP` là `mobile/tests/`.

## Yêu cầu chức năng

| Mã | Yêu cầu | Tệp chính | Ca kiểm thử |
|---|---|---|---|
| FR-01 | Lập hồ sơ, cấp mã QR | `api/services/equipmentService.ts`, `web/EquipmentFormPage.tsx` | BE `integration/equipment.test.ts` (Lập hồ sơ), WEB `admin.spec.ts` (thêm máy) |
| FR-02 | Sửa hồ sơ kèm lý do, xem lại | `api/services/equipmentService.ts`, `web/EquipmentDetailPage.tsx` | TC-I5-04 trong `equipment.test.ts`, WEB `admin.spec.ts` |
| FR-03 | Xuất tem, thay mã QR | `api/services/labelPipeline.ts`, `api/labels/labelLayout.ts`, `web-admin/src/components/PrintLabelsDialog.tsx` | TC-I5-01, TC-I5-02 trong BE `labels.test.ts`; thay mã trong `equipment.test.ts`; WEB `labels.spec.ts` |
| FR-04 | Lý lịch thiết bị | `api/repositories/equipmentLogRepository.ts`, `web/EquipmentDetailPage.tsx` | TC-I5-03 trong BE `integration/dispatch.test.ts`, WEB `labels.spec.ts` |
| FR-05 | Quét mã xem thông tin công khai | `api/services/publicLookupService.ts`, `mobile/src/lib/qr.ts`, `app/index.tsx`, `app/qr/[code].tsx` | BE `equipment.test.ts` (Mã QR và tra cứu công khai), `qrPage.test.ts`; APP `qr.test.ts`, `screens.test.tsx` |
| FR-06 | Đăng nhập bằng số điện thoại | `api/services/authService.ts`, `app/login.tsx`, `mobile/src/lib/session.tsx` | TC-I3-05, TC-I3-06 trong BE `incidents.test.ts`; APP `report.test.tsx` (Đăng nhập) |
| FR-07 | Báo hỏng kèm ảnh, trả mã phiếu | `api/services/incidentService.ts`, `api/domain/image.ts`, `app/report/[code].tsx` | TC-I3-01 đến TC-I3-04 trong BE `report.test.ts`, `incidents.test.ts`; APP `report.test.tsx` |
| FR-08 | Danh sách phiếu, có lọc | `api/repositories/incidentRepository.ts`, `web/IncidentListPage.tsx` | BE `integration/dispatch.test.ts` (Xem phiếu trên web), WEB `incidents.spec.ts` |
| FR-09 | Tiếp nhận, ghi kết quả | `api/services/dispatchService.ts`, `web/IncidentDetailPage.tsx` | TC-I4-03, TC-I4-04 trong `dispatch.test.ts`, WEB `incidents.spec.ts` |
| FR-10 | Đóng phiếu | `api/services/dispatchService.ts`, `api/domain/incident.ts` | TC-I4-01, 02, 04, 05, 06 trong `dispatch.test.ts` |
| FR-11 | Mở lại phiếu kèm lý do | `api/services/dispatchService.ts` | TC-I4-08 trong `dispatch.test.ts`, WEB `incidents.spec.ts` |
| FR-12 | Thông báo khi máy dùng lại được | `api/services/notificationWorker.ts`, `api/notifications/fcmGateway.ts`, `app/notifications.tsx`, `mobile/src/lib/pushDevice.ts` | TC-I4-07, TC-I4-09 trong `dispatch.test.ts`, BE `unit/fcm.test.ts`; APP `notifications.test.tsx`, `pushDevice.test.ts` |

## Yêu cầu phi chức năng

| Mã | Yêu cầu | Nằm ở đâu | Ca kiểm thử |
|---|---|---|---|
| NFR-01 | Toàn vẹn dữ liệu | Giao dịch trong `api/services`, ràng buộc trong `backend/migrations` | `equipment.test.ts` (1.000 thiết bị), TC-I3-04 (gửi 10 lần), TC-I4-05, TC-I4-06, `dispatch.test.ts` (ngắt ở từng bước đóng phiếu) |
| NFR-02 | Bảo mật | `api/middleware`, `api/validation`, `deploy/nginx-https.conf.template` | `auth.test.ts` (phân quyền), TC-I3-01, TC-I3-02, TC-I3-06. HTTPS kiểm tra tay bằng Docker |
| NFR-03 | Truy vết | `api/repositories/auditLogRepository.ts` | TC-I5-04 và các ca đếm dòng nhật ký trong `equipment.test.ts`, `dispatch.test.ts` |
| NFR-04 | Dùng được trên điện thoại | `mobile/src` | WEB `qr-page.spec.ts` (trang `/qr`); giao diện app: xem phần dưới |
| NFR-05 | Tra cứu dưới 3 giây | `api/services/publicLookupService.ts`, chỉ mục trong `backend/migrations` | `deploy/load/lookup.js` |

## Ca đầu cuối

| Ca | Phần tự động đã chạy | Phần phải làm trên điện thoại |
|---|---|---|
| E2E-01 | Thêm máy (`admin.spec.ts`), xuất tem và đọc lại mã trong tem (`labels.test.ts`), 4 trường công khai (`equipment.test.ts`) | Quét tem giấy bằng app |
| E2E-02 | Đăng nhập, báo hỏng kèm ảnh (`report.test.tsx`, `incidents.test.ts`) | `.maestro/bao-hong.yaml`, thêm ảnh bằng tay |
| E2E-03 | Máy "Có sự cố" hiện cảnh báo (`screens.test.tsx`) | `.maestro/tra-cuu.yaml` với `STATUS="Có sự cố"` |
| E2E-04 | Tiếp nhận, ghi, đóng; mỗi người một thông báo (`incidents.spec.ts`) | `.maestro/thong-bao.yaml` |

## Kết quả đã đo

Đo ngày 30/12/2026 trong máy ảo Linux 4 nhân, dữ liệu mẫu.

| Nội dung | Kết quả |
|---|---|
| Kiểm thử backend / app / web | 156 / 53 / 17 ca, đều đạt |
| NFR-01 | 1.000 thiết bị, 0 mã trùng; ngắt ở từng bước đóng phiếu không để lại dữ liệu dở dang |
| NFR-05, k6 20 người dùng ảo trong 5 phút, qua Nginx và HTTPS | 5.972 lượt, 0 lỗi, P95 = 3,2 ms. k6 chạy cùng máy với API nên chưa tính độ trễ mạng thật |
| HTTPS | `http` chuyển sang `https`, TLS 1.1 bị từ chối, có HSTS; xin và gia hạn chứng chỉ bằng certbot với máy chủ ACME thử nghiệm (Pebble) |
| Sao lưu và khôi phục | Khôi phục được cơ sở dữ liệu vào một cơ sở dữ liệu trống |
| Dựng app Android | Dựng được tệp APK bản phát hành cho điện thoại 64 bit (40 MB) với tệp Firebase giả và khóa ký thử; đủ quyền thông báo và đường dẫn `/qr/`. **Chưa cài lên điện thoại** |

## Chưa làm hoặc chưa kiểm thử được

- **Thông báo khi app đang đóng: không bật.** Nhóm chỉ dùng thông báo trong app: khi app đang mở, 10 giây một lần app kiểm tra và tự hiện thông báo mới. Phần Firebase có sẵn trong mã nhưng chưa gửi thật. Phần gửi đã kiểm thử với một máy chủ giả theo đúng giao thức HTTP v1.
- **Chưa chạy app Android trên điện thoại thật từ tệp APK, chưa dùng dịch vụ EAS.** Cần tài khoản Expo của nhóm.
- **Chưa dựng bản iOS.** Cần tài khoản Apple Developer. Mới kiểm tra được mã iOS đóng gói được và dự án Xcode được sinh ra với đủ quyền.
- **Chưa thử camera mở thẳng app.** Tên miền `qltb` chỉ quét được bằng app. Muốn dùng camera thì cần tên miền thật, HTTPS và khóa ký app. Hai tệp xác minh đã có ca kiểm thử.
- **Chưa xin chứng chỉ thật của Let's Encrypt**, vì cần tên miền.
- **Chưa chạy các kịch bản Maestro.** Cần điện thoại hoặc máy ảo Android; mới kiểm tra cú pháp.
- **Chưa quét tem giấy.** Mới đọc lại được mã trong tệp PDF.
- **Chưa làm phần "4 trong 5 người dùng mới" của NFR-04.** Nhóm phải quan sát người thật.
- **Đăng nhập app bằng số điện thoại không có OTP** (GĐ-11 của báo cáo): ai biết số của người khác thì báo hỏng thay được.
- **Chỉ chạy một bản API.** Giới hạn số lần đăng nhập sai lưu trong bộ nhớ, chạy nhiều bản thì mỗi bản đếm riêng.

## Cố ý không làm

Theo phạm vi của báo cáo: vai trò kỹ thuật viên và phân công, trạng thái thanh lý, mật khẩu hoặc OTP cho nhân viên, SMS, Zalo, email, màn hình quản lý tài khoản, kế hoạch sửa chữa, xóa thiết bị hoặc phiếu.
