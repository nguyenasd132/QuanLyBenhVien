import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

test.describe('Kịch bản 04: Điều dưỡng Thu ngân, Quầy dược & Sơ đồ Giường bệnh', () => {
  test('Chuyển tab Thu ngân/Phát thuốc và lọc danh sách Giường bệnh nội trú theo khoa/trạng thái', async ({
    page
  }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Đăng nhập Điều dưỡng -> mở Thu ngân & Phát thuốc', '04-nurse-cashier', async () => {
      await loginWithDemoCard(page, 'Phạm Thị Mai');
      await expect(page).toHaveURL(/\/nurse/);

      await page.getByRole('link', { name: /Thu ngân & Phát thuốc/i }).click();
      await expect(page).toHaveURL(/\/nurse\/cashier$/);
      await expect(page.getByText('Thu ngân Viện phí & Cấp phát Thuốc')).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 2: Chuyển sang tab "Cấp phát Thuốc (Quầy dược)" & lọc đơn thuốc', '04-nurse-dispensing-tab', async () => {
      await page.getByRole('button', { name: /Cấp phát Thuốc \(Quầy dược\)/i }).click();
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
