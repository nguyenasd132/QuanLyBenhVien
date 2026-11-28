import path from 'path';
import { expect, test } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

require(path.resolve(__dirname, '../../backend/node_modules/dotenv')).config({
  path: path.resolve(__dirname, '../../.env')
});
const { Prisma, PrismaClient } = require(path.resolve(__dirname, '../../backend/node_modules/@prisma/client'));
const prisma = new PrismaClient();

function getOffsetLocalISODate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const tzOffset = d.getTimezoneOffset();
  return new Date(d.getTime() - tzOffset * 60_000).toISOString().slice(0, 10);
}

const TARGET_DATE = getOffsetLocalISODate(5);

let createdScheduleId: string | null = null;
let prevScheduleLastQueue = 0;
let patientUserId = '';
let patientId = '';
let prevPatientSnapshot: {
  allergies: unknown;
  chronicConditions: unknown;
  emergencyContact: unknown;
  bloodType: string | null;
} | null = null;
let bookedAppointmentCode = '';
const testStartedAt = new Date();

test.describe('Kịch bản 07: Cổng Bệnh nhân TV2 — Đặt lịch 3 luồng, Quản lý lịch hẹn, Hồ sơ & Thông báo', () => {
  test.beforeAll(async () => {
    const patientUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'minhanh.patient@antam.vn' },
      include: { patientProfile: true }
    });
    patientUserId = patientUser.id;
    patientId = patientUser.patientProfile.id;
    prevPatientSnapshot = {
      allergies: patientUser.patientProfile.allergies,
      chronicConditions: patientUser.patientProfile.chronicConditions,
      emergencyContact: patientUser.patientProfile.emergencyContact,
      bloodType: patientUser.patientProfile.bloodType
    };

    const doctor = await prisma.doctor.findUniqueOrThrow({ where: { doctorCode: 'BS-001' } });
    const targetDateObj = new Date(`${TARGET_DATE}T00:00:00.000Z`);

    await prisma.appointment.deleteMany({
      where: {
        patientId,
        doctorId: doctor.id,
        appointmentDate: targetDateObj,
        session: 'MORNING'
      }
    });

    const existingSchedule = await prisma.doctorSchedule.findUnique({
      where: {
        doctorId_scheduleDate_session: {
          doctorId: doctor.id,
          scheduleDate: targetDateObj,
          session: 'MORNING'
        }
      }
    });

    if (existingSchedule) {
      prevScheduleLastQueue = existingSchedule.lastQueueNumber;
      await prisma.doctorSchedule.update({
        where: { id: existingSchedule.id },
        data: { isAvailable: true }
      });
    } else {
      const created = await prisma.doctorSchedule.create({
        data: {
          doctorId: doctor.id,
          scheduleDate: targetDateObj,
          session: 'MORNING',
          startTime: '07:30',
          endTime: '11:30',
          maxPatients: 20,
          avgMinutesPerPatient: 12,
          lastQueueNumber: 0,
          isAvailable: true
        }
      });
      createdScheduleId = created.id;
    }
  });

  test.afterAll(async () => {
    if (bookedAppointmentCode) {
      await prisma.appointment.deleteMany({
        where: { appointmentCode: bookedAppointmentCode }
      });
    }
    if (createdScheduleId) {
      await prisma.doctorSchedule.deleteMany({
        where: { id: createdScheduleId }
      });
    } else {
      const doctor = await prisma.doctor.findUnique({ where: { doctorCode: 'BS-001' } });
      if (doctor) {
        await prisma.doctorSchedule.updateMany({
          where: {
            doctorId: doctor.id,
            scheduleDate: new Date(`${TARGET_DATE}T00:00:00.000Z`),
            session: 'MORNING'
          },
          data: { lastQueueNumber: prevScheduleLastQueue }
        });
      }
    }
    if (patientId && prevPatientSnapshot) {
      await prisma.patient.update({
        where: { id: patientId },
        data: {
          allergies: prevPatientSnapshot.allergies ?? Prisma.DbNull,
          chronicConditions: prevPatientSnapshot.chronicConditions ?? Prisma.DbNull,
          emergencyContact: prevPatientSnapshot.emergencyContact ?? Prisma.DbNull,
          bloodType: prevPatientSnapshot.bloodType
        }
      });
    }
    if (patientUserId) {
      await prisma.notification.deleteMany({
        where: {
          userId: patientUserId,
          createdAt: { gte: testStartedAt }
        }
      });
    }
    await prisma.$disconnect();
  });

  test('Bệnh nhân đặt lịch khám theo buổi, xem & hủy lịch hẹn, cập nhật hồ sơ dị ứng và xem thông báo', async ({
    page
  }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Đăng nhập Demo "Lê Minh Anh" vào Cổng Bệnh nhân', '07-patient-login', async () => {
      await loginWithDemoCard(page, 'Lê Minh Anh');
      await expect(page).toHaveURL(/\/patient$/);
    });

    await visualStep(page, testInfo, 'Bước 2: Mở Đặt lịch khám 3 luồng, chọn Nội Tổng Quát & lấy STT Buổi Sáng', '07-patient-booking-wizard', async () => {
      await page.getByRole('link', { name: 'Đặt lịch khám' }).first().click();
      await expect(page).toHaveURL(/\/patient\/book$/);

      await expect(page.getByRole('button', { name: '1. Theo chuyên khoa' })).toBeVisible();
      await expect(page.getByRole('button', { name: '2. Theo bác sĩ' })).toBeVisible();
      await expect(page.getByRole('button', { name: '3. Theo ngày khám' })).toBeVisible();

      await page.getByRole('button', { name: /Nội tổng quát.*₫/i }).first().click();
      await page.locator('input[type="date"]').fill(TARGET_DATE);

      const morningSlot = page
        .locator('button')
        .filter({ hasText: 'Hoàng Minh Long' })
        .filter({ hasText: 'Buổi Sáng' })
        .first();
      await expect(morningSlot).toBeVisible();
      await morningSlot.click();

      await page
        .getByPlaceholder('Ví dụ: Đau đầu, chóng mặt nhẹ 2 ngày nay...')
        .fill('Khám sức khỏe định kỳ E2E TV2');
      await page.getByRole('button', { name: 'Xác nhận lấy STT & Đặt lịch' }).click();

      await expect(page.getByText('Phiếu khám ngoại trú An Tâm')).toBeVisible();
      await expect(page.getByText('Đặt lịch khám thành công')).toBeVisible();

      const codeText = await page
        .locator('p.text-xs.font-bold.text-slate-900')
        .filter({ hasText: /^[A-Z]+-[A-Z0-9-]+$/ })
        .first()
        .textContent();
      bookedAppointmentCode = (codeText || '').trim();
      expect(bookedAppointmentCode.length).toBeGreaterThan(3);
    });

    await visualStep(page, testInfo, 'Bước 3: Xem phiếu khám QR trong Lịch hẹn của tôi và hủy lịch hẹn vừa tạo', '07-patient-appointments-cancel', async () => {
      await page.getByRole('link', { name: 'Xem trong Lịch hẹn của tôi' }).click();
      await expect(page).toHaveURL(/\/patient\/appointments$/);
      await expect(page.getByText(bookedAppointmentCode, { exact: true }).first()).toBeVisible();

      const targetCard = page
        .locator('div.bg-white')
        .filter({ hasText: bookedAppointmentCode })
        .first();

      await targetCard.getByRole('button', { name: 'Chi tiết' }).click();
      await expect(page.getByText(`Chi tiết lịch hẹn ${bookedAppointmentCode}`)).toBeVisible();
      await page.getByRole('button', { name: 'Đóng' }).first().click().catch(async () => {
        await page.keyboard.press('Escape');
      });

      await targetCard.getByRole('button', { name: 'Hủy lịch' }).click();
      await page.getByRole('button', { name: 'Bận công việc đột xuất' }).click();
      await page.getByRole('button', { name: 'Xác nhận hủy lịch' }).click();

      await expect(targetCard.getByText('Đã hủy').first()).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 4: Cập nhật Hồ sơ sức khỏe (thêm dị ứng & bệnh nền) và lưu xuống DB', '07-patient-health-profile', async () => {
      await page.getByRole('link', { name: 'Hồ sơ sức khỏe' }).first().click();
      await expect(page).toHaveURL(/\/patient\/profile$/);

      await page.getByPlaceholder('VD: Penicillin').fill('Cephalexin E2E');
      await page.getByPlaceholder('Phát ban...').fill('Nổi mề đay');
      await page
        .getByPlaceholder('Phát ban...')
        .locator('xpath=ancestor::div[contains(@class,"grid")][1]//button')
        .last()
        .click();

      await page.getByPlaceholder('VD: Tăng huyết áp').fill('Viêm xoang E2E');
      await page.getByPlaceholder('2022').fill('2021');
      await page
        .getByPlaceholder('2022')
        .locator('xpath=ancestor::div[contains(@class,"grid")][1]//button')
        .last()
        .click();

      await expect(page.getByText('Cephalexin E2E')).toBeVisible();
      await expect(page.getByText('Viêm xoang E2E')).toBeVisible();

      const [saveResp] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/api/patient/profile') && ['PUT', 'PATCH'].includes(r.request().method())
        ),
        page.getByRole('button', { name: 'Lưu thay đổi hồ sơ' }).click()
      ]);
      expect(saveResp.status(), await saveResp.text()).toBe(200);
      await expect(page.getByText('Đã lưu hồ sơ sức khỏe')).toBeVisible();

      await page.reload();
      await expect(page.getByText('Cephalexin E2E')).toBeVisible();
      await expect(page.getByText('Viêm xoang E2E')).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 5: Mở chuông Thông báo trên header và đánh dấu đã đọc tất cả', '07-patient-notifications', async () => {
      await page.getByRole('button', { name: 'Thông báo' }).click();
      await expect(page.locator('div').filter({ hasText: 'Thông báo' }).getByText('Thông báo', { exact: true }).first()).toBeVisible();

      const markAllBtn = page.getByRole('button', { name: 'Đọc tất cả' });
      if (await markAllBtn.isVisible().catch(() => false)) {
        await markAllBtn.click();
        await expect(page.getByText('Đã đọc tất cả')).toBeVisible();
      }
    });
  });
});
