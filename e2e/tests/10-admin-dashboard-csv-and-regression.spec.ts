import fs from 'fs';
import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

test.describe('Kịch bản 10 (TC-10): Dashboard Giám đốc BV, Biểu đồ 7 ngày, Công suất giường & Xuất báo cáo CSV', () => {
  test('Hiển thị 4 KPI, biểu đồ 7 ngày, công suất giường 78%, xuất CSV UTF-8 BOM & duyệt lịch bác sĩ, nhật ký hệ thống', async ({
    page
  }, testInfo) => {
    await visualStep(
      page,
      testInfo,
      'Bước 1: Đăng nhập Demo "Giám đốc" -> kiểm tra 4 KPI, biểu đồ 7 ngày và công suất giường 78% (156/200)',
      '10-admin-dashboard-kpis',
      async () => {
        await loginWithDemoCard(page, 'Giám đốc');
        await expect(page).toHaveURL(/\/director$/);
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
      'Bước 3: Mở Báo cáo & Doanh thu (/director/reports) -> tải xuống Báo cáo Công suất Giường bệnh (.csv)',
      '10-admin-reports-csv',
      async () => {
        await page.getByRole('link', { name: /Báo cáo & Doanh thu/i }).click();
        await expect(page).toHaveURL(/\/director\/reports$/);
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
      'Bước 4: Mở Lịch bác sĩ và Nhật ký hệ thống; Giám đốc không còn trang tra cứu bệnh án hay bệnh nhân',
      '10-director-schedules-audit',
      async () => {
        const sidebar = page.getByRole('complementary');
        await sidebar.getByRole('link', { name: 'Lịch bác sĩ', exact: true }).click();
        await expect(page).toHaveURL(/\/director\/schedules$/);
        await expect(page.getByText('Lịch làm việc Bác sĩ')).toBeVisible();

        await sidebar.getByRole('link', { name: 'Nhật ký hệ thống', exact: true }).click();
        await expect(page).toHaveURL(/\/director\/audit-logs$/);
        await expect(page.getByRole('heading', { name: 'Nhật ký hệ thống' })).toBeVisible();

        await expect(sidebar.getByRole('link', { name: /Hồ sơ bệnh án/i })).toHaveCount(0);
        await expect(sidebar.getByRole('link', { name: 'Bệnh nhân', exact: true })).toHaveCount(0);
      }
    );
  });
});
