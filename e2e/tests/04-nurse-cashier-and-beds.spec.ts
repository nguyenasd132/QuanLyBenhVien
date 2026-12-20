import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

test.describe('Kịch bản 04: Điều dưỡng Quầy dược & Sơ đồ Giường bệnh', () => {
  test('Mở Quầy dược và lọc danh sách Giường bệnh nội trú theo khoa/trạng thái', async ({
    page
  }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Đăng nhập Điều dưỡng -> mở Phát thuốc (Quầy dược)', '04-nurse-cashier', async () => {
      await loginWithDemoCard(page, 'Phạm Thị Mai');
      await expect(page).toHaveURL(/\/nurse/);

      // Thu tiền đã chuyển sang cổng Thu ngân riêng; điều dưỡng chỉ còn Quầy dược.
      await expect(page.getByRole('link', { name: /Thu ngân/i })).toHaveCount(0);
      await page.getByRole('link', { name: /Phát thuốc \(Quầy dược\)/i }).click();
      await expect(page).toHaveURL(/\/nurse\/pharmacy$/);
      await expect(page.getByRole('heading', { name: 'Cấp phát Thuốc (Quầy dược)' })).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 2: Lọc đơn thuốc tại Quầy dược', '04-nurse-dispensing-tab', async () => {
      await page.getByRole('button', { name: 'Tất cả' }).click();
      await expect(page.getByText(/Đơn thuốc|Không có đơn thuốc/i).first()).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 3: Mở Quản lý Giường bệnh & kiểm tra tổng 200 giường', '04-nurse-beds-overview', async () => {
      await page.getByRole('link', { name: /Quản lý Giường bệnh/i }).click();
      await expect(page).toHaveURL(/\/nurse\/beds$/);
      await expect(page.getByText('Quản lý Giường bệnh Nội trú')).toBeVisible();
      await expect(page.getByText('Tổng số giường')).toBeVisible();
      await expect(page.getByText('200').first()).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 4: Lọc theo khoa Nội tổng quát trên sơ đồ giường', '04-nurse-beds-filter-dept', async () => {
      const deptBtn = page.getByRole('button', { name: /Nội tổng quát/i }).first();
      await deptBtn.click();
      await expect(page.getByText(/Nội tổng quát/i).first()).toBeVisible();
    });
  });
});
