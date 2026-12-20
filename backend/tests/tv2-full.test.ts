import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app';
import { uniquePhone } from './helpers/unique-phone';

const PHONE_0901112233 = uniquePhone();
const PHONE_0904445566 = uniquePhone();
const PHONE_0901112299 = uniquePhone();
const PHONE_0909888777 = uniquePhone();
const PHONE_0901234567 = uniquePhone();

const BASE_URL = (process.env.API_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const SLOWMO_MS = Number(process.env.SLOWMO_MS ?? '0');
const TEST_TIMEOUT = 30_000;
let localServer: Server | null = null;

interface ApiEnvelope<T = any> {
  status: number;
  ok: boolean;
  raw: any;
  data: T;
  errorCode?: string;
  errorMessage?: string;
}

interface AvailableSlot {
  doctorId: string;
  departmentId: string;
  date: string;
  session: 'MORNING' | 'AFTERNOON';
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function stepLog(label: string) {
  console.log(`\n[TV2-TEST] ▶ ${label}`);
  if (SLOWMO_MS > 0) {
    await sleep(SLOWMO_MS);
  }
}

async function apiRequest<T = any>(
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {}
): Promise<ApiEnvelope<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json'
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });

  const text = await res.text();
  let raw: any = null;
  try {
    raw = text ? JSON.parse(text) : null;
  } catch {
    raw = text;
  }

  const data = raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw;
  const errorCode = raw?.error?.code ?? raw?.code;
  const errorMessage = raw?.error?.message ?? raw?.message;

  return {
    status: res.status,
    ok: res.ok,
    raw,
    data,
    errorCode,
    errorMessage
  };
}

function extractToken(payload: any): string {
  return payload?.token ?? payload?.accessToken ?? '';
}

function getFutureDateString(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function findAvailableSlots(): Promise<AvailableSlot[]> {
  const fromDate = getFutureDateString(1);
  const toDate = getFutureDateString(14);
  const res = await apiRequest<any[]>(
    'GET',
    `/api/schedules/availability?fromDate=${fromDate}&toDate=${toDate}`
  );

  if (!res.ok || !Array.isArray(res.data)) {
    return [];
  }

  const slots: AvailableSlot[] = [];
  const seen = new Set<string>();

  for (const item of res.data) {
    if (!item.isAvailable || (typeof item.remainingSlots === 'number' && item.remainingSlots < 3)) {
      continue;
    }
    const session = item.session as 'MORNING' | 'AFTERNOON';
    if (session !== 'MORNING' && session !== 'AFTERNOON') continue;

    const key = `${item.doctorId}|${item.scheduleDate}|${session}`;
    if (!seen.has(key)) {
      seen.add(key);
      slots.push({
        doctorId: item.doctorId,
        departmentId: item.departmentId,
        date: item.scheduleDate,
        session
      });
    }
  }

  return slots;
}

describe('BỘ KIỂM THỬ TOÀN DIỆN TV2 (TV2-01 → TV2-06)', () => {
  const runId = Date.now();
  const patientAEmail = `tv2.patienta.${runId}@antam.vn`;
  const patientBEmail = `tv2.patientb.${runId}@antam.vn`;
  const patientPassword = 'Password@123';

  let seededPatientToken = '';
  let patientAToken = '';
  let patientBToken = '';

  let departments: any[] = [];
  let doctors: any[] = [];
  let slotA!: AvailableSlot;
  let slotB!: AvailableSlot;

  let apptAId = '';
  let apptBId = '';

  beforeAll(async () => {
    try {
      const health = await apiRequest('GET', '/api/health');
      expect(health.status).toBe(200);
    } catch {
      await new Promise<void>((resolve) => {
        localServer = app.listen(4000, () => resolve());
      });
      const health = await apiRequest('GET', '/api/health');
      expect(health.status).toBe(200);
    }
    console.log(
      `\n======================================================\n` +
        ` BẮT ĐẦU KIỂM THỬ TV2 (SLOWMO = ${SLOWMO_MS}ms / bước)\n` +
        ` Server: ${BASE_URL}\n` +
        `======================================================`
    );
  }, TEST_TIMEOUT);

  afterAll(async () => {
    if (localServer) {
      await new Promise<void>((resolve) => localServer!.close(() => resolve()));
      localServer = null;
    }
  });

  // =========================================================================
  // TV2-01: AUTH & TÀI KHOẢN
  // =========================================================================
  describe('TV2-01: Xác thực & Tài khoản (auth.service.ts, auth.routes.ts)', () => {
    it(
      '1. Đăng nhập tài khoản mẫu Bệnh nhân (Lê Minh Anh) & chặn sai mật khẩu',
      async () => {
        await stepLog('TV2-01.1: Kiểm tra chặn đăng nhập sai mật khẩu (401)');
        const badLogin = await apiRequest('POST', '/api/auth/login', {
          body: { email: 'minhanh.patient@antam.vn', password: 'sai-mat-khau' }
        });
        expect(badLogin.status).toBe(401);

        await stepLog('TV2-01.2: Đăng nhập Bệnh nhân mẫu minhanh.patient@antam.vn');
        const login = await apiRequest<any>('POST', '/api/auth/login', {
          body: { email: 'minhanh.patient@antam.vn', password: '123456' }
        });
        expect(login.status).toBe(200);
        seededPatientToken = extractToken(login.data);
        expect(seededPatientToken.length).toBeGreaterThan(20);
        console.log('   ✔ Đăng nhập thành công, nhận JWT hợp lệ');
      },
      TEST_TIMEOUT
    );

    it(
      '2. Đăng ký 2 tài khoản Bệnh nhân mới (Patient A & Patient B) và lấy /api/auth/me',
      async () => {
        await stepLog('TV2-01.3: Chặn truy cập /api/auth/me khi không có JWT (401)');
        const unauthMe = await apiRequest('GET', '/api/auth/me');
        expect(unauthMe.status).toBe(401);

        await stepLog(`TV2-01.4: Đăng ký Bệnh nhân A (${patientAEmail})`);
        const regA = await apiRequest<any>('POST', '/api/auth/register', {
          body: {
            fullName: 'Nguyễn Kiểm Thử A',
            email: patientAEmail,
            password: patientPassword,
            phone: PHONE_0901112233
          }
        });
        expect(regA.status).toBe(201);
        patientAToken = extractToken(regA.data);
        expect(patientAToken.length).toBeGreaterThan(20);

        await stepLog(`TV2-01.5: Đăng ký Bệnh nhân B (${patientBEmail})`);
        const regB = await apiRequest<any>('POST', '/api/auth/register', {
          body: {
            fullName: 'Trần Kiểm Thử B',
            email: patientBEmail,
            password: patientPassword,
            phone: PHONE_0904445566
          }
        });
        expect(regB.status).toBe(201);
        patientBToken = extractToken(regB.data);
        expect(patientBToken.length).toBeGreaterThan(20);

        await stepLog('TV2-01.6: Lấy thông tin cá nhân GET /api/auth/me');
        const me = await apiRequest<any>('GET', '/api/auth/me', { token: patientAToken });
        expect(me.status).toBe(200);
        expect(me.data.user.email).toBe(patientAEmail);
        console.log('   ✔ Đăng ký & GET /api/auth/me hoạt động chuẩn');
      },
      TEST_TIMEOUT
    );

    it(
      '3. Cập nhật thông tin tài khoản qua PATCH /api/auth/profile',
      async () => {
        await stepLog('TV2-01.7: Cập nhật họ tên & SĐT qua PATCH /api/auth/profile');
        const updateRes = await apiRequest<any>('PATCH', '/api/auth/profile', {
          token: patientAToken,
          body: {
            fullName: 'Nguyễn Kiểm Thử A (Updated)',
            phone: PHONE_0901112299
          }
        });
        expect(updateRes.status).toBe(200);
        expect(updateRes.data.user.fullName).toBe('Nguyễn Kiểm Thử A (Updated)');
        expect(updateRes.data.user.phone).toBe(PHONE_0901112299);
        console.log('   ✔ Cập nhật thông tin tài khoản thành công');
      },
      TEST_TIMEOUT
    );
  });

  // =========================================================================
  // TV2-02: TRA CỨU CÔNG KHAI
  // =========================================================================
  describe('TV2-02: Tra cứu công khai (public.routes.ts)', () => {
    it(
      '1. Lấy danh sách Khoa, Bác sĩ, Dịch vụ, Thuốc và Lịch trống theo 3 luồng',
      async () => {
        await stepLog('TV2-02.1: GET /api/departments');
        const deptRes = await apiRequest<any[]>('GET', '/api/departments');
        expect(deptRes.status).toBe(200);
        departments = deptRes.data;
        expect(Array.isArray(departments)).toBe(true);
        expect(departments.length).toBeGreaterThan(0);

        await stepLog('TV2-02.2: GET /api/doctors (kèm lọc theo khoa)');
        const docRes = await apiRequest<any[]>('GET', '/api/doctors');
        expect(docRes.status).toBe(200);
        doctors = docRes.data;
        expect(Array.isArray(doctors)).toBe(true);
        expect(doctors.length).toBeGreaterThan(0);

        const filteredDocs = await apiRequest<any[]>(
          'GET',
          `/api/doctors?departmentId=${departments[0].id}`
        );
        expect(filteredDocs.status).toBe(200);

        await stepLog('TV2-02.3: GET /api/services');
        const svcRes = await apiRequest<any[]>('GET', '/api/services');
        expect(svcRes.status).toBe(200);
        expect(Array.isArray(svcRes.data)).toBe(true);

        await stepLog('TV2-02.4: GET /api/medicines (kiểm tra phân quyền nội bộ 401/403)');
        const unauthMed = await apiRequest('GET', '/api/medicines');
        expect(unauthMed.status).toBe(401);
        const patientMed = await apiRequest('GET', '/api/medicines', { token: patientAToken });
        expect(patientMed.status).toBe(403);

        await stepLog('TV2-02.5: GET /api/schedules/availability (chọn 2 khung giờ slotA, slotB)');
        const availableSlots = await findAvailableSlots();
        expect(availableSlots.length).toBeGreaterThanOrEqual(2);
        slotA = availableSlots[0];
        slotB = availableSlots[1];

        console.log(
          `   ✔ Tìm thấy ${departments.length} khoa, ${doctors.length} bác sĩ, chọn slotA=(${slotA.date} ${slotA.session}) & slotB=(${slotB.date} ${slotB.session})`
        );
      },
      TEST_TIMEOUT
    );
  });

  // =========================================================================
  // TV2-03: ĐẶT LỊCH 3 LUỒNG & KHÓA DÒNG CHỐNG TRÙNG STT
  // =========================================================================
  describe('TV2-03: Đặt lịch 3 luồng & Khóa dòng chống trùng STT (appointment.service.ts)', () => {
    it(
      '1. Đặt lịch luồng BY_DEPARTMENT, kiểm tra STT, giờ dự kiến và chặn đặt trùng buổi / ngày quá khứ',
      async () => {
        await stepLog('TV2-03.1: Kiểm tra chặn đặt lịch ngày trong quá khứ (400)');
        const pastRes = await apiRequest('POST', '/api/patient/appointments', {
          token: patientAToken,
          body: {
            doctorId: slotA.doctorId,
            departmentId: slotA.departmentId,
            date: '2020-01-01',
            session: 'MORNING',
            bookingFlow: 'BY_DEPARTMENT'
          }
        });
        expect(pastRes.status).toBe(400);

        await stepLog(
          `TV2-03.2: Bệnh nhân A đặt lịch (luồng BY_DEPARTMENT) vào ${slotA.date} ${slotA.session}`
        );
        const bookRes = await apiRequest<any>('POST', '/api/patient/appointments', {
          token: patientAToken,
          body: {
            doctorId: slotA.doctorId,
            departmentId: slotA.departmentId,
            date: slotA.date,
            session: slotA.session,
            bookingFlow: 'BY_DEPARTMENT',
            chiefComplaint: 'Kiểm tra sức khỏe định kỳ (TV2-03)'
          }
        });
        expect(bookRes.status).toBe(201);
        expect(bookRes.data.appointmentCode).toMatch(/^LH-/);
        expect(bookRes.data.queueNumber).toBeGreaterThanOrEqual(1);
        expect(bookRes.data.estimatedTime).toMatch(/^\d{2}:\d{2}$/);
        apptAId = bookRes.data.id;
        console.log(
          `   ✔ Đặt lịch thành công: ${bookRes.data.appointmentCode} | STT #${bookRes.data.queueNumber} | Dự kiến ${bookRes.data.estimatedTime}`
        );

        await stepLog(
          'TV2-03.3: Bệnh nhân A đặt trùng lại đúng bác sĩ + ngày + buổi -> phải bị chặn 409'
        );
        const dupRes = await apiRequest('POST', '/api/patient/appointments', {
          token: patientAToken,
          body: {
            doctorId: slotA.doctorId,
            date: slotA.date,
            session: slotA.session,
            bookingFlow: 'BY_DOCTOR'
          }
        });
        expect(dupRes.status).toBe(409);
        expect(dupRes.errorCode).toBe('DUPLICATE_BOOKING');
        console.log('   ✔ Đã chặn đặt trùng buổi (409 DUPLICATE_BOOKING)');
      },
      TEST_TIMEOUT
    );

    it(
      '2. Đặt lịch đồng thời (Concurrency) 2 bệnh nhân cùng 1 buổi -> khóa dòng chống trùng STT',
      async () => {
        await stepLog(
          `TV2-03.4: Bắn 2 request đặt lịch ĐỒNG THỜI (BY_DOCTOR & BY_DATE) vào ${slotB.date} ${slotB.session}`
        );

        const [resA, resB] = await Promise.all([
          apiRequest<any>('POST', '/api/patient/appointments', {
            token: patientAToken,
            body: {
              doctorId: slotB.doctorId,
              date: slotB.date,
              session: slotB.session,
              bookingFlow: 'BY_DOCTOR',
              chiefComplaint: 'Test khóa dòng đồng thời - Bệnh nhân A'
            }
          }),
          apiRequest<any>('POST', '/api/patient/appointments', {
            token: patientBToken,
            body: {
              doctorId: slotB.doctorId,
              date: slotB.date,
              session: slotB.session,
              bookingFlow: 'BY_DATE',
              chiefComplaint: 'Test khóa dòng đồng thời - Bệnh nhân B'
            }
          })
        ]);

        expect(resA.status).toBe(201);
        expect(resB.status).toBe(201);
        expect(resA.data.queueNumber).not.toBe(resB.data.queueNumber);
        expect(Math.abs(resA.data.queueNumber - resB.data.queueNumber)).toBe(1);

        apptBId = resB.data.id;
        console.log(
          `   ✔ Chống trùng STT thành công: Bệnh nhân A nhận STT #${resA.data.queueNumber}, Bệnh nhân B nhận STT #${resB.data.queueNumber}`
        );
      },
      TEST_TIMEOUT
    );
  });

  // =========================================================================
  // TV2-04: QUẢN LÝ LỊCH HẸN, LIVE STT, ĐỔI LỊCH & HỦY GIỮ NGUYÊN STT
  // =========================================================================
  describe('TV2-04: Quản lý lịch hẹn (patient.routes.ts)', () => {
    it(
      '1. Xem danh sách & chi tiết lịch hẹn kèm trường liveCurrentStt',
      async () => {
        await stepLog('TV2-04.1: GET /api/patient/appointments?upcoming=true');
        const listRes = await apiRequest<any[]>(
          'GET',
          '/api/patient/appointments?upcoming=true',
          { token: patientAToken }
        );
        expect(listRes.status).toBe(200);
        expect(Array.isArray(listRes.data)).toBe(true);
        expect(listRes.data.some((a) => a.id === apptAId)).toBe(true);

        await stepLog(
          `TV2-04.2: GET /api/patient/appointments/${apptAId} (chi tiết + liveCurrentStt)`
        );
        const detailRes = await apiRequest<any>('GET', `/api/patient/appointments/${apptAId}`, {
          token: patientAToken
        });
        expect(detailRes.status).toBe(200);
        expect(detailRes.data.id).toBe(apptAId);
        expect('liveCurrentStt' in detailRes.data).toBe(true);
        console.log(
          `   ✔ Xem chi tiết lịch hẹn thành công (liveCurrentStt = ${detailRes.data.liveCurrentStt})`
        );
      },
      TEST_TIMEOUT
    );

    it(
      '2. Đổi lịch sang buổi khác và Hủy lịch giữ nguyên STT (không tái sử dụng STT đã hủy)',
      async () => {
        await stepLog('TV2-04.3: Bệnh nhân B đổi lịch từ slotB sang slotA (PATCH /reschedule)');
        const rescheduleRes = await apiRequest<any>(
          'PATCH',
          `/api/patient/appointments/${apptBId}/reschedule`,
          {
            token: patientBToken,
            body: {
              doctorId: slotA.doctorId,
              date: slotA.date,
              session: slotA.session
            }
          }
        );
        expect(rescheduleRes.status).toBe(200);
        expect(rescheduleRes.data.appointmentDate).toBe(slotA.date);
        expect(rescheduleRes.data.session).toBe(slotA.session);
        const sttBeforeCancel = rescheduleRes.data.queueNumber;
        console.log(
          `   ✔ Đổi lịch sang ${slotA.date} ${slotA.session} thành công -> STT mới #${sttBeforeCancel}`
        );

        await stepLog('TV2-04.4: Bệnh nhân B hủy lịch hẹn vừa đổi (PATCH /cancel)');
        const cancelRes = await apiRequest<any>(
          'PATCH',
          `/api/patient/appointments/${apptBId}/cancel`,
          {
            token: patientBToken,
            body: { reason: 'Bận đột xuất - Test TV2-04' }
          }
        );
        expect(cancelRes.status).toBe(200);
        expect(cancelRes.data.status).toBe('CANCELLED');
        expect(cancelRes.data.queueNumber).toBe(sttBeforeCancel);

        await stepLog(
          'TV2-04.5: Đặt lại lịch mới vào đúng buổi vừa hủy -> xác nhận STT tăng tiếp, KHÔNG dùng lại số cũ'
        );
        const rebookRes = await apiRequest<any>('POST', '/api/patient/appointments', {
          token: patientBToken,
          body: {
            doctorId: slotA.doctorId,
            date: slotA.date,
            session: slotA.session,
            bookingFlow: 'BY_DATE',
            chiefComplaint: 'Kiểm chứng STT tăng đơn điệu sau khi hủy'
          }
        });
        expect(rebookRes.status).toBe(201);
        expect(rebookRes.data.queueNumber).toBeGreaterThan(sttBeforeCancel);
        console.log(
          `   ✔ STT đã hủy (#${sttBeforeCancel}) được giữ nguyên; lịch mới nhận STT #${rebookRes.data.queueNumber} (tăng tiếp đúng chuẩn)`
        );
      },
      TEST_TIMEOUT
    );
  });

  // =========================================================================
  // TV2-05: HỒ SƠ SỨC KHỎE JSONB & HỆ THỐNG THÔNG BÁO
  // =========================================================================
  describe('TV2-05: Hồ sơ sức khỏe JSONB & Thông báo (patient.routes.ts, notification.routes.ts)', () => {
    it(
      '1. Xem và cập nhật Hồ sơ sức khỏe JSONB (dị ứng, bệnh nền, BHYT, liên hệ khẩn cấp)',
      async () => {
        await stepLog('TV2-05.1: GET /api/patient/profile (Bệnh nhân A)');
        const getProfile = await apiRequest<any>('GET', '/api/patient/profile', {
          token: patientAToken
        });
        expect(getProfile.status).toBe(200);
        expect(getProfile.data.email).toBe(patientAEmail);

        await stepLog(
          'TV2-05.2: PUT /api/patient/profile lưu JSONB dị ứng, bệnh nền, BHYT, liên hệ khẩn cấp'
        );
        const updatePayload = {
          fullName: 'Nguyễn Kiểm Thử A (Đã cập nhật)',
          phone: PHONE_0909888777,
          dateOfBirth: '2004-05-15',
          gender: 'MALE',
          address: '280 An Dương Vương, Quận 5, TP.HCM',
          insuranceNumber: 'DN4790999888777',
          bloodType: 'O+',
          allergies: [
            { name: 'Penicillin', severity: 'SEVERE', reaction: 'Phát ban toàn thân' },
            { name: 'Hải sản', severity: 'MILD', reaction: 'Ngứa nhẹ' }
          ],
          chronicConditions: [
            { name: 'Viêm mũi dị ứng', diagnosedYear: 2021, notes: 'Tái phát khi trở trời' }
          ],
          emergencyContact: {
            name: 'Nguyễn Văn Phụ Huynh',
            relationship: 'Bố',
            phone: PHONE_0901234567
          }
        };

        const putRes = await apiRequest<any>('PUT', '/api/patient/profile', {
          token: patientAToken,
          body: updatePayload
        });
        expect(putRes.status).toBe(200);
        expect(putRes.data.insuranceNumber).toBe('DN4790999888777');
        expect(putRes.data.bloodType).toBe('O+');
        expect(putRes.data.allergies).toHaveLength(2);
        expect(putRes.data.chronicConditions).toHaveLength(1);
        expect(putRes.data.emergencyContact?.name).toBe('Nguyễn Văn Phụ Huynh');

        await stepLog(
          'TV2-05.3: PATCH /api/patient/profile cập nhật cục bộ và gọi GET xác nhận lưu DB'
        );
        const patchRes = await apiRequest<any>('PATCH', '/api/patient/profile', {
          token: patientAToken,
          body: { bloodType: 'A+' }
        });
        expect(patchRes.status).toBe(200);
        expect(patchRes.data.bloodType).toBe('A+');

        const verifyGet = await apiRequest<any>('GET', '/api/patient/profile', {
          token: patientAToken
        });
        expect(verifyGet.data.bloodType).toBe('A+');
        expect(verifyGet.data.allergies).toHaveLength(2);
        console.log('   ✔ Lưu & tải lại hồ sơ sức khỏe JSONB thành công');
      },
      TEST_TIMEOUT
    );

    it(
      '2. Xem thông báo, đếm chưa đọc, đánh dấu đọc 1 tin và đánh dấu đọc tất cả',
      async () => {
        await stepLog('TV2-05.4: GET /api/notifications (kiểm tra thông báo tự sinh từ việc đặt lịch)');
        const notifRes = await apiRequest<any>('GET', '/api/notifications?limit=20', {
          token: patientAToken
        });
        expect(notifRes.status).toBe(200);
        expect(Array.isArray(notifRes.data.items)).toBe(true);
        expect(notifRes.data.items.length).toBeGreaterThanOrEqual(2);
        expect(notifRes.data.unreadCount).toBeGreaterThanOrEqual(2);

        const initialUnread = notifRes.data.unreadCount;
        const firstId = notifRes.data.items[0].id;

        await stepLog(`TV2-05.5: PATCH /api/notifications/${firstId}/read (đọc 1 thông báo)`);
        const readOne = await apiRequest<any>('PATCH', `/api/notifications/${firstId}/read`, {
          token: patientAToken
        });
        expect(readOne.status).toBe(200);
        expect(readOne.data.isRead).toBe(true);

        const afterOne = await apiRequest<any>('GET', '/api/notifications?unreadOnly=true', {
          token: patientAToken
        });
        expect(afterOne.data.unreadCount).toBe(initialUnread - 1);

        await stepLog('TV2-05.6: PATCH /api/notifications/read-all (đọc toàn bộ)');
        const readAll = await apiRequest<any>('PATCH', '/api/notifications/read-all', {
          token: patientAToken
        });
        expect(readAll.status).toBe(200);
        expect(readAll.data.unreadCount).toBe(0);
        console.log('   ✔ Chuông thông báo (đếm chưa đọc / đọc 1 / đọc tất cả) hoạt động chuẩn');
      },
      TEST_TIMEOUT
    );
  });

  // =========================================================================
  // TV2-06: KIỂM CHỨNG GHÉP LUỒNG DỮ LIỆU 6 TRANG GIAO DIỆN CỔNG BỆNH NHÂN
  // =========================================================================
  describe('TV2-06: Kiểm chứng API phục vụ 6 trang UI Cổng Bệnh nhân (tài khoản mẫu Lê Minh Anh)', () => {
    it(
      '1. Kiểm tra toàn bộ dữ liệu nạp cho LoginPage, DoctorsDirectoryPage, PatientHomePage, BookingWizardPage, MyAppointmentsPage, HealthProfilePage',
      async () => {
        await stepLog('TV2-06.1: Kiểm tra phiên đăng nhập & trang chủ PatientHomePage (Lê Minh Anh)');
        const [me, profile, appts, notifs, docs] = await Promise.all([
          apiRequest<any>('GET', '/api/auth/me', { token: seededPatientToken }),
          apiRequest<any>('GET', '/api/patient/profile', { token: seededPatientToken }),
          apiRequest<any[]>('GET', '/api/patient/appointments', { token: seededPatientToken }),
          apiRequest<any>('GET', '/api/notifications', { token: seededPatientToken }),
          apiRequest<any[]>('GET', '/api/doctors')
        ]);

        expect(me.status).toBe(200);
        expect(profile.status).toBe(200);
        expect(profile.data.patientCode).toBe('BN-08250');
        expect(appts.status).toBe(200);
        expect(notifs.status).toBe(200);
        expect(docs.status).toBe(200);

        await stepLog('TV2-06.2: Kiểm tra các endpoint ngoài phạm vi TV2 (TV3/TV4) hoạt động an toàn');
        const tv3Stub = await apiRequest('GET', '/api/patient/records', {
          token: seededPatientToken
        });
        expect([200, 501]).toContain(tv3Stub.status);

        console.log(
          `\n======================================================\n` +
            ` HOÀN TẤT 100% BỘ KIỂM THỬ TV2-01 → TV2-06!\n` +
            `======================================================`
        );
      },
      TEST_TIMEOUT
    );
  });
});