import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { verifyBhytCard } from '../src/utils/bhyt';
import {
  buildMedicationSchedule,
  buildMedicationScheduleIcs
} from '../src/utils/medication-schedule';

const STAMP = Date.now();
const TEST_DATE = '2098-06-15';
const PHONE = `0987${String(STAMP).slice(-6)}`;
const EMAIL = `wf.clinical.${STAMP}@antam.vn`;
const FULL_NAME = `Nguyễn Minh Anh WF ${String(STAMP).slice(-4)}`;

describe('Full 4-Stage Clinical Workflow & Utilities', () => {
  describe('A. Unit Tests: BHYT Verification & Medication Schedule Builder', () => {
    it('verifies valid 15-char BHYT cards with accurate benefit rates', () => {
      const r80 = verifyBhytCard('GD4791234567890');
      expect(r80.valid).toBe(true);
      expect(r80.coverageRate).toBe(80);

      const r95 = verifyBhytCard('BT3791234567890');
      expect(r95.valid).toBe(true);
      expect(r95.coverageRate).toBe(95);

      const r100 = verifyBhytCard('CC1791234567890');
      expect(r100.valid).toBe(true);
      expect(r100.coverageRate).toBe(100);
    });

    it('verifies 10-digit BHXH numbers and rejects invalid strings', () => {
      const bhxh = verifyBhytCard('7912345678');
      expect(bhxh.valid).toBe(true);
      expect(bhxh.coverageRate).toBe(80);

      const invalid = verifyBhytCard('ABC123');
      expect(invalid.valid).toBe(false);
      expect(invalid.coverageRate).toBe(0);
    });

    it('builds Sáng/Trưa/Tối reminder slots and RFC 5545 ICS calendar content', () => {
      const slots = buildMedicationSchedule(
        [
          {
            medicineId: 'med-1',
            medicineCode: 'TH-003',
            medicineName: 'Azithromycin 250mg',
            genericName: 'Azithromycin',
            unit: 'Viên',
            quantity: 6,
            dosage: '1 viên/lần',
            frequency: 'Sáng - Tối (2 lần/ngày)',
            durationDays: 5,
            instructions: 'Uống sau ăn',
            unitPrice: 12000,
            lineTotal: 72000
          }
        ],
        '2026-12-06'
      );

      expect(slots.length).toBe(2);
      expect(slots.map((s) => s.sessionLabel)).toEqual(['Sáng', 'Tối']);
      expect(slots[0].endDate).toBe('2026-12-10');

      const ics = buildMedicationScheduleIcs('DT-TEST-001', slots);
      expect(ics).toContain('BEGIN:VCALENDAR');
      expect(ics).toContain('RRULE:FREQ=DAILY;COUNT=5');
      expect(ics).toContain('Azithromycin 250mg');
    });
  });

  describe('B. End-to-End 4-Stage API Clinical Journey', () => {
    let nurseToken = '';
    let doctorLongToken = '';
    let doctorNamToken = '';
    let patientToken = '';

    let doctorLongId = '';
    let doctorNamId = '';
    let patientUserId = '';
    let patientId = '';
    let createdScheduleIds: string[] = [];

    beforeAll(async () => {
      const [nurseLogin, longLogin, namLogin] = await Promise.all([
        request(app)
          .post('/api/auth/login')
          .send({ email: 'mai.nurse@antam.vn', password: '123456' }),
        request(app)
          .post('/api/auth/login')
          .send({ email: 'long.doctor@antam.vn', password: '123456' }),
        request(app)
          .post('/api/auth/login')
          .send({ email: 'nam.doctor@antam.vn', password: '123456' })
      ]);

      expect(nurseLogin.status).toBe(200);
      expect(longLogin.status).toBe(200);
      expect(namLogin.status).toBe(200);

      nurseToken = nurseLogin.body.data.token;
      doctorLongToken = longLogin.body.data.token;
      doctorNamToken = namLogin.body.data.token;
      doctorLongId = longLogin.body.data.user.doctorProfile.id;
      doctorNamId = namLogin.body.data.user.doctorProfile.id;

      // Ensure schedules exist on TEST_DATE for both doctors
      const [sc1, sc2] = await Promise.all([
        request(app)
          .post('/api/doctor/schedules')
          .set('Authorization', `Bearer ${doctorLongToken}`)
          .send({ date: TEST_DATE, session: 'MORNING', maxPatients: 20, isAvailable: true }),
        request(app)
          .post('/api/doctor/schedules')
          .set('Authorization', `Bearer ${doctorNamToken}`)
          .send({ date: TEST_DATE, session: 'MORNING', maxPatients: 20, isAvailable: true })
      ]);
      expect(sc1.status).toBeLessThan(300);
      expect(sc2.status).toBeLessThan(300);
      createdScheduleIds = [sc1.body.data.id, sc2.body.data.id].filter(Boolean);

      // Register test patient with phone
      const regRes = await request(app).post('/api/auth/register').send({
        email: EMAIL,
        password: 'Password123!',
        fullName: FULL_NAME,
        phone: PHONE
      });
      expect(regRes.status).toBe(201);
      patientUserId = regRes.body.data.user.id;
      patientId = regRes.body.data.user.patientProfile.id;
    });

    afterAll(async () => {
      if (patientId) {
        await prisma.appointmentReview.deleteMany({ where: { patientId } });
        await prisma.payment.deleteMany({ where: { patientId } });
        await prisma.invoice.deleteMany({ where: { patientId } });
        await prisma.prescription.deleteMany({ where: { patientId } });
        await prisma.medicalOrder.deleteMany({ where: { patientId } });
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
      if (createdScheduleIds.length > 0) {
        await prisma.doctorSchedule.deleteMany({
          where: { id: { in: createdScheduleIds } }
        });
      }
    });

    it('runs complete Stage 1 -> Stage 2 -> Stage 3 -> Stage 4 clinical journey', async () => {
      // STAGE 1: OTP login + BHYT check + booking
      const otpReq = await request(app).post('/api/auth/otp/request').send({ phone: PHONE });
      expect(otpReq.status).toBe(200);
      expect(otpReq.body.data.demoOtp).toMatch(/^\d{6}$/);

      const otpVerify = await request(app)
        .post('/api/auth/otp/verify')
        .send({ phone: PHONE, otp: otpReq.body.data.demoOtp });
      expect(otpVerify.status).toBe(200);
      expect(otpVerify.body.data.token).toBeTruthy();
      patientToken = otpVerify.body.data.token;

      const bhytVerify = await request(app)
        .post('/api/patient/bhyt/verify')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({ insuranceNumber: 'GD4791234567890' });
      expect(bhytVerify.status).toBe(200);
      expect(bhytVerify.body.data.valid).toBe(true);
      expect(bhytVerify.body.data.coverageRate).toBe(80);

      // Thẻ đăng ký KCB ban đầu tại An Tâm → đúng tuyến, hưởng đủ 80% (tự đến chỉ được 50% × 80% = 40%)
      const facilityRes = await request(app)
        .patch('/api/patient/profile')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({ registeredFacilityCode: '79999', registeredFacilityName: 'Bệnh viện Đa khoa An Tâm' });
      expect(facilityRes.status).toBe(200);
      expect(facilityRes.body.data.registeredFacilityCode).toBe('79999');

      const bookRes = await request(app)
        .post('/api/patient/appointments')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          doctorId: doctorLongId,
          date: TEST_DATE,
          session: 'MORNING',
          bookingFlow: 'BY_DEPARTMENT',
          timeSlot: '08:30 - 09:00',
          useBhyt: true,
          insuranceNumber: 'GD4791234567890',
          chiefComplaint: 'Sốt 38.5°C, ho khan 3 ngày, đau rát họng'
        });
      expect(bookRes.status).toBe(201);
      const booked = bookRes.body.data;
      expect(booked.clinicalStage).toBe('PENDING_RECEPTION');
      expect(booked.timeSlot).toBe('08:30 - 09:00');
      expect(booked.bhytApplied).toBe(true);
      expect(booked.bhytCoverageRate).toBe(80);

      // STAGE 2: Nurse QR check-in -> fever vitals + allergy sync + route to Phòng 204 (BS. Lê Hoàng Nam)
      const checkInRes = await request(app)
        .post('/api/nurse/appointments/check-in')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ appointmentCode: booked.appointmentCode });
      expect(checkInRes.status).toBe(200);
      expect(checkInRes.body.data.clinicalStage).toBe('SCREENING');

      const clinicsLoadRes = await request(app)
        .get(`/api/nurse/clinics/load?date=${TEST_DATE}&session=MORNING`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(clinicsLoadRes.status).toBe(200);
      const namClinic = clinicsLoadRes.body.data.find(
        (c: { doctorId: string }) => c.doctorId === doctorNamId
      );
      expect(namClinic).toBeDefined();
      expect(namClinic.roomName).toContain('204');

      const triageRes = await request(app)
        .post('/api/nurse/procedures')
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          appointmentId: booked.id,
          vitals: {
            temperature: 38.6,
            heartRate: 92,
            bloodPressureSystolic: 115,
            bloodPressureDiastolic: 75,
            spo2: 98,
            weightKg: 56,
            heightCm: 162
          },
          checklistData: { bhytVerified: true, allergyScreened: true },
          allergies: [
            {
              name: 'Penicillin',
              severity: 'SEVERE',
              reaction: 'Dị ứng kháng sinh nhóm Penicillin'
            }
          ],
          targetDoctorId: doctorNamId
        });
      expect(triageRes.status).toBe(200);
      expect(triageRes.body.data.routedAppointment).toBeDefined();
      expect(triageRes.body.data.routedAppointment.doctorId).toBe(doctorNamId);
      expect(triageRes.body.data.routedAppointment.roomName).toContain('204');

      const patientAptsRes = await request(app)
        .get('/api/patient/appointments')
        .set('Authorization', `Bearer ${patientToken}`);
      expect(patientAptsRes.status).toBe(200);
      const routedApt = patientAptsRes.body.data.find(
        (a: { id: string }) => a.id === booked.id
      );
      expect(routedApt.doctorId).toBe(doctorNamId);
      expect(routedApt.roomName).toContain('204');
      expect(routedApt.clinicalStage).toBe('WAITING_DOCTOR');

      // STAGE 3: Doctor Nam sees fever + allergy, calls patient, dispatches CLS -> Nurse uploads CLS -> Hard allergy block 409 -> Safe regimen + Nursing order + Publish/Digital Signature
      const queueRes = await request(app)
        .get(`/api/doctor/queue?date=${TEST_DATE}&session=MORNING`)
        .set('Authorization', `Bearer ${doctorNamToken}`);
      expect(queueRes.status).toBe(200);
      const qApt = queueRes.body.data.morning.appointments.find(
        (a: { id: string }) => a.id === booked.id
      );
      expect(qApt).toBeDefined();
      expect(qApt.nursingProcedure.vitals.temperature).toBe(38.6);
      expect(qApt.patientAllergies.some((a: { name: string }) => a.name === 'Penicillin')).toBe(true);

      const startRes = await request(app)
        .patch(`/api/doctor/appointments/${booked.id}/status`)
        .set('Authorization', `Bearer ${doctorNamToken}`)
        .send({ action: 'START' });
      expect(startRes.status).toBe(200);
      expect(startRes.body.data.status).toBe('IN_PROGRESS');

      // Find blood test and chest x-ray services
      const svcRes = await request(app).get('/api/services');
      expect(svcRes.status).toBe(200);
      const services = svcRes.body.data as Array<{ id: string; code: string; name: string; category: string }>;
      const bloodSvc =
        services.find((s) => s.name.toLowerCase().includes('tế bào máu')) ||
        services.find((s) => s.category === 'LAB_TEST')!;
      const xraySvc =
        services.find((s) => s.name.toLowerCase().includes('x-quang ngực')) ||
        services.find((s) => s.category === 'IMAGING')!;

      const dispatchRes = await request(app)
        .post(`/api/doctor/appointments/${booked.id}/dispatch-cls`)
        .set('Authorization', `Bearer ${doctorNamToken}`)
        .send({
          orderedServiceIds: [bloodSvc.id, xraySvc.id],
          labOrders: [
            { serviceId: bloodSvc.id, testName: bloodSvc.name, category: bloodSvc.category, status: 'ORDERED' },
            { serviceId: xraySvc.id, testName: xraySvc.name, category: xraySvc.category, status: 'ORDERED' }
          ],
          symptoms: 'Sốt 38.6°C, ho khan 3 ngày, đau rát họng'
        });
      expect(dispatchRes.status).toBe(200);
      const recordId = dispatchRes.body.data.id;

      // Thu tiền CLS trước: gửi phiếu tạo ngay hóa đơn CLS_SERVICE, BHYT 80% trừ theo từng dòng trong danh mục
      const clsInvoice = await prisma.invoice.findFirstOrThrow({
        where: { appointmentId: booked.id, invoiceType: 'CLS_SERVICE' }
      });
      expect(clsInvoice.status).toBe('UNPAID');
      const clsItems = clsInvoice.items as Array<{ labOrderId?: string; bhytCovered?: boolean; bhytPayAmount?: number }>;
      expect(clsItems).toHaveLength(2);
      expect(clsItems.every((it) => Boolean(it.labOrderId))).toBe(true);
      expect(clsInvoice.insuranceDiscount).toBe(
        clsItems.reduce((sum, it) => sum + (it.bhytPayAmount ?? 0), 0)
      );

      // Nurse CLS technician sees the tickets as unpaid and cannot enter results yet
      const clsOrdersRes = await request(app)
        .get(`/api/nurse/cls/orders?search=${booked.appointmentCode}`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(clsOrdersRes.status).toBe(200);
      const tickets = clsOrdersRes.body.data as Array<{ orderKey: string; testName: string; paymentStatus: string }>;
      expect(tickets.length).toBeGreaterThanOrEqual(2);
      expect(tickets.every((t) => t.paymentStatus === 'UNPAID')).toBe(true);

      const blocked = await request(app)
        .patch(`/api/nurse/cls/orders/${recordId}/${encodeURIComponent(tickets[0].orderKey)}/result`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ status: 'COMPLETED', result: 'x' });
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.code).toBe('CLS_UNPAID');

      // Patient pays the CLS invoice via VietQR, then the technician can proceed
      const payCls = await request(app)
        .post(`/api/patient/invoices/${clsInvoice.id}/confirm-vietqr`)
        .set('Authorization', `Bearer ${patientToken}`);
      expect(payCls.status).toBe(200);

      for (const t of tickets) {
        const isImg = t.testName.toLowerCase().includes('x-quang');
        const submitRes = await request(app)
          .patch(`/api/nurse/cls/orders/${recordId}/${encodeURIComponent(t.orderKey)}/result`)
          .set('Authorization', `Bearer ${nurseToken}`)
          .send(
            isImg
              ? {
                  status: 'COMPLETED',
                  result: 'Dày thành phế quản hai bên',
                  imageUrl: '/xray-chest-sample.svg',
                  imageCaption: 'X-quang ngực thẳng PA'
                }
              : {
                  status: 'COMPLETED',
                  result: 'WBC 12.8 G/L (Tăng)',
                  normalRange: '4.0 - 10.0',
                  unit: 'G/L',
                  metrics: [{ name: 'WBC', value: '12.8', unit: 'G/L', normalRange: '4.0 - 10.0', flag: 'HIGH' }]
                }
          );
        expect(submitRes.status).toBe(200);
      }

      // Fetch medicines and test hard allergy block with Penicillin/Amoxicillin
      const medsRes = await request(app)
        .get('/api/medicines')
        .set('Authorization', `Bearer ${doctorNamToken}`);
      expect(medsRes.status).toBe(200);
      const meds = medsRes.body.data as Array<{ id: string; name: string; genericName?: string | null }>;
      const penMed = meds.find((m) =>
        `${m.name} ${m.genericName || ''}`.toLowerCase().includes('amoxicillin')
      )!;
      const macroMed = meds.find((m) =>
        `${m.name} ${m.genericName || ''}`.toLowerCase().includes('azithromycin')
      )!;
      const paraMed = meds.find((m) =>
        `${m.name} ${m.genericName || ''}`.toLowerCase().includes('paracetamol')
      )!;
      const coughMed = meds.find((m) =>
        `${m.name} ${m.genericName || ''}`.toLowerCase().includes('dextromethorphan')
      )!;

      const blockedPublish = await request(app)
        .put(`/api/doctor/records/${recordId}`)
        .set('Authorization', `Bearer ${doctorNamToken}`)
        .send({
          diagnosis: 'Viêm phế quản cấp, không đặc hiệu',
          icdCode: 'J20.9',
          orderedServiceIds: [bloodSvc.id, xraySvc.id],
          prescription: {
            items: [{ medicineId: penMed.id, quantity: 14, dosage: '1 viên x 2 lần/ngày' }]
          },
          publish: true
        });
      expect(blockedPublish.status).toBe(409);
      expect(blockedPublish.body.error.code).toBe('ALLERGY_BLOCKED');

      // Publish with safe regimen + nursing order + +5 days follow-up
      const followUp = new Date();
      followUp.setDate(followUp.getDate() + 5);
      const followUpIso = followUp.toISOString().slice(0, 10);

      const safePublish = await request(app)
        .put(`/api/doctor/records/${recordId}`)
        .set('Authorization', `Bearer ${doctorNamToken}`)
        .send({
          diagnosis: 'Viêm phế quản cấp, không đặc hiệu',
          icdCode: 'J20.9',
          treatmentPlan: `Uống thuốc đủ liều, tái khám sau 5 ngày (${followUpIso}).`,
          orderedServiceIds: [bloodSvc.id, xraySvc.id],
          specialtyResults: {
            followUpDate: followUpIso,
            nursingOrders: [
              {
                title: 'Uống 1 liều hạ sốt & Theo dõi tại chỗ 30 phút',
                medicationName: 'Paracetamol 500mg',
                dosage: '1 viên uống tại chỗ',
                monitoringMinutes: 30,
                status: 'PENDING'
              }
            ]
          },
          prescription: {
            notes: 'Uống nhiều nước ấm',
            items: [
              { medicineId: macroMed.id, quantity: 6, dosage: '1 viên/ngày', frequency: 'Sáng - Tối', durationDays: 5 },
              { medicineId: paraMed.id, quantity: 10, dosage: '1 viên khi sốt >= 38.5°C', frequency: 'Sáng - Trưa - Tối', durationDays: 5 },
              { medicineId: coughMed.id, quantity: 10, dosage: '1 viên x 2 lần/ngày', frequency: 'Sáng - Tối', durationDays: 5 }
            ]
          },
          publish: true
        });
      expect(safePublish.status).toBe(200);
      expect(safePublish.body.data.medicalRecord.status).toBe('PUBLISHED');
      expect(safePublish.body.data.medicalRecord.specialtyResults.digitalSignature).toBeDefined();
      expect(safePublish.body.data.prescription).toBeDefined();
      const invoices = safePublish.body.data.invoices as Array<{ id: string; insuranceDiscount: number; totalAmount: number }>;
      // Viện phí chỉ còn phí khám (CLS đã thu trước) + hóa đơn thuốc
      expect(invoices.length).toBe(2);
      expect(invoices.some((i) => i.insuranceDiscount > 0)).toBe(true);

      const rxId = safePublish.body.data.prescription.id as string;

      // STAGE 4: Patient pays both invoices via instant VietQR -> receives E-Invoices -> Nurse executes order (37.4°C) -> Patient gets reminders & submits 5/5 review
      for (const inv of invoices) {
        const payRes = await request(app)
          .post(`/api/patient/invoices/${inv.id}/confirm-vietqr`)
          .set('Authorization', `Bearer ${patientToken}`);
        expect(payRes.status).toBe(200);
        expect(payRes.body.data.invoice.status).toBe('PAID');
        expect(payRes.body.data.eInvoice.taxCode).toBe('0312889900');
        expect(payRes.body.data.eInvoice.verificationCode).toBeTruthy();
      }

      // Y lệnh gắn với người bệnh: điều dưỡng khoa thực hiện thấy trong bảng thực hiện (cả khoa)
      const worklistRes = await request(app)
        .get(`/api/nurse/worklist?scope=department&search=${encodeURIComponent('Paracetamol')}`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(worklistRes.status).toBe(200);
      type WorkItem = { id: string; status: string; order: { medicalRecordId: string | null; title: string } };
      const items = (worklistRes.body.data.rooms as Array<{ patients: Array<{ items: WorkItem[] }> }>).flatMap((r) =>
        r.patients.flatMap((p) => p.items)
      );
      const item = items.find((i) => i.order.medicalRecordId === recordId && i.status === 'DUE');
      expect(item).toBeDefined();

      const missingRights = await request(app)
        .post(`/api/nurse/administrations/${item!.id}/perform`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ rightsChecked: ['patient'] });
      expect(missingRights.status).toBe(400);
      expect(missingRights.body.error.code).toBe('RIGHTS_NOT_CHECKED');

      const execOrderRes = await request(app)
        .post(`/api/nurse/administrations/${item!.id}/perform`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({
          rightsChecked: ['patient', 'drug', 'dose', 'route', 'time'],
          vitals: { temperature: 37.4 },
          notes: 'Đã cho uống Paracetamol và theo dõi 30 phút, hạ sốt ổn định.'
        });
      expect(execOrderRes.status).toBe(200);
      expect(execOrderRes.body.data.administration.status).toBe('DONE');
      expect(execOrderRes.body.data.visitCompleted).toBe(true);

      const aptAfter = await request(app)
        .get(`/api/patient/appointments/${booked.id}`)
        .set('Authorization', `Bearer ${patientToken}`);
      if (aptAfter.status === 200) expect(aptAfter.body.data.status).toBe('COMPLETED');

      const reminderRes = await request(app)
        .post(`/api/patient/prescriptions/${rxId}/reminders`)
        .set('Authorization', `Bearer ${patientToken}`);
      expect(reminderRes.status).toBe(200);
      expect(reminderRes.body.data.slots.length).toBeGreaterThan(0);
      expect(reminderRes.body.data.icsContent).toContain('BEGIN:VCALENDAR');

      const reviewRes = await request(app)
        .post(`/api/patient/appointments/${booked.id}/review`)
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          receptionRating: 5,
          doctorRating: 5,
          comment: 'Điều dưỡng tiếp đón chu đáo, bác sĩ tư vấn tận tình.'
        });
      expect(reviewRes.status).toBe(201);
      expect(reviewRes.body.data.overallRating).toBe(5);

      const docsRes = await request(app).get('/api/doctors');
      expect(docsRes.status).toBe(200);
      const namDocPublic = (docsRes.body.data as Array<{ id: string; averageRating: number | null; reviewCount: number }>).find(
        (d) => d.id === doctorNamId
      );
      expect(namDocPublic?.reviewCount).toBeGreaterThanOrEqual(1);
      expect(namDocPublic?.averageRating).toBe(5);
    });
  });
});
