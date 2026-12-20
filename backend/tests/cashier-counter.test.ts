import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';

/**
 * Nghiệp vụ quầy Thu ngân bổ sung:
 *  - Lập phiếu thu dịch vụ lẻ tại quầy (BHYT theo từng dòng) và phiếu tạm ứng nội trú
 *  - Hủy hóa đơn chưa thu / hoàn phí hóa đơn đã thu, bắt buộc lý do và người duyệt
 */
describe('Thu ngân: lập phiếu thu tại quầy & hủy/hoàn phí', () => {
  const STAMP = Date.now();
  let cashierToken = '';
  let nurseToken = '';
  let patientId = '';
  let patientUserId = '';
  let serviceId = '';
  let servicePrice = 0;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    const login = async (email: string) =>
      (await request(app).post('/api/auth/login').send({ email, password: '123456' })).body.data;
    cashierToken = (await login('thungan.lan@antam.vn')).token;
    nurseToken = (await login('mai.nurse@antam.vn')).token;

    const reg = await request(app).post('/api/auth/register').send({
      email: `counter.${STAMP}@antam.vn`,
      password: 'Password123!',
      fullName: `Người Bệnh Quầy ${STAMP}`,
      phone: `094${String(STAMP).slice(-7)}`
    });
    expect(reg.status).toBe(201);
    patientUserId = reg.body.data.user.id;
    patientId = reg.body.data.user.patientProfile.id;

    const svc = await prisma.service.findFirstOrThrow({ where: { isActive: true, unitPrice: { gt: 0 } } });
    serviceId = svc.id;
    servicePrice = svc.unitPrice;
  });

  afterAll(async () => {
    await prisma.payment.deleteMany({ where: { patientId } });
    await prisma.invoice.deleteMany({ where: { patientId } });
    await prisma.notification.deleteMany({ where: { userId: patientUserId } });
    await prisma.patient.deleteMany({ where: { id: patientId } });
    await prisma.user.deleteMany({ where: { id: patientUserId } });
    await prisma.$disconnect();
  });

  it('tra cứu người bệnh và danh mục dịch vụ; điều dưỡng không vào được', async () => {
    const found = await request(app)
      .get(`/api/cashier/patients?search=${encodeURIComponent(`Quầy ${STAMP}`)}`)
      .set(auth(cashierToken));
    expect(found.status).toBe(200);
    expect(found.body.data).toHaveLength(1);
    expect(found.body.data[0].id).toBe(patientId);
    expect(found.body.data[0].activeStay).toBeNull();

    const tooShort = await request(app).get('/api/cashier/patients?search=a').set(auth(cashierToken));
    expect(tooShort.status).toBe(400);

    const services = await request(app).get('/api/cashier/services').set(auth(cashierToken));
    expect(services.status).toBe(200);
    expect(services.body.data.length).toBeGreaterThan(0);

    const asNurse = await request(app).get('/api/cashier/services').set(auth(nurseToken));
    expect(asNurse.status).toBe(403);
  });

  it('lập phiếu dịch vụ lẻ tại quầy: loại SERVICE_FEE, mã DV, chưa thu, ghi người lập', async () => {
    const res = await request(app)
      .post('/api/cashier/invoices')
      .set(auth(cashierToken))
      .send({ kind: 'SERVICE', patientId, items: [{ serviceId, quantity: 2 }], notes: 'Khách yêu cầu' });
    expect(res.status).toBe(201);
    const inv = res.body.data;
    expect(inv.invoiceType).toBe('SERVICE_FEE');
    expect(inv.invoiceCode.startsWith('DV')).toBe(true);
    expect(inv.status).toBe('UNPAID');
    expect(inv.subtotal).toBe(servicePrice * 2);
    expect(inv.notes).toBe('Khách yêu cầu');
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(row.createdByUserId).toBeTruthy();
  });

  it('không lập phiếu tạm ứng khi người bệnh chưa có đợt nội trú', async () => {
    const res = await request(app)
      .post('/api/cashier/invoices')
      .set(auth(cashierToken))
      .send({ kind: 'DEPOSIT', patientId, amount: 1_000_000 });
    expect(res.status).toBe(409);
    expect(res.body.code ?? res.body.error?.code).toBe('NO_ACTIVE_STAY');

    const tooSmall = await request(app)
      .post('/api/cashier/invoices')
      .set(auth(cashierToken))
      .send({ kind: 'DEPOSIT', patientId, amount: 50_000 });
    expect(tooSmall.status).toBe(400);
  });

  it('hủy hóa đơn chưa thu: bắt buộc lý do và người duyệt, không hủy hai lần', async () => {
    const created = await request(app)
      .post('/api/cashier/invoices')
      .set(auth(cashierToken))
      .send({ kind: 'SERVICE', patientId, items: [{ serviceId, quantity: 1 }] });
    const id = created.body.data.id;

    const noReason = await request(app).post(`/api/cashier/invoices/${id}/cancel`).set(auth(cashierToken)).send({});
    expect(noReason.status).toBe(400);

    const ok = await request(app)
      .post(`/api/cashier/invoices/${id}/cancel`)
      .set(auth(cashierToken))
      .send({ reason: 'Lập nhầm dịch vụ', approvedBy: 'KT trưởng Nguyễn Hòa' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe('CANCELLED');
    expect(ok.body.data.cancelReason).toBe('Lập nhầm dịch vụ');
    expect(ok.body.data.approvedBy).toBe('KT trưởng Nguyễn Hòa');
    expect(ok.body.data.refundAmount).toBe(0);

    const again = await request(app)
      .post(`/api/cashier/invoices/${id}/cancel`)
      .set(auth(cashierToken))
      .send({ reason: 'Hủy lần hai', approvedBy: 'KT trưởng' });
    expect(again.status).toBe(409);
  });

  it('hoàn phí hóa đơn đã thu: cần hình thức hoàn, ghi số tiền hoàn', async () => {
    const created = await request(app)
      .post('/api/cashier/invoices')
      .set(auth(cashierToken))
      .send({ kind: 'SERVICE', patientId, items: [{ serviceId, quantity: 1 }] });
    const id = created.body.data.id;
    const total = created.body.data.totalAmount;

    const paid = await request(app)
      .post(`/api/cashier/payments/${id}/confirm`)
      .set(auth(cashierToken))
      .send({ method: 'COUNTER_CASH' });
    expect(paid.status).toBe(200);

    const noMethod = await request(app)
      .post(`/api/cashier/invoices/${id}/cancel`)
      .set(auth(cashierToken))
      .send({ reason: 'Người bệnh không làm dịch vụ', approvedBy: 'KT trưởng' });
    expect(noMethod.status).toBe(400);

    const nurse = await request(app)
      .post(`/api/cashier/invoices/${id}/cancel`)
      .set(auth(nurseToken))
      .send({ reason: 'Người bệnh không làm dịch vụ', approvedBy: 'KT trưởng', refundMethod: 'COUNTER_CASH' });
    expect(nurse.status).toBe(403);

    const refund = await request(app)
      .post(`/api/cashier/invoices/${id}/cancel`)
      .set(auth(cashierToken))
      .send({ reason: 'Người bệnh không làm dịch vụ', approvedBy: 'KT trưởng', refundMethod: 'COUNTER_CASH' });
    expect(refund.status).toBe(200);
    expect(refund.body.data.status).toBe('CANCELLED');
    expect(refund.body.data.refundAmount).toBe(total);
    expect(refund.body.data.refundMethod).toBe('COUNTER_CASH');
    expect(refund.body.data.refundedAt).toBeTruthy();

    const audit = await prisma.auditLog.findFirst({ where: { entityId: id, action: 'REFUND_INVOICE' } });
    expect(audit).not.toBeNull();
  });

  it('không hủy được hóa đơn không tồn tại', async () => {
    const res = await request(app)
      .post('/api/cashier/invoices/00000000-0000-0000-0000-000000000000/cancel')
      .set(auth(cashierToken))
      .send({ reason: 'Không tồn tại', approvedBy: 'KT trưởng' });
    expect(res.status).toBe(404);
  });
});
