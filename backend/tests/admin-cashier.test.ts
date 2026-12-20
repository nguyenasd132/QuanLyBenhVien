import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { uniquePhone } from './helpers/unique-phone';

/** Giám đốc tạo / sửa / ngưng tài khoản thu ngân; doanh thu thực thu trừ tạm ứng đã hoàn. */
const STAMP = Date.now();
const email = `thungan.test.${STAMP}@antam.vn`;
let adminToken = '';
let cashierId = '';

describe('Quản lý thu ngân & doanh thu thực thu', () => {
  beforeAll(async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'admin@antam.vn', password: '123456' });
    adminToken = r.body.data.token;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { actorUserId: cashierId } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  });

  it('tạo thu ngân, đăng nhập được, trùng email bị chặn', async () => {
    const created = await request(app)
      .post('/api/admin/cashiers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email, password: 'ThuNgan@123', fullName: 'Đỗ Thị Thu Ngân', phone: uniquePhone() });
    expect(created.status).toBe(201);
    cashierId = created.body.data.id;

    const dup = await request(app)
      .post('/api/admin/cashiers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email, password: 'ThuNgan@123', fullName: 'Trùng Email' });
    expect(dup.status).toBe(409);

    const login = await request(app).post('/api/auth/login').send({ email, password: 'ThuNgan@123' });
    expect(login.status).toBe(200);
    expect(login.body.data.user.role).toBe('CASHIER');

    const list = await request(app).get('/api/admin/cashiers').set('Authorization', `Bearer ${adminToken}`);
    expect(list.body.data.some((c: { id: string }) => c.id === cashierId)).toBe(true);

    // Ngưng tài khoản: phiên cũ bị thu hồi, không đăng nhập lại được
    const off = await request(app).delete(`/api/admin/cashiers/${cashierId}`).set('Authorization', `Bearer ${adminToken}`);
    expect(off.status).toBe(200);
    const oldSession = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.data.token}`);
    expect(oldSession.status).toBe(401);
    const again = await request(app).post('/api/auth/login').send({ email, password: 'ThuNgan@123' });
    expect(again.status).not.toBe(200);
  });

  it('không phải quản trị thì không quản lý thu ngân', async () => {
    const nurse = await request(app).post('/api/auth/login').send({ email: 'mai.nurse@antam.vn', password: '123456' });
    const res = await request(app).get('/api/admin/cashiers').set('Authorization', `Bearer ${nurse.body.data.token}`);
    expect(res.status).toBe(403);
  });

  it('bảng điều khiển trả doanh thu thực thu đã trừ tạm ứng hoàn', async () => {
    const director = await request(app).post('/api/auth/login').send({ email: 'director@antam.vn', password: '123456' });
    const res = await request(app).get('/api/director/dashboard').set('Authorization', `Bearer ${director.body.data.token}`);
    expect(res.status).toBe(200);
    const r = res.body.data.revenueSummary;
    const refunded = await prisma.inpatientStay.aggregate({ where: { refundStatus: 'REFUNDED' }, _sum: { refundAmount: true } });
    expect(r.depositRefunds.total).toBe(refunded._sum.refundAmount ?? 0);
    expect(r.netTotalPaid).toBe(r.totalPaid - r.depositRefunds.total);
    expect(r.netTodayRevenue).toBe(r.todayRevenue - r.depositRefunds.today);
  });
});
