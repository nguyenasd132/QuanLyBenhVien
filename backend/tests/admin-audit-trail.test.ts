/**
 * Kiểm thử ghi nhật ký (AuditLog) cho thao tác của Quản trị hệ thống và Giám đốc.
 * CẦN DB PostgreSQL đã seed.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { diffForAudit, redactAuditInput } from '../src/authz/audit-trail';
import { uniquePhone } from './helpers/unique-phone';

const STAMP = Date.now();
let adminToken = '';
let directorToken = '';
let adminUserId = '';
const createdMedicineIds: string[] = [];
const createdNurseUserIds: string[] = [];
const auditEntityIds: string[] = [];

async function login(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password: '123456' });
  expect(res.status).toBe(200);
  return res.body.data as { token: string; user: { id: string } };
}

async function latestLog(entityId: string, action?: string) {
  return prisma.auditLog.findFirst({
    where: { entityId, ...(action ? { action } : {}) },
    orderBy: { createdAt: 'desc' }
  });
}

describe('Audit trail helpers', () => {
  it('never keeps passwords and only records changed fields', () => {
    expect(redactAuditInput({ fullName: 'A', password: 'secret123' })).toEqual({
      fullName: 'A',
      passwordChanged: true
    });
    expect(
      diffForAudit({ unitPrice: 1000, name: 'X' }, { unitPrice: 1500, name: 'X', password: 'zzz' })
    ).toEqual({ unitPrice: { from: 1000, to: 1500 } });
  });
});

describe('AuditLog for ADMIN and DIRECTOR write actions', () => {
  beforeAll(async () => {
    const admin = await login('admin@antam.vn');
    adminToken = admin.token;
    adminUserId = admin.user.id;
    directorToken = (await login('director@antam.vn')).token;
  });

  afterAll(async () => {
    if (auditEntityIds.length) await prisma.auditLog.deleteMany({ where: { entityId: { in: auditEntityIds } } });
    if (createdMedicineIds.length) await prisma.medicine.deleteMany({ where: { id: { in: createdMedicineIds } } });
    if (createdNurseUserIds.length) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdNurseUserIds } } });
      await prisma.nurse.deleteMany({ where: { userId: { in: createdNurseUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdNurseUserIds } } });
    }
    await prisma.$disconnect();
  });

  it('logs medicine create, price change (old → new) and deactivation', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const created = await request(app)
      .post('/api/admin/medicines')
      .set(auth)
      .send({ code: `AUD${STAMP}`.slice(0, 20), name: `Thuốc kiểm toán ${STAMP}`, unit: 'Viên', unitPrice: 1000 });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;
    createdMedicineIds.push(id);
    auditEntityIds.push(id);

    const createLog = await latestLog(id, 'MEDICINE_CREATED');
    expect(createLog?.actorUserId).toBe(adminUserId);
    expect(createLog?.entityType).toBe('MEDICINE');

    const updated = await request(app).patch(`/api/admin/medicines/${id}`).set(auth).send({ unitPrice: 2500 });
    expect(updated.status).toBe(200);
    const priceLog = await latestLog(id, 'MEDICINE_PRICE_CHANGED');
    const meta = priceLog?.metadata as Record<string, any>;
    expect(meta.changes.unitPrice).toEqual({ from: 1000, to: 2500 });
    expect(meta.actorRole).toBe('ADMIN');

    const removed = await request(app).delete(`/api/admin/medicines/${id}`).set(auth);
    expect(removed.status).toBe(200);
    expect(await latestLog(id, 'MEDICINE_DEACTIVATED')).not.toBeNull();
  });

  it('logs account creation, password reset and lock without storing the password', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });
    const created = await request(app)
      .post('/api/admin/nurses')
      .set(auth)
      .send({
        email: `audit.nurse.${STAMP}@antam.vn`,
        password: 'MatKhau@123',
        fullName: 'Điều dưỡng Kiểm toán',
        phone: uniquePhone(),
        nurseCode: `DDA${STAMP}`.slice(0, 20),
        departmentId: dept.id
      });
    expect(created.status).toBe(201);
    const nurseId = created.body.data.id as string;
    auditEntityIds.push(nurseId);
    const nurse = await prisma.nurse.findUniqueOrThrow({ where: { id: nurseId } });
    createdNurseUserIds.push(nurse.userId);

    const createLog = await latestLog(nurseId, 'ACCOUNT_CREATED');
    expect(JSON.stringify(createLog?.metadata)).not.toContain('MatKhau@123');

    const reset = await request(app)
      .patch(`/api/admin/nurses/${nurseId}`)
      .set(auth)
      .send({ password: 'MatKhauMoi@456', isActive: false });
    expect(reset.status).toBe(200);
    const lockLog = await latestLog(nurseId, 'ACCOUNT_LOCKED');
    const meta = lockLog?.metadata as Record<string, any>;
    expect(meta.passwordReset).toBe(true);
    expect(meta.changes.isActive).toEqual({ from: true, to: false });
    expect(JSON.stringify(meta)).not.toContain('MatKhauMoi@456');
  });

  it('logs director edits to doctor schedules with old and new values', async () => {
    const schedule = await prisma.doctorSchedule.findFirstOrThrow({
      where: { scheduleDate: { gte: new Date() } },
      include: { _count: { select: { appointments: true } } },
      orderBy: { scheduleDate: 'asc' }
    });
    auditEntityIds.push(schedule.id);
    const nextMax = Math.min(100, Math.max(schedule._count.appointments, schedule.maxPatients + 1));
    const res = await request(app)
      .patch(`/api/director/schedules/${schedule.id}`)
      .set({ Authorization: `Bearer ${directorToken}` })
      .send({ maxPatients: nextMax });
    expect(res.status).toBe(200);
    const log = await latestLog(schedule.id, 'SCHEDULE_UPDATED');
    const meta = log?.metadata as Record<string, any>;
    expect(meta.actorRole).toBe('DIRECTOR');
    if (nextMax !== schedule.maxPatients) {
      expect(meta.changes.maxPatients).toEqual({ from: schedule.maxPatients, to: nextMax });
    }
    await prisma.doctorSchedule.update({ where: { id: schedule.id }, data: { maxPatients: schedule.maxPatients } });
  });
});
