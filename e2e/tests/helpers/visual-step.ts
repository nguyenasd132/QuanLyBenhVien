import fs from 'fs';
import path from 'path';
import { test, type Page, type TestInfo } from '@playwright/test';

const SCREENSHOT_DIR = process.env.PW_SCREENSHOT_DIR
  ? path.resolve(process.env.PW_SCREENSHOT_DIR)
  : path.resolve(__dirname, '../../screenshots');

/**
 * Chạy 1 bước thao tác người dùng kèm chụp ảnh minh họa vào `e2e/screenshots/`
 * và đính kèm vào báo cáo HTML trực quan của Playwright.
 */
export async function visualStep<T>(
  page: Page,
  testInfo: TestInfo,
  stepTitle: string,
  screenshotName: string | null,
  action: () => Promise<T>
): Promise<T> {
  return test.step(stepTitle, async () => {
    const result = await action();
    if (screenshotName) {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      const filePath = path.join(SCREENSHOT_DIR, `${screenshotName}.png`);
      const buffer = await page.screenshot({ path: filePath, fullPage: false });
      await testInfo.attach(stepTitle, {
        body: buffer,
        contentType: 'image/png'
      });
    }
    return result;
  });
}

/**
 * Đăng nhập nhanh bằng nút Demo 1-chạm trên trang /login.
 */
export async function loginWithDemoCard(
  page: Page,
  accountDisplayName: string
): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(accountDisplayName, 'i') }).click();
}
