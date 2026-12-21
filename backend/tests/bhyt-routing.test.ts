import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { computeBhytBenefit, defaultReferralValidUntil, routingLevelRate } from '../src/utils/bhyt-routing';
import { uniquePhone } from './helpers/unique-phone';

/**
 * Tuyến BHYT (Luật BHYT sửa đổi 2024) & giấy chuyển tuyến.
 */
describe('Quy tắc mức hưởng theo tuyến', () => {
  it('đăng ký ban đầu / chuyển tuyến / cấp cứu được hưởng đủ mức thẻ', () => {
    for (const routing of ['DANG_KY_BAN_DAU', 'CHUYEN_TUYEN', 'CAP_CUU', 'BENH_HIEM'] as const) {
      expect(computeBhytBenefit({ cardRate: 80, routing, level: 'CHUYEN_SAU' }).effectiveRate).toBe(80);
    }
  });

  it('tự đến: cấp cơ bản ngoại trú 50%, nội trú 100%; cấp chuyên sâu ngoại trú 50%, nội trú 40%', () => {
    expect(routingLevelRate('TU_DEN', 'BAN_DAU', false)).toBe(100);
    expect(routingLevelRate('TU_DEN', 'CO_BAN', false)).toBe(50);
    expect(routingLevelRate('TU_DEN', 'CO_BAN', true)).toBe(100);
    expect(routingLevelRate('TU_DEN', 'CHUYEN_SAU', false)).toBe(50);
    expect(routingLevelRate('TU_DEN', 'CHUYEN_SAU', true)).toBe(40);
    expect(computeBhytBenefit({ cardRate: 80, routing: 'TU_DEN', level: 'CO_BAN' }).effectiveRate).toBe(40);
    expect(computeBhytBenefit({ cardRate: 95, routing: 'TU_DEN', level: 'CHUYEN_SAU', inpatient: true }).effectiveRate).toBe(38);
  });

  it('hạn giấy chuyển tuyến mặc định: mạn tính đến 31/12, thường 10 ngày', () => {
    expect(defaultReferralValidUntil('2026-03-05', true)).toBe('2026-12-31');
    expect(defaultReferralValidUntil('2026-12-25', false)).toBe('2027-01-04');
  });
});

const TEST_DATE = '2099-10-15';
const STAMP = Date.now();
let nurseToken = '';
let doctorToken = '';
let doctorId = '';
let patientId = '';
let patientUserId = '';
let patientEmail = '';
const createdAppointmentIds: string[] = [];

describe('API tuyến BHYT & giấy chuyển tuyến', () => {
  beforeAll(async () => {
    const [nurse, doctor] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'mai.nurse@antam.vn', password: '123456' }),
      request(app).post('/api/auth/login').send({ email: 'long.doctor@antam.vn', password: '123456' })
    ]);
    nurseToken = nurse.body.data.token;
    doctorToken = doctor.body.data.token;
    const doc = await prisma.doctor.findFirst({ where: { user: { isActive: true } }, select: { id: true } });
    doctorId = doc!.id;

    patientEmail = `bhyt.route.${STAMP}@antam.vn`;
    const user = await prisma.user.create({
      data: {
        email: patientEmail,
        passwordHash: await bcrypt.hash('123456', 4),
        fullName: 'Lê Thị Tuyến',
        phone: uniquePhone(),
        role: 'PATIENT',
        patientProfile: {
          create: {
            patientCode: `BN-RT-${String(STAMP).slice(-6)}`,
            insuranceNumber: `GD479${String(STAMP).slice(-10)}`, // mã quyền lợi 4 → 80%
            insuranceValidFrom: new Date('2099-01-01T00:00:00Z'),
            insuranceValidTo: new Date('2099-12-31T00:00:00Z'),
            registeredFacilityCode: '79024',
            registeredFacilityName: 'Trạm y tế phường 5'
          }
        }
      },
      include: { patientProfile: true }
    });
    patientUserId = user.id;
    patientId = user.patientProfile!.id;
  });

  afterAll(async () => {
    await prisma.medicalRecord.deleteMany({ where: { patientId } });
    await prisma.appointment.deleteMany({ where: { id: { in: createdAppointmentIds } } });
    await prisma.referralLetter.deleteMany({ where: { patientId } });
    await prisma.doctorSchedule.deleteMany({
      where: { doctorId, scheduleDate: new Date(`${TEST_DATE}T00:00:00.000Z`) }
    });
    await prisma.notification.deleteMany({ where: { userId: patientUserId } });
    await prisma.patient.deleteMany({ where: { id: patientId } });
    await prisma.user.deleteMany({ where: { id: patientUserId } });
    await prisma.$disconnect();
  });

  const routing = (id: string, body: Record<string, unknown>) =>
    request(app)
      .put(`/api/bhyt/appointments/${id}/routing`)
      .set('Authorization', `Bearer ${nurseToken}`)
      .send(body);

  let aptId = '';

  it('khách vãng lai mặc định khám dịch vụ; đổi sang BHYT tự đến → 80% × 50% = 40%', async () => {
    const walkIn = await request(app)
      .post('/api/nurse/appointments/walk-in')
      .set('Authorization', `Bearer ${nurseToken}`)
      .send({ patientId, doctorId, date: TEST_DATE, session: 'MORNING', autoCheckIn: false });
    expect(walkIn.status).toBe(201);
    aptId = walkIn.body.data.id;
    createdAppointmentIds.push(aptId);

    const before = await request(app)
      .get(`/api/bhyt/appointments/${aptId}/routing`)
      .set('Authorization', `Bearer ${nurseToken}`);
    expect(before.status).toBe(200);
    expect(before.body.data.visitType).toBe('SERVICE');
    expect(before.body.data.card.coverageRate).toBe(80);
    expect(before.body.data.registeredHere).toBe(false);

    const res = await routing(aptId, { visitType: 'BHYT', routing: 'TU_DEN' });
    expect(res.status).toBe(200);
    expect(res.body.data.bhytCardRate).toBe(80);
    expect(res.body.data.bhytCoverageRate).toBe(40);
  });

  it('chuyển tuyến bắt buộc có giấy; giấy hết hạn bị từ chối; giấy hợp lệ → hưởng đủ 80%', async () => {
    const missing = await routing(aptId, { visitType: 'BHYT', routing: 'CHUYEN_TUYEN' });
    expect(missing.status).toBe(400);

    const expired = await routing(aptId, {
      visitType: 'BHYT',
      routing: 'CHUYEN_TUYEN',
      referral: { fromFacilityName: 'TTYT Quận 5', issuedAt: '2099-09-01', diagnosis: 'Tăng huyết áp' }
    });
    expect(expired.status).toBe(400);

    const ok = await routing(aptId, {
      visitType: 'BHYT',
      routing: 'CHUYEN_TUYEN',
      referral: {
        documentNumber: '123/GCT',
        fromFacilityName: 'TTYT Quận 5',
        issuedAt: '2099-10-10',
        diagnosis: 'Tăng huyết áp',
        icdCode: 'I10'
      }
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.bhytCoverageRate).toBe(80);
    expect(ok.body.data.referral.direction).toBe('IN');
    expect(ok.body.data.referral.validUntil).toBe('2099-10-20');
  });

  it('chọn khám dịch vụ thì bỏ BHYT (0%)', async () => {
    const res = await routing(aptId, { visitType: 'SERVICE' });
    expect(res.status).toBe(200);
    expect(res.body.data.bhytApplied).toBe(false);
    expect(res.body.data.bhytCoverageRate).toBe(0);
  });

  it('thu ngân và bệnh nhân không được đổi tuyến; bác sĩ lập giấy chuyển tuyến đi, bệnh nhân xem được', async () => {
    const cashierLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'thungan.lan@antam.vn', password: '123456' });
    const cashierToken = cashierLogin.body.data.token;
    const cashierDenied = await request(app)
      .put(`/api/bhyt/appointments/${aptId}/routing`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ visitType: 'SERVICE' });
    expect(cashierDenied.status).toBe(403);

    const patientLogin = await request(app).post('/api/auth/login').send({ email: patientEmail, password: '123456' });
    const patientToken = patientLogin.body.data.token;
    const denied = await request(app)
      .put(`/api/bhyt/appointments/${aptId}/routing`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ visitType: 'SERVICE' });
    expect(denied.status).toBe(403);

    const rec = await prisma.medicalRecord.create({
      data: {
        recordCode: `HS-RT-${String(STAMP).slice(-6)}`,
        appointmentId: aptId,
        patientId,
        doctorId,
        diagnosis: 'Nghi hẹp van hai lá',
        icdCode: 'I05.0'
      }
    });
    const out = await request(app)
      .post('/api/bhyt/referrals/outgoing')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        medicalRecordId: rec.id,
        toFacilityName: 'Viện Tim TP.HCM',
        reason: 'Vượt khả năng chuyên môn — cần siêu âm tim qua thực quản',
        transportMode: 'Tự túc'
      });
    expect(out.status).toBe(201);
    expect(out.body.data.direction).toBe('OUT');
    expect(out.body.data.diagnosis).toBe('Nghi hẹp van hai lá');

    const mine = await request(app).get('/api/bhyt/referrals/mine').set('Authorization', `Bearer ${patientToken}`);
    expect(mine.status).toBe(200);
    expect(mine.body.data.map((r: { direction: string }) => r.direction).sort()).toEqual(['IN', 'OUT']);

    const other = await request(app)
      .post('/api/auth/login')
      .send({ email: 'minhanh.patient@antam.vn', password: '123456' });
    const forbiddenView = await request(app)
      .get(`/api/bhyt/referrals/${out.body.data.id}`)
      .set('Authorization', `Bearer ${other.body.data.token}`);
    expect(forbiddenView.status).toBe(403);
  });
});
