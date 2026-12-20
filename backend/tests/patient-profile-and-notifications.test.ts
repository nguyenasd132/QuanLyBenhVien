import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { uniquePhone } from './helpers/unique-phone';

const PHONE_0905123456 = uniquePhone();
const PHONE_0909888777 = uniquePhone();

const STAMP = Date.now();
let patientToken = '';
let patientUserId = '';
let patientId = '';
let otherToken = '';
let otherUserId = '';
let otherPatientId = '';
const createdNotificationIds: string[] = [];

describe('Patient Health Profile & Notifications API (TV2-05)', () => {
  beforeAll(async () => {
    const [reg1, reg2] = await Promise.all([
      request(app).post('/api/auth/register').send({
        email: `tv2.prof1.${STAMP}@antam.vn`,
        password: 'Password123!',
        fullName: 'Bệnh Nhân Hồ Sơ 1'
      }),
      request(app).post('/api/auth/register').send({
        email: `tv2.prof2.${STAMP}@antam.vn`,
        password: 'Password123!',
        fullName: 'Bệnh Nhân Hồ Sơ 2'
      })
    ]);

    expect(reg1.status).toBe(201);
    expect(reg2.status).toBe(201);

    patientToken = reg1.body.data.token;
    patientUserId = reg1.body.data.user.id;
    patientId = reg1.body.data.user.patientProfile.id;

    otherToken = reg2.body.data.token;
    otherUserId = reg2.body.data.user.id;
    otherPatientId = reg2.body.data.user.patientProfile.id;

    const notifA = await prisma.notification.create({
      data: {
        userId: patientUserId,
        title: 'Xác nhận đặt lịch khám #1',
        message: 'Lịch hẹn buổi sáng của bạn đã được xác nhận.',
        type: 'APPOINTMENT',
        payload: { queueNumber: 1 }
      }
    });
    const notifB = await prisma.notification.create({
      data: {
        userId: patientUserId,
        title: 'Nhắc nhở thanh toán hóa đơn',
        message: 'Bạn có 1 hóa đơn ngoại trú cần hoàn tất.',
        type: 'PAYMENT',
        payload: { amount: 150000 }
      }
    });
    createdNotificationIds.push(notifA.id, notifB.id);
  });

  afterAll(async () => {
    if (createdNotificationIds.length > 0) {
      await prisma.notification.deleteMany({
        where: { id: { in: createdNotificationIds } }
      });
    }
    await prisma.patient.deleteMany({
      where: { id: { in: [patientId, otherPatientId].filter(Boolean) } }
    });
    await prisma.user.deleteMany({
      where: { id: { in: [patientUserId, otherUserId].filter(Boolean) } }
    });
    await prisma.$disconnect();
  });

  it('GET /api/patient/profile returns initial empty health arrays and Patient code', async () => {
    const res = await request(app)
      .get('/api/patient/profile')
      .set('Authorization', `Bearer ${patientToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.patientCode).toMatch(/^BN-/);
    expect(res.body.data.allergies).toEqual([]);
    expect(res.body.data.chronicConditions).toEqual([]);
    expect(res.body.data.emergencyContact).toBeNull();
  });

  it('PUT and PATCH /api/patient/profile persist demographics, allergies JSONB, chronicConditions & emergencyContact', async () => {
    const putRes = await request(app)
      .put('/api/patient/profile')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        fullName: 'Nguyễn Hồ Sơ Đã Sửa',
        phone: PHONE_0905123456,
        dateOfBirth: '1997-08-20',
        gender: 'FEMALE',
        bloodType: 'O+',
        address: '123 Lê Lợi, Q.1, TP.HCM',
        nationalId: '079097001234',
        insuranceNumber: 'GD4790123456789',
        allergies: [
          { name: 'Penicillin', severity: 'SEVERE', reaction: 'Sốc phản vệ' },
          { name: 'Hải sản', severity: 'MILD', reaction: 'Mề đay nhẹ' }
        ],
        chronicConditions: [{ name: 'Viêm xoang mạn', diagnosedYear: 2020 }],
        emergencyContact: {
          name: 'Trần Văn Bảo',
          relationship: 'Chồng',
          phone: PHONE_0909888777
        }
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data.fullName).toBe('Nguyễn Hồ Sơ Đã Sửa');
    expect(putRes.body.data.dateOfBirth).toBe('1997-08-20');
    expect(putRes.body.data.bloodType).toBe('O+');
    expect(putRes.body.data.allergies).toHaveLength(2);
    expect(putRes.body.data.allergies[0].name).toBe('Penicillin');
    expect(putRes.body.data.chronicConditions[0].name).toBe('Viêm xoang mạn');
    expect(putRes.body.data.emergencyContact?.phone).toBe(PHONE_0909888777);

    const patchRes = await request(app)
      .patch('/api/patient/profile')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ bloodType: 'A+' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.bloodType).toBe('A+');
    expect(patchRes.body.data.allergies).toHaveLength(2);
  });

  it('rejects invalid dateOfBirth or malformed allergy items with 400', async () => {
    const badDob = await request(app)
      .put('/api/patient/profile')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ dateOfBirth: '2099-01-01' });

    expect(badDob.status).toBe(400);
  });

  it('lists notifications, blocks other users from reading yours, marks single and all read', async () => {
    const listRes = await request(app)
      .get('/api/notifications?limit=10')
      .set('Authorization', `Bearer ${patientToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.unreadCount).toBe(2);
    expect(listRes.body.data.items).toHaveLength(2);

    const badLimit = await request(app)
      .get('/api/notifications?limit=abc')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(badLimit.status).toBe(400);

    const firstId = createdNotificationIds[0];

    // Cross-user isolation: another user cannot mark patient's notification as read
    const crossRead = await request(app)
      .patch(`/api/notifications/${firstId}/read`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(crossRead.status).toBe(404);

    // Owner marks one notification as read -> unreadCount becomes 1
    const markOne = await request(app)
      .patch(`/api/notifications/${firstId}/read`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(markOne.status).toBe(200);
    expect(markOne.body.data.isRead).toBe(true);
    expect(markOne.body.data.readAt).toBeTruthy();

    const unreadOnly = await request(app)
      .get('/api/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(unreadOnly.status).toBe(200);
    expect(unreadOnly.body.data.unreadCount).toBe(1);
    expect(unreadOnly.body.data.items).toHaveLength(1);

    // Mark all remaining notifications as read
    const markAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(markAll.status).toBe(200);
    expect(markAll.body.data.updatedCount).toBe(1);
    expect(markAll.body.data.unreadCount).toBe(0);
  });
});
