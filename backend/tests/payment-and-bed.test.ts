import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { BedAssignmentHistoryJson } from '../src/types';

const TEST_STAMP = Date.now();
const TEST_DATE = new Date('2099-11-30T00:00:00.000Z');

let nurseToken = '';
let cashierToken = '';
let patientToken = '';
let patientUserId = '';
let patientId = '';
let doctorId = '';
let departmentId = '';

let testMedicineId = '';
let testBed1Id = '';
let testBed2Id = '';
let testAppointment1Id = '';
let testAppointment2Id = '';
let testRecord1Id = '';
let testRecord2Id = '';
let testRx1Id = '';
let testRxInsufficientId = '';
let testInvoiceId = '';

describe('Payment, Pharmacy Dispense & Bed Management API (TV4-04 & TV4-05)', () => {
  beforeAll(async () => {
    const nurseLogin = await request(app).post('/api/auth/login').send({
      email: 'mai.nurse@antam.vn',
      password: '123456'
    });
    expect(nurseLogin.status).toBe(200);
    nurseToken = nurseLogin.body.data.token;

    const cashierLogin = await request(app).post('/api/auth/login').send({
      email: 'thungan.lan@antam.vn',
      password: '123456'
    });
    expect(cashierLogin.status).toBe(200);
    cashierToken = cashierLogin.body.data.token;

    const regPatient = await request(app).post('/api/auth/register').send({
      email: `tv4.test.${TEST_STAMP}@antam.vn`,
      password: 'Password123!',
      fullName: 'Bệnh Nhân Test TV4'
    });
    expect(regPatient.status).toBe(201);
    patientToken = regPatient.body.data.token;
    patientUserId = regPatient.body.data.user.id;
    patientId = regPatient.body.data.user.patientProfile.id;

    const doctor = await prisma.doctor.findFirstOrThrow({
      where: { user: { isActive: true } },
      select: { id: true, departmentId: true }
    });
    doctorId = doctor.id;
    departmentId = doctor.departmentId;

    const wardRoom = await prisma.room.findFirstOrThrow({
      select: { id: true, departmentId: true }
    });

    const med = await prisma.medicine.create({
      data: {
        code: `MED-TEST-${TEST_STAMP}`,
        name: `Thuốc Test TV4 ${TEST_STAMP}`,
        genericName: 'Paracetamol Test',
        unit: 'Viên',
        unitPrice: 5000,
        stockQuantity: 10
      }
    });
    testMedicineId = med.id;

    const bed1 = await prisma.bed.create({
      data: {
        bedNumber: `T-BED-1-${TEST_STAMP}`,
        roomId: wardRoom.id,
        departmentId: wardRoom.departmentId,
        status: 'AVAILABLE'
      }
    });
    testBed1Id = bed1.id;

    const bed2 = await prisma.bed.create({
      data: {
        bedNumber: `T-BED-2-${TEST_STAMP}`,
        roomId: wardRoom.id,
        departmentId: wardRoom.departmentId,
        status: 'AVAILABLE'
      }
    });
    testBed2Id = bed2.id;

    const apt1 = await prisma.appointment.create({
      data: {
        appointmentCode: `LH-TV4-1-${TEST_STAMP}`,
        patientId,
        doctorId,
        departmentId,
        appointmentDate: TEST_DATE,
        session: 'MORNING',
        queueNumber: 901,
        estimatedTime: '09:00',
        status: 'COMPLETED'
      }
    });
    testAppointment1Id = apt1.id;

    const apt2 = await prisma.appointment.create({
      data: {
        appointmentCode: `LH-TV4-2-${TEST_STAMP}`,
        patientId,
        doctorId,
        departmentId,
        appointmentDate: TEST_DATE,
        session: 'AFTERNOON',
        queueNumber: 902,
        estimatedTime: '14:00',
        status: 'COMPLETED'
      }
    });
    testAppointment2Id = apt2.id;

    const rec1 = await prisma.medicalRecord.create({
      data: {
        recordCode: `BA-TV4-1-${TEST_STAMP}`,
        appointmentId: testAppointment1Id,
        patientId,
        doctorId,
        diagnosis: 'Viêm họng cấp test',
        status: 'PUBLISHED',
        publishedAt: new Date()
      }
    });
    testRecord1Id = rec1.id;

    const rx1 = await prisma.prescription.create({
      data: {
        prescriptionCode: `DT-TV4-1-${TEST_STAMP}`,
        medicalRecordId: testRecord1Id,
        patientId,
        doctorId,
        totalAmount: 20000,
        status: 'PENDING_PAYMENT',
        items: [
          {
            id: 'rx-item-1',
            medicineId: testMedicineId,
            medicineCode: med.code,
            medicineName: med.name,
            genericName: med.genericName,
            unit: med.unit,
            quantity: 4,
            dosage: '1 viên/lần',
            frequency: '2 lần/ngày',
            durationDays: 2,
            instructions: 'Uống sau ăn',
            unitPrice: 5000,
            lineTotal: 20000
          }
        ]
      }
    });
    testRx1Id = rx1.id;

    const inv = await prisma.invoice.create({
      data: {
        invoiceCode: `HD-TV4-1-${TEST_STAMP}`,
        patientId,
        appointmentId: testAppointment1Id,
        prescriptionId: testRx1Id,
        invoiceType: 'PRESCRIPTION',
        subtotal: 20000,
        insuranceDiscount: 0,
        totalAmount: 20000,
        status: 'UNPAID',
        items: [
          {
            id: 'inv-item-1',
            serviceId: null,
            medicineId: testMedicineId,
            description: `${med.name} x 4`,
            quantity: 4,
            unitPrice: 5000,
            lineTotal: 20000
          }
        ]
      }
    });
    testInvoiceId = inv.id;

    // Đơn thuốc thứ 2 ở trạng thái PAID nhưng yêu cầu 25 viên (> tồn kho 10 viên) để test 409 INSUFFICIENT_STOCK
    const rec2 = await prisma.medicalRecord.create({
      data: {
        recordCode: `BA-TV4-2-${TEST_STAMP}`,
        appointmentId: testAppointment2Id,
        patientId,
        doctorId,
        diagnosis: 'Test thiếu tồn kho thuốc',
        status: 'PUBLISHED',
        publishedAt: new Date()
      }
    });
    testRecord2Id = rec2.id;

    const rx2 = await prisma.prescription.create({
      data: {
        prescriptionCode: `DT-TV4-2-${TEST_STAMP}`,
        medicalRecordId: testRecord2Id,
        patientId,
        doctorId,
        totalAmount: 125000,
        status: 'PAID',
        items: [
          {
            id: 'rx-item-2',
            medicineId: testMedicineId,
            medicineCode: med.code,
            medicineName: med.name,
            genericName: med.genericName,
            unit: med.unit,
            quantity: 25,
            dosage: '1 viên/lần',
            frequency: '2 lần/ngày',
            durationDays: 12,
            instructions: null,
            unitPrice: 5000,
            lineTotal: 125000
          }
        ]
      }
    });
    testRxInsufficientId = rx2.id;
  });

  afterAll(async () => {
    const invoiceIds = [testInvoiceId].filter(Boolean);
    const rxIds = [testRx1Id, testRxInsufficientId].filter(Boolean);
    const recIds = [testRecord1Id, testRecord2Id].filter(Boolean);
    const aptIds = [testAppointment1Id, testAppointment2Id].filter(Boolean);
    const bedIds = [testBed1Id, testBed2Id].filter(Boolean);

    if (invoiceIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          entityId: { in: [...invoiceIds, ...rxIds] }
        }
      });
      await prisma.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
      await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
    }
    if (rxIds.length > 0) {
      await prisma.prescription.deleteMany({ where: { id: { in: rxIds } } });
    }
    if (recIds.length > 0) {
      await prisma.medicalRecord.deleteMany({ where: { id: { in: recIds } } });
    }
    if (aptIds.length > 0) {
      await prisma.appointment.deleteMany({ where: { id: { in: aptIds } } });
    }
    if (bedIds.length > 0) {
      await prisma.bed.deleteMany({ where: { id: { in: bedIds } } });
    }
    if (testMedicineId) {
      await prisma.medicine.deleteMany({ where: { id: testMedicineId } });
    }
    if (patientUserId) {
      await prisma.notification.deleteMany({ where: { userId: patientUserId } });
    }
    if (patientId) {
      // Đợt nội trú + phiếu tạm ứng/quyết toán sinh ra khi xếp giường và xuất viện
      await prisma.payment.deleteMany({ where: { patientId } });
      await prisma.invoice.deleteMany({ where: { patientId } });
      await prisma.inpatientStay.deleteMany({ where: { patientId } });
      await prisma.patient.deleteMany({ where: { id: patientId } });
    }
    if (patientUserId) {
      await prisma.user.deleteMany({ where: { id: patientUserId } });
    }

    await prisma.$disconnect();
  });

  describe('TV4-04 Patient QR Payment & Nurse Atomic Cashier', () => {
    it('allows patient to view invoices/QR and submit payment -> PENDING_VERIFICATION', async () => {
      const listInv = await request(app)
        .get('/api/patient/invoices?type=PRESCRIPTION')
        .set('Authorization', `Bearer ${patientToken}`);
      expect(listInv.status).toBe(200);
      expect(listInv.body.data.length).toBe(1);
      expect(listInv.body.data[0].id).toBe(testInvoiceId);

      const detailInv = await request(app)
        .get(`/api/patient/invoices/${testInvoiceId}`)
        .set('Authorization', `Bearer ${patientToken}`);
      expect(detailInv.status).toBe(200);
      expect(detailInv.body.data.id).toBe(testInvoiceId);
      expect(detailInv.body.data.totalAmount).toBe(20000);

      const createPay = await request(app)
        .post('/api/patient/payments')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({ invoiceId: testInvoiceId, method: 'QR_TRANSFER' });

      expect(createPay.status).toBe(201);
      expect(createPay.body.data.invoice.status).toBe('PENDING_VERIFICATION');
      expect(createPay.body.data.payment.status).toBe('PENDING');
      expect(createPay.body.data.qrInfo.amount).toBe(20000);
      expect(createPay.body.data.payment.qrReference).toContain('ANTAM|VCB|');

      const payHistory = await request(app)
        .get('/api/patient/payments')
        .set('Authorization', `Bearer ${patientToken}`);
      expect(payHistory.status).toBe(200);
      expect(payHistory.body.data.length).toBe(1);
    });

    it('rejects invalid QR payment back to UNPAID, then atomically confirms payment and unlocks prescription', async () => {
      // 1. Điều dưỡng từ chối lần đầu -> payment REJECTED, invoice quay lại UNPAID
      const rejectRes = await request(app)
        .post(`/api/cashier/payments/${testInvoiceId}/reject`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ reason: 'Chưa thấy biến động số dư' });

      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.invoice.status).toBe('UNPAID');
      expect(rejectRes.body.data.payment.status).toBe('REJECTED');

      // 2. Trong lúc chưa thanh toán, không thể cấp phát thuốc -> 409 CONFLICT
      const blockedDispense = await request(app)
        .post(`/api/nurse/prescriptions/${testRx1Id}/dispense`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(blockedDispense.status).toBe(409);
      expect(blockedDispense.body.error.code).toBe('CONFLICT');

      // 3. Bệnh nhân gửi lại thanh toán tiền mặt -> điều dưỡng xác nhận nguyên tử
      const rePay = await request(app)
        .post('/api/patient/payments')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({ invoiceId: testInvoiceId, method: 'COUNTER_CASH' });
      expect(rePay.status).toBe(201);
      const pendingPaymentId = rePay.body.data.payment.id;

      const confirmRes = await request(app)
        .post(`/api/cashier/payments/${pendingPaymentId}/confirm`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({ notes: 'Đã thu đủ 20.000đ tiền mặt' });

      expect(confirmRes.status).toBe(200);
      expect(confirmRes.body.data.invoice.status).toBe('PAID');
      expect(confirmRes.body.data.payment.status).toBe('CONFIRMED');

      // Đơn thuốc liên kết phải tự động mở khóa sang PAID
      const unlockedRx = await prisma.prescription.findUniqueOrThrow({
        where: { id: testRx1Id }
      });
      expect(unlockedRx.status).toBe('PAID');

      // AuditLog CONFIRM_PAYMENT phải được tạo
      const audit = await prisma.auditLog.findFirst({
        where: { entityId: testInvoiceId, action: 'CONFIRM_PAYMENT' }
      });
      expect(audit).toBeTruthy();

      // Chặn xác nhận trùng lần 2 -> 409 CONFLICT
      const dupConfirm = await request(app)
        .post(`/api/cashier/payments/${testInvoiceId}/confirm`)
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({});
      expect(dupConfirm.status).toBe(409);
    });
  });

  describe('TV4-05 Pharmacy Dispense & Inpatient Bed Lifecycle', () => {
    it('blocks dispense when stock is insufficient (409 INSUFFICIENT_STOCK), then dispenses PAID rx and decrements stock', async () => {
      // 1. Đơn yêu cầu 25 viên nhưng tồn kho chỉ có 10 -> 409 INSUFFICIENT_STOCK, tồn kho giữ nguyên 10
      const insufficientRes = await request(app)
        .post(`/api/nurse/prescriptions/${testRxInsufficientId}/dispense`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(insufficientRes.status).toBe(409);
      expect(insufficientRes.body.error.code).toBe('INSUFFICIENT_STOCK');

      const medBefore = await prisma.medicine.findUniqueOrThrow({
        where: { id: testMedicineId }
      });
      expect(medBefore.stockQuantity).toBe(10);

      // 2. Cấp phát đơn đã thanh toán (4 viên) -> DISPENSED và tồn kho còn 6
      const dispenseRes = await request(app)
        .post(`/api/nurse/prescriptions/${testRx1Id}/dispense`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(dispenseRes.status).toBe(200);
      expect(dispenseRes.body.data.status).toBe('DISPENSED');

      const medAfter = await prisma.medicine.findUniqueOrThrow({
        where: { id: testMedicineId }
      });
      expect(medAfter.stockQuantity).toBe(6);

      // 3. Chặn cấp phát lại đơn đã phát -> 409 CONFLICT
      const dupDispense = await request(app)
        .post(`/api/nurse/prescriptions/${testRx1Id}/dispense`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(dupDispense.status).toBe(409);
    });

    it('manages full bed lifecycle: admit -> block double-admit -> transfer -> block maintenance -> discharge -> status toggle', async () => {
      // 1. Nhập viện vào giường 1
      const admitRes = await request(app)
        .post(`/api/nurse/beds/${testBed1Id}/admit`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ patientId, notes: 'Nhập viện theo dõi' });

      expect(admitRes.status).toBe(200);
      expect(admitRes.body.data.status).toBe('OCCUPIED');
      expect(admitRes.body.data.currentPatient.id).toBe(patientId);

      // 2. Chặn xếp cùng bệnh nhân vào giường 2 khi đang nằm giường 1 -> 409 CONFLICT
      const doubleAdmitRes = await request(app)
        .post(`/api/nurse/beds/${testBed2Id}/assign`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ patientId });
      expect(doubleAdmitRes.status).toBe(409);

      // 3. Chặn đưa giường đang có người nằm sang MAINTENANCE -> 409 CONFLICT
      const occupiedMaintRes = await request(app)
        .patch(`/api/nurse/beds/${testBed1Id}/status`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ status: 'MAINTENANCE' });
      expect(occupiedMaintRes.status).toBe(409);

      // 4. Chuyển giường từ giường 1 sang giường 2
      const transferRes = await request(app)
        .post(`/api/nurse/beds/${testBed1Id}/transfer`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ targetBedId: testBed2Id, notes: 'Chuyển sang phòng yên tĩnh hơn' });

      expect(transferRes.status).toBe(200);
      expect(transferRes.body.data.id).toBe(testBed2Id);
      expect(transferRes.body.data.status).toBe('OCCUPIED');
      expect(transferRes.body.data.currentPatient.id).toBe(patientId);

      const sourceBedRow = await prisma.bed.findUniqueOrThrow({ where: { id: testBed1Id } });
      expect(sourceBedRow.status).toBe('AVAILABLE');
      expect(sourceBedRow.currentPatientId).toBeNull();
      const sourceHist = sourceBedRow.assignmentHistory as unknown as BedAssignmentHistoryJson[];
      expect(sourceHist.some((h) => h.action === 'ADMIT')).toBe(true);
      expect(sourceHist.some((h) => h.action === 'TRANSFER_OUT')).toBe(true);

      // 5. Xuất viện từ giường 2
      const dischargeRes = await request(app)
        .post(`/api/nurse/beds/${testBed2Id}/discharge`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ notes: 'Bệnh nhân ổn định, cho xuất viện' });

      expect(dischargeRes.status).toBe(200);
      expect(dischargeRes.body.data.status).toBe('AVAILABLE');
      expect(dischargeRes.body.data.currentPatient).toBeNull();

      const targetBedRow = await prisma.bed.findUniqueOrThrow({ where: { id: testBed2Id } });
      const targetHist = targetBedRow.assignmentHistory as unknown as BedAssignmentHistoryJson[];
      expect(targetHist.some((h) => h.action === 'TRANSFER_IN')).toBe(true);
      expect(targetHist.some((h) => h.action === 'DISCHARGE')).toBe(true);

      // 6. Chuyển giường trống sang MAINTENANCE rồi trả về AVAILABLE
      const maintRes = await request(app)
        .patch(`/api/nurse/beds/${testBed1Id}/status`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ status: 'MAINTENANCE', notes: 'Khử khuẩn định kỳ' });
      expect(maintRes.status).toBe(200);
      expect(maintRes.body.data.status).toBe('MAINTENANCE');

      const availRes = await request(app)
        .patch(`/api/nurse/beds/${testBed1Id}/status`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ status: 'AVAILABLE' });
      expect(availRes.status).toBe(200);
      expect(availRes.body.data.status).toBe('AVAILABLE');
    });
  });
});
