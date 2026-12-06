import path from 'path';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

require(path.resolve(__dirname, '../../backend/node_modules/dotenv')).config({
  path: path.resolve(__dirname, '../../.env')
});
const { PrismaClient } = require(
  path.resolve(__dirname, '../../backend/node_modules/@prisma/client')
);
const prisma = new PrismaClient();

const API_URL = process.env.E2E_API_URL || 'http://localhost:4000/api';
const STAMP = Date.now();
const PATIENT_NAME = `BN E2E Tang ${String(STAMP).slice(-5)}`;
const PATIENT_EMAIL = `e2e.floorplan.${STAMP}@antam.vn`;
const PATIENT_PASSWORD = 'Password123!';

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(new Date());

async function apiLogin(api: APIRequestContext, email: string, password = '123456') {
  const res = await api.post(`${API_URL}/auth/login`, { data: { email, password } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).data as {
    token: string;
    user: { id: string; doctorProfile?: { id: string }; patientProfile?: { id: string } };
  };
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

let patientUserId = '';
let patientId = '';
let patientCode = '';
let appointmentId = '';
const touchedBedIds = new Set<string>();

test.describe('Kịch bản 11: Sơ đồ phòng bệnh 2 cấp, Tìm kiếm mờ & Chỉ định nhập viện (Bác sĩ -> Điều dưỡng -> Giám đốc)', () => {
  test.beforeAll(async () => {
    const api = await request.newContext();
    const doctor = await apiLogin(api, 'long.doctor@antam.vn');
    const nurse = await apiLogin(api, 'mai.nurse@antam.vn');

    await api.post(`${API_URL}/doctor/schedules`, {
      headers: bearer(doctor.token),
      data: { date: today, session: 'MORNING', isAvailable: true }
    });

    const reg = await api.post(`${API_URL}/auth/register`, {
      data: {
        email: PATIENT_EMAIL,
        password: PATIENT_PASSWORD,
        fullName: PATIENT_NAME,
        phone: `097${String(STAMP).slice(-7)}`
      }
    });
    expect(reg.status()).toBe(201);
    const regData = (await reg.json()).data;
    patientUserId = regData.user.id;
    patientId = regData.user.patientProfile.id;
    patientCode = regData.user.patientProfile.patientCode;

    const book = await api.post(`${API_URL}/patient/appointments`, {
      headers: bearer(regData.token),
      data: {
        doctorId: doctor.user.doctorProfile!.id,
        date: today,
        session: 'MORNING',
        bookingFlow: 'BY_DOCTOR',
        chiefComplaint: 'Sốt cao liên tục cần đánh giá nhập viện'
      }
    });
    expect(book.status()).toBe(201);
    appointmentId = (await book.json()).data.id;

    const checkIn = await api.post(`${API_URL}/nurse/appointments/${appointmentId}/check-in`, {
      headers: bearer(nurse.token),
      data: {}
    });
    expect(checkIn.ok()).toBeTruthy();

    await api.dispose();
  });

  test.afterAll(async () => {
    try {
      if (patientId) {
        const occBeds = await prisma.bed.findMany({
          where: { currentPatientId: patientId },
          select: { id: true }
        });
        occBeds.forEach((b: { id: string }) => touchedBedIds.add(b.id));

        await prisma.bed.updateMany({
          where: { currentPatientId: patientId },
          data: { status: 'AVAILABLE', currentPatientId: null, admittedAt: null, notes: null }
        });

        for (const bid of touchedBedIds) {
          const b = await prisma.bed.findUnique({ where: { id: bid } });
          if (b && Array.isArray(b.assignmentHistory)) {
            const cleaned = (b.assignmentHistory as Array<Record<string, unknown>>).filter(
              (item) => item.patientId !== patientId
            );
            await prisma.bed.update({
              where: { id: bid },
              data: { assignmentHistory: cleaned }
            });
          }
        }

        await prisma.payment.deleteMany({ where: { patientId } });
        await prisma.invoice.deleteMany({ where: { patientId } });
        await prisma.prescription.deleteMany({ where: { patientId } });
        await prisma.medicalRecord.deleteMany({ where: { patientId } });
        await prisma.appointment.deleteMany({ where: { patientId } });
      }
      if (patientUserId) {
        await prisma.notification.deleteMany({ where: { userId: patientUserId } });
        await prisma.auditLog.deleteMany({ where: { actorUserId: patientUserId } });
      }
      if (patientId) {
        await prisma.patient.deleteMany({ where: { id: patientId } });
      }
      if (patientUserId) {
        await prisma.user.deleteMany({ where: { id: patientUserId } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  test('Luồng hoàn chỉnh: Bác sĩ chỉ định nhập viện -> Điều dưỡng xếp tự động trên sơ đồ 2 cấp -> Giám đốc chuyển giường & xuất viện', async ({
    page
  }, testInfo) => {
    let assignedBedNumber = '';

    await visualStep(
      page,
      testInfo,
      'Bước 1: Bác sĩ mở bệnh án, bật Chỉ định nhập viện nội trú & công bố',
      '11-01-doctor-admission-order',
      async () => {
        await loginWithDemoCard(page, 'Hoàng Minh Long');
        await expect(page).toHaveURL(/\/doctor$/);

        await page.goto(`/doctor/exam/${appointmentId}`);
        await expect(page.getByTestId('doctor-admission-card')).toBeVisible();

        await page
          .getByPlaceholder('Ví dụ: Viêm họng cấp, Tăng huyết áp...')
          .fill('Sốt xuất huyết theo dõi E2E');
        await page.getByRole('button', { name: 'Chỉ định nhập viện nội trú' }).click();
        await page
          .getByPlaceholder(/Cần truyền dịch/)
          .fill('Theo dõi tiểu cầu & truyền dịch nội trú E2E');

        await page.getByRole('button', { name: 'Công bố kết quả & Tạo hóa đơn' }).click();
        await expect(page.getByText('Chờ điều dưỡng xếp phòng')).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 2: Điều dưỡng mở Sơ đồ tầng 2 cấp & Xếp tự động (đúng khoa) từ chỉ định bác sĩ',
      '11-02-nurse-floorplan-auto-assign',
      async () => {
        await page.context().clearCookies();
        await page.evaluate(() => window.localStorage.clear());
        await loginWithDemoCard(page, 'Phạm Thị Mai');
        await page.getByRole('link', { name: /Quản lý Giường bệnh/i }).click();
        await expect(page).toHaveURL(/\/nurse\/beds$/);

        await expect(page.getByTestId('ward-floor-plan')).toBeVisible();
        const queuePanel = page.getByTestId('admission-requests-panel');
        await expect(queuePanel).toBeVisible();
        await expect(queuePanel).toContainText(PATIENT_NAME);

        const reqCard = queuePanel.locator(`[data-testid^="admission-req-"]`, {
          hasText: PATIENT_NAME
        });
        await reqCard.getByRole('button', { name: 'Xếp tự động (đúng khoa)' }).click();

        await expect(page.getByText(/Đã xếp tự động giường/)).toBeVisible();
        await expect(page.getByTestId('room-detail-floor-plan')).toBeVisible();

        const occupiedCard = page
          .getByTestId('room-detail-floor-plan')
          .locator('[data-bed-status="OCCUPIED"]', { hasText: PATIENT_NAME });
        await expect(occupiedCard).toBeVisible();
        const testId = (await occupiedCard.getAttribute('data-testid')) || '';
        assignedBedNumber = testId.replace('bed-card-', '');
        expect(assignedBedNumber).toBeTruthy();

        const bedRow = await prisma.bed.findUnique({ where: { bedNumber: assignedBedNumber } });
        if (bedRow) touchedBedIds.add(bedRow.id);
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 3: Giám đốc BV mở Sơ đồ tầng, tìm kiếm mờ, chuyển giường & xuất viện',
      '11-03-admin-floorplan-transfer-discharge',
      async () => {
        await page.context().clearCookies();
        await page.evaluate(() => window.localStorage.clear());
        await loginWithDemoCard(page, 'Giám đốc BV');
        await expect(page).toHaveURL(/\/admin$/);

        await page.getByRole('link', { name: 'Khoa & Phòng' }).click();
        await page.getByRole('button', { name: /Giường bệnh/i }).click();
        await expect(page.getByRole('button', { name: 'Thêm Giường' })).toBeVisible();
        await expect(page.getByTestId('ward-floor-plan')).toBeVisible();

        // Tìm kiếm mờ bằng mã bệnh nhân không dấu gạch nối
        const compactCode = patientCode.replace('-', '').toLowerCase();
        await page.getByPlaceholder('Tìm số giường, phòng, tên BN...').fill(compactCode);

        const foundCard = page.getByTestId(`bed-card-${assignedBedNumber}`);
        await expect(foundCard).toBeVisible();
        await expect(foundCard).toContainText(PATIENT_NAME);

        // Chuyển giường từ phòng/giường hiện tại sang giường trống tiếp theo
        await foundCard.getByRole('button', { name: 'Chuyển giường' }).click();
        await expect(page.getByText(new RegExp(`Chuyển giường cho ${PATIENT_NAME}`))).toBeVisible();
        await page.getByRole('button', { name: 'Xác nhận chuyển giường' }).click();
        await expect(
          page.getByText(new RegExp(`Đã chuyển bệnh nhân từ giường ${assignedBedNumber}`))
        ).toBeVisible();

        // Tìm lại theo tên không dấu và Xuất viện
        const unaccentedName = PATIENT_NAME.toLowerCase();
        await page.getByPlaceholder('Tìm số giường, phòng, tên BN...').fill(unaccentedName);
        const transferredCard = page
          .locator('[data-bed-status="OCCUPIED"]', { hasText: PATIENT_NAME })
          .first();
        await expect(transferredCard).toBeVisible();
        const newBedTestId = (await transferredCard.getAttribute('data-testid')) || '';
        const newBedNumber = newBedTestId.replace('bed-card-', '');
        const newBedRow = await prisma.bed.findUnique({ where: { bedNumber: newBedNumber } });
        if (newBedRow) touchedBedIds.add(newBedRow.id);

        await transferredCard.getByRole('button', { name: 'Xuất viện' }).click();
        await page.getByRole('button', { name: 'Xác nhận xuất viện' }).click();
        await expect(
          page.getByText(new RegExp(`Đã xuất viện & trả giường ${newBedNumber}`))
        ).toBeVisible();
      }
    );
  });
});
