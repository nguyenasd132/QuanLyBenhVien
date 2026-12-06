import path from 'path';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

let prisma: {
  appointmentReview: { deleteMany: (args: unknown) => Promise<unknown> };
  payment: { deleteMany: (args: unknown) => Promise<unknown> };
  invoice: { deleteMany: (args: unknown) => Promise<unknown> };
  prescription: { deleteMany: (args: unknown) => Promise<unknown> };
  medicalRecord: { deleteMany: (args: unknown) => Promise<unknown> };
  appointment: { deleteMany: (args: unknown) => Promise<unknown> };
  notification: { deleteMany: (args: unknown) => Promise<unknown> };
  auditLog: { deleteMany: (args: unknown) => Promise<unknown> };
  patient: { deleteMany: (args: unknown) => Promise<unknown> };
  user: { deleteMany: (args: unknown) => Promise<unknown> };
  $disconnect: () => Promise<void>;
} | null = null;

try {
  require(path.resolve(__dirname, '../../backend/node_modules/dotenv')).config({
    path: path.resolve(__dirname, '../../.env')
  });
  const { PrismaClient } = require(
    path.resolve(__dirname, '../../backend/node_modules/@prisma/client')
  );
  prisma = new PrismaClient();
} catch {
  prisma = null;
}

const API_URL = process.env.E2E_API_URL || 'http://localhost:4000/api';
const STAMP = Date.now();
const PATIENT_NAME = `Nguyễn Minh Anh E2E ${String(STAMP).slice(-4)}`;
const PATIENT_EMAIL = `e2e.stage4.${STAMP}@antam.vn`;
const PATIENT_PHONE = `0978${String(STAMP).slice(-6)}`;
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

async function clearSession(page: import('@playwright/test').Page) {
  await page.context().clearCookies();
  await page.evaluate(() => {
    try {
      window.localStorage.clear();
      window.sessionStorage.clear();
    } catch {
      // ignore on about:blank
    }
  });
  await page.goto('about:blank');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Email & Mật khẩu' })).toBeVisible();
}

async function loginWithEmail(page: import('@playwright/test').Page, email: string, password = '123456') {
  await clearSession(page);
  await page.getByPlaceholder('name@antam.vn').fill(email);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập vào hệ thống' }).click();
  await expect(page).toHaveURL(/\/(patient|doctor|nurse|admin)$/);
}

let patientUserId = '';
let patientId = '';
let appointmentId = '';
let appointmentCode = '';

test.describe('Kịch bản 12: Toàn trình Khám chữa bệnh Ngoại trú 4 Giai đoạn (OTP + BHYT -> Sàng lọc QR & Sốt -> CLS/X-Quang/ICD-10/Chặn Dị ứng/Ký số -> VietQR/HĐĐT/Y lệnh 37.4°C/Đánh giá 5★)', () => {
  test.beforeAll(async () => {
    const api = await request.newContext();
    const docLong = await apiLogin(api, 'long.doctor@antam.vn');
    const docNam = await apiLogin(api, 'nam.doctor@antam.vn');

    await api.post(`${API_URL}/doctor/schedules`, {
      headers: bearer(docLong.token),
      data: { date: today, session: 'MORNING', maxPatients: 30, isAvailable: true }
    });
    await api.post(`${API_URL}/doctor/schedules`, {
      headers: bearer(docNam.token),
      data: { date: today, session: 'MORNING', maxPatients: 30, isAvailable: true }
    });

    const reg = await api.post(`${API_URL}/auth/register`, {
      data: {
        email: PATIENT_EMAIL,
        password: PATIENT_PASSWORD,
        fullName: PATIENT_NAME,
        phone: PATIENT_PHONE
      }
    });
    expect(reg.status()).toBe(201);
    const regData = (await reg.json()).data;
    patientUserId = regData.user.id;
    patientId = regData.user.patientProfile.id;

    await api.dispose();
  });

  test.afterAll(async () => {
    if (!prisma) return;
    try {
      if (patientId) {
        await prisma.appointmentReview.deleteMany({ where: { patientId } });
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
    } catch {
      // ignore cleanup failures when running purely against remote/Docker DB without direct access
    } finally {
      await prisma.$disconnect();
    }
  });

  test('Thực thi trọn vẹn Giai đoạn 1 -> 2 -> 3 -> 4 trên trình duyệt', async ({ page }, testInfo) => {
    test.setTimeout(
      process.env.PW_VIDEO === '1' || process.env.PW_VISUAL === '1' ? 240_000 : 120_000
    );

    // =========================================================================
    // GIAI ĐOẠN 1: Bệnh nhân đăng nhập OTP + Đặt lịch khung giờ 08:30 - 09:00 + BHYT
    // =========================================================================
    await visualStep(
      page,
      testInfo,
      'Giai đoạn 1: Bệnh nhân đăng nhập OTP SĐT & đặt lịch Nội tổng quát (08:30 - 09:00 + BHYT)',
      '12-01-patient-otp-and-bhyt-booking',
      async () => {
        await clearSession(page);
        await page.getByRole('button', { name: 'SĐT & Mã OTP' }).click();
        await page.getByPlaceholder('0901234567').fill(PATIENT_PHONE);
        await page.getByRole('button', { name: 'Gửi mã OTP' }).click();
        await expect(page.getByTestId('demo-otp-code')).toBeVisible();
        await page.getByRole('button', { name: 'Điền nhanh OTP' }).click();
        await page.getByRole('button', { name: 'Xác thực OTP & Đăng nhập' }).click();
        await expect(page).toHaveURL(/\/patient$/);

        await page.getByRole('link', { name: /Đặt lịch khám/i }).first().click();
        await expect(page).toHaveURL(/\/patient\/book$/);

        // Chọn chuyên khoa Nội tổng quát & khung sáng Hoàng Minh Long (Phòng 201)
        const noiBtn = page.getByRole('button', { name: /Nội tổng quát/i }).first();
        if (await noiBtn.isVisible().catch(() => false)) {
          await noiBtn.click();
        }
        const longCard = page
          .locator('button', { hasText: /Hoàng Minh Long/i })
          .filter({ hasText: /Buổi Sáng/i })
          .first();
        await expect(longCard).toBeVisible();
        await longCard.click();

        await page.getByRole('button', { name: '08:30 - 09:00' }).click();
        await page.getByLabel(/Có BHYT/).check();
        await page.getByPlaceholder('VD: GD4791234567890').fill('GD4791234567890');
        await page.getByRole('button', { name: 'Kiểm tra quyền lợi BHYT' }).click();
        await expect(page.getByText(/chi trả 80%/i)).toBeVisible();

        await page
          .getByPlaceholder(/Đau đầu, chóng mặt/i)
          .fill('Sốt 38.5°C, ho khan 3 ngày, đau rát họng');
        await page.getByRole('button', { name: 'Xác nhận lấy STT & Đặt lịch' }).click();

        await expect(page.getByText(/Chờ tiếp nhận/i).first()).toBeVisible();
        const codeMatch = await page.locator('body').innerText();
        const m = codeMatch.match(/(?:HS|LH)-\d{8}-[A-Z0-9]+/);
        expect(m).not.toBeNull();
        appointmentCode = m![0];
      }
    );

    // =========================================================================
    // GIAI ĐOẠN 2: Điều dưỡng quét QR tiếp nhận, đo sinh hiệu sốt 38.6°C, ghi nhận dị ứng Penicillin & chuyển Phòng 204
    // =========================================================================
    await visualStep(
      page,
      testInfo,
      'Giai đoạn 2: Điều dưỡng quét QR, cảnh báo sốt 38.6°C, dị ứng Penicillin & chuyển Phòng 204',
      '12-02-nurse-qr-fever-allergy-routing',
      async () => {
        await clearSession(page);
        await loginWithDemoCard(page, 'Phạm Thị Mai');
        await expect(page).toHaveURL(/\/nurse$/);

        await expect(page.getByText('Bảng tải Phòng khám trực tiếp')).toBeVisible();
        await page.getByRole('button', { name: 'Quét mã QR' }).click();
        await page.getByPlaceholder('VD: HS-20261206-012').fill(appointmentCode);
        await page.getByRole('button', { name: 'Xác thực QR & Tiếp nhận' }).click();

        // Triage Modal tự mở sau check-in QR
        await expect(page.getByText('Chỉ số Sinh hiệu ban đầu')).toBeVisible();
        await page.getByLabel('Huyết áp tâm thu (mmHg)').fill('115');
        await page.getByLabel('Huyết áp tâm trương (mmHg)').fill('75');
        await page.getByLabel('Nhịp tim (lần/phút)').fill('92');
        await page.getByLabel('Nhiệt độ (°C)').fill('38.6');
        await page.getByLabel('SpO2 (%)').fill('98');
        await page.getByLabel('Cân nặng (kg)').fill('56');

        await expect(page.getByTestId('triage-fever-warning')).toContainText('Cảnh báo sốt (38.6°C)');
        await page.getByRole('button', { name: '+ Dị ứng kháng sinh nhóm Penicillin' }).click();

        const routeSelect = page.getByLabel('Chọn phòng khám điều phối');
        const namOptionValue = await routeSelect
          .locator('option', { hasText: /Lê Hoàng Nam/i })
          .first()
          .getAttribute('value');
        expect(namOptionValue).toBeTruthy();
        await routeSelect.selectOption(namOptionValue!);

        await page.getByRole('button', { name: 'Lưu & Chuyển phòng khám' }).click();
        await expect(page.getByText(/Đã lưu sinh hiệu & Chuyển phòng khám/)).toBeVisible();

        // Xác minh Bệnh nhân thấy banner Mời đến Phòng 204
        await loginWithEmail(page, PATIENT_EMAIL, PATIENT_PASSWORD);
        await page.goto('/patient/appointments');
        const banner = page.getByTestId(`routing-banner-${appointmentCode}`);
        await expect(banner).toBeVisible();
        await expect(banner).toContainText('Phòng 204');
        await expect(banner).toContainText('Vị trí chờ: số');
      }
    );

    // =========================================================================
    // GIAI ĐOẠN 3: BS. Lê Hoàng Nam gọi khám, CLS -> KTV trả KQ -> ICD-10 J20.9 -> Chặn dị ứng đỏ -> Phác đồ an toàn & Ký số
    // =========================================================================
    await visualStep(
      page,
      testInfo,
      'Giai đoạn 3a: Bác sĩ gọi khám & gửi phiếu chỉ định CLS -> Điều dưỡng CLS trả KQ & Phim X-Quang',
      '12-03a-doctor-cls-dispatch-and-results',
      async () => {
        await loginWithEmail(page, 'nam.doctor@antam.vn', '123456');
        await expect(page).toHaveURL(/\/doctor$/);

        await expect(page.getByTestId(`fever-badge-${appointmentCode}`)).toContainText('Sốt 38.6°C');
        const rowCard = page.locator('div', { hasText: appointmentCode }).filter({
          has: page.getByRole('button', { name: 'Bắt đầu khám' })
        }).first();
        await rowCard.getByRole('button', { name: 'Bắt đầu khám' }).click();

        await expect(page).toHaveURL(/\/doctor\/exam\//);
        const urlMatch = page.url().match(/\/doctor\/exam\/([^?]+)/);
        appointmentId = urlMatch![1];

        await expect(page.getByText('Cảnh báo Tiền sử Dị ứng của Bệnh nhân')).toBeVisible();
        await expect(page.getByText('Sốt cao')).toBeVisible();

        // Thêm 2 dịch vụ CLS và Gửi phiếu chỉ định CLS
        const clsSelect = page
          .locator('select')
          .filter({ has: page.locator('option', { hasText: /Chọn xét nghiệm/i }) })
          .first();
        const bloodOpt = await clsSelect
          .locator('option', { hasText: /công thức máu/i })
          .first()
          .getAttribute('value');
        const xrayOpt = await clsSelect
          .locator('option', { hasText: /X-quang ngực/i })
          .first()
          .getAttribute('value');
        expect(bloodOpt).toBeTruthy();
        expect(xrayOpt).toBeTruthy();

        await clsSelect.selectOption(bloodOpt!);
        await page.getByRole('button', { name: 'Thêm chỉ định' }).click();
        await clsSelect.selectOption(xrayOpt!);
        await page.getByRole('button', { name: 'Thêm chỉ định' }).click();

        await page.getByRole('button', { name: 'Gửi phiếu chỉ định CLS' }).click();
        await expect(page.getByText('Chờ kết quả CLS').first()).toBeVisible();

        // Điều dưỡng / KTV CLS nhập kết quả & tải phim X-Quang
        await clearSession(page);
        await loginWithDemoCard(page, 'Phạm Thị Mai');
        await page.getByRole('link', { name: /Phòng CLS/i }).click();
        await expect(page).toHaveURL(/\/nurse\/cls$/);

        await page.getByPlaceholder(/Tìm tên BN, mã HS/i).fill(appointmentCode);
        await expect(page.getByText(appointmentCode).first()).toBeVisible();

        // Nhập 2 phiếu CLS
        for (let i = 0; i < 2; i++) {
          const btn = page.getByRole('button', { name: 'Nhập kết quả CLS' }).first();
          await expect(btn).toBeVisible();
          await btn.click();
          const modalDesc = await page.getByRole('dialog').locator('p').first().innerText();
          if (modalDesc.toLowerCase().includes('x-quang')) {
            await page.getByRole('button', { name: /Mẫu X-Quang ngực thẳng/i }).click();
          } else {
            await page.getByRole('button', { name: /Mẫu Công thức máu/i }).click();
          }
          await page.getByRole('button', { name: 'Trả kết quả & Thông báo Bác sĩ' }).click();
          await expect(page.getByRole('dialog')).toBeHidden();
        }
      }
    );

    await visualStep(
      page,
      testInfo,
      'Giai đoạn 3b: Bác sĩ xem X-Quang, chọn ICD-10 J20.9, bị chặn Penicillin, kê Macrolide + Y lệnh & Ký số',
      '12-03b-doctor-allergy-block-and-sign',
      async () => {
        await loginWithEmail(page, 'nam.doctor@antam.vn', '123456');
        await page.goto(`/doctor/exam/${appointmentId}`);

        await expect(page.getByText('Đã có kết quả CLS').first()).toBeVisible();
        await page.getByRole('button', { name: 'Xem phim X-quang' }).first().click();
        await expect(page.getByTestId('xray-viewer-modal')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('xray-viewer-modal')).toBeHidden();

        // Tra cứu ICD-10 J20.9
        await page
          .getByPlaceholder(/Tra cứu danh mục ICD-10/i)
          .fill('J20.9');
        await page.getByRole('button', { name: /J20\.9 – Viêm phế quản cấp/i }).click();
        await expect(page.getByPlaceholder('VD: J02.9')).toHaveValue('J20.9');

        // Thử chọn Amoxicillin -> popup đỏ & hard-block modal
        const medSearch = page.getByPlaceholder(/Tìm thuốc theo tên/i);
        await medSearch.fill('Amoxicillin');
        await page.locator('button', { hasText: 'Amoxicillin 500mg' }).first().click();
        await expect(page.getByTestId('allergy-block-popup')).toBeVisible();

        await page.getByRole('button', { name: /Công bố & Gửi kết quả/ }).click();
        await expect(page.getByTestId('allergy-hard-block-modal')).toBeVisible();
        await page
          .getByTestId('allergy-hard-block-modal')
          .getByRole('button', { name: 'Gỡ thuốc gây dị ứng ngay' })
          .click();
        await expect(page.getByTestId('allergy-hard-block-modal')).toBeHidden();

        // Kê phác đồ thay thế Macrolide + Paracetamol + Giảm ho (Còn hàng)
        for (const medName of ['Azithromycin', 'Paracetamol', 'Dextromethorphan']) {
          await medSearch.fill(medName);
          const cardBtn = page.locator('button', { hasText: medName }).first();
          await expect(cardBtn).toContainText('Còn hàng');
          await cardBtn.click();
        }

        // Y lệnh hạ sốt tại chỗ 30 phút & tái khám +5 ngày
        await page.getByRole('button', { name: '+ Y lệnh hạ sốt theo dõi tại chỗ 30 phút' }).click();
        await page.getByRole('button', { name: '+5 ngày' }).click();

        await page.getByRole('button', { name: /Công bố & Gửi kết quả/ }).click();
        await expect(page.getByTestId('doctor-digital-signature-banner')).toBeVisible();
        await expect(page.getByText(/Đã trừ BHYT/)).toHaveCount(2);
      }
    );

    // =========================================================================
    // GIAI ĐOẠN 4: VietQR & Hóa đơn điện tử -> Điều dưỡng thực hiện y lệnh 37.4°C -> Nhắc uống thuốc & Đánh giá 5★
    // =========================================================================
    await visualStep(
      page,
      testInfo,
      'Giai đoạn 4a: Bệnh nhân thanh toán VietQR & nhận Hóa đơn điện tử',
      '12-04a-patient-vietqr-einvoice',
      async () => {
        await loginWithEmail(page, PATIENT_EMAIL, PATIENT_PASSWORD);
        await page.goto('/patient/billing');

        // Thanh toán cả 2 hóa đơn (Viện phí + Đơn thuốc) qua VietQR instant
        for (let i = 0; i < 2; i++) {
          const payQrBtn = page.getByRole('button', { name: 'Thanh toán QR' }).first();
          await expect(payQrBtn).toBeVisible();
          await payQrBtn.click();
          await page.getByRole('button', { name: 'Xác nhận đã quét VietQR (Thanh toán ngay)' }).click();
          await expect(page.getByTestId('e-invoice-modal')).toBeVisible();
          await expect(page.getByTestId('e-invoice-modal')).toContainText('0312889900');
          await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).first().click();
          await expect(page.getByTestId('e-invoice-modal')).toBeHidden();
          await expect(page.getByRole('button', { name: 'Thanh toán QR' })).toHaveCount(1 - i);
        }
        await expect(page.getByText('Đã hoàn tất').first()).toBeVisible();
      }
    );

    await visualStep(
      page,
      testInfo,
      'Giai đoạn 4b: Điều dưỡng thực hiện y lệnh 37.4°C -> Bệnh nhân bật lịch nhắc & đánh giá 5/5 sao',
      '12-04b-nurse-order-complete-patient-review',
      async () => {
        await clearSession(page);
        await loginWithDemoCard(page, 'Phạm Thị Mai');
        await page.getByRole('link', { name: /Y lệnh cần thực hiện/i }).click();
        await expect(page).toHaveURL(/\/nurse\/orders$/);

        await page.getByPlaceholder(/Tìm tên BN, mã HS/i).fill(appointmentCode);
        await page.getByRole('button', { name: 'Thực hiện y lệnh & Đo lại' }).first().click();

        await page.getByLabel('Nhiệt độ đo lại (°C)').fill('37.4');
        await page.getByRole('button', { name: 'Xác nhận hoàn tất quy trình khám' }).click();
        await expect(page.getByText('Hoàn tất quy trình khám').first()).toBeVisible();

        // Bệnh nhân xem đơn thuốc, bật nhắc uống & đánh giá 5/5 sao
        await loginWithEmail(page, PATIENT_EMAIL, PATIENT_PASSWORD);
        await page.goto('/patient/records');

        await expect(page.getByText(/Đã ký số hợp lệ bởi/)).toBeVisible();
        await expect(page.getByText(/37\.4/).first()).toBeVisible();
        await page.getByRole('button', { name: 'Bật lịch nhắc tự động' }).first().click();
        await expect(page.getByRole('button', { name: 'Đã bật lịch nhắc tự động' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Tải lịch (.ics)' })).toBeVisible();

        const reviewCard = page.getByTestId('appointment-review-card');
        await expect(reviewCard).toBeVisible();
        await page.getByTestId('reception-star-5').click();
        await page.getByTestId('doctor-star-5').click();
        await page
          .getByPlaceholder(/Chia sẻ trải nghiệm tiếp đón/i)
          .fill('Quy trình nhanh chóng, điều dưỡng ân cần, bác sĩ giải thích rất kỹ.');
        await page.getByRole('button', { name: 'Gửi đánh giá' }).click();

        await expect(page.getByText('Cảm ơn bạn đã gửi đánh giá dịch vụ!')).toBeVisible();
      }
    );
  });
});
