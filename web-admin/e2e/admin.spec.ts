import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'mat-khau-kiem-thu';

async function login(page: Page) {
  await page.goto('');
  await page.getByLabel('Tài khoản').fill('vpc.quanly');
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('heading', { name: 'Danh mục thiết bị' })).toBeVisible();
}

const qrImage = (page: Page) => page.getByRole('img', { name: /Mã QR của/ });
const uuidOnPage = async (page: Page) => (await qrImage(page).getAttribute('data-qr-url'))!.split('/').pop()!;

test('đăng nhập: báo lỗi, hiện mật khẩu, đăng xuất', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByText('Vui lòng nhập tài khoản.')).toBeVisible();

  await page.getByLabel('Tài khoản').fill('vpc.quanly');
  const password = page.getByRole('textbox', { name: 'Mật khẩu' });
  await password.fill('sai');
  await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('alert')).toHaveText('Tài khoản hoặc mật khẩu không đúng.');

  await login(page);
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeVisible();
});

test('lọc và tìm trong danh mục', async ({ page }) => {
  await login(page);
  await expect(page.locator('tbody tr')).toHaveCount(10);
  await page.getByLabel('Lọc theo đơn vị').selectOption({ label: 'Phòng Đăng ký thuốc' });
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await page.getByLabel('Tìm thiết bị').fill('thinkcentre');
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Có sự cố');
  await page.getByLabel('Tìm thiết bị').fill('không có máy này');
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
  await expect(page.getByText('Không có thiết bị nào khớp với bộ lọc.')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(10);
});

test('thêm máy thấy mã QR; thay mã thì mã cũ trả 404; sửa hồ sơ xem lại được', async ({ page, request }) => {
  await login(page);
  await page.getByRole('link', { name: '+ Thêm thiết bị' }).click();
  await page.getByRole('button', { name: 'Lưu và cấp mã QR' }).click();
  await expect(page.getByText('Trường này là bắt buộc.').first()).toBeVisible();
  await expect(page.getByLabel('Mã số')).toBeFocused();
  await expect(page.getByText('Phạm vi quyết định ai nhận thông báo sửa xong')).toBeVisible();

  await page.getByLabel('Mã số').fill('TT-2022-015');
  await page.getByLabel('Tên thiết bị').fill('Máy in Brother HL-L2366');
  await page.getByLabel('Loại thiết bị').selectOption('Máy in');
  await page.getByLabel('Đơn vị chịu trách nhiệm').selectOption({ label: 'Phòng Pháp chế' });
  await page.getByLabel('Vị trí đặt').fill('Phòng 402, nhà A');
  await page.getByLabel('Nước sản xuất').fill('Việt Nam');
  await page.getByLabel('Ngày nhận').fill('2025-03-14');
  await page.getByLabel('Riêng của đơn vị').check();
  await page.getByRole('button', { name: 'Lưu và cấp mã QR' }).click();
  await expect(page.locator('.field-error')).toHaveText('Mã số này đã có trong danh mục.');

  await page.getByLabel('Mã số').fill('TT-2025-077');
  await page.getByRole('button', { name: 'Lưu và cấp mã QR' }).click();
  await expect(page.getByText('Đã lưu hồ sơ và cấp mã QR.')).toBeVisible();
  await expect(qrImage(page)).toBeVisible();
  const oldUuid = await uuidOnPage(page);
  const lookup = (uuid: string) => request.get(`/api/public/equipment/${uuid}`);
  expect(await (await lookup(oldUuid)).json()).toEqual({
    name: 'Máy in Brother HL-L2366', departmentName: 'Phòng Pháp chế', location: 'Phòng 402, nhà A', status: 'HOAT_DONG',
  });

  await page.getByRole('button', { name: 'Thay mã QR' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click();
  expect((await lookup(oldUuid)).status()).toBe(200);
  await page.getByRole('button', { name: 'Thay mã QR' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Thay mã' }).click();
  await expect(page.getByText('Đã thay mã QR. Mã cũ không còn dùng được.')).toBeVisible();
  await expect(qrImage(page)).toBeVisible();
  expect((await lookup(oldUuid)).status()).toBe(404);
  expect((await lookup(await uuidOnPage(page))).status()).toBe(200);

  await page.getByRole('link', { name: 'Sửa hồ sơ' }).click();
  await expect(page.getByLabel('Mã số')).toBeDisabled();
  await page.getByLabel('Vị trí đặt').fill('Phòng 405, nhà A');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Vui lòng nhập lý do sửa hồ sơ.')).toBeVisible();
  await page.getByLabel('Lý do sửa').fill('Chuyển phòng làm việc');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thay đổi hồ sơ.')).toBeVisible();
  await page.getByRole('tab', { name: 'Các lần sửa hồ sơ' }).click();
  const history = page.getByRole('tabpanel');
  await expect(history).toContainText('Vị trí đặt: Phòng 402, nhà A → Phòng 405, nhà A');
  await expect(history).toContainText('Chuyển phòng làm việc');
  await expect(history).toContainText('Nguyễn Minh Quân');
});

test('hết phiên thì về trang đăng nhập, đăng nhập lại quay về đúng trang', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Máy in HP LaserJet M404' }).click();
  await expect(qrImage(page)).toBeVisible();
  await page.evaluate(() => localStorage.setItem('qltb.session', JSON.stringify({ token: 'hong', user: { fullName: 'x' } })));
  await page.reload();
  await expect(page.getByRole('alert')).toHaveText('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.');
  await page.getByLabel('Tài khoản').fill('vpc.quanly');
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('heading', { name: /Máy in HP LaserJet M404/ })).toBeVisible();
});

test('mất kết nối thì có nút thử lại', async ({ page }) => {
  await login(page);
  await page.route('**/api/admin/equipment?*', (route) => route.abort());
  await page.getByLabel('Lọc theo đơn vị').selectOption({ label: 'Phòng Pháp chế' });
  await expect(page.getByText('Không kết nối được máy chủ.')).toBeVisible();
  await page.unroute('**/api/admin/equipment?*');
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.locator('tbody tr').first()).toBeVisible();
});

for (const width of [1280, 768]) {
  test(`không tràn ngang ở bề rộng ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    for (const [name, path] of [['danh-muc', 'equipment'], ['them', 'equipment/new'], ['chi-tiet', 'equipment/2']] as const) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), fullPage: true });
    }
  });
}
