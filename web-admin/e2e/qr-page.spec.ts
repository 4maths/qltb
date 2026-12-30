import { expect, test } from '@playwright/test';

const UUID = '3f2a9c1e-1111-4222-8333-444455556666';

for (const width of [360, 430]) {
  test(`trang /qr/{uuid} trên điện thoại ${width} điểm`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(`/qr/${UUID}`);
    const open = page.getByRole('link', { name: 'Mở app' });
    await expect(open).toHaveAttribute('href', `qltb://qr/${UUID}`);
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: testInfo.outputPath(`qr-${width}.png`) });
    await page.goto('/qr/abc');
    await expect(page.getByText('Mã QR không hợp lệ hoặc đã hết hiệu lực.')).toBeVisible();
  });
}
