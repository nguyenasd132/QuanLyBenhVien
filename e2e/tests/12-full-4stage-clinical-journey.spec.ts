import path from 'path';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { createDemoPresenter } from './helpers/demo-presenter';
import { visualStep } from './helpers/visual-step';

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

type DemoPresenter = ReturnType<typeof createDemoPresenter>;

async function clearSession(page: import('@playwright/test').Page, demo?: DemoPresenter) {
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
  if (demo) await demo.syncOverlayToPage();
}

async function loginWithEmail(
  page: import('@playwright/test').Page,
  email: string,
  password = '123456',
  demo?: DemoPresenter,
  caption?: string
) {
  await clearSession(page, demo);
  if (demo) {
    if (caption) await demo.setHud({ action: caption });
    await demo.type(page.getByPlaceholder('name@antam.vn'), email, `Nhập email: ${email}`);
    await demo.type(page.getByPlaceholder('Nhập mật khẩu'), password, 'Nhập mật khẩu đăng nhập');
    await demo.click(page.getByRole('button', { name: 'Đăng nhập vào hệ thống' }), 'Đăng nhập vào cổng vai trò');
  } else {
    await page.getByPlaceholder('name@antam.vn').fill(email);
    await page.getByPlaceholder('Nhập mật khẩu').fill(password);
    await page.getByRole('button', { name: 'Đăng nhập vào hệ thống' }).click();
  }
  await expect(page).toHaveURL(/\/(patient|doctor|nurse|admin|director)$/);
  if (demo) await demo.pause(600);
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
      process.env.PW_VIDEO === '1' || process.env.PW_VISUAL === '1' ? 360_000 : 120_000
    );
    const demo = createDemoPresenter(page);
    await demo.init();

    // =========================================================================
    // GIAI ĐOẠN 1: Bệnh nhân đăng nhập OTP + Đặt lịch khung giờ 08:30 - 09:00 + BHYT
    // =========================================================================
    await visualStep(
      page,
      testInfo,
      'Giai đoạn 1: Bệnh nhân đăng nhập OTP SĐT & đặt lịch Nội tổng quát (08:30 - 09:00 + BHYT)',
      '12-01-patient-otp-and-bhyt-booking',
      async () => {
        await demo.setHud({
          stage: 'GIAI ĐOẠN 1/4 • ĐĂNG KÝ KHÁM TRỰC TUYẾN',
          role: 'Bệnh nhân',
          roleBg: '#0284c7',
          step: 'Bước 1/5',
          action: 'Mở trang đăng nhập Bệnh viện An Tâm...'
        });
        await clearSession(page, demo);

        await demo.click(
          page.getByRole('button', { name: 'SĐT & Mã OTP' }),
          'Chọn phương thức đăng nhập bằng Số điện thoại & Mã OTP'
        );
        await demo.type(
          page.getByPlaceholder('0901234567'),
          PATIENT_PHONE,
          `Nhập số điện thoại bệnh nhân: ${PATIENT_PHONE}`
        );
        await demo.click(
          page.getByRole('button', { name: 'Gửi mã OTP' }),
          'Gửi yêu cầu cấp mã xác thực OTP 6 chữ số'
        );
        await expect(page.getByTestId('demo-otp-code')).toBeVisible();
        await demo.pause(1500, 'Hệ thống gửi tin nhắn SMS chứa mã OTP 6 chữ số');

        await demo.click(
          page.getByRole('button', { name: 'Điền nhanh OTP' }),
          'Điền mã OTP 6 số nhận được vào ô xác thực'
        );
        await demo.click(
          page.getByRole('button', { name: 'Xác thực OTP & Đăng nhập' }),
          'Xác thực OTP và đăng nhập vào Cổng Bệnh nhân'
        );
        await expect(page).toHaveURL(/\/patient$/);
        await demo.pause(1000, 'Đăng nhập thành công vào Cổng Bệnh nhân');

        await demo.setHud({ step: 'Bước 2/5' });
        await demo.click(
          page.getByRole('link', { name: /Đặt lịch khám/i }).first(),
          'Mở biểu mẫu Đặt lịch khám mới'
        );
        await expect(page).toHaveURL(/\/patient\/book$/);

        const noiBtn = page.getByRole('button', { name: /Nội tổng quát/i }).first();
        if (await noiBtn.isVisible().catch(() => false)) {
          await demo.click(noiBtn, 'Chọn chuyên khoa khám: Nội tổng quát');
        }
        const longCard = page
          .locator('button', { hasText: /Hoàng Minh Long/i })
          .filter({ hasText: /Buổi Sáng/i })
          .first();
        await expect(longCard).toBeVisible();
        await demo.click(longCard, 'Chọn ca khám Buổi Sáng khoa Nội tổng quát');

        await demo.click(
          page.getByRole('button', { name: '08:30 - 09:00' }),
          'Chọn khung giờ khám 08:30 - 09:00 ngày hiện tại'
        );
        await demo.check(
          page.getByLabel(/Có BHYT/),
          'Tích chọn có thẻ Bảo hiểm Y tế (BHYT)'
        );
        await demo.type(
          page.getByPlaceholder('VD: GD4791234567890'),
          'GD4791234567890',
          'Nhập mã thẻ BHYT để kiểm tra mức hưởng quyền lợi'
        );
        await demo.click(
          page.getByRole('button', { name: 'Kiểm tra quyền lợi BHYT' }),
          'Kiểm tra quyền lợi thanh toán BHYT trực tuyến'
        );
        await expect(page.getByText(/chi trả 80%/i)).toBeVisible();
        await demo.pause(1600, 'Hệ thống xác nhận thẻ BHYT hợp lệ — quỹ BHYT chi trả 80%');

        await demo.type(
          page.getByPlaceholder(/Đau đầu, chóng mặt/i),
          'Sốt 38.5°C, ho khan 3 ngày, đau rát họng',
          'Nhập triệu chứng ban đầu: Sốt 38.5°C, ho khan 3 ngày, đau rát họng'
        );
        await demo.click(
          page.getByRole('button', { name: 'Xác nhận lấy STT & Đặt lịch' }),
          'Nhấn Xác nhận đăng ký để sinh mã hồ sơ, STT & mã QR check-in'
        );

        await expect(page.getByText(/Chờ tiếp nhận/i).first()).toBeVisible();
        const codeMatch = await page.locator('body').innerText();
        const m = codeMatch.match(/(?:HS|LH)-\d{8}-[A-Z0-9]+/);
        expect(m).not.toBeNull();
        appointmentCode = m![0];
        await demo.pause(
          2400,
          `Đặt lịch thành công! Đã cấp mã ${appointmentCode}, STT, QR check-in • Trạng thái: Chờ tiếp nhận`
        );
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
        await demo.setHud({
          stage: 'GIAI ĐOẠN 2/4 • TIẾP NHẬN, ĐO SINH HIỆU & PHÂN LUỒNG',
          role: 'Điều dưỡng',
          roleBg: '#0d9488',
          step: 'Bước 3/5',
          action: 'Đăng nhập Cổng Điều dưỡng tiếp nhận bệnh nhân...'
        });
        await clearSession(page, demo);
        await demo.click(
          page.getByRole('button', { name: /Phạm Thị Mai/i }),
          'Đăng nhập nhanh tài khoản Điều dưỡng tiếp đón'
        );
        await expect(page).toHaveURL(/\/nurse$/);
        await demo.click(
          page.getByRole('button', { name: /Tất cả phòng/ }),
          'Chọn nơi trực: bàn sàng lọc chung (tất cả phòng)'
        );

        await expect(page.getByText('Bảng tải Phòng khám trực tiếp')).toBeVisible();
        await demo.pause(1500, 'Xem Bảng tải Phòng khám trực tiếp theo thời gian thực');

        await demo.click(
          page.getByRole('button', { name: 'Quét mã QR' }),
          'Mở trình quét mã QR check-in từ điện thoại bệnh nhân'
        );
        await demo.type(
          page.getByPlaceholder('VD: HS-20261206-012'),
          appointmentCode,
          `Quét/nhập mã hồ sơ bệnh nhân: ${appointmentCode}`
        );
        await demo.click(
          page.getByRole('button', { name: 'Xác thực QR & Tiếp nhận' }),
          'Xác thực mã QR -> chuyển trạng thái sang Đang sàng lọc'
        );

        await expect(page.getByText('Chỉ số Sinh hiệu ban đầu')).toBeVisible();
        await demo.setHud({ step: 'Bước 4/5', action: 'Đo sinh hiệu trực tiếp cho bệnh nhân...' });
        await demo.type(page.getByLabel('Huyết áp tâm thu (mmHg)'), '115', 'Nhập Huyết áp: 115 / 75 mmHg');
        await demo.type(page.getByLabel('Huyết áp tâm trương (mmHg)'), '75', 'Nhập Huyết áp tâm trương: 75 mmHg');
        await demo.type(page.getByLabel('Nhịp tim (lần/phút)'), '92', 'Nhập Mạch: 92 lần/phút');
        await demo.type(page.getByLabel('Nhiệt độ (°C)'), '38.6', 'Nhập Nhiệt độ: 38.6°C');

        await expect(page.getByTestId('triage-fever-warning')).toContainText('Cảnh báo sốt (38.6°C)');
        await demo.pause(1800, 'Hệ thống tự động TÔ ĐỎ cảnh báo sốt cao (38.6°C)!');

        await demo.type(page.getByLabel('SpO2 (%)'), '98', 'Nhập SpO2: 98%');
        await demo.type(page.getByLabel('Cân nặng (kg)'), '56', 'Nhập Cân nặng: 56 kg');

        await demo.click(
          page.getByRole('button', { name: '+ Dị ứng kháng sinh nhóm Penicillin' }),
          'Ghi nhận tiền sử dị ứng: Dị ứng kháng sinh nhóm Penicillin'
        );

        const routeSelect = page.getByLabel('Chọn phòng khám điều phối');
        const namOptionValue = await routeSelect
          .locator('option', { hasText: /Lê Hoàng Nam/i })
          .first()
          .getAttribute('value');
        expect(namOptionValue).toBeTruthy();
        await demo.select(
          routeSelect,
          namOptionValue!,
          'Phân luồng bệnh nhân vào Phòng 204 – BS. Lê Hoàng Nam'
        );

        await demo.click(
          page.getByRole('button', { name: 'Lưu & Chuyển phòng khám' }),
          'Lưu hồ sơ sàng lọc & chuyển sang hàng chờ Phòng 204'
        );
        await expect(page.getByText(/Đã lưu sinh hiệu & Chuyển phòng khám/)).toBeVisible();
        await demo.pause(1600, 'Hồ sơ đã tự động chuyển sang hàng chờ BS. Lê Hoàng Nam (Phòng 204)');

        await demo.setHud({
          role: 'Bệnh nhân',
          roleBg: '#0284c7',
          step: 'Bước 5/5',
          action: 'Kiểm tra màn hình theo dõi trực tiếp của Bệnh nhân...'
        });
        await loginWithEmail(page, PATIENT_EMAIL, PATIENT_PASSWORD, demo, 'Đăng nhập lại tài khoản Bệnh nhân để xem số phòng');
        await demo.goto('/patient/appointments', 'Mở Lịch hẹn của tôi');
        const banner = page.getByTestId(`routing-banner-${appointmentCode}`);
        await expect(banner).toBeVisible();
        await expect(banner).toContainText('Phòng 204');
        await expect(banner).toContainText('Vị trí chờ: số');
        await demo.pause(2200, 'Màn hình Bệnh nhân cập nhật: Mời bạn đến Phòng 204 • Vị trí chờ: số ...');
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
        await demo.setHud({
          stage: 'GIAI ĐOẠN 3/4 • THĂM KHÁM, CLS, CHẨN ĐOÁN & KÊ ĐƠN',
          role: 'Bác sĩ',
          roleBg: '#4f46e5',
          step: 'Bước 6/16',
          action: 'Đăng nhập phân hệ Bác sĩ (BS. Lê Hoàng Nam – Phòng 204)...'
        });
        await loginWithEmail(page, 'nam.doctor@antam.vn', '123456', demo, 'Đăng nhập tài khoản BS. Lê Hoàng Nam (Phòng 204)');
        await expect(page).toHaveURL(/\/doctor$/);

        await expect(page.getByTestId(`fever-badge-${appointmentCode}`)).toContainText('Sốt 38.6°C');
        await demo.pause(1800, 'Hàng chờ Phòng 204 hiển thị bệnh nhân kèm nhãn cam cảnh báo: Sốt 38.6°C');

        const rowCard = page.locator('div', { hasText: appointmentCode }).filter({
          has: page.getByRole('button', { name: 'Bắt đầu khám' })
        }).first();
        await demo.click(
          rowCard.getByRole('button', { name: 'Bắt đầu khám' }),
          'Nhấn Gọi khám / Bắt đầu khám -> Chuyển trạng thái Đang khám'
        );

        await expect(page).toHaveURL(/\/doctor\/exam\//);
        const urlMatch = page.url().match(/\/doctor\/exam\/([^?]+)/);
        appointmentId = urlMatch![1];

        await expect(page.getByText('Cảnh báo Tiền sử Dị ứng của Bệnh nhân')).toBeVisible();
        await expect(page.getByText('Sốt cao')).toBeVisible();
        await demo.pause(2000, 'Bệnh án điện tử (EMR) nổi bật cảnh báo Dị ứng Penicillin & Sốt cao 38.6°C');

        await demo.setHud({ step: 'Bước 7/16' });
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

        await demo.select(clsSelect, bloodOpt!, 'Chọn CLS 1: Tổng phân tích tế bào máu ngoại vi');
        await demo.click(page.getByRole('button', { name: 'Thêm chỉ định' }), 'Thêm chỉ định Công thức máu');
        await demo.select(clsSelect, xrayOpt!, 'Chọn CLS 2: Chụp X-quang ngực thẳng');
        await demo.click(page.getByRole('button', { name: 'Thêm chỉ định' }), 'Thêm chỉ định X-quang ngực thẳng');

        await demo.click(
          page.getByRole('button', { name: 'Gửi phiếu chỉ định CLS' }),
          'Gửi phiếu chỉ định sang phòng Xét nghiệm & CĐHA -> Chờ kết quả CLS'
        );
        await expect(page.getByText('Chờ kết quả CLS').first()).toBeVisible();
        await demo.pause(1500, 'Phiếu CLS đã được gửi tự động tới Khoa Xét nghiệm & CĐHA (LIS/PACS)');

        // Quy trình mới: CLS phải thu tiền trước khi thực hiện. Bệnh nhân thanh toán VietQR
        // hóa đơn dịch vụ CLS (CLS_SERVICE) ngay sau khi bác sĩ gửi phiếu chỉ định.
        {
          const api = await request.newContext();
          const pt = await apiLogin(api, PATIENT_EMAIL, PATIENT_PASSWORD);
          const listRes = await api.get(`${API_URL}/patient/invoices`, { headers: bearer(pt.token) });
          expect(listRes.ok()).toBeTruthy();
          const invoices = (await listRes.json()).data as Array<{ id: string; type: string; status: string }>;
          const clsInvoice = invoices.find((inv) => inv.type === 'CLS_SERVICE' && inv.status === 'UNPAID');
          expect(clsInvoice).toBeTruthy();
          const payRes = await api.post(`${API_URL}/patient/invoices/${clsInvoice!.id}/confirm-vietqr`, {
            headers: bearer(pt.token)
          });
          expect(payRes.ok()).toBeTruthy();
          await api.dispose();
          await demo.pause(1200, 'Bệnh nhân đã thanh toán trước phí CLS qua VietQR -> phòng Xét nghiệm & CĐHA được thực hiện');
        }

        // Mô phỏng hệ thống LIS/PACS (KTV Xét nghiệm & BS CĐHA) trả kết quả về màn hình Bác sĩ
        await demo.setHud({
          step: 'Bước 8/16',
          action: 'Khoa Xét nghiệm & CĐHA (LIS/PACS) hoàn tất và trả kết quả CLS về bệnh án...'
        });
        await demo.click(
          page.getByRole('button', { name: 'Nhận kết quả CLS (LIS/PACS)' }),
          'Nhận kết quả Công thức máu (WBC 12.8 G/L) & Phim X-Quang ngực thẳng từ LIS/PACS'
        );
        await expect(page.getByText('Đã có kết quả CLS').first()).toBeVisible();
        await demo.pause(1600, 'Trạng thái cập nhật: Đã có kết quả CLS (Công thức máu + X-Quang)');
      }
    );

    await visualStep(
      page,
      testInfo,
      'Giai đoạn 3b: Bác sĩ xem X-Quang, chọn ICD-10 J20.9, bị chặn Penicillin, kê Macrolide + Y lệnh & Ký số',
      '12-03b-doctor-allergy-block-and-sign',
      async () => {
        await demo.setHud({
          stage: 'GIAI ĐOẠN 3/4 • ĐỌC KẾT QUẢ CLS, ICD-10 & KÊ ĐƠN AN TOÀN',
          role: 'Bác sĩ',
          roleBg: '#4f46e5',
          step: 'Bước 9/16',
          action: 'Bác sĩ xem phim X-Quang & chỉ số bạch cầu ngay trên bệnh án...'
        });

        await expect(page.getByText('Đã có kết quả CLS').first()).toBeVisible();

        await demo.click(
          page.getByRole('button', { name: 'Xem phim X-quang' }).first(),
          'Mở phim X-Quang ngực thẳng trực tiếp trên trình duyệt'
        );
        await expect(page.getByTestId('xray-viewer-modal')).toBeVisible();
        await demo.pause(2400, 'Bác sĩ quan sát phim X-Quang ngực thẳng trên màn hình phóng đại');
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('xray-viewer-modal')).toBeHidden();

        await demo.setHud({ step: 'Bước 10/16' });
        await demo.type(
          page.getByPlaceholder(/Tra cứu danh mục ICD-10/i),
          'J20.9',
          'Tra cứu mã bệnh chuẩn ICD-10: J20.9'
        );
        await demo.click(
          page.getByRole('button', { name: /J20\.9 – Viêm phế quản cấp/i }),
          'Chọn chẩn đoán: J20.9 – Viêm phế quản cấp, không đặc hiệu'
        );
        await expect(page.getByPlaceholder('VD: J02.9')).toHaveValue('J20.9');

        await demo.setHud({ step: 'Bước 11/16' });
        const medSearch = page.getByPlaceholder(/Tìm thuốc theo tên/i);
        await demo.type(
          medSearch,
          'Amoxicillin',
          'Thử tìm và kê kháng sinh Amoxicillin 500mg (thuộc nhóm Penicillin)...'
        );
        await demo.click(
          page.locator('button', { hasText: 'Amoxicillin 500mg' }).first(),
          'Chọn Amoxicillin 500mg -> Kiểm tra cảnh báo an toàn thuốc!'
        );
        await expect(page.getByTestId('allergy-block-popup')).toBeVisible();
        await demo.pause(2300, 'CẢNH BÁO ĐỎ! Phát hiện trùng khớp tiền sử dị ứng nhóm Penicillin!');

        await demo.click(
          page.getByRole('button', { name: /Công bố & Gửi kết quả/ }),
          'Thử cố bấm ký số khi còn thuốc gây dị ứng -> Hệ thống CHẶN CỨNG!'
        );
        await expect(page.getByTestId('allergy-hard-block-modal')).toBeVisible();
        await demo.pause(2400, 'Popup chặn cứng ngăn xuất đơn chứa thuốc dị ứng — bắt buộc thay phác đồ');

        await demo.click(
          page.getByTestId('allergy-hard-block-modal').getByRole('button', { name: 'Gỡ thuốc gây dị ứng ngay' }),
          'Nhấn Gỡ bỏ thuốc Amoxicillin 500mg khỏi đơn'
        );
        await expect(page.getByTestId('allergy-hard-block-modal')).toBeHidden();

        await demo.setHud({ step: 'Bước 12/16' });
        for (const medName of ['Azithromycin', 'Paracetamol', 'Dextromethorphan']) {
          await demo.type(medSearch, medName, `Tìm thuốc thay thế an toàn: ${medName}`);
          const cardBtn = page.locator('button', { hasText: medName }).first();
          await expect(cardBtn).toContainText('Còn hàng');
          await demo.click(cardBtn, `Chọn ${medName} (hiển thị tồn kho xanh: Còn hàng)`);
        }

        await demo.click(
          page.getByRole('button', { name: '+ Y lệnh hạ sốt theo dõi tại chỗ 30 phút' }),
          'Đính kèm y lệnh cho điều dưỡng: Uống 1 liều hạ sốt & theo dõi tại chỗ 30 phút'
        );
        await demo.click(
          page.getByRole('button', { name: '+5 ngày' }),
          'Thiết lập lịch tái khám sau 5 ngày'
        );

        await demo.click(
          page.getByRole('button', { name: /Công bố & Gửi kết quả/ }),
          'Hoàn tất khám & Ký số bệnh án điện tử (khóa chỉnh sửa & tính viện phí BHYT)'
        );
        await expect(page.getByTestId('doctor-digital-signature-banner')).toBeVisible();
        await expect(page.getByText(/Đã trừ BHYT/)).toHaveCount(2);
        await demo.pause(2400, 'Đã ký số & khóa bệnh án! Hệ thống xuất 2 hóa đơn đã khấu trừ 80% BHYT');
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
        await demo.setHud({
          stage: 'GIAI ĐOẠN 4/4 • THANH TOÁN VIETQR, Y LỆNH & ĐÁNH GIÁ',
          role: 'Bệnh nhân',
          roleBg: '#0284c7',
          step: 'Bước 13/16',
          action: 'Bệnh nhân đăng nhập xem chi tiết viện phí & thanh toán VietQR...'
        });
        await loginWithEmail(page, PATIENT_EMAIL, PATIENT_PASSWORD, demo, 'Đăng nhập cổng Bệnh nhân kiểm tra hóa đơn');
        await demo.goto('/patient/billing', 'Mở trang Hóa đơn & Thanh toán viện phí');
        await demo.pause(1500, 'Hiển thị chi tiết Công khám + CLS + Tiền thuốc đã khấu trừ BHYT');

        for (let i = 0; i < 2; i++) {
          const payQrBtn = page.getByRole('button', { name: 'Thanh toán QR' }).first();
          await expect(payQrBtn).toBeVisible();
          await demo.click(payQrBtn, `Mở mã VietQR thanh toán hóa đơn #${i + 1}`);
          await demo.pause(1200, 'Hiển thị mã VietQR động đúng số tiền còn lại sau BHYT');
          await demo.click(
            page.getByRole('button', { name: 'Xác nhận đã quét VietQR (Thanh toán ngay)' }),
            'Xác nhận quét mã VietQR -> Hoàn tất thanh toán & xuất Hóa đơn điện tử'
          );
          await expect(page.getByTestId('e-invoice-modal')).toBeVisible();
          await expect(page.getByTestId('e-invoice-modal')).toContainText('0312889900');
          await demo.pause(2300, 'Hệ thống tự động xuất Hóa đơn điện tử hợp lệ (MST 0312889900)');
          await demo.click(
            page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).first(),
            'Đóng cửa sổ Hóa đơn điện tử'
          );
          await expect(page.getByTestId('e-invoice-modal')).toBeHidden();
          await expect(page.getByRole('button', { name: 'Thanh toán QR' })).toHaveCount(1 - i);
        }
        await expect(page.getByText('Đã hoàn tất').first()).toBeVisible();
        await demo.pause(1400, 'Đã hoàn tất thanh toán cả hóa đơn viện phí & đơn thuốc!');
      }
    );

    await visualStep(
      page,
      testInfo,
      'Giai đoạn 4b: Điều dưỡng thực hiện y lệnh 37.4°C -> Bệnh nhân bật lịch nhắc & đánh giá 5/5 sao',
      '12-04b-nurse-order-complete-patient-review',
      async () => {
        await demo.setHud({
          role: 'Điều dưỡng',
          roleBg: '#0d9488',
          step: 'Bước 14/16',
          action: 'Điều dưỡng đăng nhập thực hiện y lệnh hạ sốt theo dõi 30 phút...'
        });
        await clearSession(page, demo);
        await demo.click(
          page.getByRole('button', { name: /Phạm Thị Mai/i }),
          'Đăng nhập Cổng Điều dưỡng'
        );
        await demo.click(
          page.getByRole('link', { name: /Y lệnh cần thực hiện/i }),
          'Mở tab Y lệnh cần thực hiện (/nurse/orders)'
        );
        await expect(page).toHaveURL(/\/nurse\/orders$/);

        // Y lệnh gắn với người bệnh: xem "Cả khoa" để không phụ thuộc phân công buồng trong ca chạy thử
        await demo.click(page.getByRole('button', { name: 'Cả khoa' }), 'Xem y lệnh của cả khoa');
        await demo.type(
          page.getByPlaceholder(/Tìm tên BN, mã BN/i),
          PATIENT_NAME,
          `Tìm y lệnh của bệnh nhân ${PATIENT_NAME} (${appointmentCode})`
        );
        await page.keyboard.press('Escape'); // đóng gợi ý thả xuống
        await demo.click(
          page.getByRole('button', { name: 'Thực hiện', exact: true }).first(),
          'Mở phiếu cấp thuốc hạ sốt & theo dõi sau 30 phút'
        );

        // Kiểm tra 5 đúng trước khi thực hiện y lệnh dùng thuốc
        for (const right of [/Đúng người bệnh/, /Đúng thuốc/, /Đúng liều/, /Đúng đường dùng/, /Đúng thời gian/]) {
          await page.getByRole('checkbox', { name: right }).check();
        }
        await demo.type(
          page.getByLabel('Nhiệt độ (°C)'),
          '37.4',
          'Đo lại thân nhiệt sau theo dõi 30 phút: 37.4°C (đã hạ sốt)'
        );
        await demo.click(
          page.getByRole('button', { name: 'Xác nhận đã thực hiện' }),
          'Xác nhận đã thực hiện y lệnh -> lượt khám chuyển trạng thái Hoàn tất'
        );
        await expect(page.getByText(/hoàn tất lượt khám/i).first()).toBeVisible();
        await demo.pause(1800, 'Điều dưỡng đã xác nhận hoàn tất quy trình khám bệnh!');

        await demo.setHud({
          role: 'Bệnh nhân',
          roleBg: '#0284c7',
          step: 'Bước 15/16',
          action: 'Bệnh nhân mở Lịch sử khám tải đơn thuốc & bật lịch nhắc uống thuốc...'
        });
        await loginWithEmail(page, PATIENT_EMAIL, PATIENT_PASSWORD, demo, 'Đăng nhập Cổng Bệnh nhân');
        await demo.goto('/patient/records', 'Mở mục Kết quả & Lịch sử khám bệnh');

        await expect(page.getByText(/Đã ký số hợp lệ bởi/)).toBeVisible();
        await expect(page.getByText(/37\.4/).first()).toBeVisible();
        await demo.pause(1800, 'Xem đơn thuốc đã ký số & kết quả đo lại thân nhiệt 37.4°C');

        await demo.click(
          page.getByRole('button', { name: 'Bật lịch nhắc tự động' }).first(),
          'Bật lịch nhắc uống thuốc tự động Sáng / Trưa / Tối & xuất file .ics'
        );
        await expect(page.getByRole('button', { name: 'Đã bật lịch nhắc tự động' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Tải lịch (.ics)' })).toBeVisible();
        await demo.pause(1800, 'Đã kích hoạt lịch nhắc uống thuốc tự động (kèm file lịch .ics)');

        await demo.setHud({ step: 'Bước 16/16' });
        const reviewCard = page.getByTestId('appointment-review-card');
        await expect(reviewCard).toBeVisible();
        await demo.click(page.getByTestId('reception-star-5'), 'Đánh giá quy trình tiếp đón: 5 / 5 sao');
        await demo.click(page.getByTestId('doctor-star-5'), 'Đánh giá Bác sĩ điều trị: 5 / 5 sao');
        await demo.type(
          page.getByPlaceholder(/Chia sẻ trải nghiệm tiếp đón/i),
          'Quy trình nhanh chóng, điều dưỡng ân cần, bác sĩ giải thích rất kỹ.',
          'Nhập nhận xét trải nghiệm khám bệnh'
        );
        await demo.click(
          page.getByRole('button', { name: 'Gửi đánh giá' }),
          'Gửi đánh giá dịch vụ 5/5 sao'
        );

        await expect(page.getByText('Cảm ơn bạn đã gửi đánh giá dịch vụ!')).toBeVisible();
        await demo.pause(2600, 'HOÀN TẤT TOÀN TRÌNH 4 GIAI ĐOẠN! Đã lưu đánh giá 5/5 sao thành công.');
      }
    );
  });
});
