import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app';
import { prisma } from '../src/config/prisma';
import { signAuthToken } from '../src/middleware/auth';
import { uniquePhone } from './helpers/unique-phone';

const PHONE_0909401401 = uniquePhone();
const PHONE_0909402402 = uniquePhone();
const PHONE_0909403403 = uniquePhone();

/**
 * BỘ KIỂM THỬ TOÀN DIỆN TV4 (TV4-01 → TV4-07):
 * - TV4-01: Khung DTO, Zod validation, truy vấn invoices, payments, prescriptions, beds (200 giường).
 * - TV4-02: Tiếp đón trong ngày, tìm kiếm bệnh nhân, Check-in (Mã hẹn / ID / STT) & Đăng ký Walk-in
 *           (khóa dòng chống trùng STT đồng thời, cờ ưu tiên isPriority, chặn đặt trùng buổi 409).
 * - TV4-03: Đo sinh hiệu Triage & tự tính BMI = weight / (height_m)^2, lưu checklist BHYT JSONB & thủ thuật.
 * - TV4-04: Thanh toán QR / Tiền mặt phía Bệnh nhân (patient.routes.ts) & Thu ngân Điều dưỡng
 *           (từ chối QR -> hoàn trạng thái UNPAID; xác nhận nguyên tử -> mở khóa đơn thuốc PAID + Notification + AuditLog).
 * - TV4-05: Cấp phát thuốc Quầy dược (chặn chưa PAID / thiếu tồn kho, trừ tồn kho nguyên tử)
 *           & Điều phối giường bệnh nội trú (xếp, chuyển, xuất viện, bảo trì, lưu lịch sử assignment_history JSONB).
 * - TV4-06: Kiểm chứng API phục vụ 4 trang giao diện (NurseReceptionPage, NurseCashierPage, NurseBedsPage, BillingPage).
 * - TV4-07: Phối hợp liên hoàn TV2 -> TV4 -> TV3 -> TV4 -> TV5 (Đặt lịch -> Check-in & Sinh hiệu -> Bác sĩ khám
 *           & Công bố 2 hóa đơn -> Thanh toán QR -> Thu ngân xác nhận -> Phát thuốc trừ kho -> Giường bệnh -> Dashboard Admin).
 */
describe('BỘ KIỂM THỬ TOÀN DIỆN TV4 (TV4-01 → TV4-07)', () => {
  const TEST_DATE = '2098-11-20';
  const STAMP = Date.now();

  let nurseUserId = '';
  let nurseToken = '';
  let cashierToken = '';
  let doctorUserId = '';
  let doctorId = '';
  let doctorToken = '';
  let adminToken = '';

  let patientAUserId = '';
  let patientAId = '';
  let patientACode = '';
  let patientAToken = '';

  let patientBUserId = '';
  let patientBId = '';

  let walkInNewUserId = '';
  let walkInNewPatientId = '';

  let vitCId = '';
  let vitCInitialStock = 0;

  let bookedAptId = '';
  let bookedAptCode = '';
  let bookedAptQueueNumber = 0;

  let walkInAptAId = '';
  let walkInAptBId = '';

  let hospitalInvoiceId = '';
  let hospitalInvoiceCode = '';
  let rxInvoiceId = '';
  let rxInvoiceCode = '';
  let prescriptionId = '';

  let bedAId = '';
  let bedBId = '';

  const createdAppointmentIds: string[] = [];
  const createdScheduleIds: string[] = [];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const nurse = await prisma.nurse.findFirstOrThrow({
      include: { user: true }
    });
    nurseUserId = nurse.userId;
    nurseToken = signAuthToken({
      userId: nurse.userId,
      email: nurse.user.email,
      role: 'NURSE'
    });

    const cashierLogin = await request(app).post('/api/auth/login').send({
      email: 'thungan.lan@antam.vn',
      password: '123456'
    });
    expect(cashierLogin.status).toBe(200);
    cashierToken = cashierLogin.body.data.token;

    const doctor = await prisma.doctor.findFirstOrThrow({
      include: { user: true, department: true }
    });
    doctorUserId = doctor.userId;
    doctorId = doctor.id;
    doctorToken = signAuthToken({
      userId: doctor.userId,
      email: doctor.user.email,
      role: 'DOCTOR'
    });

    const adminUser = await prisma.user.findFirstOrThrow({
      where: { role: 'DIRECTOR' }
    });
    adminToken = signAuthToken({
      userId: adminUser.id,
      email: adminUser.email,
      role: 'DIRECTOR'
    });

    const vitC = await prisma.medicine.findFirstOrThrow({
      where: { name: { contains: 'Vitamin C', mode: 'insensitive' } }
    });
    vitCId = vitC.id;
    vitCInitialStock = vitC.stockQuantity;

    // Đảm bảo lịch trực bác sĩ cho ngày TEST_DATE cả 2 buổi MORNING và AFTERNOON
    for (const session of ['MORNING', 'AFTERNOON'] as const) {
      const sched = await prisma.doctorSchedule.upsert({
        where: {
          doctorId_scheduleDate_session: {
            doctorId,
            scheduleDate: new Date(`${TEST_DATE}T00:00:00.000Z`),
            session
          }
        },
        update: { isAvailable: true, maxPatients: 30 },
        create: {
          doctorId,
          scheduleDate: new Date(`${TEST_DATE}T00:00:00.000Z`),
          session,
          startTime: session === 'MORNING' ? '07:30' : '13:30',
          endTime: session === 'MORNING' ? '11:30' : '17:00',
          isAvailable: true,
          maxPatients: 30,
          avgMinutesPerPatient: 15
        }
      });
      createdScheduleIds.push(sched.id);
    }

    // Đăng ký 2 bệnh nhân test độc lập
    const regA = await request(app)
      .post('/api/auth/register')
      .send({
        email: `tv4.patient.a.${STAMP}@antam.vn`,
        password: 'Password123!',
        fullName: `BN TV4 Test A ${String(STAMP).slice(-4)}`,
        phone: PHONE_0909401401
      });
    expect(regA.status).toBe(201);
    patientAToken = regA.body.data.token;
    patientAUserId = regA.body.data.user.id;
    patientAId = regA.body.data.user.patientProfile.id;
    patientACode = regA.body.data.user.patientProfile.patientCode;

    const regB = await request(app)
      .post('/api/auth/register')
      .send({
        email: `tv4.patient.b.${STAMP}@antam.vn`,
        password: 'Password123!',
        fullName: `BN TV4 Test B ${String(STAMP).slice(-4)}`,
        phone: PHONE_0909402402
      });
    expect(regB.status).toBe(201);
    patientBUserId = regB.body.data.user.id;
    patientBId = regB.body.data.user.patientProfile.id;

    // Lấy 2 giường đang AVAILABLE để test điều phối giường
    const availBeds = await prisma.bed.findMany({
      where: { status: 'AVAILABLE', currentPatientId: null },
      take: 2,
      orderBy: { bedNumber: 'asc' }
    });
    expect(availBeds.length).toBe(2);
    bedAId = availBeds[0].id;
    bedBId = availBeds[1].id;
  });

  afterAll(async () => {
    try {
      if (vitCId) {
        await prisma.medicine.update({
          where: { id: vitCId },
          data: { stockQuantity: vitCInitialStock }
        });
      }

      const patientIdsToClean = [patientAId, patientBId, walkInNewPatientId].filter(Boolean);
      const userIdsToClean = [patientAUserId, patientBUserId, walkInNewUserId].filter(Boolean);

      if (bedAId || bedBId) {
        await prisma.bed.updateMany({
          where: { id: { in: [bedAId, bedBId].filter(Boolean) } },
          data: {
            status: 'AVAILABLE',
            currentPatientId: null,
            admittedAt: null,
            notes: null,
            assignmentHistory: []
          }
        });
      }

      if (patientIdsToClean.length > 0) {
        await prisma.payment.deleteMany({ where: { patientId: { in: patientIdsToClean } } });
        await prisma.invoice.deleteMany({ where: { patientId: { in: patientIdsToClean } } });
        await prisma.prescription.deleteMany({ where: { patientId: { in: patientIdsToClean } } });
        await prisma.medicalRecord.deleteMany({ where: { patientId: { in: patientIdsToClean } } });
        await prisma.appointment.deleteMany({
          where: {
            OR: [
              { patientId: { in: patientIdsToClean } },
              { id: { in: createdAppointmentIds } }
            ]
          }
        });
      }

      if (createdScheduleIds.length > 0) {
        await prisma.doctorSchedule.deleteMany({
          where: { id: { in: createdScheduleIds } }
        });
      }

      if (userIdsToClean.length > 0) {
        await prisma.notification.deleteMany({ where: { userId: { in: userIdsToClean } } });
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIdsToClean } } });
      }

      if (patientIdsToClean.length > 0) {
        await prisma.patient.deleteMany({ where: { id: { in: patientIdsToClean } } });
      }

      if (userIdsToClean.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIdsToClean } } });
      }
    } catch (err) {
      console.error('TV4 cleanup warning:', err);
    }
  });

  // =========================================================================
  // TV4-01: KHUNG SERVICE ĐIỀU DƯỠNG & TRUY VẤN BẢNG INVOICES / PRESCRIPTIONS / BEDS
  // =========================================================================
  describe('TV4-01: Khung Service Điều dưỡng & Truy vấn Hóa đơn, Đơn thuốc, Sơ đồ 200 Giường', () => {
    it('1. Chặn truy cập Cổng Điều dưỡng khi thiếu JWT (401) hoặc sai vai trò (403)', async () => {
      const noToken = await request(app).get('/api/nurse/beds');
      expect(noToken.status).toBe(401);

      const wrongRole = await request(app)
        .get('/api/nurse/beds')
        .set(auth(patientAToken));
      expect(wrongRole.status).toBe(403);
    });

    it('2. Truy vấn danh sách Hóa đơn thu ngân, Đơn thuốc quầy dược và Sơ đồ 200 giường theo khoa', async () => {
      const [payRes, rxRes, bedsRes] = await Promise.all([
        request(app).get('/api/cashier/payments?status=PENDING').set(auth(cashierToken)),
        request(app).get('/api/nurse/prescriptions').set(auth(nurseToken)),
        request(app).get('/api/nurse/beds').set(auth(nurseToken))
      ]);

      expect(payRes.status).toBe(200);
      expect(Array.isArray(payRes.body.data)).toBe(true);

      expect(rxRes.status).toBe(200);
      expect(Array.isArray(rxRes.body.data)).toBe(true);

      expect(bedsRes.status).toBe(200);
      expect(bedsRes.body.data.summary.total).toBeGreaterThanOrEqual(200);
      expect(bedsRes.body.data.byDepartment.length).toBeGreaterThanOrEqual(4);
      expect(Array.isArray(bedsRes.body.data.beds)).toBe(true);
    });
  });

  // =========================================================================
  // TV4-02: TIẾP ĐÓN, TÌM KIẾM BỆNH NHÂN, CHECK-IN & WALK-IN CẤP STT
  // =========================================================================
  describe('TV4-02: Tiếp đón trong ngày, Check-in & Đăng ký vãng lai Walk-in', () => {
    it('1. Tìm kiếm nhanh bệnh nhân tại quầy theo tên, mã BN hoặc số điện thoại', async () => {
      const res = await request(app)
        .get(`/api/nurse/patients?search=${encodeURIComponent(patientACode)}`)
        .set(auth(nurseToken));

      expect(res.status).toBe(200);
      expect(res.body.data.some((p: { id: string }) => p.id === patientAId)).toBe(true);
    });

    it('2. Bệnh nhân đặt lịch trước (TV2) -> Điều dưỡng tra cứu & Check-in bằng Mã lịch hẹn', async () => {
      const bookRes = await request(app)
        .post('/api/patient/appointments')
        .set(auth(patientAToken))
        .send({
          doctorId,
          date: TEST_DATE,
          session: 'MORNING',
          bookingFlow: 'BY_DOCTOR',
          chiefComplaint: 'Đau đầu, chóng mặt nhẹ'
        });
      expect(bookRes.status).toBe(201);
      bookedAptId = bookRes.body.data.id;
      bookedAptCode = bookRes.body.data.appointmentCode;
      bookedAptQueueNumber = bookRes.body.data.queueNumber;
      createdAppointmentIds.push(bookedAptId);

      // Check-in bằng mã hẹn
      const checkInRes = await request(app)
        .post('/api/nurse/appointments/check-in')
        .set(auth(nurseToken))
        .send({ appointmentCode: bookedAptCode });

      expect(checkInRes.status).toBe(200);
      expect(checkInRes.body.data.id).toBe(bookedAptId);
      expect(checkInRes.body.data.status).toBe('CHECKED_IN');
      expect(checkInRes.body.data.checkedInAt).toBeTruthy();
    });

    it('3. Tiếp nhận Walk-in đồng thời (Concurrency) cho 2 bệnh nhân -> khóa dòng chống trùng STT & chặn trùng buổi (409)', async () => {
      const [walkIn1, walkIn2] = await Promise.all([
        request(app)
          .post('/api/nurse/appointments/walk-in')
          .set(auth(nurseToken))
          .send({
            patientId: patientBId,
            doctorId,
            date: TEST_DATE,
            session: 'MORNING',
            isPriority: true,
            chiefComplaint: 'Sốt cao ưu tiên'
          }),
        request(app)
          .post('/api/nurse/appointments/walk-in')
          .set(auth(nurseToken))
          .send({
            newPatient: {
              fullName: `BN WalkIn Mới ${String(STAMP).slice(-4)}`,
              phone: PHONE_0909403403,
              gender: 'FEMALE',
              dateOfBirth: '1992-06-15'
            },
            doctorId,
            date: TEST_DATE,
            session: 'MORNING',
            isPriority: false,
            chiefComplaint: 'Khám vãng lai tạo hồ sơ mới'
          })
      ]);

      expect(walkIn1.status).toBe(201);
      expect(walkIn2.status).toBe(201);

      walkInAptAId = walkIn1.body.data.id;
      walkInAptBId = walkIn2.body.data.id;
      createdAppointmentIds.push(walkInAptAId, walkInAptBId);

      walkInNewPatientId = walkIn2.body.data.patientId;
      const newPat = await prisma.patient.findUnique({ where: { id: walkInNewPatientId } });
      walkInNewUserId = newPat?.userId || '';

      // STT của 2 ca walk-in đồng thời không được trùng nhau và đều lớn hơn STT ca đặt trước
      const stt1 = walkIn1.body.data.queueNumber;
      const stt2 = walkIn2.body.data.queueNumber;
      expect(stt1).not.toBe(stt2);
      expect(Math.min(stt1, stt2)).toBeGreaterThan(bookedAptQueueNumber);
      expect(walkIn1.body.data.status).toBe('CHECKED_IN');
      expect(walkIn1.body.data.isPriority).toBe(true);
      expect(walkIn1.body.data.bookingType).toBe('WALK_IN');

      // Chặn đăng ký Walk-in trùng buổi cho cùng bệnh nhân + bác sĩ (409 DUPLICATE_BOOKING)
      const dupRes = await request(app)
        .post('/api/nurse/appointments/walk-in')
        .set(auth(nurseToken))
        .send({
          patientId: patientBId,
          doctorId,
          date: TEST_DATE,
          session: 'MORNING'
        });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('DUPLICATE_BOOKING');
    });
  });

  // =========================================================================
  // TV4-03: ĐO SINH HIỆU TRIAGE, TỰ TÍNH BMI & THỦ THUẬT BHYT JSONB
  // =========================================================================
  describe('TV4-03: Đo sinh hiệu Triage, tự động tính BMI & Thủ thuật điều dưỡng BHYT', () => {
    it('1. Ghi nhận chỉ số sinh hiệu (170cm, 65kg) -> tự tính BMI = 22.5 và lưu checklist BHYT JSONB', async () => {
      const triageRes = await request(app)
        .post(`/api/nurse/appointments/${bookedAptId}/triage`)
        .set(auth(nurseToken))
        .send({
          appointmentId: bookedAptId,
          vitals: {
            bloodPressureSystolic: 120,
            bloodPressureDiastolic: 80,
            heartRate: 75,
            temperature: 36.7,
            spo2: 99,
            respiratoryRate: 18,
            heightCm: 170,
            weightKg: 65
          },
          checklistData: {
            bhytVerified: true,
            identityVerified: true,
            allergyScreened: true,
            consentSigned: true,
            items: [{ label: 'Đã đối chiếu CCCD', checked: true }]
          },
          triageNotes: 'Bệnh nhân tỉnh táo, sinh hiệu ổn định'
        });

      expect(triageRes.status).toBe(200);
      expect(triageRes.body.data.appointmentId).toBe(bookedAptId);
      expect(triageRes.body.data.vitals.bmi).toBe(22.5);
      expect(triageRes.body.data.checklistData.bhytVerified).toBe(true);
      expect(triageRes.body.data.vitals.bloodPressureSystolic).toBe(120);

      // Kiểm tra danh sách procedures trong ngày
      const listProcRes = await request(app)
        .get(`/api/nurse/procedures?appointmentId=${bookedAptId}`)
        .set(auth(nurseToken));
      expect(listProcRes.status).toBe(200);
      expect(listProcRes.body.data.length).toBe(1);
      expect(listProcRes.body.data[0].vitals.bmi).toBe(22.5);
    });
  });

  // =========================================================================
  // TV4-04: THANH TOÁN QR / TIỀN MẶT & THU NGÂN ĐỐI SOÁT NGUYÊN TỬ
  // =========================================================================
  describe('TV4-04: Thanh toán QR / Tiền mặt (Bệnh nhân) & Thu ngân Đối soát Nguyên tử', () => {
    it('1. Bác sĩ khám & công bố bệnh án (TV3) -> sinh 2 hóa đơn tách biệt HOSPITAL_FEE & PRESCRIPTION', async () => {
      const recRes = await request(app)
        .post('/api/doctor/records')
        .set(auth(doctorToken))
        .send({
          appointmentId: bookedAptId,
          symptoms: 'Đau đầu nhẹ, ăn ngủ bình thường',
          diagnosis: 'Đau đầu căng thẳng (Tension headache)',
          icdCode: 'G44.2',
          clinicalNotes: 'Khám thần kinh bình thường',
          treatmentPlan: 'Nghỉ ngơi, bổ sung Vitamin C',
          prescription: {
            notes: 'Uống sau ăn sáng',
            items: [
              {
                medicineId: vitCId,
                quantity: 3,
                dosage: '1 viên/lần',
                frequency: '1 lần/ngày',
                durationDays: 3,
                instructions: 'Uống sau ăn'
              }
            ]
          },
          publish: true
        });

      expect(recRes.status).toBe(201);
      prescriptionId = recRes.body.data.prescription.id;
      const invoices = recRes.body.data.invoices as Array<{
        id: string;
        invoiceCode: string;
        invoiceType: string;
      }>;
      expect(invoices.length).toBe(2);

      const hospInv = invoices.find((i) => i.invoiceType === 'HOSPITAL_FEE')!;
      const rxInv = invoices.find((i) => i.invoiceType === 'PRESCRIPTION')!;
      hospitalInvoiceId = hospInv.id;
      hospitalInvoiceCode = hospInv.invoiceCode;
      rxInvoiceId = rxInv.id;
      rxInvoiceCode = rxInv.invoiceCode;
    });

    it('2. Bệnh nhân xem danh sách / chi tiết hóa đơn & khởi tạo thanh toán QR_TRANSFER -> sinh VietQR', async () => {
      const listRes = await request(app)
        .get('/api/patient/invoices')
        .set(auth(patientAToken));
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.length).toBe(2);

      const detailRes = await request(app)
        .get(`/api/patient/invoices/${rxInvoiceId}`)
        .set(auth(patientAToken));
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.id).toBe(rxInvoiceId);
      expect(detailRes.body.data.invoiceCode).toBe(rxInvoiceCode);

      // Tạo thanh toán QR cho hóa đơn đơn thuốc
      const qrPayRes = await request(app)
        .post('/api/patient/payments')
        .set(auth(patientAToken))
        .send({
          invoiceId: rxInvoiceId,
          method: 'QR_TRANSFER',
          notes: 'Chuyển khoản VietQR đơn thuốc'
        });

      expect(qrPayRes.status).toBe(201);
      expect(qrPayRes.body.data.invoice.status).toBe('PENDING_VERIFICATION');
      expect(qrPayRes.body.data.payment.status).toBe('PENDING');
      expect(qrPayRes.body.data.qrInfo.accountNumber).toBe('1029384756');
      expect(qrPayRes.body.data.qrInfo.transferContent).toBe(`ANTAM ${rxInvoiceCode}`);
      expect(qrPayRes.body.data.qrInfo.qrDataString).toContain(rxInvoiceCode);
    });

    it('3. Thu ngân Điều dưỡng từ chối thanh toán QR chưa nhận được tiền -> hoàn trạng thái UNPAID, sau đó xác nhận thanh toán nguyên tử', async () => {
      // Từ chối giao dịch QR lần 1
      const rejectRes = await request(app)
        .post(`/api/cashier/payments/${rxInvoiceId}/reject`)
        .set(auth(cashierToken))
        .send({ reason: 'Chưa nhận được tiền chuyển khoản' });

      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.invoice.status).toBe('UNPAID');
      expect(rejectRes.body.data.payment.status).toBe('REJECTED');

      // Bệnh nhân gửi lại yêu cầu QR
      const retryQr = await request(app)
        .post('/api/patient/payments')
        .set(auth(patientAToken))
        .send({
          invoiceId: rxInvoiceId,
          method: 'QR_TRANSFER'
        });
      expect(retryQr.status).toBe(201);
      expect(retryQr.body.data.invoice.status).toBe('PENDING_VERIFICATION');

      // Thu ngân xác nhận nguyên tử cả hóa đơn thuốc (QR) và hóa đơn viện phí (Tiền mặt tại quầy)
      const confirmRx = await request(app)
        .post(`/api/cashier/payments/${rxInvoiceId}/confirm`)
        .set(auth(cashierToken))
        .send({ method: 'QR_TRANSFER', notes: 'Đã đối soát sao kê VietQR' });

      expect(confirmRx.status).toBe(200);
      expect(confirmRx.body.data.invoice.status).toBe('PAID');
      expect(confirmRx.body.data.payment.status).toBe('CONFIRMED');
      const unlockedRx = await prisma.prescription.findUniqueOrThrow({
        where: { id: prescriptionId }
      });
      expect(unlockedRx.status).toBe('PAID');

      const confirmHosp = await request(app)
        .post(`/api/cashier/payments/${hospitalInvoiceId}/confirm`)
        .set(auth(cashierToken))
        .send({ method: 'COUNTER_CASH', notes: 'Đã thu tiền mặt viện phí tại quầy' });

      expect(confirmHosp.status).toBe(200);
      expect(confirmHosp.body.data.invoice.status).toBe('PAID');

      // Chặn xác nhận trùng hóa đơn đã PAID (409)
      const dupConfirm = await request(app)
        .post(`/api/cashier/payments/${rxInvoiceId}/confirm`)
        .set(auth(cashierToken))
        .send({ method: 'QR_TRANSFER' });
      expect(dupConfirm.status).toBe(409);
    });
  });

  // =========================================================================
  // TV4-05: CẤP PHÁT THUỐC TRỪ KHO & ĐIỀU PHỐI GIƯỜNG BỆNH NỘI TRÚ
  // =========================================================================
  describe('TV4-05: Cấp phát thuốc trừ tồn kho & Điều phối giường bệnh nội trú', () => {
    it('1. Cấp phát đơn thuốc đã PAID -> trừ đúng số lượng tồn kho và chặn cấp phát lần 2 (409)', async () => {
      const beforeMed = await prisma.medicine.findUniqueOrThrow({ where: { id: vitCId } });

      const dispenseRes = await request(app)
        .post(`/api/nurse/prescriptions/${prescriptionId}/dispense`)
        .set(auth(nurseToken));

      expect(dispenseRes.status).toBe(200);
      expect(dispenseRes.body.data.status).toBe('DISPENSED');
      expect(dispenseRes.body.data.dispensedAt).toBeTruthy();
      expect(dispenseRes.body.data.dispensedByNurseName).toBeTruthy();

      const afterMed = await prisma.medicine.findUniqueOrThrow({ where: { id: vitCId } });
      expect(afterMed.stockQuantity).toBe(beforeMed.stockQuantity - 3);

      // Chặn cấp phát lần 2 cho đơn đã DISPENSED
      const dupDispense = await request(app)
        .post(`/api/nurse/prescriptions/${prescriptionId}/dispense`)
        .set(auth(nurseToken));
      expect(dupDispense.status).toBe(409);
    });

    it('2. Điều phối giường nội trú: Nhập viện -> Chặn xếp trùng -> Chuyển giường -> Xuất viện -> Bảo trì & lưu lịch sử JSONB', async () => {
      // 1) Nhập viện vào bedA
      const admitRes = await request(app)
        .post(`/api/nurse/beds/${bedAId}/admit`)
        .set(auth(nurseToken))
        .send({
          patientId: patientAId,
          notes: 'Nhập viện theo dõi nội trú'
        });

      expect(admitRes.status).toBe(200);
      expect(admitRes.body.data.status).toBe('OCCUPIED');
      expect(admitRes.body.data.currentPatient.id).toBe(patientAId);

      // 2) Chặn xếp cùng bệnh nhân vào bedB khi đang nằm ở bedA (409)
      const dupPatientAdmit = await request(app)
        .post(`/api/nurse/beds/${bedBId}/admit`)
        .set(auth(nurseToken))
        .send({ patientId: patientAId });
      expect(dupPatientAdmit.status).toBe(409);

      // 3) Chuyển bệnh nhân từ bedA sang bedB
      const transferRes = await request(app)
        .post(`/api/nurse/beds/${bedAId}/transfer`)
        .set(auth(nurseToken))
        .send({
          targetBedId: bedBId,
          notes: 'Chuyển sang giường B theo dõi chuyên sâu'
        });

      expect(transferRes.status).toBe(200);
      expect(transferRes.body.data.id).toBe(bedBId);
      expect(transferRes.body.data.status).toBe('OCCUPIED');
      expect(transferRes.body.data.currentPatient.id).toBe(patientAId);

      // 4) Xuất viện từ bedB
      const dischargeRes = await request(app)
        .post(`/api/nurse/beds/${bedBId}/discharge`)
        .set(auth(nurseToken))
        .send({ notes: 'Bệnh nhân ổn định, xuất viện' });

      expect(dischargeRes.status).toBe(200);
      expect(dischargeRes.body.data.status).toBe('AVAILABLE');
      expect(dischargeRes.body.data.currentPatient).toBeNull();
      const bedRowAfterDischarge = await prisma.bed.findUniqueOrThrow({ where: { id: bedBId } });
      expect(Array.isArray(bedRowAfterDischarge.assignmentHistory)).toBe(true);
      expect((bedRowAfterDischarge.assignmentHistory as unknown[]).length).toBeGreaterThanOrEqual(2);

      // 5) Đổi trạng thái bedB sang MAINTENANCE rồi mở lại AVAILABLE
      const maintRes = await request(app)
        .patch(`/api/nurse/beds/${bedBId}/status`)
        .set(auth(nurseToken))
        .send({ status: 'MAINTENANCE', notes: 'Khử khuẩn giường bệnh' });
      expect(maintRes.status).toBe(200);
      expect(maintRes.body.data.status).toBe('MAINTENANCE');

      const reopenRes = await request(app)
        .patch(`/api/nurse/beds/${bedBId}/status`)
        .set(auth(nurseToken))
        .send({ status: 'AVAILABLE' });
      expect(reopenRes.status).toBe(200);
      expect(reopenRes.body.data.status).toBe('AVAILABLE');
    });
  });

  // =========================================================================
  // TV4-06 & TV4-07: GHÉP UI 4 TRANG & ĐỒNG BỘ LIÊN HOÀN TV2-TV3-TV4-TV5
  // =========================================================================
  describe('TV4-06 & TV4-07: Kiểm chứng dữ liệu 4 trang UI & Đồng bộ số liệu Admin Dashboard', () => {
    it('1. Kiểm chứng đầy đủ dữ liệu trả về cho NurseReceptionPage, NurseCashierPage, NurseBedsPage và BillingPage', async () => {
      const [receptionRes, cashierRes, pharmacyRes, bedsRes, patientInvsRes, patientPaysRes] =
        await Promise.all([
          request(app)
            .get(`/api/nurse/appointments?date=${TEST_DATE}`)
            .set(auth(nurseToken)),
          request(app).get('/api/cashier/payments?status=PAID').set(auth(cashierToken)),
          request(app).get('/api/nurse/prescriptions?status=DISPENSED').set(auth(nurseToken)),
          request(app).get('/api/nurse/beds').set(auth(nurseToken)),
          request(app).get('/api/patient/invoices').set(auth(patientAToken)),
          request(app).get('/api/patient/payments').set(auth(patientAToken))
        ]);

      expect(receptionRes.status).toBe(200);
      const triagedApt = receptionRes.body.data.find((a: { id: string }) => a.id === bookedAptId);
      expect(triagedApt).toBeDefined();
      expect(triagedApt.hasNursingProcedure).toBe(true);
      expect(triagedApt.nursingProcedure.vitals.bmi).toBe(22.5);

      expect(cashierRes.status).toBe(200);
      expect(cashierRes.body.data.some((i: { id: string }) => i.id === rxInvoiceId)).toBe(true);

      expect(pharmacyRes.status).toBe(200);
      expect(pharmacyRes.body.data.some((r: { id: string }) => r.id === prescriptionId)).toBe(true);

      expect(bedsRes.status).toBe(200);
      expect(bedsRes.body.data.summary.total).toBeGreaterThanOrEqual(200);

      expect(patientInvsRes.status).toBe(200);
      // Phiếu tạm ứng / quyết toán nội trú (sinh ra khi xếp giường ở TV4-05) thu riêng tại quầy thu ngân
      expect(
        patientInvsRes.body.data
          .filter((i: { invoiceType: string }) => !i.invoiceType.startsWith('INPATIENT_'))
          .every((i: { status: string }) => i.status === 'PAID')
      ).toBe(true);

      expect(patientPaysRes.status).toBe(200);
      expect(
        patientPaysRes.body.data.some((p: { status: string }) => p.status === 'CONFIRMED')
      ).toBe(true);
    });

    it('2. Kiểm chứng đồng bộ số liệu lên Dashboard Giám đốc bệnh viện (TV5 GET /api/director/dashboard)', async () => {
      const dashRes = await request(app)
        .get(`/api/director/dashboard?date=${TEST_DATE}`)
        .set(auth(adminToken));

      expect(dashRes.status).toBe(200);
      expect(dashRes.body.data.kpis).toBeDefined();
      expect(dashRes.body.data.kpis.bedOccupancy.total).toBeGreaterThanOrEqual(200);
      expect(Array.isArray(dashRes.body.data.bedOccupancyByDepartment)).toBe(true);
      expect(dashRes.body.data.revenueSummary).toBeDefined();
    });
  });
});
