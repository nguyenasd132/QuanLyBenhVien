import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

test.describe('Kịch bản 05: Bác sĩ xem Hàng đợi khám theo Buổi & Mở Phòng khám', () => {
  test('Đăng nhập Bác sĩ, chuyển đổi buổi Sáng/Chiều và mở màn hình Khám bệnh & Kê đơn', async ({
    page
  }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Đăng nhập Demo "BS. Hoàng Minh Long" vào Cổng Bác sĩ (/doctor)', '05-doctor-queue', async () => {
      await loginWithDemoCard(page, 'Hoàng Minh Long');
      await expect(page).toHaveURL(/\/doctor$/);
      await expect(page.getByRole('heading', { name: /Buổi Sáng \(07:30 - 11:30\)/i })).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 2: Kiểm tra danh sách hàng đợi Sáng/Chiều và lọc tìm kiếm', '05-doctor-sessions', async () => {
      await expect(page.getByRole('heading', { name: /Buổi Chiều \(13:30 - 17:00\)/i })).toBeVisible();
      const searchBox = page.getByPlaceholder(/Tìm/i).first();
      if (await searchBox.isVisible()) {
        await searchBox.fill('BN');
        await searchBox.fill('');
      }
    });

    await visualStep(page, testInfo, 'Bước 3: Chuyển sang trang Khám bệnh & Kê đơn (/doctor/exam)', '05-doctor-exam', async () => {
      await page.getByRole('link', { name: /Khám bệnh & Kê đơn/i }).click();
      await expect(page).toHaveURL(/\/doctor\/exam/);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    });
  });
});
