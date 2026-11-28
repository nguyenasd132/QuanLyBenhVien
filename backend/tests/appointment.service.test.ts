import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';

const FUTURE_TEST_DATE = '2099-10-15';
const RESCHEDULE_TEST_DATE = '2099-10-16';
const TEST_STAMP = Date.now();

let patient1Token = '';
let patient1UserId = '';
let patient1Id = '';

let doctorId = '';
let departmentId = '';

const createdAppointmentIds: string[] = [];
const createdUserIds: string[] = [];
const createdPatientIds: string[] = [];

describe('Appointment Booking 3 Flows & Atomic STT API (TV2 / TV1-02)', () => {
  beforeAll(async () => {
    const doctor = await prisma.doctor.findFirstOrThrow({
      where: { user: { isActive: true } },
      select: { id: true, departmentId: true }
    });
    doctorId = doctor.id;
    departmentId = doctor.departmentId;

    // Đảm bảo lịch khám tương lai tồn tại trong doctor_schedules cho bài test TV2-03 & TV2-04
    await prisma.doctorSchedule.upsert({
      where: {
        doctorId_scheduleDate_session: {
          doctorId,
          scheduleDate: new Date(`${FUTURE_TEST_DATE}T00:00:00.000Z`),
          session: 'MORNING'
        }
      },
      update: {
        startTime: '07:30',
        endTime: '11:30',
        maxPatients: 20,
        avgMinutesPerPatient: 12,
        lastQueueNumber: 0,
        isAvailable: true
      },
      create: {
        doctorId,
        scheduleDate: new Date(`${FUTURE_TEST_DATE}T00:00:00.000Z`),
        session: 'MORNING',
        startTime: '07:30',
        endTime: '11:30',
        maxPatients: 20,
        avgMinutesPerPatient: 12,
        lastQueueNumber: 0,
        isAvailable: true
      }
    });

    await prisma.doctorSchedule.upsert({
      where: {
        doctorId_scheduleDate_session: {
          doctorId,
          scheduleDate: new Date(`${RESCHEDULE_TEST_DATE}T00:00:00.000Z`),
          session: 'AFTERNOON'
        }
      },
      update: {
        startTime: '13:30',
        endTime: '17:00',
        maxPatients: 20,
        avgMinutesPerPatient: 12,
        lastQueueNumber: 0,
        isAvailable: true
      },
      create: {
        doctorId,
        scheduleDate: new Date(`${RESCHEDULE_TEST_DATE}T00:00:00.000Z`),
        session: 'AFTERNOON',
        startTime: '13:30',
        endTime: '17:00',
        maxPatients: 20,
        avgMinutesPerPatient: 12,
        lastQueueNumber: 0,
        isAvailable: true
      }
    });

    const reg1 = await request(app).post('/api/auth/register').send({
      email: `tv2.apt1.${TEST_STAMP}@antam.vn`,
      password: 'Password123!',
      fullName: 'Bệnh Nhân Đặt Lịch 1'
    });
    expect(reg1.status).toBe(201);
    patient1Token = reg1.body.data.token;
    patient1UserId = reg1.body.data.user.id;
    patient1Id = reg1.body.data.user.patientProfile.id;
    createdUserIds.push(patient1UserId);
    createdPatientIds.push(patient1Id);
  });

  afterAll(async () => {
    if (createdAppointmentIds.length > 0) {
      await prisma.appointment.deleteMany({
        where: { id: { in: createdAppointmentIds } }
      });
    }
    if (doctorId) {
      await prisma.doctorSchedule.deleteMany({
        where: {
          doctorId,
          scheduleDate: {
            in: [
              new Date(`${FUTURE_TEST_DATE}T00:00:00.000Z`),
              new Date(`${RESCHEDULE_TEST_DATE}T00:00:00.000Z`)
            ]
          }
        }
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({
        where: { userId: { in: createdUserIds } }
      });
    }
    if (createdPatientIds.length > 0) {
      await prisma.patient.deleteMany({
        where: { id: { in: createdPatientIds } }
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } }
      });
    }
    await prisma.$disconnect();
  });

  it('supports public catalog & schedule availability lookup for all 3 flows', async () => {
    const deptRes = await request(app).get('/api/departments');
    expect(deptRes.status).toBe(200);
    expect(Array.isArray(deptRes.body.data)).toBe(true);
    expect(deptRes.body.data.length).toBeGreaterThanOrEqual(1);

    const docRes = await request(app).get(`/api/doctors?departmentId=${departmentId}`);
    expect(docRes.status).toBe(200);
    expect(docRes.body.data.some((d: { id: string }) => d.id === doctorId)).toBe(true);

    const availRes = await request(app).get(
      `/api/schedules/availability?flow=BY_DEPARTMENT&departmentId=${departmentId}`
    );
    expect(availRes.status).toBe(200);
    expect(Array.isArray(availRes.body.data)).toBe(true);
  });

  it('books appointment (BY_DEPARTMENT / BY_DOCTOR / BY_DATE), blocks duplicate session (409), keeps STT when cancelled, and reschedules cleanly', async () => {
    // 1. Bệnh nhân #1 đặt lịch theo Khoa -> STT #1
    const book1 = await request(app)
      .post('/api/patient/appointments')
      .set('Authorization', `Bearer ${patient1Token}`)
      .send({
        doctorId,
        date: FUTURE_TEST_DATE,
        session: 'MORNING',
        bookingFlow: 'BY_DEPARTMENT',
        chiefComplaint: 'Đau đầu nhẹ 2 ngày'
      });

    expect(book1.status).toBe(201);
    expect(book1.body.data.queueNumber).toBe(1);
    expect(book1.body.data.status).toBe('BOOKED');
    expect(book1.body.data.estimatedTime).toBe('07:30');
    createdAppointmentIds.push(book1.body.data.id);

    // 2. Chặn cùng 1 bệnh nhân đặt lịch thứ 2 cùng bác sĩ + cùng ngày + cùng buổi -> 409 DUPLICATE_BOOKING
    const dupBook = await request(app)
      .post('/api/patient/appointments')
      .set('Authorization', `Bearer ${patient1Token}`)
      .send({
        doctorId,
        date: FUTURE_TEST_DATE,
        session: 'MORNING',
        bookingFlow: 'BY_DOCTOR'
      });
    expect(dupBook.status).toBe(409);

    // 3. Tạo 2 bệnh nhân phụ và đặt lịch song song (Promise.all) -> phải nhận STT #2 và #3 không trùng
    const [reg2, reg3] = await Promise.all([
      request(app).post('/api/auth/register').send({
        email: `tv2.apt2.${TEST_STAMP}@antam.vn`,
        password: 'Password123!',
        fullName: 'Bệnh Nhân Đặt Lịch 2'
      }),
      request(app).post('/api/auth/register').send({
        email: `tv2.apt3.${TEST_STAMP}@antam.vn`,
        password: 'Password123!',
        fullName: 'Bệnh Nhân Đặt Lịch 3'
      })
    ]);
    expect(reg2.status).toBe(201);
    expect(reg3.status).toBe(201);

    const token2 = reg2.body.data.token;
    const token3 = reg3.body.data.token;
    createdUserIds.push(reg2.body.data.user.id, reg3.body.data.user.id);
    createdPatientIds.push(
      reg2.body.data.user.patientProfile.id,
      reg3.body.data.user.patientProfile.id
    );

    const [book2, book3] = await Promise.all([
      request(app)
        .post('/api/patient/appointments')
        .set('Authorization', `Bearer ${token2}`)
        .send({
          doctorId,
          date: FUTURE_TEST_DATE,
          session: 'MORNING',
          bookingFlow: 'BY_DOCTOR'
        }),
      request(app)
        .post('/api/patient/appointments')
        .set('Authorization', `Bearer ${token3}`)
        .send({
          doctorId,
          date: FUTURE_TEST_DATE,
          session: 'MORNING',
          bookingFlow: 'BY_DATE'
        })
    ]);

    expect(book2.status).toBe(201);
    expect(book3.status).toBe(201);
    createdAppointmentIds.push(book2.body.data.id, book3.body.data.id);

    const stts = [book2.body.data.queueNumber, book3.body.data.queueNumber].sort((a, b) => a - b);
    expect(stts).toEqual([2, 3]);

    // 4. Bệnh nhân giữ STT #2 hủy lịch -> STT #3 giữ nguyên và người mới đặt tiếp phải nhận STT #4
    const aptNo2 = book2.body.data.queueNumber === 2 ? book2.body.data : book3.body.data;
    const cancelToken = book2.body.data.queueNumber === 2 ? token2 : token3;

    const cancelRes = await request(app)
      .patch(`/api/patient/appointments/${aptNo2.id}/cancel`)
      .set('Authorization', `Bearer ${cancelToken}`)
      .send({ reason: 'Bận việc đột xuất' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');
    expect(cancelRes.body.data.queueNumber).toBe(2);

    // Bệnh nhân 2 đặt lại cùng buổi (vì lịch cũ đã CANCELLED) -> phải cấp STT #4, không tái sử dụng #2
    const rebookRes = await request(app)
      .post('/api/patient/appointments')
      .set('Authorization', `Bearer ${cancelToken}`)
      .send({
        doctorId,
        date: FUTURE_TEST_DATE,
        session: 'MORNING',
        bookingFlow: 'BY_DATE'
      });
    expect(rebookRes.status).toBe(201);
    expect(rebookRes.body.data.queueNumber).toBe(4);
    createdAppointmentIds.push(rebookRes.body.data.id);

    // 5. Bệnh nhân #1 đổi lịch sang ngày mới RESCHEDULE_TEST_DATE buổi AFTERNOON -> cấp STT mới (#1)
    const rescheduleRes = await request(app)
      .patch(`/api/patient/appointments/${book1.body.data.id}/reschedule`)
      .set('Authorization', `Bearer ${patient1Token}`)
      .send({
        date: RESCHEDULE_TEST_DATE,
        session: 'AFTERNOON',
        doctorId
      });
    expect(rescheduleRes.status).toBe(200);
    expect(rescheduleRes.body.data.appointmentDate).toBe(RESCHEDULE_TEST_DATE);
    expect(rescheduleRes.body.data.session).toBe('AFTERNOON');
    expect(rescheduleRes.body.data.queueNumber).toBe(1);

    // 6. TV2-04: Danh sách lịch hẹn của bệnh nhân & xem chi tiết 1 lịch hẹn
    const listRes = await request(app)
      .get('/api/patient/appointments')
      .set('Authorization', `Bearer ${patient1Token}`);
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.data)).toBe(true);
    expect(listRes.body.data.some((a: { id: string }) => a.id === book1.body.data.id)).toBe(true);

    const detailRes = await request(app)
      .get(`/api/patient/appointments/${book1.body.data.id}`)
      .set('Authorization', `Bearer ${patient1Token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.id).toBe(book1.body.data.id);
    expect(detailRes.body.data.appointmentDate).toBe(RESCHEDULE_TEST_DATE);
  });
});
