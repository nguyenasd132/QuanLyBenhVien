import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';

const FUTURE_TEST_DATE = '2099-12-31';
const TEST_STARTED_AT = new Date();

let nurseToken = '';
let cashierToken = '';
let sampleDoctorId = '';
let samplePatientId = '';
let samplePatientUserId = '';
let sampleDepartmentId = '';

const createdAppointmentIds: string[] = [];
const createdUserIds: string[] = [];
const createdPatientIds: string[] = [];

describe('Nurse Portal TV4-01 & TV4-02 API (/api/nurse)', () => {
  beforeAll(async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'mai.nurse@antam.vn',
      password: '123456'
    });
    expect(loginRes.status).toBe(200);
    nurseToken = loginRes.body.data.token;

    const cashierLogin = await request(app).post('/api/auth/login').send({
      email: 'thungan.lan@antam.vn',
      password: '123456'
    });
    expect(cashierLogin.status).toBe(200);
    cashierToken = cashierLogin.body.data.token;

    const doctor = await prisma.doctor.findFirst({
      where: { user: { isActive: true } },
      select: { id: true, departmentId: true }
    });
    expect(doctor).toBeTruthy();
    sampleDoctorId = doctor!.id;
    sampleDepartmentId = doctor!.departmentId;

    const patient = await prisma.patient.findFirst({
      select: { id: true, userId: true }
    });
    expect(patient).toBeTruthy();
    samplePatientId = patient!.id;
    samplePatientUserId = patient!.userId;
  });

  afterAll(async () => {
    if (createdAppointmentIds.length > 0) {
      await prisma.appointment.deleteMany({
        where: { id: { in: createdAppointmentIds } }
      });
    }

    if (sampleDoctorId) {
      await prisma.doctorSchedule.deleteMany({
        where: {
          doctorId: sampleDoctorId,
          scheduleDate: new Date(`${FUTURE_TEST_DATE}T00:00:00.000Z`)
        }
      });
    }

    if (samplePatientUserId) {
      await prisma.notification.deleteMany({
        where: {
          userId: samplePatientUserId,
          createdAt: { gte: TEST_STARTED_AT }
        }
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({
        where: { userId: { in: createdUserIds } }
      });
    }

    if (createdPatientIds.length > 0) {
      await prisma.patient.deleteMany({
        where: { id: { in: createdPatientIds } }
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } }
      });
    }

    await prisma.$disconnect();
  });

  describe('TV4-01 Read & Filter APIs (Beds, Payments, Prescriptions)', () => {
    it('GET /api/nurse/beds returns 200 beds summary, byDepartment stats, and filtered beds', async () => {
      const res = await request(app)
        .get('/api/nurse/beds')
        .set('Authorization', `Bearer ${nurseToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary.total).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(res.body.data.byDepartment)).toBe(true);
      expect(Array.isArray(res.body.data.beds)).toBe(true);

      const { summary } = res.body.data;
      expect(summary.occupied + summary.available + summary.maintenance).toBe(summary.total);

      const availRes = await request(app)
        .get(`/api/nurse/beds?status=AVAILABLE&departmentId=${sampleDepartmentId}`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(availRes.status).toBe(200);
      for (const bed of availRes.body.data.beds) {
        expect(bed.status).toBe('AVAILABLE');
        expect(bed.departmentId).toBe(sampleDepartmentId);
      }
    });

    it('GET /api/cashier/payments & /cashier/invoices filter by status and validate enum', async () => {
      const pendingRes = await request(app)
        .get('/api/cashier/payments?status=PENDING')
        .set('Authorization', `Bearer ${cashierToken}`);
      expect(pendingRes.status).toBe(200);
      expect(Array.isArray(pendingRes.body.data)).toBe(true);
      for (const inv of pendingRes.body.data) {
        expect(['UNPAID', 'PENDING_VERIFICATION']).toContain(inv.status);
      }

      const aliasRes = await request(app)
        .get('/api/cashier/invoices?status=PAID')
        .set('Authorization', `Bearer ${cashierToken}`);
      expect(aliasRes.status).toBe(200);
      for (const inv of aliasRes.body.data) {
        expect(inv.status).toBe('PAID');
      }

      const badStatusRes = await request(app)
        .get('/api/cashier/payments?status=INVALID_STATUS')
        .set('Authorization', `Bearer ${cashierToken}`);
      expect(badStatusRes.status).toBe(400);
      expect(badStatusRes.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('GET /api/nurse/prescriptions supports status & keyword filtering', async () => {
      const res = await request(app)
        .get('/api/nurse/prescriptions')
        .set('Authorization', `Bearer ${nurseToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);

      const dispensedRes = await request(app)
        .get('/api/nurse/prescriptions?status=DISPENSED')
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(dispensedRes.status).toBe(200);
      for (const rx of dispensedRes.body.data) {
        expect(rx.status).toBe('DISPENSED');
      }
    });

    it('GET /api/nurse/procedures returns 200 list of recorded triage vitals', async () => {
      const res = await request(app)
        .get('/api/nurse/procedures')
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });

  describe('TV4-02 Reception Patient Search, Walk-in & Check-in Flows', () => {
    it('searches seeded patients by patientCode and name on both alias paths', async () => {
      const res1 = await request(app)
        .get('/api/nurse/patients?search=BN-08250')
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(res1.status).toBe(200);
      expect(res1.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res1.body.data[0].patientCode).toBe('BN-08250');

      const res2 = await request(app)
        .get('/api/nurse/reception/patients/search?search=Minh')
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(res2.status).toBe(200);
      expect(res2.body.data.length).toBeGreaterThanOrEqual(1);
    });

    it('creates walk-in appointment with new patient, blocks duplicate booking, and prevents concurrent STT collisions', async () => {
      // 1. Walk-in tạo bệnh nhân mới tại quầy (autoCheckIn = false để test check-in phía dưới)
      const walkInNewRes = await request(app)
        .post('/api/nurse/appointments/walk-in')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          fullName: 'Bệnh Nhân Walk-in Test 1',
          phone: '0909000111',
          gender: 'FEMALE',
          dateOfBirth: '1995-08-20',
          doctorId: sampleDoctorId,
          date: FUTURE_TEST_DATE,
          session: 'MORNING',
          chiefComplaint: 'Đau đầu nhẹ',
          autoCheckIn: false
        });

      expect(walkInNewRes.status).toBe(201);
      const apt1 = walkInNewRes.body.data;
      createdAppointmentIds.push(apt1.id);
      createdPatientIds.push(apt1.patientId);

      const createdPatientRow = await prisma.patient.findUnique({
        where: { id: apt1.patientId },
        select: { userId: true }
      });
      if (createdPatientRow) {
        createdUserIds.push(createdPatientRow.userId);
      }

      expect(apt1.bookingType).toBe('WALK_IN');
      expect(apt1.status).toBe('BOOKED');
      expect(apt1.queueNumber).toBe(1);
      expect(apt1.estimatedTime).toBe('07:30');

      // 2. Chặn đặt trùng cùng (patientId, doctorId, date, session) -> 409 DUPLICATE_BOOKING
      const dupRes = await request(app)
        .post('/api/nurse/reception/walk-in')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          patientId: apt1.patientId,
          doctorId: sampleDoctorId,
          date: FUTURE_TEST_DATE,
          session: 'MORNING'
        });

      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('DUPLICATE_BOOKING');

      // 3. Cấp STT đồng thời (concurrent Promise.all) cho 3 bệnh nhân khác nhau -> STT duy nhất #2, #3, #4
      const concurrentRequests = [0, 1, 2].map((idx) =>
        request(app)
          .post('/api/nurse/appointments/walk-in')
          .set('Authorization', `Bearer ${nurseToken}`)
          .send({
            fullName: `Bệnh Nhân Song Song ${idx + 1}`,
            phone: `090900020${idx}`,
            doctorId: sampleDoctorId,
            date: FUTURE_TEST_DATE,
            session: 'MORNING',
            autoCheckIn: true
          })
      );

      const concurrentResponses = await Promise.all(concurrentRequests);
      const assignedQueueNumbers: number[] = [];

      for (const r of concurrentResponses) {
        expect(r.status).toBe(201);
        const data = r.body.data;
        createdAppointmentIds.push(data.id);
        createdPatientIds.push(data.patientId);
        const pRow = await prisma.patient.findUnique({
          where: { id: data.patientId },
          select: { userId: true }
        });
        if (pRow) {
          createdUserIds.push(pRow.userId);
        }
        expect(data.status).toBe('CHECKED_IN');
        assignedQueueNumbers.push(data.queueNumber);
      }

      expect(assignedQueueNumbers.sort((a, b) => a - b)).toEqual([2, 3, 4]);
    });

    it('lists reception appointments by date/search/STT and supports check-in by code + duplicate check-in rejection', async () => {
      const targetAppointmentId = createdAppointmentIds[0];
      expect(targetAppointmentId).toBeTruthy();

      // Tra cứu theo ngày tương lai và tìm theo mã/STT
      const listRes = await request(app)
        .get(`/api/nurse/appointments?date=${FUTURE_TEST_DATE}&search=%2301`)
        .set('Authorization', `Bearer ${nurseToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);
      const foundApt = listRes.body.data.find((a: { id: string }) => a.id === targetAppointmentId);
      expect(foundApt).toBeTruthy();
      expect(foundApt.status).toBe('BOOKED');

      // Check-in bằng appointmentCode
      const checkInRes = await request(app)
        .post('/api/nurse/appointments/check-in')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ appointmentCode: foundApt.appointmentCode });

      expect(checkInRes.status).toBe(200);
      expect(checkInRes.body.data.status).toBe('CHECKED_IN');
      expect(checkInRes.body.data.checkedInAt).toBeTruthy();

      // Check-in lại lần nữa -> 409 CONFLICT
      const dupCheckInRes = await request(app)
        .patch(`/api/nurse/appointments/${targetAppointmentId}/check-in`)
        .set('Authorization', `Bearer ${nurseToken}`);

      expect(dupCheckInRes.status).toBe(409);
      expect(dupCheckInRes.body.error.code).toBe('CONFLICT');

      // Check-in mã không tồn tại -> 404 NOT_FOUND
      const missingRes = await request(app)
        .post('/api/nurse/reception/check-in')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ appointmentCode: 'LH-DOES-NOT-EXIST' });

      expect(missingRes.status).toBe(404);
      expect(missingRes.body.error.code).toBe('NOT_FOUND');

      // Walk-in thêm cho bệnh nhân có sẵn vào buổi CHIỀU để xác nhận check-in theo queueNumber hoạt động đúng
      const afternoonWalkIn = await request(app)
        .post('/api/nurse/appointments/walk-in')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          patientId: samplePatientId,
          doctorId: sampleDoctorId,
          date: FUTURE_TEST_DATE,
          session: 'AFTERNOON',
          autoCheckIn: false
        });

      expect(afternoonWalkIn.status).toBe(201);
      createdAppointmentIds.push(afternoonWalkIn.body.data.id);

      const sttCheckIn = await request(app)
        .post('/api/nurse/appointments/check-in')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          queueNumber: afternoonWalkIn.body.data.queueNumber,
          doctorId: sampleDoctorId,
          date: FUTURE_TEST_DATE,
          session: 'AFTERNOON'
        });
      expect(sttCheckIn.status).toBe(200);
      expect(sttCheckIn.body.data.id).toBe(afternoonWalkIn.body.data.id);
      expect(sttCheckIn.body.data.status).toBe('CHECKED_IN');

      // TV4-03: Ghi nhận sinh hiệu Triage (tự tính BMI) cho bệnh nhân Walk-in ở buổi sáng -> kiểm tra GET /procedures
      const triageRes = await request(app)
        .post(`/api/nurse/appointments/${targetAppointmentId}/triage`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          bloodPressureSystolic: 120,
          bloodPressureDiastolic: 80,
          heartRate: 76,
          temperature: 36.7,
          spo2: 99,
          heightCm: 170,
          weightKg: 65,
          triageNotes: 'Bệnh nhân tỉnh táo, sinh hiệu ổn định'
        });
      expect(triageRes.status).toBe(200);
      expect(triageRes.body.data.vitals.bmi).toBe(22.5);
      expect(triageRes.body.data.vitals.bloodPressureSystolic).toBe(120);

      const listProcRes = await request(app)
        .get(`/api/nurse/procedures?appointmentId=${targetAppointmentId}`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(listProcRes.status).toBe(200);
      expect(listProcRes.body.data.length).toBe(1);
      expect(listProcRes.body.data[0].vitals.bmi).toBe(22.5);
    });
  });
});
