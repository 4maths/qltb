import type { RequestHandler } from 'express';
import { MESSAGES } from '../errors';
import { isUuidV4 } from '../validation/common';

export interface AppDownloadLinks {
  android: string | null;
  ios: string | null;
}

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const page = (body: string): string => `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Quản lý thiết bị</title>
<style>
body { margin: 0; font: 17px/1.5 system-ui, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif; color: #0f172a; }
header { background: #1e40af; color: #fff; padding: 14px 20px; font-weight: 700; }
main { max-width: 480px; margin: 0 auto; padding: 24px 20px; }
h1 { font-size: 22px; line-height: 1.35; margin: 0 0 12px; }
h2 { font-size: 18px; margin: 28px 0 8px; }
a.button { display: block; box-sizing: border-box; min-height: 52px; padding: 12px; margin: 12px 0; border: 1.5px solid #1e40af; border-radius: 10px;
  text-align: center; font-weight: 600; text-decoration: none; color: #1e40af; }
a.primary { background: #1e40af; color: #fff; }
</style>
</head>
<body><header>Quản lý thiết bị</header><main>${body}</main></body>
</html>`;

/**
 * Trang mở ra khi quét mã bằng camera trên điện thoại chưa cài app.
 * Trang không tra cứu cơ sở dữ liệu nên không hiện thông tin nào của thiết bị.
 */
export function qrPage(links: AppDownloadLinks): RequestHandler {
  const downloads = [
    links.android && `<a class="button" href="${escapeHtml(links.android)}">Tải app cho Android</a>`,
    links.ios && `<a class="button" href="${escapeHtml(links.ios)}">Tải app cho iPhone</a>`,
  ].filter(Boolean).join('');
  const install = downloads
    ? `<p>Tải app, cài đặt, rồi quay lại trang này và bấm "Mở app", hoặc mở app và quét lại mã trên máy.</p>${downloads}`
    : '<p>Vui lòng liên hệ Văn phòng Cục để được hướng dẫn cài app. Cài xong, mở app và quét lại mã trên máy.</p>';

  return (req, res) => {
    const uuid = String(req.params.qrUuid);
    if (!isUuidV4(uuid)) {
      res.status(404).send(page(`<h1>Không mở được mã QR</h1><p>${MESSAGES.qrInvalid}</p>`));
      return;
    }
    res.send(page(`<h1>Xem thiết bị và báo hỏng bằng app</h1>
<p>Mã QR này dán trên thiết bị của cơ quan. Dùng app Quản lý thiết bị để xem tình trạng máy và báo hỏng.</p>
<a class="button primary" href="qltb://qr/${uuid.toLowerCase()}">Mở app</a>
<h2>Chưa cài app?</h2>${install}`));
  };
}
