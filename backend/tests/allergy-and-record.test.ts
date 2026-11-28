import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';

const FUTURE_TEST_DATE = '2099-10-20';
const TEST_STAMP = Date.now();

let doctorToken = '';
let doctorId = '';
let departmentId = '';

let allergicPatientToken = '';
let allergicPatientUserId = '';
let allergicPatientId = '';

let testAppointmentId = '';
let createdRecordId = '';
let createdPrescriptionId = '';
let createdInvoiceIds: string[] = [];
let amoxId = '';
let ibuprofenId = '';
let vitCId = '';
let serviceId = '';

describe('Allergy Check & Medical Record Publish Flow (TV3 / TV1-02)', () => {
  beforeAll(async () => {
    const docLogin = await request(app).post('/api/auth/login').send({
      email: 'long.doctor@antam.vn',
      password: '123456'
    });
    expect(docLogin.status).toBe(200);
    doctorToken = docLogin.body.data.token;
    doctorId = docLogin.body.data.user.doctorProfile.id;
    departmentId = docLogin.body.data.user.doctorProfile.departmentId;

    // Tạo bệnh nhân test có dị ứng Penicillin (SEVERE) và bệnh nền Loét dạ dày
    const reg = await request(app).post('/api/auth/register').send({
      email: `tv3.allergy.${TEST_STAMP}@antam.vn`,
      password: 'Password123!',
      fullName: 'Bệnh Nhân Dị Ứng Test TV3'
    });
    expect(reg.status).toBe(201);
    allergicPatientToken = reg.body.data.token;
    allergicPatientUserId = reg.body.data.user.id;
    allergicPatientId = reg.body.data.user.patientProfile.id;

    await prisma.patient.update({
      where: { id: allergicPatientId },
      data: {
        allergies: [{ name: 'Penicillin', severity: 'SEVERE', reaction: 'Sốc phản vệ' }],
        chronicConditions: [{ name: 'Loét dạ dày', diagnosedYear: 2022 }]
      }
    });

    const amox = await prisma.medicine.findUniqueOrThrow({ where: { code: 'TH-001' } });
    const ibuprofen = await prisma.medicine.findUniqueOrThrow({ where: { code: 'TH-003' } });
    const vitC = await prisma.medicine.findUniqueOrThrow({ where: { code: 'TH-010' } });
    amoxId = amox.id;
    ibuprofenId = ibuprofen.id;
    vitCId = vitC.id;

    const svc = await prisma.service.findFirst({ where: { isActive: true } });
    if (svc) {
      serviceId = svc.id;
    }

    const apt = await prisma.appointment.create({
      data: {
        appointmentCode: `LH-TV3-${TEST_STAMP}`,
        patientId: allergicPatientId,
        doctorId,
        departmentId,
        appointmentDate: new Date(`${FUTURE_TEST_DATE}T00:00:00.000Z`),
        session: 'MORNING',
        queueNumber: 1,
        estimatedTime: '07:30',
        status: 'IN_PROGRESS',
        startedAt: new Date()
      }
    });
    testAppointmentId = apt.id;
  });

  afterAll(async () => {
    if (createdInvoiceIds.length > 0) {
      await prisma.invoice.deleteMany({ where: { id: { in: createdInvoiceIds } } });
    }
    if (createdPrescriptionId) {
      await prisma.prescription.deleteMany({ where: { id: createdPrescriptionId } });
    }
    if (createdRecordId) {
      await prisma.medicalRecord.deleteMany({ where: { id: createdRecordId } });
    }
    if (testAppointmentId) {
      await prisma.appointment.deleteMany({ where: { id: testAppointmentId } });
    }
    if (allergicPatientUserId) {
      await prisma.notification.deleteMany({ where: { userId: allergicPatientUserId } });
    }
    if (allergicPatientId) {
      await prisma.patient.deleteMany({ where: { id: allergicPatientId } });
    }
    if (allergicPatientUserId) {
      await prisma.user.deleteMany({ where: { id: allergicPatientUserId } });
    }
    await prisma.$disconnect();
  });

  it('flags HIGH warning for Penicillin allergy and MODERATE warning for chronic condition contraindication', async () => {
    const res = await request(app)
      .post('/api/doctor/prescriptions/check-allergies')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        patientId: allergicPatientId,
        medicineIds: [amoxId, ibuprofenId, vitCId]
      });

    expect(res.status).toBe(200);
    expect(res.body.data.hasWarnings).toBe(true);

    const warnings: Array<{ medicineId: string; severity: string }> = res.body.data.warnings;
    const amoxWarn = warnings.find((w) => w.medicineId === amoxId);
    const ibuWarn = warnings.find((w) => w.medicineId === ibuprofenId);
    const vitCWarn = warnings.find((w) => w.medicineId === vitCId);

    expect(amoxWarn).toBeTruthy();
    expect(amoxWarn!.severity).toBe('HIGH');
    expect(ibuWarn).toBeTruthy();
    expect(ibuWarn!.severity).toBe('MODERATE');
    expect(vitCWarn).toBeUndefined();
  });

  it('saves draft medical record (JSONB + prescription) and publishes it into 2 separate invoices (HOSPITAL_FEE & PRESCRIPTION)', async () => {
    const saveRes = await request(app)
      .post('/api/doctor/records')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        appointmentId: testAppointmentId,
        symptoms: 'Sốt 38.5°C, đau họng',
        diagnosis: 'Viêm họng cấp',
        icdCode: 'J02.9',
        clinicalNotes: 'Khám tai mũi họng bình thường',
        treatmentPlan: 'Uống thuốc 5 ngày, nghỉ ngơi',
        specialtyResults: {
          examFindings: 'Họng đỏ nhẹ',
          imagingNotes: '',
          labOrders: [{ testName: 'Công thức máu', status: 'ORDERED' }]
        },
        ...(serviceId ? { orderedServiceIds: [serviceId] } : {}),
        prescription: {
          notes: 'Uống sau ăn',
          items: [
            {
              medicineId: vitCId,
              quantity: 10,
              dosage: '1 viên x 2 lần/ngày',
              frequency: 'Sáng - Tối',
              durationDays: 5
            }
          ]
        },
        publish: false
      });

    expect(saveRes.status).toBe(201);
    expect(saveRes.body.data.medicalRecord.status).toBe('DRAFT');
    createdRecordId = saveRes.body.data.medicalRecord.id;
    createdPrescriptionId = saveRes.body.data.prescription?.id ?? '';

    // Công bố kết quả khám -> tạo 2 hóa đơn tách biệt HOSPITAL_FEE & PRESCRIPTION
    const publishRes = await request(app)
      .post(`/api/doctor/records/${createdRecordId}/publish`)
      .set('Authorization', `Bearer ${doctorToken}`);

    expect(publishRes.status).toBe(200);
    expect(publishRes.body.data.medicalRecord.status).toBe('PUBLISHED');

    const invoices: Array<{ id: string; invoiceType: string }> = publishRes.body.data.invoices;
    expect(invoices.length).toBe(2);
    createdInvoiceIds = invoices.map((i) => i.id);
    expect(invoices.map((i) => i.invoiceType).sort()).toEqual([
      'HOSPITAL_FEE',
      'PRESCRIPTION'
    ]);

    // Bệnh nhân xem được kết quả đã công bố
    const patientRecRes = await request(app)
      .get('/api/patient/records')
      .set('Authorization', `Bearer ${allergicPatientToken}`);
    expect(patientRecRes.status).toBe(200);
    expect(
      patientRecRes.body.data.some((r: { id: string }) => r.id === createdRecordId)
    ).toBe(true);
  });
});
