import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function login(page: Page) {
  await page.goto('');
  await page.getByLabel('Tài khoản').fill('vpc.quanly');
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill('mat-khau-kiem-thu');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('heading', { name: 'Danh mục thiết bị' })).toBeVisible();
}

async function download(page: Page): Promise<Buffer> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải tệp PDF' }).click()]);
  expect(file.suggestedFilename()).toBe('tem-qr.pdf');
  return readFile((await file.path())!);
}
const imageCount = (pdf: Buffer) => pdf.toString('latin1').match(/\/Subtype \/Image/g)?.length;

test('chọn nhiều máy qua các lần lọc rồi in tem; in lại từ trang chi tiết', async ({ page }) => {
  await login(page);
  const print = page.getByRole('button', { name: 'In tem' });
  await expect(print).toBeDisabled();
  await page.locator('tbody').getByRole('checkbox').first().check();
  await page.getByLabel('Lọc theo đơn vị').selectOption({ label: 'Phòng Đăng ký thuốc' });
  const all = page.getByLabel('Chọn tất cả thiết bị trong trang');
  await expect(all).not.toBeChecked();
  await all.check();
  const inDepartment = await page.locator('tbody tr').count();
  const status = await page.locator('.selection [role=status]').innerText();
  const selected = Number(/\d+/.exec(status)![0]);
  expect(selected - inDepartment).toBeGreaterThanOrEqual(0);

  await print.click();
  await page.getByLabel(/Tem lớn/).check();
  const pdf = await download(page);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(imageCount(pdf)).toBe(selected);
  await page.getByRole('button', { name: 'Bỏ chọn' }).click();
  await expect(print).toBeDisabled();

  await page.locator('tbody a').first().click();
  await page.getByRole('button', { name: 'In tem' }).click();
  expect(imageCount(await download(page))).toBe(1);
});

test('không tải được tem thì báo lỗi và thử lại được', async ({ page }) => {
  await login(page);
  await page.locator('tbody').getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'In tem' }).click();
  await page.route('**/labels.pdf*', (route) => route.abort());
  await page.getByRole('button', { name: 'Tải tệp PDF' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await page.unroute('**/labels.pdf*');
  await download(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('lý lịch: phiếu đã đóng hiện kèm mã phiếu, mở được phiếu', async ({ page }) => {
  await login(page);
  await page.getByLabel('Tìm thiết bị').fill('TT-2022-016');
  await page.getByRole('button', { name: 'Tìm' }).click();
  await page.getByRole('link', { name: 'Máy photocopy Ricoh IM 3500' }).click();
  await expect(page.getByRole('tab')).toHaveText(['Lý lịch', 'Các lần sửa hồ sơ', 'Phiếu báo hỏng']);
  const rows = page.getByRole('tabpanel').locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Thay trục cuốn giấy');
  await rows.getByRole('link').click();
  await expect(page.getByRole('heading', { name: /SC-\d{4}-0001/ })).toBeVisible();
});
