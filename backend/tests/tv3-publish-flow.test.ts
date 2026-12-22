import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { defaultShiftCapacity } from '../src/utils/shift-limits';

/**
 * TV3-05 / TV3-07 — Luồng liên hoàn qua API thật của TV2 & TV4:
 * Lịch trực (TV3) → Đặt lịch (TV2) → Check-in + Sinh hiệu (TV4) → Gọi số & Khám & Dị ứng (TV3)
 * → Công bố nguyên tử sinh 2 hóa đơn (TV3) → BN xem kết quả (TV3) → Thanh toán QR + Thu ngân + Phát thuốc (TV4)
 * → Tái khám cấp STT (TV3). Tự dọn toàn bộ dữ liệu ở afterAll.
 */
const FLOW_DATE = '2099-12-15';
const STAMP = Date.now();

let doctorToken = '';
let doctorId = '';
let nurseToken = '';
let cashierToken = '';
let patientToken = '';
let patientUserId = '';
let patientId = '';
let appointmentId = '';
let followUpAppointmentId = '';
let recordId = '';
let prescriptionId = '';
let morningScheduleId = '';
const createdScheduleIds: string[] = [];
let invoices: Array<{ id: string; invoiceType: string; totalAmount: number; subtotal: number; items: unknown[] }> = [];

let amoxId = '';
let ibuprofenId = '';
let vitC = { id: '', unitPrice: 0, stockQuantity: 0 };
let service = { id: '', unitPrice: 0 };
let consultationFee = 0;

const asDoctor = () => ({ Authorization: `Bearer ${doctorToken}` });
const asNurse = () => ({ Authorization: `Bearer ${nurseToken}` });
const asCashier = () => ({ Authorization: `Bearer ${cashierToken}` });
const asPatient = () => ({ Authorization: `Bearer ${patientToken}` });

describe('TV3 publish & follow-up flow (vitals -> exam & allergy -> invoices -> cashier)', () => {
  beforeAll(async () => {
    const doc = await request(app)
      .post('/api/auth/login')
      .send({ email: 'long.doctor@antam.vn', password: '123456' });
    doctorToken = doc.body.data.token;
    doctorId = doc.body.data.user.doctorProfile.id;
    consultationFee = doc.body.data.user.doctorProfile.consultationFee;

    const nurse = await request(app)
      .post('/api/auth/login')
      .send({ email: 'mai.nurse@antam.vn', password: '123456' });
    nurseToken = nurse.body.data.token;

    const cashierLogin = await request(app).post('/api/auth/login').send({
      email: 'thungan.lan@antam.vn',
      password: '123456'
    });
    expect(cashierLogin.status).toBe(200);
    cashierToken = cashierLogin.body.data.token;

    const reg = await request(app).post('/api/auth/register').send({
      email: `tv3.flow.${STAMP}@antam.vn`,
      password: 'Password123!',
      fullName: 'Bệnh Nhân Luồng TV3'
    });
    expect(reg.status).toBe(201);
    patientToken = reg.body.data.token;
    patientUserId = reg.body.data.user.id;
    patientId = reg.body.data.user.patientProfile.id;
    await prisma.patient.update({
      where: { id: patientId },
      data: {
        allergies: [{ name: 'Penicillin', severity: 'SEVERE', reaction: 'Sốc phản vệ' }],
        chronicConditions: [{ name: 'Loét dạ dày', diagnosedYear: 2022 }]
      }
    });

    amoxId = (await prisma.medicine.findUniqueOrThrow({ where: { code: 'TH-001' } })).id;
    ibuprofenId = (await prisma.medicine.findUniqueOrThrow({ where: { code: 'TH-003' } })).id;
    vitC = await prisma.medicine.findUniqueOrThrow({
      where: { code: 'TH-010' },
      select: { id: true, unitPrice: true, stockQuantity: true }
    });
    service = await prisma.service.findFirstOrThrow({
      where: { category: 'LAB_TEST', isActive: true },
      select: { id: true, unitPrice: true }
    });
  });

  afterAll(async () => {
    const aptIds = [appointmentId, followUpAppointmentId].filter(Boolean);
    const invoiceIds = (
      await prisma.invoice.findMany({ where: { patientId }, select: { id: true } })
    ).map((i) => i.id);
    await prisma.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
    await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
    await prisma.prescription.deleteMany({ where: { patientId } });
    await prisma.medicalRecord.deleteMany({ where: { patientId } });
    await prisma.appointment.deleteMany({ where: { id: { in: aptIds } } });
    await prisma.doctorSchedule.deleteMany({ where: { id: { in: createdScheduleIds } } });
    await prisma.medicine.update({
      where: { id: vitC.id },
      data: { stockQuantity: vitC.stockQuantity }
    });
    await prisma.notification.deleteMany({ where: { userId: patientUserId } });
    await prisma.patient.deleteMany({ where: { id: patientId } });
    await prisma.user.deleteMany({ where: { id: patientUserId } });
    await prisma.$disconnect();
  });

  // ---------------------------------------------------------------- Lịch trực
  it('POST /doctor/schedules creates session schedules and rejects past dates', async () => {
    // Số lượt mỗi buổi theo định mức Giám đốc đặt cho bác sĩ, không theo giá trị bác sĩ gửi lên
    const doctor = await prisma.doctor.findUniqueOrThrow({ where: { id: doctorId } });
    for (const session of ['MORNING', 'AFTERNOON'] as const) {
      const res = await request(app)
        .post('/api/doctor/schedules')
        .send({ date: FLOW_DATE, session, maxPatients: 10, avgMinutesPerPatient: 15 })
        .set(asDoctor());
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        scheduleDate: FLOW_DATE,
        session,
        maxPatients: defaultShiftCapacity(doctor),
        isAvailable: true,
        bookedCount: 0
      });
      createdScheduleIds.push(res.body.data.id);
      if (session === 'MORNING') morningScheduleId = res.body.data.id;
    }
    const past = await request(app)
      .post('/api/doctor/schedules')
      .send({ date: '2020-01-01', session: 'MORNING' })
      .set(asDoctor());
    expect(past.status).toBe(400);
  });

  // ---------------------------------------------------------------- TV2 + TV4
  it('patient books (TV2), nurse checks in and records vitals (TV4)', async () => {
    const book = await request(app)
      .post('/api/patient/appointments')
      .send({ doctorId, date: FLOW_DATE, session: 'MORNING', bookingFlow: 'BY_DOCTOR', chiefComplaint: 'Đau họng, sốt' })
      .set(asPatient());
    expect(book.status).toBe(201);
    appointmentId = book.body.data.id;
    expect(book.body.data.queueNumber).toBe(1);

    const checkIn = await request(app)
      .post(`/api/nurse/appointments/${appointmentId}/check-in`)
      .send({})
      .set(asNurse());
    expect(checkIn.status).toBe(200);

    const triage = await request(app)
      .post(`/api/nurse/appointments/${appointmentId}/triage`)
      .send({
        appointmentId,
        vitals: { bloodPressureSystolic: 120, bloodPressureDiastolic: 80, heartRate: 88, temperature: 38.4, heightCm: 165, weightKg: 60 },
        checklistData: { allergyScreened: true, notes: 'Dị ứng Penicillin' }
      })
      .set(asNurse());
    expect([200, 201]).toContain(triage.status);
  });

  // ---------------------------------------------------------------- Khám & Dị ứng
  it('doctor calls next STT, sees vitals & allergies, and gets red/yellow allergy warnings', async () => {
    const call = await request(app)
      .post('/api/doctor/queue/call-next')
      .send({ date: FLOW_DATE, session: 'MORNING' })
      .set(asDoctor());
    expect(call.status).toBe(200);
    expect(call.body.data.id).toBe(appointmentId);
    expect(call.body.data.nursingProcedure.vitals.temperature).toBe(38.4);

    const history = await request(app).get(`/api/doctor/patients/${patientId}`).set(asDoctor());
    expect(history.status).toBe(200);
    expect(history.body.data.patient.allergies[0].name).toBe('Penicillin');

    const check = await request(app)
      .post('/api/doctor/prescriptions/check-allergies')
      .send({ patientId, medicineIds: [amoxId, ibuprofenId, vitC.id] })
      .set(asDoctor());
    const bySeverity = Object.fromEntries(
      check.body.data.warnings.map((w: { medicineId: string; severity: string }) => [w.medicineId, w.severity])
    );
    expect(bySeverity).toEqual({ [amoxId]: 'HIGH', [ibuprofenId]: 'MODERATE' });
  });

  // ---------------------------------------------------------------- Công bố nguyên tử
  it('POST /doctor/records with publish=true creates 2 separate invoices, completes visit and notifies', async () => {
    const res = await request(app)
      .post('/api/doctor/records')
      .send({
        appointmentId,
        symptoms: 'Sốt 38.4°C, đau họng',
        diagnosis: 'Viêm họng cấp',
        icdCode: 'J02.9',
        specialtyResults: { examFindings: 'Họng đỏ', labOrders: [] },
        orderedServiceIds: [service.id],
        prescription: {
          notes: 'Uống sau ăn',
          items: [{ medicineId: vitC.id, quantity: 10, dosage: '1 viên/ngày', durationDays: 10 }]
        },
        publish: true
      })
      .set(asDoctor());
    expect(res.status).toBe(201);
    const { medicalRecord, prescription } = res.body.data;
    invoices = res.body.data.invoices;
    recordId = medicalRecord.id;
    prescriptionId = prescription.id;

    expect(medicalRecord.status).toBe('PUBLISHED');
    expect(medicalRecord.publishedAt).toBeTruthy();
    expect(invoices.map((i) => i.invoiceType)).toEqual(['HOSPITAL_FEE', 'PRESCRIPTION']);

    const [fee, rx] = invoices;
    expect(fee.items).toHaveLength(2);
    expect(fee.totalAmount).toBe(consultationFee + service.unitPrice);
    expect(rx.totalAmount).toBe(vitC.unitPrice * 10);
    expect(res.body.data.prescription.invoiceId).toBe(rx.id);

    const apt = await prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
    expect(apt.status).toBe('COMPLETED');
    const notif = await prisma.notification.findFirst({
      where: { userId: patientUserId, type: 'EXAM_RESULT' }
    });
    expect(notif?.payload).toMatchObject({ medicalRecordId: recordId });
  });

  it('publishing twice is rejected and records are locked for editing', async () => {
    const again = await request(app).post(`/api/doctor/records/${recordId}/publish`).set(asDoctor());
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_PUBLISHED');

    const edit = await request(app)
      .put(`/api/doctor/records/${recordId}`)
      .send({ diagnosis: 'Sửa sau công bố' })
      .set(asDoctor());
    expect(edit.status).toBe(409);
    expect(await prisma.invoice.count({ where: { patientId } })).toBe(2);
  });

  // ---------------------------------------------------------------- BN xem kết quả
  it('patient sees published results, prescription and both invoices', async () => {
    const list = await request(app).get('/api/patient/records').set(asPatient());
    expect(list.status).toBe(200);
    expect(list.body.data.map((r: { id: string }) => r.id)).toEqual([recordId]);

    const detail = await request(app).get(`/api/patient/records/${recordId}`).set(asPatient());
    expect(detail.status).toBe(200);
    expect(detail.body.data.vitals.temperature).toBe(38.4);
    expect(detail.body.data.specialtyResults.labOrders[0].serviceId).toBe(service.id);
    expect(detail.body.data.prescription.id).toBe(prescriptionId);

    const rxList = await request(app).get('/api/patient/prescriptions').set(asPatient());
    expect(rxList.body.data.map((p: { id: string }) => p.id)).toEqual([prescriptionId]);
    const rxDetail = await request(app).get(`/api/patient/prescriptions/${prescriptionId}`).set(asPatient());
    expect(rxDetail.status).toBe(200);

    const other = await request(app)
      .post('/api/auth/login')
      .send({ email: 'minhanh.patient@antam.vn', password: '123456' });
    const forbidden = await request(app)
      .get(`/api/patient/records/${recordId}`)
      .set({ Authorization: `Bearer ${other.body.data.token}` });
    expect(forbidden.status).toBe(404);

    const inv = await request(app).get('/api/patient/invoices').set(asPatient());
    expect(inv.status).toBe(200);
    expect(inv.body.data.length).toBe(2);
  });

  // ---------------------------------------------------------------- Thu ngân (TV4)
  it('patient pays the prescription invoice by QR, cashier confirms, nurse dispenses (TV4)', async () => {
    const rxInvoice = invoices.find((i) => i.invoiceType === 'PRESCRIPTION')!;
    const pay = await request(app)
      .post('/api/patient/payments')
      .send({ invoiceId: rxInvoice.id, method: 'QR_TRANSFER' })
      .set(asPatient());
    expect(pay.status).toBe(201);

    const confirm = await request(app)
      .post(`/api/cashier/payments/${pay.body.data.payment.id}/confirm`)
      .send({})
      .set(asCashier());
    expect(confirm.status).toBe(200);
    expect((await prisma.prescription.findUniqueOrThrow({ where: { id: prescriptionId } })).status).toBe('PAID');

    const dispense = await request(app)
      .post(`/api/nurse/prescriptions/${prescriptionId}/dispense`)
      .send({})
      .set(asNurse());
    expect(dispense.status).toBe(200);
    const med = await prisma.medicine.findUniqueOrThrow({ where: { id: vitC.id } });
    expect(med.stockQuantity).toBe(vitC.stockQuantity - 10);
  });

  // ---------------------------------------------------------------- Tái khám & Lịch trực
  it('POST /doctor/follow-up issues a FOLLOW_UP STT and is counted in the schedule', async () => {
    const res = await request(app)
      .post('/api/doctor/follow-up')
      .send({ patientId, date: FLOW_DATE, session: 'AFTERNOON' })
      .set(asDoctor());
    expect(res.status).toBe(201);
    followUpAppointmentId = res.body.data.id;
    expect(res.body.data).toMatchObject({ bookingType: 'FOLLOW_UP', queueNumber: 1, session: 'AFTERNOON' });

    const noSchedule = await request(app)
      .post('/api/doctor/follow-up')
      .send({ patientId, date: '2099-12-16', session: 'MORNING' })
      .set(asDoctor());
    expect(noSchedule.status).toBe(404);

    const list = await request(app)
      .get('/api/doctor/schedules')
      .query({ from: FLOW_DATE, to: FLOW_DATE })
      .set(asDoctor());
    expect(list.status).toBe(200);
    expect(list.body.data.map((s: { session: string; bookedCount: number }) => [s.session, s.bookedCount])).toEqual([
      ['MORNING', 1],
      ['AFTERNOON', 1]
    ]);
  });

  it('PATCH /doctor/schedules/:id toggles availability and validates input', async () => {
    const off = await request(app)
      .patch(`/api/doctor/schedules/${morningScheduleId}`)
      .send({ isAvailable: false })
      .set(asDoctor());
    expect(off.status).toBe(200);
    expect(off.body.data.isAvailable).toBe(false);

    const blocked = await request(app)
      .post('/api/patient/appointments')
      .send({ doctorId, date: FLOW_DATE, session: 'MORNING', bookingFlow: 'BY_DOCTOR' })
      .set(asPatient());
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('SESSION_UNAVAILABLE');

    const empty = await request(app).patch(`/api/doctor/schedules/${morningScheduleId}`).send({}).set(asDoctor());
    expect(empty.status).toBe(400);
  });
});
