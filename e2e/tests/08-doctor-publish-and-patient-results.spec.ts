import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { loginWithDemoCard, visualStep } from './helpers/visual-step';

/**
 * Kịch bản 08 (TV3-06): Ghép nối giao diện Cổng Bác sĩ & Kết quả khám Bệnh nhân.
 * Dữ liệu được dựng qua API thật của TV2/TV3/TV4: lịch trực hôm nay → BN đặt lịch → ĐD check-in + sinh hiệu.
 * Sau đó thao tác trên UI: Hàng đợi → Khám & cảnh báo dị ứng đỏ/vàng → Công bố 2 hóa đơn
 * → BN xem kết quả + bản in → Lịch trực bật/tắt buổi.
 * Dùng BN mới đăng ký (email e2e.tv3.*) nên không đụng dữ liệu demo.
 */
const API_URL = process.env.E2E_API_URL || 'http://localhost:4000/api';
const STAMP = Date.now();
const PATIENT_NAME = `BN E2E TV3 ${String(STAMP).slice(-5)}`;
const PATIENT_EMAIL = `e2e.tv3.${STAMP}@antam.vn`;
const PATIENT_PASSWORD = 'Password123!';
const DIAGNOSIS = `Viêm họng cấp E2E ${String(STAMP).slice(-5)}`;

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(new Date());

async function apiLogin(api: APIRequestContext, email: string, password = '123456') {
  const res = await api.post(`${API_URL}/auth/login`, { data: { email, password } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).data as { token: string; user: { id: string; doctorProfile?: { id: string } } };
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

let appointmentId = '';
let isNextInQueue = false;

test.describe('Kịch bản 08: Bác sĩ khám, cảnh báo dị ứng, công bố 2 hóa đơn & Bệnh nhân xem kết quả', () => {
  test.beforeAll(async () => {
    const api = await request.newContext();
    const doctor = await apiLogin(api, 'long.doctor@antam.vn');
    const nurse = await apiLogin(api, 'mai.nurse@antam.vn');

    // Lịch trực buổi sáng hôm nay (TV3 upsert, không trùng nếu đã có)
    const schedule = await api.post(`${API_URL}/doctor/schedules`, {
      headers: bearer(doctor.token),
      data: { date: today, session: 'MORNING', isAvailable: true }
    });
    expect(schedule.ok()).toBeTruthy();

    // BN mới có dị ứng Penicillin + bệnh nền Loét dạ dày
    const reg = await api.post(`${API_URL}/auth/register`, {
      data: { email: PATIENT_EMAIL, password: PATIENT_PASSWORD, fullName: PATIENT_NAME }
    });
    expect(reg.status()).toBe(201);
    const patientToken = (await reg.json()).data.token;
    const profile = await api.patch(`${API_URL}/patient/profile`, {
      headers: bearer(patientToken),
      data: {
        allergies: [{ name: 'Penicillin', severity: 'SEVERE', reaction: 'Sốc phản vệ' }],
        chronicConditions: [{ name: 'Loét dạ dày', diagnosedYear: 2022 }]
      }
    });
    expect(profile.ok()).toBeTruthy();

    // Đặt lịch (TV2) → Check-in + Sinh hiệu (TV4)
    const book = await api.post(`${API_URL}/patient/appointments`, {
      headers: bearer(patientToken),
      data: {
        doctorId: doctor.user.doctorProfile!.id,
        date: today,
        session: 'MORNING',
        bookingFlow: 'BY_DOCTOR',
        chiefComplaint: 'Sốt, đau họng 2 ngày'
      }
    });
    expect(book.status()).toBe(201);
    const booked = (await book.json()).data;
    appointmentId = booked.id;

    expect((await api.post(`${API_URL}/nurse/appointments/${appointmentId}/check-in`, {
      headers: bearer(nurse.token),
      data: {}
    })).ok()).toBeTruthy();
    expect((await api.post(`${API_URL}/nurse/appointments/${appointmentId}/triage`, {
      headers: bearer(nurse.token),
      data: {
        appointmentId,
        vitals: { bloodPressureSystolic: 122, bloodPressureDiastolic: 78, heartRate: 92, temperature: 38.6, spo2: 98, heightCm: 168, weightKg: 62 },
        checklistData: { allergyScreened: true, notes: 'Dị ứng Penicillin' }
      }
    })).ok()).toBeTruthy();

    // Nếu đang có BN khác đang khám/chờ trước, UI sẽ bấm "Khám" trực tiếp thay vì "Gọi số tiếp theo"
    const queue = await api.get(`${API_URL}/doctor/queue?date=${today}&session=MORNING`, {
      headers: bearer(doctor.token)
    });
    const morning = (await queue.json()).data.morning;
    isNextInQueue = !morning.currentServing && morning.nextWaiting?.id === appointmentId;
    await api.dispose();
  });

  test('Luồng khám → công bố → kết quả phía Bệnh nhân', async ({ page }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Bác sĩ mở Hàng đợi, thấy BN đã có sinh hiệu theo STT', '08-01-queue', async () => {
      await loginWithDemoCard(page, 'Hoàng Minh Long');
      await expect(page).toHaveURL(/\/doctor$/);
      await expect(page.getByText(PATIENT_NAME).first()).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 2: Gọi số tiếp theo và mở Phòng khám của BN', '08-02-call-next', async () => {
      if (isNextInQueue) {
        await page.getByRole('button', { name: /Gọi số tiếp theo/ }).first().click();
        await expect(page.getByText(/Đã gọi số/).first()).toBeVisible();
      }
      await page.goto(`/doctor/exam/${appointmentId}?date=${today}`);
      await expect(page.getByText('Sinh hiệu Điều dưỡng đo')).toBeVisible();
      await expect(page.getByText(/38\.6/).first()).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 3: Kê Amoxicillin (đỏ - dị ứng) & Ibuprofen (vàng - chống chỉ định)', '08-03-allergy-red-yellow', async () => {
      const search = page.getByPlaceholder(/Tìm thuốc theo tên/);
      await search.fill('Amoxicillin');
      await page.getByRole('button', { name: /Amoxicillin 500mg/ }).click();
      await search.fill('Ibuprofen');
      await page.getByRole('button', { name: /Ibuprofen 400mg/ }).click();

      await expect(page.locator('li[data-severity="HIGH"]', { hasText: 'Amoxicillin' })).toBeVisible();
      await expect(page.locator('li[data-severity="MODERATE"]', { hasText: 'Ibuprofen' })).toBeVisible();
      await expect(page.locator('[data-testid^="rx-item-"][data-severity="HIGH"]')).toHaveCount(1);
      await expect(page.locator('[data-testid^="rx-item-"][data-severity="MODERATE"]')).toHaveCount(1);
    });

    await visualStep(page, testInfo, 'Bước 4: Bỏ 2 thuốc cảnh báo, kê Vitamin C, nhập chẩn đoán ICD-10 & chỉ định XN', '08-04-fill-record', async () => {
      for (const sev of ['HIGH', 'MODERATE']) {
        await page.locator(`[data-testid^="rx-item-"][data-severity="${sev}"]`).getByRole('button').first().click();
      }
      await expect(page.locator('[data-testid^="rx-item-"]')).toHaveCount(0);

      const search = page.getByPlaceholder(/Tìm thuốc theo tên/);
      await search.fill('Vitamin C');
      await page.getByRole('button', { name: /Vitamin C 500mg/ }).click();
      await expect(page.locator('[data-testid^="rx-item-"][data-severity="NONE"]')).toHaveCount(1);

      await page.getByPlaceholder('Mô tả triệu chứng bệnh nhân khai báo...').fill('Sốt 38.6°C, đau họng, ho khan');
      await page.getByPlaceholder('Tim đều, phổi trong, họng đỏ...').fill('Họng đỏ, amidan không mủ');
      await page.getByPlaceholder(/Ví dụ: Viêm họng cấp/).fill(DIAGNOSIS);
      await page.getByPlaceholder('VD: J02.9').fill('J02.9');

      const labSelect = page.locator('select:has(option:text("Chọn xét nghiệm"))');
      await labSelect.selectOption({ index: 1 });
      await page.getByRole('button', { name: /Thêm chỉ định/ }).click();
    });

    await visualStep(page, testInfo, 'Bước 5: Công bố kết quả → tạo 2 hóa đơn Viện phí & Đơn thuốc', '08-05-publish', async () => {
      await page.getByRole('button', { name: /Công bố & Gửi kết quả/ }).click();
      await expect(page.getByText(/Đã công bố kết quả khám/).first()).toBeVisible();
      await expect(page.getByText(/Tự động tạo 2 hóa đơn/).first()).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 6: Bệnh nhân đăng nhập xem Kết quả khám, sinh hiệu, đơn thuốc & In phiếu', '08-06-patient-results', async () => {
      await page.context().clearCookies();
      await page.evaluate(() => window.localStorage.clear());
      await page.goto('/login');
      await page.getByPlaceholder('name@antam.vn').fill(PATIENT_EMAIL);
      await page.getByPlaceholder('Nhập mật khẩu').fill(PATIENT_PASSWORD);
      await page.getByRole('button', { name: /Đăng nhập vào hệ thống/ }).click();
      await expect(page).toHaveURL(/\/patient/);

      await page.goto('/patient/records');
      await expect(page.getByText(DIAGNOSIS).first()).toBeVisible();
      await page.getByText(DIAGNOSIS).first().click();
      await expect(page.getByText('Vitamin C 500mg').first()).toBeVisible();
      await expect(page.getByText(/38\.6/).first()).toBeVisible();

      await page.evaluate(() => {
        (window as unknown as { __printed: boolean }).__printed = false;
        window.print = () => {
          (window as unknown as { __printed: boolean }).__printed = true;
        };
      });
      await page.getByRole('button', { name: /In phiếu kết quả/ }).click();
      expect(await page.evaluate(() => (window as unknown as { __printed: boolean }).__printed)).toBe(true);
    });

    await visualStep(page, testInfo, 'Bước 7: Bệnh nhân thấy 2 hóa đơn tách biệt trong Thanh toán', '08-07-patient-billing', async () => {
      await page.goto('/patient/billing');
      await expect(page.getByText(/Viện phí|Phí khám/).first()).toBeVisible();
      await expect(page.getByText(/thuốc/i).first()).toBeVisible();
    });
  });

  test('Bác sĩ quản lý Lịch trực: tạm nghỉ & mở lại buổi khám', async ({ page }, testInfo) => {
    await visualStep(page, testInfo, 'Bước 1: Mở trang Lịch làm việc theo Buổi', '08-08-schedules', async () => {
      await loginWithDemoCard(page, 'Hoàng Minh Long');
      await expect(page).toHaveURL(/\/doctor$/);
      await page.goto('/doctor/schedules');
      await expect(page.getByRole('heading', { name: /Quản lý Lịch làm việc theo Buổi/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /Tạm nghỉ|Mở lại/ }).first()).toBeVisible();
    });

    await visualStep(page, testInfo, 'Bước 2: Tạm nghỉ rồi Mở lại buổi khám đầu tiên', '08-09-schedule-toggle', async () => {
      const first = page.getByRole('button', { name: /Tạm nghỉ|Mở lại/ }).first();
      const before = (await first.textContent())?.includes('Tạm nghỉ') ? 'Tạm nghỉ' : 'Mở lại';
      await first.click();
      await expect(page.getByText(before === 'Tạm nghỉ' ? 'Đã tạm ngưng buổi khám' : 'Đã mở lại buổi khám').first()).toBeVisible();
      await page.getByRole('button', { name: before === 'Tạm nghỉ' ? /Mở lại/ : /Tạm nghỉ/ }).first().click();
      await expect(page.getByText(before === 'Tạm nghỉ' ? 'Đã mở lại buổi khám' : 'Đã tạm ngưng buổi khám').first()).toBeVisible();
    });
  });
});
