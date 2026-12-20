import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { computeBedDays, estimateDeposit } from '../src/services/billing.service';
import {
  applyBhytCoverage,
  buildHospitalFeeItems,
  buildPrescriptionInvoiceItems,
  BHYT_CONSULTATION_PRICE
} from '../src/services/invoice.formatter';
import { verifyBhytCard } from '../src/utils/bhyt';

/**
 * Kiểm thử 4 mục ưu tiên cao trong bảng đối chiếu nghiệp vụ:
 *  1. Vai trò Thu ngân tách khỏi Điều dưỡng
 *  2. Thu tiền CLS trước khi thực hiện (xem full-clinical-workflow.test.ts)
 *  3. BHYT theo từng dòng + hạn thẻ thật
 *  4. Nội trú: tạm ứng, tiền giường theo ngày, quyết toán ra viện, hoàn ứng
 */

describe('A. Unit: BHYT theo từng dòng, hạn thẻ, ngày giường', () => {
  it('chỉ trừ BHYT trên dòng thuộc danh mục và theo giá BHYT', () => {
    const items = [
      ...buildHospitalFeeItems({ description: 'Phí khám', fee: 150_000 }, [
        { id: 's1', name: 'Công thức máu', unitPrice: 120_000, bhytCovered: true, bhytPrice: 90_000 },
        { id: 's2', name: 'Thay băng theo yêu cầu', unitPrice: 120_000, bhytCovered: false }
      ])
    ];
    const { items: out, insuranceDiscount } = applyBhytCoverage(items, 80);
    // Phí khám: 80% × giá khám BHYT; CLS: 80% × 90.000; dịch vụ ngoài danh mục: 0
    expect(out[0].bhytPayAmount).toBe(Math.round(BHYT_CONSULTATION_PRICE * 0.8));
    expect(out[1].bhytPayAmount).toBe(72_000);
    expect(out[2].bhytPayAmount).toBe(0);
    expect(insuranceDiscount).toBe(Math.round(BHYT_CONSULTATION_PRICE * 0.8) + 72_000);
  });

  it('thuốc ngoài danh mục BHYT bệnh nhân trả đủ', () => {
    const items = buildPrescriptionInvoiceItems(
      [
        { medicineId: 'm1', medicineName: 'Paracetamol', unit: 'Viên', quantity: 10, unitPrice: 1_000, lineTotal: 10_000 },
        { medicineId: 'm2', medicineName: 'Vitamin C', unit: 'Viên', quantity: 10, unitPrice: 2_000, lineTotal: 20_000 }
      ] as never,
      new Map([
        ['m1', { bhytCovered: true, bhytPrice: null }],
        ['m2', { bhytCovered: false, bhytPrice: null }]
      ])
    );
    const { insuranceDiscount } = applyBhytCoverage(items, 100);
    expect(insuranceDiscount).toBe(10_000);
  });

  it('kiểm tra hạn thẻ BHYT thật thay vì gán cứng 1/1 – 31/12', () => {
    const ok = verifyBhytCard('GD4791234567890', { validFrom: '2026-07-01', validTo: '2027-06-30', at: '2026-12-18' });
    expect(ok.valid).toBe(true);
    expect(ok.validTo).toBe('2027-06-30');
    expect(ok.expiryUnknown).toBe(false);

    const expired = verifyBhytCard('GD4791234567890', { validFrom: '2025-12-01', validTo: '2026-11-30', at: '2026-12-18' });
    expect(expired.valid).toBe(false);
    expect(expired.coverageRate).toBe(0);
    expect(expired.message).toContain('hết hạn');

    const notYet = verifyBhytCard('GD4791234567890', { validFrom: '2027-01-01', validTo: '2027-12-31', at: '2026-12-18' });
    expect(notYet.valid).toBe(false);

    const unknown = verifyBhytCard('GD4791234567890');
    expect(unknown.valid).toBe(true);
    expect(unknown.validTo).toBeNull();
    expect(unknown.expiryUnknown).toBe(true);
  });

  it('tính ngày giường = ngày ra − ngày vào; cùng ngày trên 4 giờ tính 1 ngày', () => {
    const seg = (from: string, to: string | null, rate = 300_000) => ({
      bedId: 'b',
      bedNumber: 'B',
      roomName: 'P',
      dailyRate: rate,
      bhytDailyRate: 255_300,
      from,
      to
    });
    // 15/12 09:00 → 18/12 10:00 (giờ VN) = 3 ngày
    const three = computeBedDays([seg('2026-12-15T02:00:00Z', null)], new Date('2026-12-18T03:00:00Z'));
    expect(three[0].days).toBe(3);

    // Chuyển giường 16/12: 1 ngày giường cũ + 2 ngày giường mới
    const moved = computeBedDays(
      [seg('2026-12-15T02:00:00Z', '2026-12-16T05:00:00Z'), seg('2026-12-16T05:00:00Z', null, 500_000)],
      new Date('2026-12-18T03:00:00Z')
    );
    expect(moved.map((m) => m.days)).toEqual([1, 2]);

    // Vào/ra trong ngày: 5 giờ → 1 ngày; 2 giờ → 0 ngày
    expect(computeBedDays([seg('2026-12-18T01:00:00Z', null)], new Date('2026-12-18T06:00:00Z'))[0].days).toBe(1);
    expect(computeBedDays([seg('2026-12-18T01:00:00Z', null)], new Date('2026-12-18T03:00:00Z'))[0].days).toBe(0);
  });

  it('tạm ứng dự kiến tối thiểu 1.000.000đ, làm tròn 100.000đ', () => {
    expect(estimateDeposit(300_000, 0, 255_300)).toBe(1_000_000);
    expect(estimateDeposit(800_000, 0, null)).toBe(2_400_000);
  });
});

describe('B. API: Thu ngân & tiền nội trú', () => {
  const STAMP = Date.now();
  let cashierToken = '';
  let nurseToken = '';
  let patientToken = '';
  let patientId = '';
  let patientUserId = '';
  let roomId = '';
  const bedIds: string[] = [];
  let stayId = '';

  beforeAll(async () => {
    const login = async (email: string) =>
      (await request(app).post('/api/auth/login').send({ email, password: '123456' })).body.data;
    cashierToken = (await login('thungan.lan@antam.vn')).token;
    nurseToken = (await login('mai.nurse@antam.vn')).token;

    const reg = await request(app).post('/api/auth/register').send({
      email: `billing.${STAMP}@antam.vn`,
      password: 'Password123!',
      fullName: 'Bệnh Nhân Nội Trú Test',
      phone: `093${String(STAMP).slice(-7)}`
    });
    expect(reg.status).toBe(201);
    patientToken = reg.body.data.token;
    patientUserId = reg.body.data.user.id;
    patientId = reg.body.data.user.patientProfile.id;

    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });
    const room = await prisma.room.create({
      data: {
        code: `W-TEST-${STAMP}`,
        name: `Phòng nội trú test ${STAMP}`,
        roomType: 'INPATIENT_WARD',
        departmentId: dept.id,
        bedDailyRate: 300_000,
        bhytBedDailyRate: 255_300
      }
    });
    roomId = room.id;
    for (const n of [1, 2]) {
      const bed = await prisma.bed.create({
        data: { bedNumber: `T-BILL-${n}-${STAMP}`, roomId: room.id, departmentId: dept.id }
      });
      bedIds.push(bed.id);
    }
  });

  afterAll(async () => {
    await prisma.bed.updateMany({ where: { id: { in: bedIds } }, data: { currentPatientId: null, status: 'AVAILABLE' } });
    await prisma.payment.deleteMany({ where: { patientId } });
    await prisma.invoice.deleteMany({ where: { patientId } });
    await prisma.inpatientStay.deleteMany({ where: { patientId } });
    await prisma.bed.deleteMany({ where: { id: { in: bedIds } } });
    await prisma.room.deleteMany({ where: { id: roomId } });
    await prisma.notification.deleteMany({ where: { userId: patientUserId } });
    await prisma.auditLog.deleteMany({ where: { entityId: stayId } });
    await prisma.patient.deleteMany({ where: { id: patientId } });
    await prisma.user.deleteMany({ where: { id: patientUserId } });
    await prisma.$disconnect();
  });

  it('chỉ vai trò CASHIER vào được cổng thu ngân; điều dưỡng không còn API thu tiền', async () => {
    const asNurse = await request(app).get('/api/cashier/invoices').set('Authorization', `Bearer ${nurseToken}`);
    expect(asNurse.status).toBe(403);
    const oldNurseApi = await request(app).get('/api/nurse/payments').set('Authorization', `Bearer ${nurseToken}`);
    expect(oldNurseApi.status).not.toBe(200);
    const asCashier = await request(app)
      .get('/api/cashier/invoices?type=INPATIENT_DEPOSIT')
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(asCashier.status).toBe(200);
    expect(asCashier.body.data.every((i: { invoiceType: string }) => i.invoiceType === 'INPATIENT_DEPOSIT')).toBe(true);
    const cashierOnNurse = await request(app).get('/api/nurse/beds').set('Authorization', `Bearer ${cashierToken}`);
    expect(cashierOnNurse.status).toBe(403);
  });

  it('xếp giường mở đợt nội trú và lập phiếu tạm ứng; thu ngân thu tạm ứng và tạm ứng bổ sung', async () => {
    const admit = await request(app)
      .post(`/api/nurse/beds/${bedIds[0]}/admit`)
      .set('Authorization', `Bearer ${nurseToken}`)
      .send({ patientId });
    expect(admit.status).toBe(200);

    const stay = await prisma.inpatientStay.findFirstOrThrow({ where: { patientId, status: 'ACTIVE' } });
    stayId = stay.id;
    const deposit = await prisma.invoice.findFirstOrThrow({
      where: { inpatientStayId: stay.id, invoiceType: 'INPATIENT_DEPOSIT' }
    });
    expect(deposit.status).toBe('UNPAID');
    expect(deposit.totalAmount).toBe(1_000_000);

    const confirm = await request(app)
      .post(`/api/cashier/payments/${deposit.id}/confirm`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ method: 'COUNTER_CASH' });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.payment.confirmedByNurseName).toBe('TN. Trần Thị Lan');

    const extra = await request(app)
      .post(`/api/cashier/inpatient-stays/${stay.id}/deposits`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ amount: 500_000 });
    expect(extra.status).toBe(201);
    expect(extra.body.data.bill.depositPaid).toBe(1_000_000);
    expect(extra.body.data.bill.depositPending).toBe(500_000);

    // Bệnh nhân thấy phiếu tạm ứng bổ sung và tự thanh toán qua VietQR
    const mine = await request(app)
      .get('/api/patient/invoices?type=INPATIENT_DEPOSIT&status=UNPAID')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(mine.status).toBe(200);
    expect(mine.body.data).toHaveLength(1);
    const pay = await request(app)
      .post(`/api/patient/invoices/${mine.body.data[0].id}/confirm-vietqr`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(pay.status).toBe(200);
  });

  it('chuyển giường và xuất viện: tính tiền giường theo ngày, cấn trừ tạm ứng, hoàn ứng phần dư', async () => {
    // Lùi thời điểm nhập viện về 2 ngày trước để có ngày giường
    const stay = await prisma.inpatientStay.findUniqueOrThrow({ where: { id: stayId } });
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
    const segs = stay.bedSegments as Array<Record<string, unknown>>;
    segs[0].from = twoDaysAgo.toISOString();
    await prisma.inpatientStay.update({
      where: { id: stayId },
      data: { admittedAt: twoDaysAgo, bedSegments: segs as never }
    });

    const transfer = await request(app)
      .post(`/api/nurse/beds/${bedIds[0]}/transfer`)
      .set('Authorization', `Bearer ${nurseToken}`)
      .send({ targetBedId: bedIds[1] });
    expect(transfer.status).toBe(200);

    const discharge = await request(app)
      .post(`/api/nurse/beds/${bedIds[1]}/discharge`)
      .set('Authorization', `Bearer ${nurseToken}`)
      .send({});
    expect(discharge.status).toBe(200);

    const detail = await request(app)
      .get(`/api/cashier/inpatient-stays/${stayId}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(detail.status).toBe(200);
    const d = detail.body.data;
    expect(d.bedSegments).toHaveLength(2);
    expect(d.bill.bedDays).toBe(2);

    const settlement = await prisma.invoice.findFirstOrThrow({
      where: { inpatientStayId: stayId, invoiceType: 'INPATIENT_SETTLEMENT' }
    });
    // 2 ngày × 300.000đ, không có BHYT; tạm ứng 1.500.000đ → cấn trừ 600.000đ, hoàn 900.000đ
    expect(settlement.subtotal).toBe(600_000);
    expect(settlement.insuranceDiscount).toBe(0);
    expect(settlement.depositApplied).toBe(600_000);
    expect(settlement.totalAmount).toBe(0);
    expect(settlement.status).toBe('PAID');
    expect(d.status).toBe('DISCHARGED');
    expect(d.refundAmount).toBe(900_000);
    expect(d.refundStatus).toBe('PENDING');

    const nurseRefund = await request(app)
      .post(`/api/cashier/inpatient-stays/${stayId}/refund`)
      .set('Authorization', `Bearer ${nurseToken}`)
      .send({});
    expect(nurseRefund.status).toBe(403);

    const refund = await request(app)
      .post(`/api/cashier/inpatient-stays/${stayId}/refund`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ method: 'COUNTER_CASH' });
    expect(refund.status).toBe(200);
    expect(refund.body.data.refundStatus).toBe('REFUNDED');
    expect(refund.body.data.status).toBe('SETTLED');

    const again = await request(app)
      .post(`/api/cashier/inpatient-stays/${stayId}/refund`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({});
    expect(again.status).toBe(409);
  });
});
