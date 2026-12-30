import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const PASSWORD = 'mat-khau-kiem-thu';
const PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function login(page: Page, username = 'vpc.quanly') {
  await page.goto('');
  await page.getByLabel('Tài khoản').fill(username);
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('heading', { name: 'Danh mục thiết bị' })).toBeVisible();
}

const json = async (response: Promise<{ json(): Promise<unknown> }>) => (await response).json() as Promise<any>;
const phoneToken = async (request: APIRequestContext, phone: string) =>
  (await json(request.post('/api/auth/phone-login', { data: { phone } }))).token as string;

/** Nhân viên gửi một phiếu kèm ảnh như trên app, trả về mã phiếu. */
async function report(request: APIRequestContext, equipmentId: number, phone = '0900000201'): Promise<string> {
  const { token } = await json(request.post('/api/auth/login', { data: { username: 'vpc.quanly', password: PASSWORD } }));
  const { qrCodeUuid } = await json(request.get(`/api/admin/equipment/${equipmentId}`, { headers: { Authorization: `Bearer ${token}` } }));
  const { code } = await json(request.post('/api/app/incidents', {
    headers: { Authorization: `Bearer ${await phoneToken(request, phone)}` },
    multipart: {
      qrUuid: qrCodeUuid, requestId: randomUUID(), issueType: 'DIEN_TU', description: 'Đèn chập chờn\nrồi tắt',
      detectedAt: new Date(Date.now() - 60_000).toISOString(), image: { name: 'anh.png', mimeType: 'image/png', buffer: PHOTO },
    },
  }));
  return code;
}

async function openIncident(page: Page, code: string) {
  await page.getByRole('link', { name: 'Phiếu báo hỏng' }).click();
  await page.getByRole('link', { name: code }).click();
  await expect(page.getByRole('heading', { name: new RegExp(code) })).toBeVisible();
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
async function fillResult(page: Page) {
  await page.getByLabel('Nguyên nhân').fill('Chấn lưu hỏng');
  await page.getByLabel('Mức độ').selectOption({ label: 'Nhỏ' });
  await page.getByLabel('Hướng xử lý').fill('Tự khắc phục');
  await page.getByLabel('Ngày thực hiện').fill(today());
  await page.getByLabel('Nội dung sửa chữa').fill('Thay chấn lưu');
  await page.getByLabel('Người thực hiện').fill('Tổ điện');
  await page.getByLabel('Kết quả').fill('Đèn sáng ổn định');
}

test('danh sách phiếu: nhãn trạng thái, lọc theo đơn vị, trạng thái, thời gian', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Phiếu báo hỏng' }).click();
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(5);
  await expect(page.locator('tbody .badge-red')).toHaveText(['Mới tiếp nhận', 'Mới tiếp nhận']);
  await expect(page.locator('tbody .badge-yellow')).toHaveText(['Đang sửa']);
  await expect(page.locator('tbody .badge-green')).toHaveText(['Đã đóng', 'Đã đóng']);

  await page.getByLabel('Lọc theo trạng thái').selectOption({ label: 'Đã đóng' });
  await expect(rows).toHaveCount(2);
  await page.getByLabel('Lọc theo đơn vị').selectOption({ label: 'Phòng Đăng ký thuốc' });
  await expect(rows).toHaveCount(1);
  await page.getByLabel('Từ ngày').fill(today());
  await expect(page.getByText('Không có phiếu nào khớp với bộ lọc.')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await expect(rows).toHaveCount(5);
});

test('E2E-04 (phần web): tiếp nhận, ghi kết quả, đóng phiếu; người báo và người khác nhận một thông báo; mở lại', async ({ page, request }) => {
  const code = await report(request, 9);
  await login(page);
  await openIncident(page, code);
  await expect(page.getByText('Hoàng Đức Cường')).toBeVisible();
  await expect(page.getByRole('link', { name: '0900000201' })).toBeVisible();
  const photo = page.getByRole('img', { name: 'Ảnh người báo gửi kèm' });
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  // Chỉ hiện nút hợp lệ với trạng thái.
  await expect(page.getByRole('button', { name: 'Đóng phiếu' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mở lại' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Tiếp nhận' }).click();
  await expect(page.getByText('Bạn đã tiếp nhận phiếu này.')).toBeVisible();
  await expect(page.locator('h1 .badge')).toHaveText('Đang sửa');
  await page.getByLabel('Nguyên nhân').fill('Chấn lưu hỏng');
  await page.getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByText('Đã lưu nội dung xử lý.')).toBeVisible();

  await page.getByRole('button', { name: 'Đóng phiếu' }).click();
  await page.getByRole('button', { name: 'Xác nhận đóng' }).click();
  await expect(page.getByText('Phiếu chưa ghi đủ kết quả nên chưa đóng được.')).toBeVisible();
  await expect(page.getByText('Vui lòng ghi kết quả trước khi đóng phiếu.')).toBeVisible();

  await fillResult(page);
  await page.getByRole('button', { name: 'Đóng phiếu' }).click();
  await page.getByRole('button', { name: 'Hủy' }).click();
  await expect(page.locator('h1 .badge')).toHaveText('Đang sửa');
  await page.getByRole('button', { name: 'Đóng phiếu' }).click();
  await page.getByRole('button', { name: 'Xác nhận đóng' }).click();
  await expect(page.getByText('Đã đóng phiếu.')).toBeVisible();
  await expect(page.locator('dl .badge')).toHaveText('Hoạt động');

  for (const phone of ['0900000201', '0900000401']) {
    const headers = { Authorization: `Bearer ${await phoneToken(request, phone)}` };
    const mine = async () => (await json(request.get('/api/app/notifications', { headers }))).items
      .filter((item: { content: string }) => item.content === 'Đèn điện hội trường Philips đã dùng lại được').length;
    await expect.poll(mine).toBe(1);
  }

  await page.getByRole('button', { name: 'Mở lại' }).click();
  await page.getByRole('button', { name: 'Xác nhận mở lại' }).click();
  await expect(page.getByText('Vui lòng nhập lý do mở lại phiếu.')).toBeVisible();
  await page.getByLabel('Lý do mở lại').fill('Đèn lại chập chờn');
  await page.getByRole('button', { name: 'Xác nhận mở lại' }).click();
  await expect(page.getByText('Đã mở lại phiếu.')).toBeVisible();
  await expect(page.locator('dl .badge')).toHaveText('Có sự cố');
  await expect(page.getByLabel('Nguyên nhân')).toHaveValue('Chấn lưu hỏng');
  await expect(page.getByLabel('Nội dung sửa chữa')).toHaveValue('');
  await expect(page.locator('.history')).toContainText('Đèn lại chập chờn');
  await expect(page.locator('.history')).toContainText('Thay chấn lưu');

  await page.getByRole('link', { name: 'Đèn điện hội trường Philips' }).click();
  await expect(page.getByText('Thiết bị chưa có lần sửa chữa nào.')).toBeVisible();
  await page.getByRole('tab', { name: 'Phiếu báo hỏng' }).click();
  await expect(page.getByRole('tabpanel')).toContainText(code);
});

test('hai cán bộ cùng xử lý: người sau được báo và thấy dữ liệu mới nhất', async ({ page, request, browser }) => {
  const code = await report(request, 10);
  const context = await browser.newContext();
  const other = await context.newPage();
  await login(page);
  await login(other, 'vpc.thietbi');
  await openIncident(page, code);
  await openIncident(other, code);

  await other.getByRole('button', { name: 'Tiếp nhận' }).click();
  await expect(other.getByText('Bạn đã tiếp nhận phiếu này.')).toBeVisible();
  await page.getByRole('button', { name: 'Tiếp nhận' }).click();
  await expect(page.getByRole('alert')).toHaveText('Phiếu đã được Lê Thu Hà tiếp nhận. Dữ liệu mới nhất đã được tải lại.');
  await expect(page.locator('h1 .badge')).toHaveText('Đang sửa');

  await fillResult(other);
  await other.getByRole('button', { name: 'Đóng phiếu' }).click();
  await other.getByRole('button', { name: 'Xác nhận đóng' }).click();
  await expect(other.getByText('Đã đóng phiếu.')).toBeVisible();
  await page.getByLabel('Nguyên nhân').fill('Nội dung cũ');
  await page.getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Phiếu vừa được người khác cập nhật. Dữ liệu mới nhất đã được tải lại, vui lòng kiểm tra trước khi thao tác.');
  await expect(page.locator('h1 .badge')).toHaveText('Đã đóng');
  await expect(page.getByText('Chấn lưu hỏng')).toBeVisible();
  await context.close();
});

for (const width of [1280, 768]) {
  test(`màn hình phiếu không tràn ngang ở bề rộng ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    // Phiếu 1 đã đóng, phiếu 3 đang sửa.
    for (const [name, path] of [['phieu', 'incidents'], ['da-dong', 'incidents/1'], ['dang-sua', 'incidents/3'], ['thiet-bi', 'equipment/2']] as const) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), fullPage: true });
    }
  });
}
