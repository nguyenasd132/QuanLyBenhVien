import path from 'path';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

/**
 * Kịch bản 09 (TV4-06 & TV4-07):
 * Ghép nối giao diện Cổng Điều dưỡng (NurseReceptionPage, NurseCashierPage, NurseBedsPage),
 * Thanh toán Bệnh nhân (BillingPage - VietQR) và đồng bộ Dashboard Quản lý (AdminDashboardPage).
 * Luồng liên hoàn: Hóa đơn tách biệt -> Thanh toán QR -> Thu ngân xác nhận nguyên tử
 * -> Quầy dược phát thuốc trừ kho -> Điều phối sơ đồ giường (Nhập/Chuyển/Xuất/Bảo trì) -> Dashboard.
 */
require(path.resolve(__dirname, '../../backend/node_modules/dotenv')).config({
  path: path.resolve(__dirname, '../../.env')
});
const { PrismaClient } = require(
  path.resolve(__dirname, '../../backend/node_modules/@prisma/client')
);
const prisma = new PrismaClient();

const API_URL = process.env.E2E_API_URL || 'http://localhost:4000/api';
const STAMP = Date.now();
const PATIENT_NAME = `BN E2E TV4 ${String(STAMP).slice(-5)}`;
const PATIENT_EMAIL = `e2e.tv4.${STAMP}@antam.vn`;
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
let appointmentId = '';
let hospitalInvoiceCode = '';
let rxInvoiceCode = '';
let prescriptionCode = '';
let vitCId = '';
let vitCInitialStock = 0;

test.describe('Kịch bản 09 (TV4-06 & TV4-07): Thanh toán QR -> Thu ngân -> Phát thuốc -> Giường bệnh -> Dashboard', () => {
  test.beforeAll(async () => {
    const api = await request.newContext();
    const doctor = await apiLogin(api, 'long.doctor@antam.vn');
    const nurse = await apiLogin(api, 'mai.nurse@antam.vn');

    const vitC = await prisma.medicine.findFirstOrThrow({
      where: { name: { contains: 'Vitamin C', mode: 'insensitive' } }
    });
    vitCId = vitC.id;
    vitCInitialStock = vitC.stockQuantity;

    // Đảm bảo lịch trực bác sĩ hôm nay mở
    await api.post(`${API_URL}/doctor/schedules`, {
      headers: bearer(doctor.token),
      data: { date: today, session: 'MORNING', isAvailable: true }
    });

    // 1. Tạo bệnh nhân mới & đặt lịch khám
    const reg = await api.post(`${API_URL}/auth/register`, {
      data: {
        email: PATIENT_EMAIL,
        password: PATIENT_PASSWORD,
        fullName: PATIENT_NAME,
        phone: '0908666888'
      }
    });
    expect(reg.status()).toBe(201);
    const regData = (await reg.json()).data;
    const patientToken = regData.token as string;
    patientUserId = regData.user.id;
    patientId = regData.user.patientProfile.id;

    const book = await api.post(`${API_URL}/patient/appointments`, {
      headers: bearer(patientToken),
      data: {
        doctorId: doctor.user.doctorProfile!.id,
        date: today,
        session: 'MORNING',
        bookingFlow: 'BY_DOCTOR',
        chiefComplaint: 'Khám tổng quát & kiểm tra huyết áp'
      }
    });
    expect(book.status()).toBe(201);
    appointmentId = (await book.json()).data.id;

    // 2. Điều dưỡng Check-in & Đo sinh hiệu (170cm, 65kg -> BMI 22.5)
    expect(
      (
        await api.post(`${API_URL}/nurse/appointments/${appointmentId}/check-in`, {
          headers: bearer(nurse.token),
          data: {}
        })
      ).ok()
    ).toBeTruthy();

    expect(
      (
        await api.post(`${API_URL}/nurse/appointments/${appointmentId}/triage`, {
          headers: bearer(nurse.token),
          data: {
            appointmentId,
            vitals: {
              bloodPressureSystolic: 120,
              bloodPressureDiastolic: 80,
              heartRate: 76,
              temperature: 36.8,
              spo2: 99,
              heightCm: 170,
              weightKg: 65
            },
            checklistData: {
              identityVerified: true,
              bhytVerified: true,
              allergyScreened: true,
              consentSigned: true
            }
          }
        })
      ).ok()
    ).toBeTruthy();

    // 3. Bác sĩ lưu bệnh án & công bố nguyên tử 2 hóa đơn (HOSPITAL_FEE + PRESCRIPTION)
    const recRes = await api.post(`${API_URL}/doctor/records`, {
      headers: bearer(doctor.token),
      data: {
        appointmentId,
        symptoms: 'Mệt nhẹ, ăn uống bình thường',
        diagnosis: `Suy nhược cơ thể nhẹ E2E ${String(STAMP).slice(-4)}`,
        icdCode: 'R53',
        clinicalNotes: 'Tim phổi bình thường',
        treatmentPlan: 'Bổ sung Vitamin C 5 ngày',
        prescription: {
          notes: 'Uống sau ăn sáng',
          items: [
            {
              medicineId: vitCId,
              quantity: 2,
              dosage: '1 viên/lần',
              frequency: '1 lần/ngày',
              durationDays: 2,
              instructions: 'Uống sau ăn'
            }
          ]
        },
        publish: true
      }
    });
    expect(recRes.ok()).toBeTruthy();
    const recBody = (await recRes.json()).data;
    prescriptionCode = recBody.prescription.prescriptionCode;
    const invs = recBody.invoices as Array<{ invoiceCode: string; invoiceType: string }>;
    hospitalInvoiceCode = invs.find((i) => i.invoiceType === 'HOSPITAL_FEE')?.invoiceCode || '';
    rxInvoiceCode = invs.find((i) => i.invoiceType === 'PRESCRIPTION')?.invoiceCode || '';
    expect(hospitalInvoiceCode).toBeTruthy();
    expect(rxInvoiceCode).toBeTruthy();

    await api.dispose();
  });

  test.afterAll(async () => {
    try {
      if (vitCId) {
        await prisma.medicine.update({
          where: { id: vitCId },
          data: { stockQuantity: vitCInitialStock }
        });
      }
      if (patientId) {
        await prisma.bed.updateMany({
          where: { currentPatientId: patientId },
          data: { status: 'AVAILABLE', currentPatientId: null, admittedAt: null, notes: null }
        });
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

  test('Luồng 1 (TV4-06 & TV4-07): BillingPage QR -> NurseCashierPage Xác nhận nguyên tử -> Quầy dược Phát thuốc', async ({
    page
  }, testInfo) => {
    await visualStep(
      page,
      testInfo,
      'Bước 1: Bệnh nhân đăng nhập mở BillingPage xem 2 hóa đơn tách biệt',
      '09-01-patient-billing-list',
      async () => {
        await page.goto('/login');
        await page.getByPlaceholder('name@antam.vn').fill(PATIENT_EMAIL);
        await page.getByPlaceholder('Nhập mật khẩu').fill(PATIENT_PASSWORD);
        await page.getByRole('button', { name: /Đăng nhập vào hệ thống/ }).click();
        await expect(page).toHaveURL(/\/patient/);

        await page.goto('/patient/billing');
        await expect(page.getByTestId(`patient-invoice-${hospitalInvoiceCode}`)).toBeVisible();
        await expect(page.getByTestId(`patient-invoice-${rxInvoiceCode}`)).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 2: Bệnh nhân bấm Thanh toán QR cho hóa đơn Đơn thuốc -> hiển thị Modal VietQR',
      '09-02-patient-qr-modal',
      async () => {
        const rxCard = page.getByTestId(`patient-invoice-${rxInvoiceCode}`);
        await rxCard.getByRole('button', { name: 'Thanh toán QR' }).click();

        await expect(page.getByText('Chuyển khoản VietQR An Tâm (Mô phỏng)')).toBeVisible();
        await expect(page.getByText('Vietcombank - CN TP.HCM')).toBeVisible();
        await expect(page.getByText(`ANTAM ${rxInvoiceCode}`)).toBeVisible();
        await page.getByRole('button', { name: /Đã hiểu, chờ thu ngân xác nhận/ }).click();

        await expect(rxCard.getByRole('button', { name: 'Xem thông tin QR' })).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 3: Điều dưỡng kiểm tra BMI, sau đó Thu ngân đăng nhập cổng /cashier',
      '09-03-nurse-cashier-pending-qr',
      async () => {
        await page.context().clearCookies();
        await page.evaluate(() => window.localStorage.clear());
        await loginWithDemoCard(page, 'Phạm Thị Mai');
        await expect(page).toHaveURL(/\/nurse/);
        await page.getByRole('button', { name: /Tất cả phòng/ }).click();
        await expect(page.getByText(/BMI: 22\.5/).first()).toBeVisible();

        await page.context().clearCookies();
        await page.evaluate(() => window.localStorage.clear());
        await loginWithDemoCard(page, 'Trần Thị Lan');
        await expect(page).toHaveURL(/\/cashier$/);
        await page.getByPlaceholder('Tìm mã hóa đơn, tên BN...').fill(rxInvoiceCode);
        // Đóng danh sách gợi ý thả xuống để không che thẻ bên dưới
        await page.keyboard.press('Escape');
        await expect(page.getByTestId(`cashier-invoice-${rxInvoiceCode}`)).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 4: Thu ngân xác nhận thanh toán QR nguyên tử -> mở khóa đơn thuốc',
      '09-04-nurse-confirm-payment',
      async () => {
        // Quầy thu 3 cột: người bệnh được chọn sẵn, hóa đơn đã được tick gộp vào lần thu
        const invCard = page.getByTestId(`cashier-invoice-${rxInvoiceCode}`);
        await expect(invCard.getByRole('checkbox')).toBeChecked();
        await page.getByRole('button', { name: 'VietQR' }).click();
        await page.getByPlaceholder(/Đã đối chiếu biên lai/).fill('Đã nhận CK VietQR E2E');
        await page.getByRole('button', { name: /Xác nhận đã thu/ }).click();

        await expect(page.getByText(new RegExp(`Đã xác nhận thanh toán ${rxInvoiceCode}`))).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 5: Điều dưỡng mở Quầy dược -> Xác nhận Phát thuốc trừ tồn kho',
      '09-05-nurse-dispense-rx',
      async () => {
        await page.context().clearCookies();
        await page.evaluate(() => window.localStorage.clear());
        await loginWithDemoCard(page, 'Phạm Thị Mai');
        await expect(page).toHaveURL(/\/nurse/);
        await page.getByRole('link', { name: /Phát thuốc \(Quầy dược\)/i }).click();
        await expect(page).toHaveURL(/\/nurse\/pharmacy$/);
        await page.getByPlaceholder('Tìm mã đơn thuốc, bệnh nhân...').fill(prescriptionCode);
        // Đóng danh sách gợi ý thả xuống để không che thẻ bên dưới
        await page.keyboard.press('Escape');

        const rxCard = page.getByTestId(`cashier-rx-${prescriptionCode}`);
        await expect(rxCard).toBeVisible();
        await rxCard.getByRole('button', { name: 'Xác nhận Phát thuốc' }).click();

        await expect(
          page.getByText(new RegExp(`Đã cấp phát đơn thuốc ${prescriptionCode}`))
        ).toBeVisible();
      }
    );
  });

  test('Luồng 2 (TV4-06 & TV4-07): Điều phối Giường bệnh (NurseBedsPage) & Đồng bộ Dashboard (AdminDashboardPage)', async ({
    page
  }, testInfo) => {
    let firstBedNumber = '';

    await visualStep(
      page,
      testInfo,
      'Bước 1: Điều dưỡng mở Sơ đồ Giường bệnh, lọc Giường trống & Nhập viện cho bệnh nhân',
      '09-06-nurse-bed-admit',
      async () => {
        await loginWithDemoCard(page, 'Phạm Thị Mai');
        await page.getByRole('link', { name: /Quản lý Giường bệnh/i }).click();
        await expect(page).toHaveURL(/\/nurse\/beds$/);

        await page.getByRole('button', { name: 'Danh sách thẻ' }).click();
        await page.getByRole('button', { name: 'Giường trống' }).click();
        const firstAvailableCard = page.locator('[data-bed-status="AVAILABLE"]').first();
        await expect(firstAvailableCard).toBeVisible();
        const testId = (await firstAvailableCard.getAttribute('data-testid')) || '';
        firstBedNumber = testId.replace('bed-card-', '');

        await firstAvailableCard.getByRole('button', { name: 'Nhập viện' }).click();
        await expect(
          page.getByText(new RegExp(`Tiếp nhận Bệnh nhân vào Giường ${firstBedNumber}`))
        ).toBeVisible();

        await page.getByPlaceholder('Nhập tên, mã BN hoặc SĐT...').fill(PATIENT_NAME);
        await expect(page.locator('select').first()).toContainText(PATIENT_NAME);
        await page
          .getByPlaceholder(/Theo dõi sốt xuất huyết/)
          .fill('Nhập viện theo dõi nội trú E2E');
        await page.getByRole('button', { name: 'Xác nhận xếp giường' }).click();

        await expect(page.getByText(new RegExp(`Đã xếp giường ${firstBedNumber}`))).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 2: Tìm giường vừa xếp -> Xuất viện trả giường về trạng thái Trống',
      '09-07-nurse-bed-discharge',
      async () => {
        await page.getByRole('button', { name: 'Tất cả trạng thái' }).click();
        await page.getByPlaceholder('Tìm số giường, phòng, tên BN...').fill(firstBedNumber);

        const occupiedCard = page.getByTestId(`bed-card-${firstBedNumber}`);
        await expect(occupiedCard).toBeVisible();
        await expect(occupiedCard).toContainText(PATIENT_NAME);

        await occupiedCard.getByRole('button', { name: 'Xuất viện' }).click();
        await expect(
          page.getByText(new RegExp(`Xuất viện & Trả giường ${firstBedNumber}`))
        ).toBeVisible();
        await page.getByRole('button', { name: 'Xác nhận xuất viện' }).click();

        await expect(
          page.getByText(new RegExp(`Đã xuất viện & trả giường ${firstBedNumber}`))
        ).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Bước 3: Giám đốc bệnh viện mở DirectorDashboardPage kiểm tra đồng bộ số liệu toàn viện',
      '09-08-admin-dashboard-sync',
      async () => {
        await page.context().clearCookies();
        await page.evaluate(() => window.localStorage.clear());
        await loginWithDemoCard(page, 'Giám đốc');
        await expect(page).toHaveURL(/\/director/);
        await expect(page.getByText(/Giường đang sử dụng|Công suất giường/i).first()).toBeVisible();
      }
    );
  });
});
