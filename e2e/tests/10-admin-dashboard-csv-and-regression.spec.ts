import fs from 'fs';
import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

test.describe('Kịch bản 10 (TC-10): Dashboard Giám đốc BV, Biểu đồ 7 ngày, Công suất giường & Xuất báo cáo CSV', () => {
  test('Hiển thị 4 KPI, biểu đồ 7 ngày, công suất giường 78%, xuất CSV UTF-8 BOM & duyệt trang tra cứu toàn viện', async ({
    page
  }, testInfo) => {
    await visualStep(
      page,
      testInfo,
      'Bước 1: Đăng nhập Demo "Giám đốc BV" -> kiểm tra 4 KPI, biểu đồ 7 ngày và công suất giường 78% (156/200)',
      '10-admin-dashboard-kpis',
      async () => {
        await loginWithDemoCard(page, 'Giám đốc BV');
        await expect(page).toHaveURL(/\/admin$/);
        await expect(page.getByText('Tổng quan Bệnh viện An Tâm')).toBeVisible();

        await expect(page.getByText('Lượt khám hôm nay').first()).toBeVisible();
        await expect(page.getByText('Lịch hẹn hôm nay').first()).toBeVisible();
        await expect(page.getByText('Bác sĩ đang trực').first()).toBeVisible();
        await expect(page.getByText('Giường đang sử dụng').first()).toBeVisible();

        await expect(page.getByText('78%').first()).toBeVisible();
        await expect(page.getByText('156/200').first()).toBeVisible();
        await expect(page.getByText('Lượt khám 7 ngày qua')).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 2: Xuất nhanh CSV lượt khám trong ngày từ Dashboard và kiểm tra file tải về có UTF-8 BOM',
      '10-admin-dashboard-export-csv',
      async () => {
        const downloadPromise = page.waitForEvent('download');
        await page.getByRole('button', { name: /Xuất CSV ngày/i }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/\.csv$/i);

        const filePath = await download.path();
        expect(filePath).toBeTruthy();
        const buf = fs.readFileSync(filePath!);
        expect(buf[0]).toBe(0xef);
        expect(buf[1]).toBe(0xbb);
        expect(buf[2]).toBe(0xbf);
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 3: Mở Báo cáo & Doanh thu (/admin/reports) -> tải xuống Báo cáo Công suất Giường bệnh (.csv)',
      '10-admin-reports-csv',
      async () => {
        await page.getByRole('link', { name: /Báo cáo & Doanh thu/i }).click();
        await expect(page).toHaveURL(/\/admin\/reports$/);
        await expect(page.getByText('Trung tâm Báo cáo & Phân tích Tài chính')).toBeVisible();

        const bedsCard = page
          .locator('div', { hasText: 'Báo cáo Công suất Giường bệnh' })
          .filter({ has: page.getByRole('button', { name: 'Tải xuống CSV' }) })
          .last();
        const downloadPromise = page.waitForEvent('download');
        await bedsCard.getByRole('button', { name: 'Tải xuống CSV' }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/\.csv$/i);

        const filePath = await download.path();
        expect(filePath).toBeTruthy();
        const buf = fs.readFileSync(filePath!);
        expect(buf[0]).toBe(0xef);
        expect(buf[1]).toBe(0xbb);
        expect(buf[2]).toBe(0xbf);
        const lines = buf.toString('utf8').trim().split(/\r?\n/);
        expect(lines.length).toBeGreaterThanOrEqual(201);
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 4: Kiểm tra 4 trang Quản lý toàn viện (Lịch hẹn, Bệnh nhân, Bác sĩ & Điều dưỡng, Hồ sơ bệnh án)',
      '10-admin-lookup-pages',
      async () => {
        const sidebar = page.getByRole('complementary');
        await sidebar.getByRole('link', { name: 'Lịch hẹn', exact: true }).click();
        await expect(page).toHaveURL(/\/admin\/appointments$/);
        await expect(page.getByText('Quản lý Lịch hẹn Toàn viện')).toBeVisible();

        await sidebar.getByRole('link', { name: 'Bệnh nhân', exact: true }).click();
        await expect(page).toHaveURL(/\/admin\/patients$/);
        await expect(page.getByText('Danh bạ Bệnh nhân')).toBeVisible();

        await sidebar.getByRole('link', { name: /Bác sĩ & Điều dưỡng/i }).click();
        await expect(page).toHaveURL(/\/admin\/staff$/);
        await expect(page.getByText('Quản lý Bác sĩ, Điều dưỡng & Lịch trực')).toBeVisible();

        await sidebar.getByRole('link', { name: /Hồ sơ bệnh án/i }).click();
        await expect(page).toHaveURL(/\/admin\/records$/);
        await expect(page.getByText('Kho Lưu trữ Hồ sơ Bệnh án')).toBeVisible();
      }
    );
  });
});
