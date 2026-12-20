import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { AttemptLimiter, resetAllAuthLimiters } from '../src/utils/attempt-limiter';

const STAMP = Date.now();
const EMAIL = `test.security.${STAMP}@antam.vn`;
const PHONE = `0966${String(STAMP).slice(-6)}`;
const PASSWORD = 'Password123!';
const NEW_PASSWORD = 'NewPassword456!';

let userId: string | null = null;

async function login(password = PASSWORD) {
  return request(app).post('/api/auth/login').send({ email: EMAIL, password });
}

describe('Bảo mật đăng nhập: khóa tạm, thu hồi phiên, OTP', () => {
  beforeAll(async () => {
    resetAllAuthLimiters();
    const res = await request(app).post('/api/auth/register').send({
      email: EMAIL,
      password: PASSWORD,
      fullName: 'Kiểm Thử Bảo Mật',
      phone: PHONE
    });
    expect(res.status).toBe(201);
    userId = res.body.data.user.id;
  });

  beforeEach(() => resetAllAuthLimiters());

  afterAll(async () => {
    resetAllAuthLimiters();
    if (userId) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: userId } });
      await prisma.auditLog.deleteMany({ where: { entityType: 'AUTH_OTP', entityId: PHONE } });
      await prisma.patient.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it('AttemptLimiter khóa sau đủ số lần và mở lại khi hết thời gian khóa', () => {
    const limiter = new AttemptLimiter({ maxAttempts: 3, windowMs: 1000, lockMs: 5000, message: 'Khóa.' });
    const t0 = 1_000_000;
    expect(limiter.hit('k', t0)).toBe(false);
    expect(limiter.hit('k', t0 + 1)).toBe(false);
    expect(limiter.hit('k', t0 + 2)).toBe(true);
    expect(() => limiter.assertNotLocked('k', t0 + 10)).toThrow(/Khóa/);
    expect(() => limiter.assertNotLocked('k', t0 + 6000)).not.toThrow();
  });

  it('sai mật khẩu 5 lần thì khóa 15 phút (429), kể cả khi nhập đúng sau đó', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await login('sai-mat-khau');
      expect(res.status).toBe(401);
    }
    const locked = await login(PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);

    const audit = await prisma.auditLog.count({ where: { actorUserId: userId!, action: 'LOGIN_LOCKED' } });
    expect(audit).toBeGreaterThanOrEqual(1);
  });

  it('đăng nhập đúng sẽ xóa bộ đếm sai trước đó', async () => {
    for (let i = 0; i < 4; i++) await login('sai-mat-khau');
    expect((await login(PASSWORD)).status).toBe(200);
    for (let i = 0; i < 4; i++) await login('sai-mat-khau');
    expect((await login(PASSWORD)).status).toBe(200);
  });

  it('đăng xuất thu hồi token: gọi API bằng token cũ bị 401', async () => {
    const res = await login();
    const token = res.body.data.token as string;
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status).toBe(200);

    const out = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`);
    expect(out.status).toBe(200);

    const after = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(401);
  });

  it('đổi mật khẩu trả token mới và vô hiệu token cũ', async () => {
    const res = await login();
    const oldToken = res.body.data.token as string;

    const patch = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect(patch.status).toBe(200);
    const newToken = patch.body.data.token as string;
    expect(typeof newToken).toBe('string');

    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${oldToken}`)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${newToken}`)).status).toBe(200);

    // đổi lại để các bước sau dùng mật khẩu gốc
    const back = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${newToken}`)
      .send({ currentPassword: NEW_PASSWORD, newPassword: PASSWORD });
    expect(back.status).toBe(200);
  });

  it('tài khoản bị khóa thì token đang dùng cũng bị từ chối', async () => {
    const res = await login();
    const token = res.body.data.token as string;
    await prisma.user.update({ where: { id: userId! }, data: { isActive: false } });
    const blocked = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(blocked.status).toBe(401);
    await prisma.user.update({ where: { id: userId! }, data: { isActive: true } });
  });

  it('mỗi số điện thoại chỉ được yêu cầu 5 mã OTP trong 15 phút', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(app).post('/api/auth/otp/request').send({ phone: PHONE });
      expect(res.status).toBe(200);
    }
    const blocked = await request(app).post('/api/auth/otp/request').send({ phone: PHONE });
    expect(blocked.status).toBe(429);
  });

  it('nhập sai OTP nhiều lần (qua nhiều mã) thì khóa đăng nhập OTP', async () => {
    let otp = '';
    for (let round = 0; round < 2; round++) {
      const req = await request(app).post('/api/auth/otp/request').send({ phone: PHONE });
      expect(req.status).toBe(200);
      otp = req.body.data.demoOtp;
      for (let i = 0; i < 5; i++) {
        const wrong = String((Number(otp) + 1 + i) % 1_000_000).padStart(6, '0');
        await request(app).post('/api/auth/otp/verify').send({ phone: PHONE, otp: wrong });
      }
    }
    const req = await request(app).post('/api/auth/otp/request').send({ phone: PHONE });
    const right = await request(app).post('/api/auth/otp/verify').send({ phone: PHONE, otp: req.body.data.demoOtp });
    expect(right.status).toBe(429);
  });
});
