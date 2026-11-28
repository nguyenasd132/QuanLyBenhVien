import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

test.describe('Kịch bản 06: Giám đốc Bệnh viện quản lý Khoa, Phòng, Giường & Danh mục Thuốc/DV', () => {
  test('Đăng nhập Admin, duyệt 3 tab Cơ sở vật chất và tìm kiếm trong Danh mục Thuốc & Dịch vụ', async ({
    page
  }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Đăng nhập Demo "Minh Anh" (Giám đốc BV) -> chuyển sang Khoa & Phòng', '06-admin-departments', async () => {
      await loginWithDemoCard(page, 'Giám đốc BV');
      await expect(page).toHaveURL(/\/admin/);

      await page.getByRole('link', { name: 'Khoa & Phòng' }).click();
      await expect(page).toHaveURL(/\/admin\/facilities$/);
      await expect(page.getByText('Quản lý Khoa, Phòng & Giường bệnh')).toBeVisible();
      await expect(page.getByText('Nội tổng quát').first()).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 2: Chuyển qua tab Phòng khám & Nội trú và Giường bệnh', '06-admin-rooms-beds', async () => {
      await page.getByRole('button', { name: /Phòng khám & Nội trú/i }).click();
      await expect(page.getByRole('button', { name: 'Thêm Phòng' })).toBeVisible();

      await page.getByRole('button', { name: /Giường bệnh/i }).click();
      await expect(page.getByRole('button', { name: 'Thêm Giường' })).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 3: Mở Danh mục Thuốc & DV, tìm "Amoxicillin" & chuyển tab Dịch vụ', '06-admin-catalog', async () => {
      await page.getByRole('link', { name: 'Danh mục Thuốc & DV' }).click();
      await expect(page).toHaveURL(/\/admin\/catalog$/);
      await expect(page.getByText('Danh mục Thuốc & Dịch vụ Y tế')).toBeVisible();

      await page.getByPlaceholder('Tìm theo tên hoặc mã...').fill('Amoxicillin');
      await expect(page.getByText(/Amoxicillin 500mg/i).first()).toBeVisible();

      await page.getByPlaceholder('Tìm theo tên hoặc mã...').fill('');
      await page.getByRole('button', { name: /Dịch vụ & Xét nghiệm/i }).click();
      await expect(page.getByRole('button', { name: 'Thêm Dịch vụ' })).toBeVisible();
    });
  });
});
