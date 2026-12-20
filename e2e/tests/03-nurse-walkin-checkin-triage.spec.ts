import path from 'path';
import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

require(path.resolve(__dirname, '../../backend/node_modules/dotenv')).config({
  path: path.resolve(__dirname, '../../.env')
});
const { PrismaClient } = require(path.resolve(__dirname, '../../backend/node_modules/@prisma/client'));
const prisma = new PrismaClient();

const WALKIN_DATE = '2099-09-15';
const WALKIN_NAME = `WalkIn UI Test ${Date.now().toString().slice(-4)}`;

test.describe('Kịch bản 03: Điều dưỡng Tiếp nhận Walk-in & Đo sinh hiệu BMI trực quan', () => {
  test.afterAll(async () => {
    const appts = await prisma.appointment.findMany({
      where: {
        appointmentDate: new Date(`${WALKIN_DATE}T00:00:00.000Z`),
        patient: { user: { fullName: WALKIN_NAME } }
      },
      select: { id: true, patientId: true, doctorId: true, patient: { select: { userId: true } } }
    });

    const aptIds = appts.map((a: { id: string }) => a.id);
    const patientIds = appts.map((a: { patientId: string }) => a.patientId);
    const userIds = appts.map((a: { patient: { userId: string } }) => a.patient.userId);
    const doctorIds = appts.map((a: { doctorId: string }) => a.doctorId);

    if (aptIds.length > 0) {
      await prisma.appointment.deleteMany({ where: { id: { in: aptIds } } });
    }
    if (doctorIds.length > 0) {
      await prisma.doctorSchedule.deleteMany({
        where: {
          doctorId: { in: doctorIds },
          scheduleDate: new Date(`${WALKIN_DATE}T00:00:00.000Z`)
        }
      });
    }
    if (userIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    }
    if (patientIds.length > 0) {
      await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
    }
    if (userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.$disconnect();
  });

  test('Đăng ký khám Walk-in tạo BN mới trên Modal rồi đo sinh hiệu tự tính BMI 22.5', async ({
    page
  }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Đăng nhập Điều dưỡng và chọn ngày khám 2099-09-15', '03-nurse-reception-home', async () => {
      await loginWithDemoCard(page, 'Phạm Thị Mai');
      await expect(page).toHaveURL(/\/nurse/);
      // Chọn nơi trực trước khi danh sách tiếp nhận hiện ra
      await page.getByRole('button', { name: /Tất cả phòng/ }).click();
      await page.locator('input[type="date"]').first().fill(WALKIN_DATE);
    });

    await visualStep(page, testInfo, 'Bước 2: Mở Modal Walk-in, nhập bệnh nhân mới & bấm Tiếp nhận cấp STT', '03-nurse-walkin-modal', async () => {
      await page.getByRole('button', { name: 'Đăng ký Walk-in' }).click();
      await expect(page.getByText('Đăng ký Bệnh nhân Khám tại quầy (Walk-in)')).toBeVisible();

      await page.getByRole('button', { name: 'Tạo hồ sơ bệnh nhân mới' }).click();
      await page.getByPlaceholder('Nguyễn Văn A').fill(WALKIN_NAME);
      await page.getByPlaceholder('090xxxxxxx').fill('0905111222');
      await page.getByPlaceholder('Ví dụ: Sốt cao, ho khan 2 ngày...').fill('Sốt nhẹ, đau họng');

      await page.getByRole('button', { name: 'Tiếp nhận & Cấp STT' }).click();
      await expect(page.getByText(WALKIN_NAME, { exact: true })).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 3: Mở Modal "Đo sinh hiệu & BHYT", nhập 170cm / 65kg -> kiểm tra BMI 22.5 & lưu', '03-nurse-triage-bmi', async () => {
      const card = page.locator('div', { hasText: WALKIN_NAME }).filter({ has: page.getByRole('button', { name: /Đo sinh hiệu/i }) }).first();
      await card.getByRole('button', { name: /Đo sinh hiệu/i }).click();

      await expect(page.getByText(/Đo Sinh hiệu \(Triage Vitals\)/i)).toBeVisible();
      const inputByLabel = (labelText: string) =>
        page.locator(`xpath=//label[contains(., "${labelText}")]/following-sibling::div//input`);
      await inputByLabel('Chiều cao (cm)').fill('170');
      await inputByLabel('Cân nặng (kg)').fill('65');
      await expect(page.getByText('BMI ước tính: 22.5')).toBeVisible();

      await page.getByRole('button', { name: 'Lưu sinh hiệu & Thủ tục' }).click();
      await expect(page.getByText(/HA: 120\/80 mmHg/i).first()).toBeVisible();
    });
  });
});
