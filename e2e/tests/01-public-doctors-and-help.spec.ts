import { expect, test } from '@playwright/test';
import { visualStep } from './helpers/visual-step';

test.describe('Kịch bản 01: Khách vãng lai tra cứu Bác sĩ & Trung tâm Trợ giúp', () => {
  test('Mở danh bạ bác sĩ, lọc theo chuyên khoa, từ khóa và mở trang Hỗ trợ', async ({
    page
  }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Mở trang Đội ngũ Bác sĩ (/doctors)', '01-doctors-list', async () => {
      await page.goto('/doctors');
      await expect(page.getByRole('heading', { name: /Đội ngũ Bác sĩ An Tâm/i })).toBeVisible();
      await expect(page.getByText(/7 bác sĩ/i)).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 2: Gõ từ khóa "Tim mạch" vào ô tìm kiếm bác sĩ', '01-doctors-search-timmach', async () => {
      const searchBox = page.getByPlaceholder('Tìm tên bác sĩ, mã BS, chuyên khoa...');
      await searchBox.fill('Tim mạch');
      await expect(page.getByText('BS. Trần Thảo Nguyên')).toBeVisible();
      await expect(page.getByText(/1 bác sĩ/i)).toBeVisible();
      await searchBox.fill('');
    });

    await visualStep(page, testInfo, 'Bước 3: Bật bộ lọc "Đang trực hôm nay" & mở trang Hỗ trợ (/help)', '01-help-center', async () => {
      await page.getByLabel('Đang trực hôm nay').check();
      await expect(page.getByText(/bác sĩ/i).first()).toBeVisible();

      await page.getByRole('link', { name: 'Hỗ trợ' }).click();
      await expect(page).toHaveURL(/\/help$/);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    });
  });
});
