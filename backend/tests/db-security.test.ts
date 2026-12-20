import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { resetAllAuthLimiters } from '../src/utils/attempt-limiter';

const STAMP = Date.now();
const EMAIL = `Test.DbSec.${STAMP}@AnTam.VN`;
const PHONE = `0977${String(STAMP).slice(-6)}`;
const PASSWORD = 'Password123!';

let userId: string | null = null;
const extraUserIds: string[] = [];

async function requestOtp() {
  const res = await request(app).post('/api/auth/otp/request').send({ phone: PHONE });
  expect(res.status).toBe(200);
  return res.body.data.demoOtp as string;
}

function wrongCode(otp: string, i: number) {
  return String((Number(otp) + 1 + i) % 1_000_000).padStart(6, '0');
}

describe('Bảo mật CSDL: OTP bảng riêng, SĐT và email duy nhất', () => {
  beforeAll(async () => {
    resetAllAuthLimiters();
    const res = await request(app).post('/api/auth/register').send({
      email: EMAIL,
      password: PASSWORD,
      fullName: 'Kiểm Thử CSDL',
      phone: PHONE
    });
    expect(res.status).toBe(201);
    userId = res.body.data.user.id;
  });

  beforeEach(() => resetAllAuthLimiters());

  afterAll(async () => {
    resetAllAuthLimiters();
    const ids = [userId, ...extraUserIds].filter(Boolean) as string[];
    await prisma.otpChallenge.deleteMany({ where: { userId: { in: ids } } });
    await prisma.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
    await prisma.auditLog.deleteMany({ where: { entityType: 'AUTH_OTP', entityId: PHONE } });
    await prisma.patient.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it('email được lưu chữ thường; đăng nhập không phân biệt hoa/thường', async () => {
    const user = await prisma.user.findUnique({ where: { id: userId! } });
    expect(user!.email).toBe(EMAIL.toLowerCase());
    const res = await request(app).post('/api/auth/login').send({ email: EMAIL.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('SĐT đã dùng (viết dạng +84) không đăng ký được tài khoản thứ hai', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: `test.dbsec2.${STAMP}@antam.vn`,
      password: PASSWORD,
      fullName: 'Người Nhà',
      phone: `+84 ${PHONE.slice(1, 4)} ${PHONE.slice(4)}`
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PHONE_ALREADY_USED');
  });

  it('DB chặn trùng SĐT kể cả khi ghi thẳng (unique phone_normalized do trigger tính)', async () => {
    await expect(
      prisma.user.create({
        data: {
          email: `test.dbsec3.${STAMP}@antam.vn`,
          passwordHash: 'x',
          fullName: 'Ghi thẳng',
          phone: `${PHONE.slice(0, 4)}.${PHONE.slice(4, 7)}.${PHONE.slice(7)}`,
          role: 'PATIENT'
        }
      })
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('OTP lưu ở bảng xac_thuc_otp bằng HMAC, nhật ký hệ thống không chứa mã băm', async () => {
    const otp = await requestOtp();
    const challenge = await prisma.otpChallenge.findFirst({
      where: { phone: PHONE },
      orderBy: { createdAt: 'desc' }
    });
    expect(challenge).not.toBeNull();
    const plainSha = crypto.createHash('sha256').update(`${PHONE}:${otp}`).digest('hex');
    expect(challenge!.codeHash).not.toBe(plainSha);
    expect(challenge!.codeHash).not.toContain(otp);

    const logs = await prisma.auditLog.findMany({ where: { entityType: 'AUTH_OTP', entityId: PHONE } });
    expect(logs.length).toBeGreaterThan(0);
    for (const log of logs) {
      expect(JSON.stringify(log.metadata)).not.toContain('codeHash');
    }
  });

  it('gửi song song nhiều mã sai không vượt quá 5 lượt thử cho một mã OTP', async () => {
    const otp = await requestOtp();
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        request(app).post('/api/auth/otp/verify').send({ phone: PHONE, otp: wrongCode(otp, i) })
      )
    );
    const challenge = await prisma.otpChallenge.findFirst({ where: { phone: PHONE }, orderBy: { createdAt: 'desc' } });
    expect(challenge!.attempts).toBeLessThanOrEqual(5);

    // Hết 5 lượt thì nhập đúng cũng không được (phải xin mã mới)
    resetAllAuthLimiters();
    const right = await request(app).post('/api/auth/otp/verify').send({ phone: PHONE, otp });
    if (challenge!.attempts === 5) {
      expect(right.status).toBe(401);
    }
  });

  it('mã OTP đúng chỉ dùng được một lần, kể cả khi gửi đồng thời', async () => {
    const otp = await requestOtp();
    const results = await Promise.all(
      Array.from({ length: 3 }, () => request(app).post('/api/auth/otp/verify').send({ phone: PHONE, otp }))
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('xin mã mới làm mã cũ hết hiệu lực', async () => {
    const first = await requestOtp();
    const second = await requestOtp();
    if (first === second) return;
    const old = await request(app).post('/api/auth/otp/verify').send({ phone: PHONE, otp: first });
    expect(old.status).toBe(401);
    const ok = await request(app).post('/api/auth/otp/verify').send({ phone: PHONE, otp: second });
    expect(ok.status).toBe(200);
  });
});
