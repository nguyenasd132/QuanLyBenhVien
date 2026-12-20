import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';

/**
 * Chống trùng lặp ở quầy tiếp nhận:
 *  - 1 bệnh nhân không giữ 2 lịch chưa khám với cùng bác sĩ trong một ngày (sáng + chiều)
 *  - "Bệnh nhân mới" trùng CCCD / BHYT / (SĐT + họ tên) với hồ sơ có sẵn → 409, không tạo hồ sơ thứ hai
 */
const TEST_DATE = '2099-11-29';
const STAMP = Date.now();

let nurseToken = '';
let doctorId = '';
let patientId = '';
let patientUserId = '';
const createdAppointmentIds: string[] = [];

describe('Chống trùng lịch hẹn và hồ sơ bệnh nhân', () => {
  beforeAll(async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'mai.nurse@antam.vn', password: '123456' });
    expect(login.status).toBe(200);
    nurseToken = login.body.data.token;

    const doctor = await prisma.doctor.findFirst({ where: { user: { isActive: true } }, select: { id: true } });
    doctorId = doctor!.id;

    // Bệnh nhân thử nghiệm riêng, có CCCD/BHYT/SĐT cố định để kiểm tra trùng
    const user = await prisma.user.create({
      data: {
        email: `dup.guard.${STAMP}@antam.vn`,
        passwordHash: 'x',
        fullName: 'Trần Văn Trùng Lặp',
        phone: `0977${String(STAMP).slice(-6)}`,
        role: 'PATIENT',
        patientProfile: {
          create: {
            patientCode: `BN-DUP-${String(STAMP).slice(-6)}`,
            nationalId: `0790${String(STAMP).slice(-8)}`,
            insuranceNumber: `DN479${String(STAMP).slice(-10)}`
          }
        }
      },
      include: { patientProfile: true }
    });
    patientUserId = user.id;
    patientId = user.patientProfile!.id;
  });

  afterAll(async () => {
    if (createdAppointmentIds.length) {
      await prisma.appointment.deleteMany({ where: { id: { in: createdAppointmentIds } } });
    }
    await prisma.doctorSchedule.deleteMany({
      where: { doctorId, scheduleDate: new Date(`${TEST_DATE}T00:00:00.000Z`) }
    });
    await prisma.notification.deleteMany({ where: { userId: patientUserId } });
    await prisma.patient.deleteMany({ where: { id: patientId } });
    await prisma.user.deleteMany({ where: { id: patientUserId } });
    await prisma.$disconnect();
  });

  const walkIn = (body: Record<string, unknown>) =>
    request(app)
      .post('/api/nurse/appointments/walk-in')
      .set('Authorization', `Bearer ${nurseToken}`)
      .send({ doctorId, date: TEST_DATE, autoCheckIn: false, ...body });

  it('sáng đã có lịch chưa khám thì chiều cùng bác sĩ bị chặn (409 DUPLICATE_BOOKING)', async () => {
    const morning = await walkIn({ patientId, session: 'MORNING' });
    expect(morning.status).toBe(201);
    createdAppointmentIds.push(morning.body.data.id);

    const afternoon = await walkIn({ patientId, session: 'AFTERNOON' });
    expect(afternoon.status).toBe(409);
    expect(afternoon.body.error.code).toBe('DUPLICATE_BOOKING');
    expect(afternoon.body.error.message).toMatch(/buổi sáng/);
  });

  it('khám xong buổi sáng thì vẫn hẹn được buổi chiều (ví dụ quay lại đọc kết quả)', async () => {
    await prisma.appointment.update({ where: { id: createdAppointmentIds[0] }, data: { status: 'COMPLETED' } });
    const afternoon = await walkIn({ patientId, session: 'AFTERNOON' });
    expect(afternoon.status).toBe(201);
    createdAppointmentIds.push(afternoon.body.data.id);
  });

  it('bệnh nhân "mới" trùng CCCD với hồ sơ có sẵn → 409 PATIENT_ALREADY_EXISTS', async () => {
    const patient = await prisma.patient.findUnique({ where: { id: patientId } });
    const before = await prisma.patient.count();
    const res = await walkIn({
      session: 'MORNING',
      newPatient: { fullName: 'Tên Khác Hẳn', nationalId: patient!.nationalId! }
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PATIENT_ALREADY_EXISTS');
    expect(res.body.error.details.patientId).toBe(patientId);
    expect(await prisma.patient.count()).toBe(before);
  });

  it('trùng số thẻ BHYT (không phân biệt hoa thường) → 409', async () => {
    const patient = await prisma.patient.findUnique({ where: { id: patientId } });
    const res = await walkIn({
      session: 'MORNING',
      newPatient: { fullName: 'Người Khác', insuranceNumber: patient!.insuranceNumber!.toLowerCase() }
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PATIENT_ALREADY_EXISTS');
  });

  it('trùng SĐT (kể cả viết khác: +84, dấu cách) → 409, mỗi SĐT chỉ một hồ sơ', async () => {
    const user = await prisma.user.findUnique({ where: { id: patientUserId } });
    const dup = await walkIn({
      session: 'MORNING',
      newPatient: { fullName: '  trần văn   TRÙNG lặp ', phone: user!.phone! }
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('PATIENT_ALREADY_EXISTS');

    // Người nhà khác tên nhưng dùng chung số: cũng bị chặn (mỗi SĐT một tài khoản)
    const intl = `+84 ${user!.phoneNormalized!.slice(1)}`;
    const relative = await walkIn({
      session: 'MORNING',
      newPatient: { fullName: 'Trần Bé Con', phone: intl }
    });
    expect(relative.status).toBe(409);
    expect(relative.body.error.code).toBe('PATIENT_ALREADY_EXISTS');
  });
});
