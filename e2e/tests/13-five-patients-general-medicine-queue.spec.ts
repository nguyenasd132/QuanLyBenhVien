import { expect, request, test, type APIRequestContext } from '@playwright/test';

const API_URL = process.env.E2E_API_URL || 'http://localhost:4000/api';
const STAMP = Date.now();
const SHORT_TAG = String(STAMP).slice(-4);

function getVietnamNow() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour ?? 12);
  return {
    dateISO: `${parts.year}-${parts.month}-${parts.day}`,
    session: (hour < 12 ? 'MORNING' : 'AFTERNOON') as 'MORNING' | 'AFTERNOON',
    hour,
  };
}

const FIVE_PATIENTS = [
  {
    fullName: `Nguyễn Văn An (${SHORT_TAG})`,
    complaint: 'Đau đầu, chóng mặt nhẹ 2 ngày',
    gender: 'MALE',
    dob: '1990-04-12',
  },
  {
    fullName: `Trần Thị Bích (${SHORT_TAG})`,
    complaint: 'Ho khan, đau rát họng, sốt nhẹ 37.8°C',
    gender: 'FEMALE',
    dob: '1994-08-21',
  },
  {
    fullName: `Lê Hoàng Cường (${SHORT_TAG})`,
    complaint: 'Đau thượng vị sau ăn, ợ chua',
    gender: 'MALE',
    dob: '1986-11-05',
  },
  {
    fullName: `Phạm Minh Dung (${SHORT_TAG})`,
    complaint: 'Kiểm tra huyết áp định kỳ, tức ngực nhẹ',
    gender: 'FEMALE',
    dob: '1982-02-18',
  },
  {
    fullName: `Vũ Thanh Em (${SHORT_TAG})`,
    complaint: 'Mệt mỏi, ăn ngủ kém, khám sức khỏe tổng quát',
    gender: 'MALE',
    dob: '1997-06-30',
  },
];

async function apiLogin(api: APIRequestContext, email: string, password = '123456') {
  const res = await api.post(`${API_URL}/auth/login`, { data: { email, password } });
  expect(res.ok(), `Login failed for ${email}: ${await res.text()}`).toBeTruthy();
  const body = await res.json();
  return body.data as {
    token: string;
    user: {
      id: string;
      fullName: string;
      doctorProfile?: { id: string; departmentId: string; departmentName: string };
    };
  };
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

test.describe('Kịch bản 13: 5 Bệnh nhân đăng ký khám Chuyên khoa Nội tổng quát & Hàng đợi theo giờ VN', () => {
  test('Đăng ký 5 BN khám Nội tổng quát, check-in điều dưỡng và xác minh đủ 5 BN trên Hàng đợi Bác sĩ theo đúng buổi giờ VN', async ({
    page,
  }) => {
    const api = await request.newContext();
    const vn = getVietnamNow();

    // 1. Đăng nhập BS. Hoàng Minh Long (Nội tổng quát) và đảm bảo lịch mở cho buổi hiện tại theo giờ VN
    const doctorAuth = await apiLogin(api, 'long.doctor@antam.vn', '123456');
    const doctorProfile = doctorAuth.user.doctorProfile!;
    expect(doctorProfile).toBeTruthy();

    const schedRes = await api.post(`${API_URL}/doctor/schedules`, {
      headers: bearer(doctorAuth.token),
      data: {
        date: vn.dateISO,
        session: vn.session,
        maxPatients: 30,
        isAvailable: true,
      },
    });
    expect(
      schedRes.ok() || schedRes.status() === 409,
      `Upsert schedule failed: ${await schedRes.text()}`
    ).toBeTruthy();

    // 2. Đăng nhập Điều dưỡng để thực hiện check-in vào hàng đợi khám
    const nurseAuth = await apiLogin(api, 'mai.nurse@antam.vn', '123456');

    const bookedAppointments: Array<{
      id: string;
      appointmentCode: string;
      queueNumber: number;
      patientName: string;
    }> = [];

    // 3. Đăng ký 5 bệnh nhân mới -> Đặt lịch Nội tổng quát -> Check-in vào hàng đợi
    for (let i = 0; i < FIVE_PATIENTS.length; i++) {
      const p = FIVE_PATIENTS[i];
      const email = `bn.tq.${STAMP}.${i + 1}@antam.vn`;
      const phone = `09${String(STAMP).slice(-7)}${i + 1}`.slice(0, 10);

      const regRes = await api.post(`${API_URL}/auth/register`, {
        data: {
          email,
          password: 'Password123!',
          fullName: p.fullName,
          phone,
          dateOfBirth: p.dob,
          gender: p.gender,
          address: 'Quận 1, TP. Hồ Chí Minh',
        },
      });
      expect(regRes.ok(), `Register patient #${i + 1} failed: ${await regRes.text()}`).toBeTruthy();
      const regData = (await regRes.json()).data as { token: string };

      const bookRes = await api.post(`${API_URL}/patient/appointments`, {
        headers: bearer(regData.token),
        data: {
          departmentId: doctorProfile.departmentId,
          doctorId: doctorProfile.id,
          date: vn.dateISO,
          session: vn.session,
          bookingType: 'BY_DOCTOR',
          chiefComplaint: p.complaint,
        },
      });
      expect(bookRes.ok(), `Book appointment #${i + 1} failed: ${await bookRes.text()}`).toBeTruthy();
      const apt = (await bookRes.json()).data as {
        id: string;
        appointmentCode: string;
        queueNumber: number;
      };

      // Điều dưỡng check-in để bệnh nhân vào hàng đợi khám của bác sĩ
      const checkInRes = await api.post(`${API_URL}/nurse/appointments/${apt.id}/check-in`, {
        headers: bearer(nurseAuth.token),
        data: {
          triageData: {
            bloodPressureSystolic: 120 + i * 2,
            bloodPressureDiastolic: 78,
            heartRate: 76 + i,
            temperature: 36.8,
            spo2: 98,
          },
        },
      });
      expect(
        checkInRes.ok(),
        `Nurse check-in #${i + 1} failed: ${await checkInRes.text()}`
      ).toBeTruthy();

      bookedAppointments.push({
        id: apt.id,
        appointmentCode: apt.appointmentCode,
        queueNumber: apt.queueNumber,
        patientName: p.fullName,
      });
    }

    // 4. Xác nhận 5 STT tăng dần, không trùng lặp
    expect(bookedAppointments).toHaveLength(5);
    const uniqueStt = new Set(bookedAppointments.map((a) => a.queueNumber));
    expect(uniqueStt.size).toBe(5);
    for (let i = 1; i < bookedAppointments.length; i++) {
      expect(bookedAppointments[i].queueNumber).toBeGreaterThan(
        bookedAppointments[i - 1].queueNumber
      );
    }

    // 5. Mở trình duyệt vào Cổng Bác sĩ (/doctor) kiểm tra hiển thị đúng buổi theo giờ VN + đủ 5 bệnh nhân
    await page.goto('/login');
    await page.getByLabel(/Email/i).fill('long.doctor@antam.vn');
    await page.getByPlaceholder('Nhập mật khẩu').fill('123456');
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/doctor$/);

    // Xác nhận hiển thị badge Giờ VN và đúng buổi hiện tại
    const expectedSessionText =
      vn.session === 'MORNING' ? /Buổi Sáng \(07:30 - 11:30\)/i : /Buổi Chiều \(13:30 - 17:00\)/i;
    await expect(page.getByText(/Giờ VN:/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: expectedSessionText })).toBeVisible();

    // Xác nhận cả 5 bệnh nhân đều hiển thị trong hàng đợi khám
    for (const apt of bookedAppointments) {
      await expect(page.getByText(apt.patientName)).toBeVisible({ timeout: 10000 });
    }

    // 6. Kiểm tra mục "Xem lại lịch khám cũ"
    await page.getByRole('button', { name: /Xem lại lịch khám cũ/i }).click();
    await expect(page.getByText(/Chọn nhanh ngày cũ:/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Hôm qua/i })).toBeVisible();

    await api.dispose();
  });
});
