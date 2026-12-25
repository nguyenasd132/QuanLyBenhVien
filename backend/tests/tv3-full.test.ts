/**
 * BỘ KIỂM THỬ TOÀN DIỆN PHẦN TV3 — Cổng Bác sĩ & Kết quả khám Bệnh nhân
 *
 * Chạy:  cd backend && npm test
 * Yêu cầu: backend đã `npm install` + `prisma generate`; PostgreSQL đang chạy & đã seed
 *          (DATABASE_URL đọc từ file .env ở thư mục gốc dự án).
 *
 * Phạm vi:
 *  A. Unit  — utils/allergy.ts, services/invoice.formatter.ts, schemas/doctor.schema.ts
 *  B. API   — 13 endpoint /api/doctor + 4 endpoint /api/patient/records|prescriptions
 *             (phân quyền, validate, chuyển trạng thái, đồng thời, nguyên tử, phối hợp TV2/TV4)
 * Dữ liệu tích hợp dùng ngày 2098-03-10/11 + bệnh nhân mới đăng ký, tự dọn sạch ở afterAll.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import {
  appointmentStatusSchema,
  createRecordSchema,
  followUpSchema,
  prescriptionSchema,
  updateScheduleSchema,
  upsertScheduleSchema
} from '../src/schemas/doctor.schema';
import {
  buildHospitalFeeItems,
  buildPrescriptionInvoiceItems,
  computeInvoiceTotals,
  parseInvoiceItems
} from '../src/services/invoice.formatter';
import {
  checkMedicineAgainstPatient,
  checkPrescriptionAllergies,
  normalizeText,
  parseAllergies,
  parseChronicConditions,
  parseContraindications,
  termsMatch
} from '../src/utils/allergy';
import { defaultShiftCapacity } from '../src/utils/shift-limits';

// ===========================================================================
// A. UNIT TESTS (không cần DB)
// ===========================================================================

describe('A1. utils/allergy.ts', () => {
  const amox = {
    id: 'amox',
    name: 'Amoxicillin 500mg',
    genericName: 'Amoxicillin',
    contraindications: { allergens: ['Penicillin', 'Beta-lactam'], conditions: [], warningText: 'Tránh nhóm Penicillin' }
  };
  const cefu = {
    id: 'cefu',
    name: 'Cefuroxime 500mg',
    genericName: 'Cefuroxime axetil',
    contraindications: { allergens: ['Cephalosporin', 'Penicillin'], conditions: [] }
  };
  const ibu = {
    id: 'ibu',
    name: 'Ibuprofen 400mg',
    genericName: 'Ibuprofen',
    contraindications: { allergens: ['Ibuprofen', 'NSAID'], conditions: ['Loét dạ dày', 'Tăng huyết áp'] }
  };
  const para = {
    id: 'para',
    name: 'Paracetamol 500mg',
    genericName: 'Acetaminophen',
    contraindications: { allergens: ['Paracetamol'], conditions: ['Suy gan nặng'] }
  };

  it('normalizeText bỏ dấu, chữ thường, gộp ký tự đặc biệt', () => {
    expect(normalizeText('  Tăng   Huyết-Áp! ')).toBe('tang huyet ap');
    expect(normalizeText('ĐÁI THÁO ĐƯỜNG')).toBe('dai thao duong');
    expect(normalizeText('')).toBe('');
  });

  it('termsMatch: bằng nhau, chứa nhau (>=4 ký tự), không khớp chuỗi ngắn/rỗng', () => {
    expect(termsMatch('Penicillin', 'penicillin g')).toBe(true);
    expect(termsMatch('loet da day', 'Loét dạ dày tá tràng')).toBe(true);
    expect(termsMatch('abc', 'abcdef')).toBe(false);
    expect(termsMatch('', 'Penicillin')).toBe(false);
    expect(termsMatch('Aspirin', 'Ibuprofen')).toBe(false);
  });

  it('parse* chịu được JSONB sai kiểu / mảng chuỗi / phần tử rác', () => {
    expect(parseAllergies(null)).toEqual([]);
    expect(parseAllergies(['Penicillin', '', 5, { name: ' Sulfa ', severity: 'XXX' }])).toEqual([
      { name: 'Penicillin' },
      { name: 'Sulfa', severity: undefined, reaction: undefined }
    ]);
    expect(parseChronicConditions([{ name: 'Hen', diagnosedYear: '2020' }])[0].diagnosedYear).toBeUndefined();
    expect(parseContraindications('bad')).toEqual({ allergens: [], conditions: [] });
    expect(parseContraindications({ allergens: ['A', 1, ''], conditions: 'x' }).allergens).toEqual(['A']);
  });

  it('TC-05: Penicillin → Amoxicillin HIGH; Loét dạ dày → Ibuprofen MODERATE', () => {
    const patient = {
      allergies: [{ name: 'Penicillin', severity: 'SEVERE' }],
      chronicConditions: [{ name: 'Loét dạ dày' }]
    };
    const w = checkPrescriptionAllergies(patient, [ibu, amox]);
    expect(w.map((x) => [x.medicineId, x.severity])).toEqual([
      ['amox', 'HIGH'],
      ['ibu', 'MODERATE']
    ]);
    expect(w[0].message).toContain('Tránh nhóm Penicillin');
  });

  it('dị ứng chéo: Penicillin khớp Cefuroxime qua nhóm allergens', () => {
    const w = checkMedicineAgainstPatient({ allergies: ['Penicillin'], chronicConditions: [] }, cefu);
    expect(w?.severity).toBe('HIGH');
  });

  it('khớp theo tên thuốc / hoạt chất kể cả khi allergens không liệt kê', () => {
    const noAllergenList = { ...para, contraindications: { allergens: [], conditions: [] } };
    expect(
      checkMedicineAgainstPatient({ allergies: ['Acetaminophen'], chronicConditions: [] }, noAllergenList)?.severity
    ).toBe('HIGH');
  });

  it('vừa dị ứng vừa chống chỉ định → HIGH, liệt kê cả 2 nhóm', () => {
    const w = checkMedicineAgainstPatient(
      { allergies: ['NSAID'], chronicConditions: ['Tăng huyết áp'] },
      ibu
    )!;
    expect(w.severity).toBe('HIGH');
    expect(w.matchedAllergens).toEqual(['NSAID']);
    expect(w.matchedConditions).toEqual(['Tăng huyết áp']);
  });

  it('không cảnh báo khi không liên quan', () => {
    expect(checkPrescriptionAllergies({ allergies: ['Hải sản'], chronicConditions: ['Hen'] }, [amox, ibu])).toEqual([]);
  });
});

describe('A2. services/invoice.formatter.ts', () => {
  it('hóa đơn viện phí: dòng phí khám + từng dịch vụ CLS', () => {
    const items = buildHospitalFeeItems({ description: 'Phí khám', fee: 150000 }, [
      { id: 's1', name: 'CTM', unitPrice: 120000 },
      { id: 's2', name: 'X-quang', unitPrice: 200000 }
    ]);
    expect(items.map((i) => [i.serviceId, i.lineTotal])).toEqual([
      [null, 150000],
      ['s1', 120000],
      ['s2', 200000]
    ]);
    expect(computeInvoiceTotals(items)).toEqual({ subtotal: 470000, insuranceDiscount: 0, totalAmount: 470000 });
  });

  it('hóa đơn thuốc: map từng dòng đơn thuốc', () => {
    const items = buildPrescriptionInvoiceItems([
      {
        id: 'x', medicineId: 'm1', medicineCode: 'TH', medicineName: 'Vitamin C', genericName: null,
        unit: 'Viên', quantity: 10, dosage: '1v', frequency: null, durationDays: null,
        instructions: null, unitPrice: 2000, lineTotal: 20000
      }
    ]);
    expect(items[0]).toMatchObject({ medicineId: 'm1', quantity: 10, lineTotal: 20000, description: 'Vitamin C (Viên)' });
  });

  it('giảm trừ BHYT bị kẹp trong [0, subtotal]', () => {
    const items = buildHospitalFeeItems({ description: 'Phí', fee: 100000 }, []);
    expect(computeInvoiceTotals(items, 250000).totalAmount).toBe(0);
    expect(computeInvoiceTotals(items, -5).insuranceDiscount).toBe(0);
  });

  it('parseInvoiceItems chịu dữ liệu thiếu lineTotal / rác', () => {
    const parsed = parseInvoiceItems([{ quantity: 2, unitPrice: 500, description: 'A' }, null, 'x']);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].lineTotal).toBe(1000);
    expect(parseInvoiceItems({})).toEqual([]);
  });
});

describe('A3. schemas/doctor.schema.ts', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  const uuid2 = '22222222-2222-4222-8222-222222222222';

  it('ICD-10: tự viết hoa, chấp nhận rỗng, từ chối sai định dạng', () => {
    expect(createRecordSchema.parse({ appointmentId: uuid, diagnosis: 'X', icdCode: 'j02.9' }).icdCode).toBe('J02.9');
    expect(createRecordSchema.safeParse({ appointmentId: uuid, diagnosis: 'X', icdCode: '' }).success).toBe(true);
    expect(createRecordSchema.safeParse({ appointmentId: uuid, diagnosis: 'X', icdCode: '123' }).success).toBe(false);
  });

  it('chẩn đoán bắt buộc, labOrders mặc định ORDERED', () => {
    expect(createRecordSchema.safeParse({ appointmentId: uuid, diagnosis: '  ' }).success).toBe(false);
    const parsed = createRecordSchema.parse({
      appointmentId: uuid,
      diagnosis: 'X',
      specialtyResults: { labOrders: [{ testName: 'CTM' }] }
    });
    expect(parsed.specialtyResults?.labOrders?.[0].status).toBe('ORDERED');
    expect(parsed.publish).toBe(false);
  });

  it('đơn thuốc: chặn trùng thuốc, số lượng <= 0', () => {
    const item = { medicineId: uuid, quantity: 1, dosage: '1v' };
    expect(prescriptionSchema.safeParse({ items: [item, item] }).success).toBe(false);
    expect(prescriptionSchema.safeParse({ items: [{ ...item, quantity: 0 }] }).success).toBe(false);
    expect(prescriptionSchema.safeParse({ items: [item, { ...item, medicineId: uuid2 }] }).success).toBe(true);
  });

  it('trạng thái lượt khám cần status hoặc action', () => {
    expect(appointmentStatusSchema.safeParse({}).success).toBe(false);
    expect(appointmentStatusSchema.safeParse({ action: 'CALL_NEXT' }).success).toBe(true);
    expect(appointmentStatusSchema.safeParse({ status: 'CANCELLED' }).success).toBe(false);
  });

  it('lịch trực & tái khám: định dạng ngày, giới hạn số', () => {
    expect(upsertScheduleSchema.safeParse({ date: '10/03/2098', session: 'MORNING' }).success).toBe(false);
    expect(upsertScheduleSchema.safeParse({ date: '2098-02-30', session: 'MORNING' }).success).toBe(true); // JS Date tự cuộn ngày
    expect(upsertScheduleSchema.safeParse({ date: '2098-03-10', session: 'MORNING', avgMinutesPerPatient: 3 }).success).toBe(false);
    expect(updateScheduleSchema.safeParse({}).success).toBe(false);
    // Bác sĩ không tự chọn số lượng BN: maxPatients bị bỏ khỏi dữ liệu hợp lệ
    expect(updateScheduleSchema.safeParse({ maxPatients: 5 }).success).toBe(false);
    const parsed = upsertScheduleSchema.parse({ date: '2098-03-10', session: 'MORNING', maxPatients: 99 });
    expect(parsed).not.toHaveProperty('maxPatients');
    expect(followUpSchema.safeParse({ patientId: uuid, date: '2098-03-10', session: 'EVENING' }).success).toBe(false);
  });
});

// ===========================================================================
// B. API INTEGRATION TESTS
// ===========================================================================

const D = '2098-03-10';
const D2 = '2098-03-11';
const D3 = '2098-03-12'; // định mức Giám đốc & hàng đợi khi BN đi làm CLS
const STAMP = Date.now();
const RANDOM_UUID = '9b2f6f0e-0000-4000-8000-000000000000';

type Tok = string;
const tok: { long: Tok; nguyen: Tok; nurse: Tok; cashier: Tok } = { long: '', nguyen: '', nurse: '', cashier: '' };
let longId = '';
let nguyenId = '';
let longFee = 0;

interface TestPatient { token: Tok; userId: string; patientId: string; aptM?: string; aptA?: string }
const P: Record<string, TestPatient> = {};
const scheduleIds: string[] = [];
const ids: Record<string, string> = {};
const med: Record<string, { id: string; unitPrice: number; stockQuantity: number }> = {};
const svc: Record<string, { id: string; unitPrice: number }> = {};

const auth = (t: Tok) => ({ Authorization: `Bearer ${t}` });
const get = (url: string, t?: Tok) => (t ? request(app).get(url).set(auth(t)) : request(app).get(url));
const post = (url: string, t: Tok, body: object = {}) => request(app).post(url).set(auth(t)).send(body);
const put = (url: string, t: Tok, body: object = {}) => request(app).put(url).set(auth(t)).send(body);
const patch = (url: string, t: Tok, body: object = {}) => request(app).patch(url).set(auth(t)).send(body);

async function login(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password: '123456' });
  expect(res.status).toBe(200);
  return res.body.data;
}

async function newPatient(key: string, allergic = false) {
  const res = await request(app).post('/api/auth/register').send({
    email: `tv3.local.${key.toLowerCase()}.${STAMP}@antam.vn`,
    password: 'Password123!',
    fullName: `BN Local TV3 ${key}`
  });
  expect(res.status).toBe(201);
  P[key] = { token: res.body.data.token, userId: res.body.data.user.id, patientId: res.body.data.user.patientProfile.id };
  if (allergic) {
    await prisma.patient.update({
      where: { id: P[key].patientId },
      data: {
        allergies: [{ name: 'Penicillin', severity: 'SEVERE', reaction: 'Sốc phản vệ' }],
        chronicConditions: [{ name: 'Loét dạ dày', diagnosedYear: 2022 }]
      }
    });
  }
}

async function book(key: string, session: 'MORNING' | 'AFTERNOON', doctorId = longId, date = D) {
  const res = await post('/api/patient/appointments', P[key].token, { doctorId, date, session, bookingFlow: 'BY_DOCTOR' });
  expect(res.status).toBe(201);
  if (session === 'MORNING') P[key].aptM = res.body.data.id;
  else P[key].aptA = res.body.data.id;
  return res.body.data;
}

async function checkInAndTriage(aptId: string, temperature?: number) {
  expect((await post(`/api/nurse/appointments/${aptId}/check-in`, tok.nurse)).status).toBe(200);
  if (temperature !== undefined) {
    const t = await post(`/api/nurse/appointments/${aptId}/triage`, tok.nurse, {
      appointmentId: aptId,
      vitals: { bloodPressureSystolic: 120, bloodPressureDiastolic: 80, heartRate: 80, temperature, heightCm: 170, weightKg: 65 }
    });
    expect([200, 201]).toContain(t.status);
  }
}

const statusOf = async (aptId: string) => (await prisma.appointment.findUniqueOrThrow({ where: { id: aptId } })).status;
/** Hồ sơ đã kết thúc ca khám (PUBLISHED): điều kiện để được hoàn tất lượt khám */
async function markRecordPublished(aptId: string) {
  const apt = await prisma.appointment.findUniqueOrThrow({ where: { id: aptId } });
  const now = new Date();
  return prisma.medicalRecord.upsert({
    where: { appointmentId: aptId },
    update: { status: 'PUBLISHED', publishedAt: now },
    create: {
      recordCode: `HS-T3TEST-${aptId.slice(0, 8)}`,
      appointmentId: aptId,
      patientId: apt.patientId,
      doctorId: apt.doctorId,
      diagnosis: 'Test hoàn tất lượt khám',
      status: 'PUBLISHED',
      publishedAt: now
    }
  });
}

describe('B. TV3 API — tích hợp đầy đủ', () => {
  beforeAll(async () => {
    const l = await login('long.doctor@antam.vn');
    tok.long = l.token;
    longId = l.user.doctorProfile.id;
    longFee = l.user.doctorProfile.consultationFee;
    const n = await login('nguyen.doctor@antam.vn');
    tok.nguyen = n.token;
    nguyenId = n.user.doctorProfile.id;
    tok.nurse = (await login('mai.nurse@antam.vn')).token;
    tok.cashier = (await login('thungan.lan@antam.vn')).token;

    for (const [k, code] of Object.entries({ amox: 'TH-001', ibu: 'TH-003', lora: 'TH-008', vitc: 'TH-010' })) {
      med[k] = await prisma.medicine.findUniqueOrThrow({
        where: { code },
        select: { id: true, unitPrice: true, stockQuantity: true }
      });
    }
    const services = await prisma.service.findMany({
      where: { isActive: true },
      select: { id: true, unitPrice: true },
      orderBy: { code: 'asc' },
      take: 2
    });
    svc.s1 = services[0];
    svc.s2 = services[1];

    await newPatient('P1', true); // sáng, BOOKED
    await newPatient('P2'); // sáng, CHECKED_IN + sinh hiệu
    await newPatient('P3'); // sáng, BOOKED
    await newPatient('P4', true); // chiều, bệnh án chính
    await newPatient('P5'); // chiều, CHECKED_IN
    await newPatient('P6'); // chiều, NO_SHOW
    await newPatient('P7'); // không có lượt khám với BS Long
  });

  afterAll(async () => {
    const patientIds = Object.values(P).map((p) => p.patientId);
    const userIds = Object.values(P).map((p) => p.userId);
    const invoiceIds = (await prisma.invoice.findMany({ where: { patientId: { in: patientIds } }, select: { id: true } })).map((i) => i.id);
    await prisma.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
    await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
    await prisma.prescription.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.medicalRecord.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.appointment.deleteMany({ where: { patientId: { in: patientIds } } });
    await prisma.doctorSchedule.deleteMany({ where: { id: { in: scheduleIds } } });
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    for (const m of Object.values(med)) {
      await prisma.medicine.update({ where: { id: m.id }, data: { stockQuantity: m.stockQuantity } });
    }
    await prisma.$disconnect();
  });

  // -------------------------------------------------------------------------
  describe('B1. Phân quyền', () => {
    it('401 khi thiếu token; 403 khi BN/ĐD gọi Cổng Bác sĩ; 403 khi BS gọi Cổng BN', async () => {
      expect((await get('/api/doctor/queue')).status).toBe(401);
      expect((await get('/api/doctor/queue', P.P1.token)).status).toBe(403);
      expect((await get('/api/doctor/schedules', tok.nurse)).status).toBe(403);
      expect((await get('/api/patient/records', tok.long)).status).toBe(403);
      expect((await get('/api/patient/prescriptions')).status).toBe(401);
    });
  });

  // -------------------------------------------------------------------------
  describe('B2. Lịch trực', () => {
    let longCap = 0;

    it('tạo buổi Sáng/Chiều cho BS Long & BS Nguyên (giờ theo buổi, số lượt theo định mức Giám đốc)', async () => {
      const longDoc = await prisma.doctor.findUniqueOrThrow({ where: { id: longId } });
      longCap = defaultShiftCapacity(longDoc);
      for (const session of ['MORNING', 'AFTERNOON'] as const) {
        // maxPatients gửi lên bị bỏ qua: bác sĩ không tự chọn số lượng bệnh nhân
        const r = await post('/api/doctor/schedules', tok.long, { date: D, session, maxPatients: 10, avgMinutesPerPatient: 15, notes: 'Local TV3' });
        expect(r.status).toBe(200);
        expect(r.body.data).toMatchObject({
          scheduleDate: D,
          session,
          maxPatients: longCap,
          avgMinutesPerPatient: 15,
          bookedCount: 0,
          isAvailable: true,
          doctorName: expect.any(String),
          minPatientsPerShift: longDoc.minPatientsPerShift,
          maxPatientsPerShift: longDoc.maxPatientsPerShift
        });
        expect(r.body.data.startTime).toBe(session === 'MORNING' ? '07:30' : '13:30');
        scheduleIds.push(r.body.data.id);
        ids[`long${session}`] = r.body.data.id;
      }
      const nguyenDoc = await prisma.doctor.findUniqueOrThrow({ where: { id: nguyenId } });
      const n = await post('/api/doctor/schedules', tok.nguyen, { date: D, session: 'MORNING' });
      expect(n.status).toBe(200);
      expect(n.body.data).toMatchObject({ maxPatients: defaultShiftCapacity(nguyenDoc), avgMinutesPerPatient: 12 });
      scheduleIds.push(n.body.data.id);
      ids.nguyenMorning = n.body.data.id;
    });

    it('upsert lần 2 cập nhật chứ không tạo trùng, không đổi số lượt', async () => {
      const r = await post('/api/doctor/schedules', tok.long, { date: D, session: 'MORNING', maxPatients: 12 });
      expect(r.body.data.id).toBe(ids.longMORNING);
      expect(r.body.data.maxPatients).toBe(longCap);
      expect(r.body.data.notes).toBe('Local TV3');
    });

    it('buổi mới theo định mức Giám đốc: số lượt mặc định 20 được kẹp vào [min, max] của bác sĩ', async () => {
      const original = await prisma.doctor.findUniqueOrThrow({
        where: { id: longId },
        select: { minPatientsPerShift: true, maxPatientsPerShift: true }
      });
      await prisma.doctor.update({ where: { id: longId }, data: { minPatientsPerShift: 5, maxPatientsPerShift: 15 } });
      try {
        const r = await post('/api/doctor/schedules', tok.long, { date: D3, session: 'MORNING', maxPatients: 40 });
        expect(r.status).toBe(200);
        scheduleIds.push(r.body.data.id);
        ids.longD3Morning = r.body.data.id;
        expect(r.body.data).toMatchObject({ maxPatients: 15, minPatientsPerShift: 5, maxPatientsPerShift: 15 });
        const list = await get(`/api/doctor/schedules?from=${D3}&to=${D3}`, tok.long);
        expect(list.body.data[0]).toMatchObject({ minPatientsPerShift: 5, maxPatientsPerShift: 15 });
      } finally {
        await prisma.doctor.update({ where: { id: longId }, data: original });
      }
    });

    it('validate: ngày quá khứ, sai định dạng, phút/lượt ngoài khoảng', async () => {
      expect((await post('/api/doctor/schedules', tok.long, { date: '2020-01-01', session: 'MORNING' })).status).toBe(400);
      expect((await post('/api/doctor/schedules', tok.long, { date: '10-03-2098', session: 'MORNING' })).status).toBe(400);
      expect((await post('/api/doctor/schedules', tok.long, { date: D, session: 'MORNING', avgMinutesPerPatient: 999 })).status).toBe(400);
    });

    it('danh sách theo khoảng ngày; chặn to<from và khoảng > 92 ngày', async () => {
      const r = await get(`/api/doctor/schedules?from=${D}&to=${D}`, tok.long);
      expect(r.status).toBe(200);
      expect(r.body.data.map((s: { session: string }) => s.session)).toEqual(['MORNING', 'AFTERNOON']);
      expect(r.body.data.every((s: { doctorId: string }) => s.doctorId === longId)).toBe(true);
      expect((await get(`/api/doctor/schedules?from=${D2}&to=${D}`, tok.long)).status).toBe(400);
      expect((await get(`/api/doctor/schedules?from=${D}&to=2098-12-31`, tok.long)).status).toBe(400);
      expect((await get('/api/doctor/schedules', tok.long)).status).toBe(200);
    });

    it('PATCH: 400 rỗng, 404 không tồn tại, 403 lịch BS khác, 400 lịch đã qua', async () => {
      expect((await patch(`/api/doctor/schedules/${ids.longAFTERNOON}`, tok.long, {})).status).toBe(400);
      expect((await patch(`/api/doctor/schedules/${RANDOM_UUID}`, tok.long, { isAvailable: true })).status).toBe(404);
      expect((await patch(`/api/doctor/schedules/${ids.nguyenMorning}`, tok.long, { isAvailable: false })).status).toBe(403);
      expect((await patch('/api/doctor/schedules/not-a-uuid', tok.long, { isAvailable: true })).status).toBe(400);
      const past = await prisma.doctorSchedule.findFirst({ where: { doctorId: longId, scheduleDate: { lt: new Date() } } });
      if (past) {
        expect((await patch(`/api/doctor/schedules/${past.id}`, tok.long, { notes: 'x' })).status).toBe(400);
      }
    });

    it('Xin nghỉ: gửi đơn cho Giám đốc, buổi vẫn mở tới khi Giám đốc tạm ngưng (= duyệt)', async () => {
      const sid = ids.longAFTERNOON!;
      const leaveWhere = { payload: { path: ['scheduleId'], equals: sid } };
      try {
        // Validate lý do, 404, 403 lịch BS khác
        expect((await post(`/api/doctor/schedules/${sid}/leave-request`, tok.long, {})).status).toBe(400);
        expect((await post(`/api/doctor/schedules/${sid}/leave-request`, tok.long, { reason: 'ốm' })).status).toBe(400);
        expect((await post(`/api/doctor/schedules/${RANDOM_UUID}/leave-request`, tok.long, { reason: 'Đi hội thảo' })).status).toBe(404);
        expect((await post(`/api/doctor/schedules/${ids.nguyenMorning}/leave-request`, tok.long, { reason: 'Đi hội thảo' })).status).toBe(403);

        const r = await post(`/api/doctor/schedules/${sid}/leave-request`, tok.long, { reason: 'Đi hội thảo tim mạch' });
        expect(r.status).toBe(201);
        expect(r.body.data).toMatchObject({ scheduleId: sid, status: 'PENDING', reason: 'Đi hội thảo tim mạch' });
        const directorCount = await prisma.user.count({ where: { role: 'DIRECTOR', isActive: true } });
        expect(r.body.data.notifiedDirectors).toBe(directorCount);
        const notifs = await prisma.notification.findMany({ where: leaveWhere, include: { user: true } });
        expect(notifs).toHaveLength(directorCount);
        expect(notifs.every((n) => n.user.role === 'DIRECTOR')).toBe(true);
        expect(notifs[0].payload).toMatchObject({ kind: 'LEAVE_REQUEST', doctorId: longId, date: D, session: 'AFTERNOON' });

        // Bác sĩ không tự tắt buổi: vẫn mở, trạng thái chờ duyệt; gửi lại → 409
        let list = await get(`/api/doctor/schedules?from=${D}&to=${D}`, tok.long);
        let item = list.body.data.find((x: { id: string }) => x.id === sid);
        expect(item).toMatchObject({ isAvailable: true, leaveRequest: { status: 'PENDING', reason: 'Đi hội thảo tim mạch' } });
        const again = await post(`/api/doctor/schedules/${sid}/leave-request`, tok.long, { reason: 'Đi hội thảo tim mạch' });
        expect(again.status).toBe(409);
        expect(again.body.error.code).toBe('LEAVE_ALREADY_REQUESTED');

        // Giám đốc tạm ngưng buổi khám → đã duyệt
        await prisma.doctorSchedule.update({ where: { id: sid }, data: { isAvailable: false } });
        list = await get(`/api/doctor/schedules?from=${D}&to=${D}`, tok.long);
        item = list.body.data.find((x: { id: string }) => x.id === sid);
        expect(item).toMatchObject({ isAvailable: false, leaveRequest: { status: 'APPROVED' } });
        const morning = list.body.data.find((x: { id: string }) => x.id === ids.longMORNING);
        expect(morning.leaveRequest).toBeNull();
      } finally {
        await prisma.notification.deleteMany({ where: leaveWhere });
        await prisma.doctorSchedule.update({ where: { id: sid }, data: { isAvailable: true } });
      }
    });
  });

  // -------------------------------------------------------------------------
  describe('B3. Hàng đợi theo buổi & STT (dữ liệu từ TV2 đặt lịch + TV4 tiếp đón)', () => {
    beforeAll(async () => {
      for (const k of ['P1', 'P2', 'P3']) await book(k, 'MORNING');
      for (const k of ['P4', 'P5', 'P6']) await book(k, 'AFTERNOON');
      await checkInAndTriage(P.P2.aptM!, 37.2);
      await checkInAndTriage(P.P4.aptA!, 38.6);
      await checkInAndTriage(P.P5.aptA!);
    });

    it('trả 2 buổi, STT tăng dần, thống kê đúng, có sinh hiệu điều dưỡng', async () => {
      const r = await get(`/api/doctor/queue?date=${D}`, tok.long);
      expect(r.status).toBe(200);
      const { morning, afternoon } = r.body.data;
      expect(morning.appointments.map((a: { queueNumber: number }) => a.queueNumber)).toEqual([1, 2, 3]);
      expect(morning.stats).toEqual({ total: 3, waiting: 3, inProgress: 0, completed: 0 });
      expect(morning.schedule.bookedCount).toBe(3);
      expect(morning.currentServing).toBeNull();
      expect(morning.nextWaiting.id).toBe(P.P2.aptM); // ưu tiên người đã check-in dù STT lớn hơn
      const p2 = morning.appointments.find((a: { id: string }) => a.id === P.P2.aptM);
      expect(p2.hasNursingProcedure).toBe(true);
      expect(p2.nursingProcedure.vitals.temperature).toBe(37.2);
      expect(afternoon.stats.total).toBe(3);
    });

    it('lọc theo buổi; mặc định hôm nay; 400 khi sai ngày/buổi', async () => {
      const r = await get(`/api/doctor/queue?date=${D}&session=AFTERNOON`, tok.long);
      expect(r.body.data.morning.appointments).toEqual([]);
      expect(r.body.data.afternoon.appointments).toHaveLength(3);
      expect((await get('/api/doctor/queue', tok.long)).body.data.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect((await get('/api/doctor/queue?date=2098/03/10', tok.long)).status).toBe(400);
      expect((await get(`/api/doctor/queue?date=${D}&session=NIGHT`, tok.long)).status).toBe(400);
    });

    it('BS khác không thấy hàng đợi của BS Long', async () => {
      const r = await get(`/api/doctor/queue?date=${D}`, tok.nguyen);
      expect(r.body.data.morning.appointments).toEqual([]);
    });

    it('bác sĩ không tự chỉnh số lượt: PATCH chỉ có maxPatients → 400; kèm trường khác thì maxPatients bị bỏ qua', async () => {
      const before = (await prisma.doctorSchedule.findUniqueOrThrow({ where: { id: ids.longMORNING } })).maxPatients;
      const only = await patch(`/api/doctor/schedules/${ids.longMORNING}`, tok.long, { maxPatients: 2 });
      expect(only.status).toBe(400);
      expect(JSON.stringify(only.body.error.details)).toContain('Giám đốc');
      const mixed = await patch(`/api/doctor/schedules/${ids.longMORNING}`, tok.long, { maxPatients: 99, notes: 'Local TV3' });
      expect(mixed.status).toBe(200);
      expect(mixed.body.data).toMatchObject({ maxPatients: before, notes: 'Local TV3', bookedCount: 3 });
      const up = await post('/api/doctor/schedules', tok.long, { date: D, session: 'MORNING', maxPatients: 2 });
      expect(up.status).toBe(200);
      expect(up.body.data.maxPatients).toBe(before);
    });
  });

  // -------------------------------------------------------------------------
  describe('B4. Gọi số tiếp theo (TC-04)', () => {
    it('gọi BN đã check-in trước, chuyển IN_PROGRESS, gửi thông báo QUEUE_CALL', async () => {
      const r = await post('/api/doctor/queue/call-next', tok.long, { date: D, session: 'MORNING' });
      expect(r.status).toBe(200);
      expect(r.body.data).toMatchObject({ id: P.P2.aptM, status: 'IN_PROGRESS', liveCurrentStt: 2 });
      expect(r.body.data.startedAt).toBeTruthy();
      const n = await prisma.notification.findFirst({ where: { userId: P.P2.userId, type: 'QUEUE_CALL' } });
      expect(n?.payload).toMatchObject({ appointmentId: P.P2.aptM, queueNumber: 2 });
    });

    it('409 khi đang có người khám mà không completeCurrent', async () => {
      const r = await post('/api/doctor/queue/call-next', tok.long, { date: D, session: 'MORNING' });
      expect(r.status).toBe(409);
      expect(r.body.error.details.currentAppointmentId).toBe(P.P2.aptM);
    });

    it('completeCurrent khi hồ sơ chưa kết thúc ca khám → 409 RECORD_NOT_PUBLISHED, không gọi ai', async () => {
      const r = await post('/api/doctor/queue/call-next', tok.long, { date: D, session: 'MORNING', completeCurrent: true });
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('RECORD_NOT_PUBLISHED');
      expect(r.body.error.message).toContain('Kết thúc ca khám');
      expect(await statusOf(P.P2.aptM!)).toBe('IN_PROGRESS');
      expect(await statusOf(P.P1.aptM!)).not.toBe('IN_PROGRESS');
    });

    it('2 lần bấm đồng thời không gọi trùng người, chỉ 1 người IN_PROGRESS', async () => {
      // Hồ sơ tạm (đã kết thúc ca khám) để được hoàn tất; xóa ở cuối B4 cho các test bệnh án phía sau
      for (const k of ['P1', 'P2', 'P3'] as const) await markRecordPublished(P[k].aptM!);
      const [a, b] = await Promise.all([
        post('/api/doctor/queue/call-next', tok.long, { date: D, session: 'MORNING', completeCurrent: true }),
        post('/api/doctor/queue/call-next', tok.long, { date: D, session: 'MORNING', completeCurrent: true })
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      const called = [a.body.data.id, b.body.data.id];
      expect(new Set(called).size).toBe(2);
      expect(called.sort()).toEqual([P.P1.aptM, P.P3.aptM].sort());
      const inProgress = await prisma.appointment.count({
        where: { doctorId: longId, appointmentDate: new Date(`${D}T00:00:00Z`), session: 'MORNING', status: 'IN_PROGRESS' }
      });
      expect(inProgress).toBe(1);
      expect(await statusOf(P.P2.aptM!)).toBe('COMPLETED');
    });

    it('hết người chờ: hoàn tất người cuối và trả null', async () => {
      const r = await post('/api/doctor/queue/call-next', tok.long, { date: D, session: 'MORNING', completeCurrent: true });
      expect(r.status).toBe(200);
      expect(r.body.data).toBeNull();
      const q = await get(`/api/doctor/queue?date=${D}&session=MORNING`, tok.long);
      expect(q.body.data.morning.stats).toMatchObject({ completed: 3, waiting: 0, inProgress: 0 });
      await prisma.medicalRecord.deleteMany({
        where: { appointmentId: { in: [P.P1.aptM!, P.P2.aptM!, P.P3.aptM!] }, recordCode: { startsWith: 'HS-T3TEST-' } }
      });
    });

    it('validate body: thiếu session → 400', async () => {
      expect((await post('/api/doctor/queue/call-next', tok.long, { date: D })).status).toBe(400);
    });
  });

  // -------------------------------------------------------------------------
  describe('B5. Chuyển trạng thái lượt khám', () => {
    it('START (action) → IN_PROGRESS + thông báo', async () => {
      const r = await patch(`/api/doctor/appointments/${P.P4.aptA}/status`, tok.long, { action: 'START' });
      expect(r.status).toBe(200);
      expect(r.body.data.status).toBe('IN_PROGRESS');
      expect(await prisma.notification.count({ where: { userId: P.P4.userId, type: 'QUEUE_CALL' } })).toBe(1);
    });

    it('START người khác khi đang có người khám → 409', async () => {
      expect((await patch(`/api/doctor/appointments/${P.P5.aptA}/status`, tok.long, { action: 'START' })).status).toBe(409);
    });

    it('NO_SHOW chỉ dùng `status`; lặp lại hoặc START sau đó → 409', async () => {
      const r = await patch(`/api/doctor/appointments/${P.P6.aptA}/status`, tok.long, { status: 'NO_SHOW' });
      expect(r.status).toBe(200);
      expect(r.body.data.status).toBe('NO_SHOW');
      expect((await patch(`/api/doctor/appointments/${P.P6.aptA}/status`, tok.long, { status: 'NO_SHOW' })).status).toBe(409);
      expect((await patch(`/api/doctor/appointments/${P.P6.aptA}/status`, tok.long, { action: 'START' })).status).toBe(409);
    });

    it('COMPLETE lượt chưa khám → 409', async () => {
      expect((await patch(`/api/doctor/appointments/${P.P5.aptA}/status`, tok.long, { action: 'COMPLETE' })).status).toBe(409);
    });

    it('400 body rỗng/uuid sai, 404 không tồn tại, 403 lượt của BS khác', async () => {
      expect((await patch(`/api/doctor/appointments/${P.P5.aptA}/status`, tok.long, {})).status).toBe(400);
      expect((await patch('/api/doctor/appointments/abc/status', tok.long, { action: 'START' })).status).toBe(400);
      expect((await patch(`/api/doctor/appointments/${RANDOM_UUID}/status`, tok.long, { action: 'START' })).status).toBe(404);
      const other = await prisma.appointment.findFirstOrThrow({ where: { doctorId: { not: longId } } });
      expect((await patch(`/api/doctor/appointments/${other.id}/status`, tok.long, { action: 'START' })).status).toBe(403);
    });
  });

  // -------------------------------------------------------------------------
  describe('B5b. BN ra ngoài làm CLS không chặn hàng đợi (ngày D3)', () => {
    const aptD3: Record<string, string> = {};

    beforeAll(async () => {
      // Không dùng book() để khỏi ghi đè P.P1.aptM / P.P3.aptM của các test khác
      for (const k of ['P1', 'P3']) {
        const r = await post('/api/patient/appointments', P[k].token, {
          doctorId: longId,
          date: D3,
          session: 'MORNING',
          bookingFlow: 'BY_DOCTOR'
        });
        expect(r.status).toBe(201);
        aptD3[k] = r.body.data.id;
      }
    });

    afterAll(async () => {
      // Thông báo "phiếu CLS mới" gửi cho điều dưỡng không thuộc user test nào → dọn riêng
      await prisma.notification.deleteMany({
        where: { payload: { path: ['appointmentId'], equals: aptD3.P1 } }
      });
    });

    it('gửi phiếu CLS → BN ra ngoài: không còn "đang khám", gọi được số tiếp theo, không bị hoàn tất theo', async () => {
      const first = await post('/api/doctor/queue/call-next', tok.long, { date: D3, session: 'MORNING' });
      expect(first.status).toBe(200);
      expect(first.body.data.id).toBe(aptD3.P1);

      const cls = await post(`/api/doctor/appointments/${aptD3.P1}/dispatch-cls`, tok.long, {
        orderedServiceIds: [svc.s1.id],
        symptoms: 'Sốt, ho 3 ngày'
      });
      expect(cls.status).toBe(200);
      const stageP1 = async () =>
        (await prisma.appointment.findUniqueOrThrow({ where: { id: aptD3.P1 } })).clinicalStage;
      expect(await stageP1()).toBe('WAITING_CLS');

      const q = await get(`/api/doctor/queue?date=${D3}&session=MORNING`, tok.long);
      expect(q.body.data.morning.currentServing).toBeNull();

      // Không cần completeCurrent vì không ai đang ở trong phòng
      const next = await post('/api/doctor/queue/call-next', tok.long, { date: D3, session: 'MORNING' });
      expect(next.status).toBe(200);
      expect(next.body.data.id).toBe(aptD3.P3);

      // "Hoàn tất & gọi tiếp" chỉ đóng người trong phòng (P3), không đóng P1 đang làm CLS
      await markRecordPublished(aptD3.P3);
      const done = await post('/api/doctor/queue/call-next', tok.long, { date: D3, session: 'MORNING', completeCurrent: true });
      expect(done.status).toBe(200);
      expect(done.body.data).toBeNull();
      expect(await statusOf(aptD3.P3)).toBe('COMPLETED');
      expect(await statusOf(aptD3.P1)).toBe('IN_PROGRESS');
      expect(await stageP1()).toBe('WAITING_CLS');
    });

    it('COMPLETE lượt đang chờ kết quả CLS → 409; có kết quả nhưng hồ sơ còn nháp → 409; đã kết thúc ca khám → hoàn tất được', async () => {
      const blocked = await patch(`/api/doctor/appointments/${aptD3.P1}/status`, tok.long, { action: 'COMPLETE' });
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.details).toMatchObject({ clinicalStage: 'WAITING_CLS' });

      await prisma.appointment.update({ where: { id: aptD3.P1 }, data: { clinicalStage: 'CLS_READY' } });
      const draft = await patch(`/api/doctor/appointments/${aptD3.P1}/status`, tok.long, { action: 'COMPLETE' });
      expect(draft.status).toBe(409);
      expect(draft.body.error).toMatchObject({ code: 'RECORD_NOT_PUBLISHED', details: { recordStatus: 'DRAFT' } });

      await markRecordPublished(aptD3.P1);
      const ok = await patch(`/api/doctor/appointments/${aptD3.P1}/status`, tok.long, { action: 'COMPLETE' });
      expect(ok.status).toBe(200);
      expect(ok.body.data.status).toBe('COMPLETED');
    });
  });

  // -------------------------------------------------------------------------
  describe('B6. Kiểm tra dị ứng khi kê đơn (TC-05)', () => {
    it('Amoxicillin HIGH, Ibuprofen MODERATE, Vitamin C an toàn', async () => {
      const r = await post('/api/doctor/prescriptions/check-allergies', tok.long, {
        patientId: P.P4.patientId,
        medicineIds: [med.vitc.id, med.ibu.id, med.amox.id]
      });
      expect(r.status).toBe(200);
      expect(r.body.data.hasWarnings).toBe(true);
      expect(r.body.data.warnings.map((w: { medicineId: string; severity: string }) => [w.medicineId, w.severity])).toEqual([
        [med.amox.id, 'HIGH'],
        [med.ibu.id, 'MODERATE']
      ]);
    });

    it('BN không dị ứng → hasWarnings=false', async () => {
      const r = await post('/api/doctor/prescriptions/check-allergies', tok.long, { patientId: P.P5.patientId, medicineIds: [med.amox.id] });
      expect(r.body.data).toEqual({ warnings: [], hasWarnings: false });
    });

    it('400 danh sách rỗng / thuốc không tồn tại; 404 BN không tồn tại', async () => {
      expect((await post('/api/doctor/prescriptions/check-allergies', tok.long, { patientId: P.P4.patientId, medicineIds: [] })).status).toBe(400);
      const missing = await post('/api/doctor/prescriptions/check-allergies', tok.long, { patientId: P.P4.patientId, medicineIds: [RANDOM_UUID] });
      expect(missing.status).toBe(400);
      expect(missing.body.error.details.missingMedicineIds).toEqual([RANDOM_UUID]);
      expect((await post('/api/doctor/prescriptions/check-allergies', tok.long, { patientId: RANDOM_UUID, medicineIds: [med.amox.id] })).status).toBe(404);
    });
  });

  // -------------------------------------------------------------------------
  describe('B7. Lưu bệnh án (triệu chứng, ICD-10, kết quả chuyên khoa & CLS JSONB) + đơn thuốc', () => {
    const base = () => ({
      appointmentId: P.P4.aptA,
      symptoms: 'Sốt 38.6°C, đau họng',
      diagnosis: 'Viêm họng cấp',
      icdCode: 'j02.9',
      clinicalNotes: 'Amidan sưng',
      treatmentPlan: 'Nghỉ ngơi 5 ngày',
      specialtyResults: {
        examFindings: 'Họng đỏ',
        imagingNotes: '',
        labOrders: [{ serviceId: svc.s1.id, testName: 'XN 1', status: 'COMPLETED', result: '6.2', normalRange: '4-10', unit: 'G/L' }]
      },
      orderedServiceIds: [svc.s1.id, svc.s2.id]
    });

    it('409 với lượt NO_SHOW; 403 lượt của BS khác; 404 lượt không tồn tại', async () => {
      expect((await post('/api/doctor/records', tok.long, { ...base(), appointmentId: P.P6.aptA })).status).toBe(409);
      const other = await prisma.appointment.findFirstOrThrow({ where: { doctorId: { not: longId }, medicalRecord: null } });
      expect((await post('/api/doctor/records', tok.long, { ...base(), appointmentId: other.id })).status).toBe(403);
      expect((await post('/api/doctor/records', tok.long, { ...base(), appointmentId: RANDOM_UUID })).status).toBe(404);
    });

    it('400: ICD sai, thiếu chẩn đoán, trùng thuốc, dịch vụ CLS không tồn tại', async () => {
      expect((await post('/api/doctor/records', tok.long, { ...base(), icdCode: 'XYZ' })).status).toBe(400);
      expect((await post('/api/doctor/records', tok.long, { ...base(), diagnosis: '' })).status).toBe(400);
      const dup = { items: [{ medicineId: med.vitc.id, quantity: 1, dosage: '1v' }, { medicineId: med.vitc.id, quantity: 2, dosage: '1v' }] };
      expect((await post('/api/doctor/records', tok.long, { ...base(), prescription: dup })).status).toBe(400);
      const badSvc = await post('/api/doctor/records', tok.long, { ...base(), orderedServiceIds: [RANDOM_UUID] });
      expect(badSvc.status).toBe(400);
      expect(badSvc.body.error.details.missingServiceIds).toEqual([RANDOM_UUID]);
    });

    it('409 INSUFFICIENT_STOCK và rollback, không tạo bệnh án dở dang', async () => {
      await prisma.medicine.update({ where: { id: med.lora.id }, data: { stockQuantity: 5 } });
      const r = await post('/api/doctor/records', tok.long, {
        ...base(),
        prescription: { items: [{ medicineId: med.lora.id, quantity: 10, dosage: '1v' }] }
      });
      await prisma.medicine.update({ where: { id: med.lora.id }, data: { stockQuantity: med.lora.stockQuantity } });
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('INSUFFICIENT_STOCK');
      expect(await prisma.medicalRecord.count({ where: { appointmentId: P.P4.aptA } })).toBe(0);
    });

    it('201 lưu nháp: ICD viết hoa, gộp CLS không trùng, đơn thuốc tính giá & lưu cảnh báo', async () => {
      const r = await post('/api/doctor/records', tok.long, {
        ...base(),
        prescription: {
          notes: 'Uống sau ăn',
          items: [
            { medicineId: med.amox.id, quantity: 10, dosage: '1v x 2', durationDays: 5 },
            { medicineId: med.vitc.id, quantity: 4, dosage: '1v', frequency: 'Sáng', instructions: 'Pha nước' }
          ]
        }
      });
      expect(r.status).toBe(201);
      const { medicalRecord: rec, prescription: rx, invoices, allergyWarnings } = r.body.data;
      ids.record = rec.id;
      ids.rx = rx.id;
      expect(rec).toMatchObject({ status: 'DRAFT', icdCode: 'J02.9', symptoms: 'Sốt 38.6°C, đau họng', publishedAt: null });
      expect(rec.vitals.temperature).toBe(38.6);
      expect(rec.specialtyResults.labOrders.map((o: { serviceId: string; status: string }) => [o.serviceId, o.status])).toEqual([
        [svc.s1.id, 'COMPLETED'],
        [svc.s2.id, 'ORDERED']
      ]);
      expect(rec.specialtyResults.imagingNotes).toBeUndefined();
      expect(rx.totalAmount).toBe(med.amox.unitPrice * 10 + med.vitc.unitPrice * 4);
      expect(rx.items[1]).toMatchObject({ frequency: 'Sáng', instructions: 'Pha nước', durationDays: null });
      expect(rx.status).toBe('PENDING_PAYMENT');
      expect(allergyWarnings).toHaveLength(1);
      expect(allergyWarnings[0]).toMatchObject({ medicineId: med.amox.id, severity: 'HIGH' });
      expect(rx.allergyWarnings).toEqual(allergyWarnings);
      expect(invoices).toEqual([]);
      expect(await prisma.invoice.count({ where: { appointmentId: P.P4.aptA } })).toBe(0);
    });

    it('409 tạo bệnh án lần 2 cho cùng lượt khám', async () => {
      const r = await post('/api/doctor/records', tok.long, base());
      expect(r.status).toBe(409);
      expect(r.body.error.details.medicalRecordId).toBe(ids.record);
    });

    it('GET bệnh án: BS chủ quản 200; BS khác xem nháp 403; 404 không tồn tại', async () => {
      expect((await get(`/api/doctor/records/${ids.record}`, tok.long)).body.data.id).toBe(ids.record);
      expect((await get(`/api/doctor/records/${ids.record}`, tok.nguyen)).status).toBe(403);
      expect((await get(`/api/doctor/records/${RANDOM_UUID}`, tok.long)).status).toBe(404);
    });

    it('PUT cập nhật một phần, giữ nguyên các trường & đơn thuốc không gửi', async () => {
      const r = await put(`/api/doctor/records/${ids.record}`, tok.long, { diagnosis: 'Viêm amidan cấp', icdCode: 'J03.9' });
      expect(r.status).toBe(200);
      expect(r.body.data.medicalRecord).toMatchObject({ diagnosis: 'Viêm amidan cấp', icdCode: 'J03.9', symptoms: 'Sốt 38.6°C, đau họng' });
      expect(r.body.data.prescription.id).toBe(ids.rx);
      expect(r.body.data.allergyWarnings).toHaveLength(1);
    });

    it('PUT thay đơn thuốc (bỏ Amoxicillin) → hết cảnh báo; chuỗi rỗng → null', async () => {
      const r = await put(`/api/doctor/records/${ids.record}`, tok.long, {
        clinicalNotes: '',
        prescription: { items: [{ medicineId: med.vitc.id, quantity: 10, dosage: '1v/ngày' }] }
      });
      expect(r.body.data.allergyWarnings).toEqual([]);
      expect(r.body.data.prescription.id).toBe(ids.rx); // upsert giữ mã đơn
      expect(r.body.data.prescription.totalAmount).toBe(med.vitc.unitPrice * 10);
      expect(r.body.data.medicalRecord.clinicalNotes).toBeNull();
    });

    it('PUT prescription=null xóa đơn, rồi kê lại', async () => {
      const del = await put(`/api/doctor/records/${ids.record}`, tok.long, { prescription: null });
      expect(del.body.data.prescription).toBeNull();
      const again = await put(`/api/doctor/records/${ids.record}`, tok.long, {
        prescription: { items: [{ medicineId: med.vitc.id, quantity: 10, dosage: '1v/ngày' }] }
      });
      ids.rx = again.body.data.prescription.id;
      expect(again.body.data.prescription.items).toHaveLength(1);
    });

    it('PUT: 400 appointmentId không khớp; 403 BS khác sửa', async () => {
      expect((await put(`/api/doctor/records/${ids.record}`, tok.long, { appointmentId: P.P5.aptA })).status).toBe(400);
      expect((await put(`/api/doctor/records/${ids.record}`, tok.nguyen, { diagnosis: 'x' })).status).toBe(403);
    });

    it('BN chưa thấy bệnh án nháp & đơn thuốc nháp', async () => {
      expect((await get('/api/patient/records', P.P4.token)).body.data).toEqual([]);
      expect((await get(`/api/patient/records/${ids.record}`, P.P4.token)).status).toBe(404);
      expect((await get('/api/patient/prescriptions', P.P4.token)).body.data).toEqual([]);
      expect((await get(`/api/patient/prescriptions/${ids.rx}`, P.P4.token)).status).toBe(404);
    });
  });

  // -------------------------------------------------------------------------
  describe('B8. Công bố kết quả nguyên tử (TC-06)', () => {
    it('403 BS khác công bố; 404 không tồn tại', async () => {
      expect((await post(`/api/doctor/records/${ids.record}/publish`, tok.nguyen)).status).toBe(403);
      expect((await post(`/api/doctor/records/${RANDOM_UUID}/publish`, tok.long)).status).toBe(404);
    });

    it('2 lần công bố đồng thời: đúng 1 thành công, chỉ 2 hóa đơn được tạo', async () => {
      const results = await Promise.all([
        post(`/api/doctor/records/${ids.record}/publish`, tok.long),
        post(`/api/doctor/records/${ids.record}/publish`, tok.long)
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const ok = results.find((r) => r.status === 200)!;
      const fail = results.find((r) => r.status === 409)!;
      expect(fail.body.error.code).toBe('ALREADY_PUBLISHED');

      const { medicalRecord, invoices, prescription } = ok.body.data;
      expect(medicalRecord.status).toBe('PUBLISHED');
      expect(medicalRecord.publishedAt).toBeTruthy();
      expect(invoices.map((i: { invoiceType: string }) => i.invoiceType)).toEqual(['HOSPITAL_FEE', 'PRESCRIPTION']);
      const [fee, rxInv] = invoices;
      ids.feeInvoice = fee.id;
      ids.rxInvoice = rxInv.id;
      expect(fee.items).toHaveLength(3);
      expect(fee.totalAmount).toBe(longFee + svc.s1.unitPrice + svc.s2.unitPrice);
      expect(fee).toMatchObject({ status: 'UNPAID', appointmentId: P.P4.aptA, prescriptionId: null, insuranceDiscount: 0 });
      expect(rxInv).toMatchObject({ status: 'UNPAID', prescriptionId: ids.rx, totalAmount: med.vitc.unitPrice * 10 });
      expect(prescription.invoiceId).toBe(rxInv.id);
      expect(await prisma.invoice.count({ where: { appointmentId: P.P4.aptA } })).toBe(2);
    });

    it('lượt khám COMPLETED, đúng 1 thông báo EXAM_RESULT kèm tổng tiền', async () => {
      expect(await statusOf(P.P4.aptA!)).toBe('COMPLETED');
      const notes = await prisma.notification.findMany({ where: { userId: P.P4.userId, type: 'EXAM_RESULT' } });
      expect(notes).toHaveLength(1);
      expect(notes[0].payload).toMatchObject({
        medicalRecordId: ids.record,
        totalAmount: longFee + svc.s1.unitPrice + svc.s2.unitPrice + med.vitc.unitPrice * 10
      });
    });

    it('sau công bố: khóa sửa (409), công bố lại (409)', async () => {
      expect((await put(`/api/doctor/records/${ids.record}`, tok.long, { diagnosis: 'Sửa' })).status).toBe(409);
      expect((await post(`/api/doctor/records/${ids.record}/publish`, tok.long)).status).toBe(409);
      expect((await get(`/api/doctor/records/${ids.record}`, tok.nguyen)).status).toBe(200); // đã công bố: BS khác xem được
    });

    it('publish=true khi tạo, không kê đơn → chỉ 1 hóa đơn viện phí', async () => {
      const r = await post('/api/doctor/records', tok.long, { appointmentId: P.P1.aptM, diagnosis: 'Cảm cúm', publish: true });
      expect(r.status).toBe(201);
      expect(r.body.data.medicalRecord.status).toBe('PUBLISHED');
      expect(r.body.data.prescription).toBeNull();
      expect(r.body.data.invoices).toHaveLength(1);
      expect(r.body.data.invoices[0]).toMatchObject({ invoiceType: 'HOSPITAL_FEE', totalAmount: longFee });
    });

    it('PUT với publish=true trên bệnh án nháp → công bố luôn', async () => {
      const draft = await post('/api/doctor/records', tok.long, { appointmentId: P.P2.aptM, diagnosis: 'Viêm mũi' });
      expect(draft.status).toBe(201);
      const r = await put(`/api/doctor/records/${draft.body.data.medicalRecord.id}`, tok.long, { treatmentPlan: 'Xịt mũi', publish: true });
      expect(r.status).toBe(200);
      expect(r.body.data.medicalRecord).toMatchObject({ status: 'PUBLISHED', treatmentPlan: 'Xịt mũi' });
      expect(r.body.data.invoices).toHaveLength(1);
    });
  });

  // -------------------------------------------------------------------------
  describe('B9. Kết quả khám & đơn thuốc phía Bệnh nhân', () => {
    it('BN xem danh sách & chi tiết: sinh hiệu, CLS, đơn thuốc, hóa đơn liên kết', async () => {
      const list = await get('/api/patient/records', P.P4.token);
      expect(list.status).toBe(200);
      expect(list.body.data.map((r: { id: string }) => r.id)).toEqual([ids.record]);
      const d = await get(`/api/patient/records/${ids.record}`, P.P4.token);
      expect(d.body.data).toMatchObject({ status: 'PUBLISHED', diagnosis: 'Viêm amidan cấp', icdCode: 'J03.9' });
      expect(d.body.data.vitals.temperature).toBe(38.6);
      expect(d.body.data.specialtyResults.labOrders).toHaveLength(2);
      expect(d.body.data.prescription).toMatchObject({ id: ids.rx, invoiceId: ids.rxInvoice, invoiceStatus: 'UNPAID' });
    });

    it('danh sách & chi tiết đơn thuốc', async () => {
      const list = await get('/api/patient/prescriptions', P.P4.token);
      expect(list.body.data.map((p: { id: string }) => p.id)).toEqual([ids.rx]);
      const d = await get(`/api/patient/prescriptions/${ids.rx}`, P.P4.token);
      expect(d.body.data).toMatchObject({ diagnosis: 'Viêm amidan cấp', status: 'PENDING_PAYMENT' });
    });

    it('BN khác không xem được (404); BN không có kết quả → []', async () => {
      expect((await get(`/api/patient/records/${ids.record}`, P.P1.token)).status).toBe(404);
      expect((await get(`/api/patient/prescriptions/${ids.rx}`, P.P1.token)).status).toBe(404);
      expect((await get('/api/patient/records', P.P7.token)).body.data).toEqual([]);
    });

    it('BN thấy 2 hóa đơn tách biệt trong cổng thanh toán (TV4)', async () => {
      const inv = await get('/api/patient/invoices', P.P4.token);
      expect(inv.status).toBe(200);
      expect(inv.body.data.map((i: { invoiceType: string }) => i.invoiceType).sort()).toEqual(['HOSPITAL_FEE', 'PRESCRIPTION']);
    });
  });

  // -------------------------------------------------------------------------
  describe('B10. Nối luồng Thu ngân & Phát thuốc (TV4)', () => {
    it('chưa thanh toán → không phát thuốc được', async () => {
      const r = await post(`/api/nurse/prescriptions/${ids.rx}/dispense`, tok.nurse);
      expect(r.status).toBeGreaterThanOrEqual(400);
    });

    it('QR → thu ngân xác nhận → đơn PAID → phát thuốc trừ kho', async () => {
      const pay = await post('/api/patient/payments', P.P4.token, { invoiceId: ids.rxInvoice, method: 'QR_TRANSFER' });
      expect(pay.status).toBe(201);
      const confirm = await post(`/api/cashier/payments/${pay.body.data.payment.id}/confirm`, tok.cashier);
      expect(confirm.status).toBe(200);
      expect((await prisma.prescription.findUniqueOrThrow({ where: { id: ids.rx } })).status).toBe('PAID');
      const disp = await post(`/api/nurse/prescriptions/${ids.rx}/dispense`, tok.nurse);
      expect(disp.status).toBe(200);
      expect((await prisma.medicine.findUniqueOrThrow({ where: { id: med.vitc.id } })).stockQuantity).toBe(med.vitc.stockQuantity - 10);
      const d = await get(`/api/patient/records/${ids.record}`, P.P4.token);
      expect(d.body.data.prescription.status).toBe('DISPENSED');
    });

    it('đơn đã thu tiền → bác sĩ không sửa được (bệnh án đã khóa)', async () => {
      expect((await put(`/api/doctor/records/${ids.record}`, tok.long, { prescription: null })).status).toBe(409);
    });
  });

  // -------------------------------------------------------------------------
  describe('B11. Tiền sử bệnh nhân', () => {
    it('hồ sơ, dị ứng, bệnh nền, lịch sử khám kèm sinh hiệu & bệnh án', async () => {
      const r = await get(`/api/doctor/patients/${P.P4.patientId}`, tok.long);
      expect(r.status).toBe(200);
      expect(r.body.data.patient.allergies[0]).toMatchObject({ name: 'Penicillin', severity: 'SEVERE' });
      expect(r.body.data.patient.chronicConditions[0].name).toBe('Loét dạ dày');
      const apt = r.body.data.appointments.find((a: { id: string }) => a.id === P.P4.aptA);
      expect(apt).toMatchObject({ hasMedicalRecord: true, medicalRecordId: ids.record });
      expect(apt.nursingProcedure.vitals.temperature).toBe(38.6);
      expect(r.body.data.records).toEqual(r.body.data.medicalRecords);
      expect(r.body.data.records[0].id).toBe(ids.record);
    });

    it('403 BN chưa từng khám với BS; 404 BN không tồn tại', async () => {
      expect((await get(`/api/doctor/patients/${P.P7.patientId}`, tok.long)).status).toBe(403);
      expect((await get(`/api/doctor/patients/${RANDOM_UUID}`, tok.long)).status).toBe(404);
    });
  });

  // -------------------------------------------------------------------------
  describe('B12. Tái khám / Chuyển khoa cấp STT', () => {
    it('tái khám cùng buổi đã có lịch → 409 DUPLICATE_BOOKING', async () => {
      const r = await post('/api/doctor/follow-up', tok.long, { patientId: P.P4.patientId, date: D, session: 'AFTERNOON' });
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('DUPLICATE_BOOKING');
    });

    it('ngày chưa có lịch trực → 404; ngày quá khứ → 400', async () => {
      expect((await post('/api/doctor/follow-up', tok.long, { patientId: P.P4.patientId, date: D2, session: 'MORNING' })).status).toBe(404);
      expect((await post('/api/doctor/follow-up', tok.long, { patientId: P.P4.patientId, date: '2020-01-01', session: 'MORNING' })).status).toBe(400);
    });

    it('tái khám thành công: FOLLOW_UP, STT 1, lý do mặc định, thông báo cho BN', async () => {
      const s = await post('/api/doctor/schedules', tok.long, { date: D2, session: 'MORNING', avgMinutesPerPatient: 10 });
      scheduleIds.push(s.body.data.id);
      const r = await post('/api/doctor/follow-up', tok.long, { patientId: P.P4.patientId, date: D2, session: 'MORNING' });
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({ bookingType: 'FOLLOW_UP', queueNumber: 1, appointmentDate: D2, estimatedTime: '07:30', doctorId: longId });
      expect(r.body.data.chiefComplaint).toContain('Tái khám theo chỉ định');
      expect(await prisma.notification.count({ where: { userId: P.P4.userId, type: 'APPOINTMENT' } })).toBeGreaterThanOrEqual(2);
      const r2 = await post('/api/doctor/follow-up', tok.long, { patientId: P.P5.patientId, date: D2, session: 'MORNING', chiefComplaint: 'Xem lại XN' });
      expect(r2.body.data).toMatchObject({ queueNumber: 2, estimatedTime: '07:40', chiefComplaint: 'Xem lại XN' });
    });

    it('chuyển khoa sang BS Nguyên: lý do "Chuyển khoa", nằm trong hàng đợi BS Nguyên', async () => {
      const r = await post('/api/doctor/follow-up', tok.long, { patientId: P.P4.patientId, date: D, session: 'MORNING', doctorId: nguyenId });
      expect(r.status).toBe(201);
      expect(r.body.data.doctorId).toBe(nguyenId);
      expect(r.body.data.chiefComplaint).toContain('Chuyển khoa');
      ids.referral = r.body.data.id;
      const q = await get(`/api/doctor/queue?date=${D}&session=MORNING`, tok.nguyen);
      expect(q.body.data.morning.appointments.map((a: { id: string }) => a.id)).toEqual([ids.referral]);
    });

    it('chuyển khoa vượt định mức tối đa Giám đốc đặt cho BS đích → 409 SESSION_FULL', async () => {
      const original = await prisma.doctor.findUniqueOrThrow({
        where: { id: nguyenId },
        select: { minPatientsPerShift: true, maxPatientsPerShift: true }
      });
      // BS Nguyên đã có 1 lượt buổi sáng D (ca chuyển khoa ở trên) → định mức tối đa 1 là đã đủ
      await prisma.doctor.update({
        where: { id: nguyenId },
        data: { minPatientsPerShift: null, maxPatientsPerShift: 1 }
      });
      try {
        const r = await post('/api/doctor/follow-up', tok.long, {
          patientId: P.P5.patientId,
          date: D,
          session: 'MORNING',
          doctorId: nguyenId
        });
        expect(r.status).toBe(409);
        expect(r.body.error.code).toBe('SESSION_FULL');
        expect(r.body.error.message).toContain('tối đa 1 bệnh nhân');
        expect(r.body.error.details).toMatchObject({ maxPatientsPerShift: 1, bookedCount: 1 });
      } finally {
        await prisma.doctor.update({ where: { id: nguyenId }, data: original });
      }
    });

    it('bệnh án nháp của BS Nguyên bị ẩn khỏi tiền sử BS Long xem', async () => {
      const draft = await post('/api/doctor/records', tok.nguyen, { appointmentId: ids.referral, diagnosis: 'Theo dõi tim mạch' });
      expect(draft.status).toBe(201);
      const byLong = await get(`/api/doctor/patients/${P.P4.patientId}`, tok.long);
      expect(byLong.body.data.records.map((r: { id: string }) => r.id)).not.toContain(draft.body.data.medicalRecord.id);
      const byNguyen = await get(`/api/doctor/patients/${P.P4.patientId}`, tok.nguyen);
      expect(byNguyen.body.data.records.map((r: { id: string }) => r.id)).toContain(draft.body.data.medicalRecord.id);
    });

    it('buổi đang tạm nghỉ → 409 SESSION_UNAVAILABLE; BN không liên quan → 403; bác sĩ không tồn tại → 404', async () => {
      const s = await post('/api/doctor/schedules', tok.long, { date: D2, session: 'AFTERNOON', isAvailable: false });
      scheduleIds.push(s.body.data.id);
      const off = await post('/api/doctor/follow-up', tok.long, { patientId: P.P4.patientId, date: D2, session: 'AFTERNOON' });
      expect(off.status).toBe(409);
      expect(off.body.error.code).toBe('SESSION_UNAVAILABLE');
      expect((await post('/api/doctor/follow-up', tok.long, { patientId: P.P7.patientId, date: D2, session: 'MORNING' })).status).toBe(403);
      expect((await post('/api/doctor/follow-up', tok.long, { patientId: P.P4.patientId, date: D2, session: 'MORNING', doctorId: RANDOM_UUID })).status).toBe(404);
    });

    it('bật lại buổi bằng PATCH → đặt được; bookedCount cập nhật', async () => {
      const sid = scheduleIds[scheduleIds.length - 1];
      expect((await patch(`/api/doctor/schedules/${sid}`, tok.long, { isAvailable: true })).body.data.isAvailable).toBe(true);
      // P4 đã có lịch sáng D2 (chưa khám) với BS Long → không được đặt thêm buổi chiều cùng ngày
      const dupSameDay = await post('/api/doctor/follow-up', tok.long, { patientId: P.P4.patientId, date: D2, session: 'AFTERNOON' });
      expect(dupSameDay.status).toBe(409);
      expect(dupSameDay.body.error.code).toBe('DUPLICATE_BOOKING');
      expect((await post('/api/doctor/follow-up', tok.long, { patientId: P.P2.patientId, date: D2, session: 'AFTERNOON' })).status).toBe(201);
      const list = await get(`/api/doctor/schedules?from=${D2}&to=${D2}`, tok.long);
      expect(list.body.data.map((s: { session: string; bookedCount: number }) => [s.session, s.bookedCount])).toEqual([
        ['MORNING', 2],
        ['AFTERNOON', 1]
      ]);
    });
  });
});
