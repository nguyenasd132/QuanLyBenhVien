import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';

const STAMP = Date.now();
let adminToken = '';
let patientToken = '';

const createdDepartmentIds: string[] = [];
const createdRoomIds: string[] = [];
const createdBedIds: string[] = [];
const createdMedicineIds: string[] = [];
const createdServiceIds: string[] = [];

const adminAuth = () => ({ Authorization: `Bearer ${adminToken}` });

describe('Admin Master Catalog & Facilities CRUD API (TV5-02 / TV5-03)', () => {
  beforeAll(async () => {
    const [adminLogin, patientLogin] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'admin@antam.vn', password: '123456' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'minhanh.patient@antam.vn', password: '123456' })
    ]);

    expect(adminLogin.status).toBe(200);
    expect(patientLogin.status).toBe(200);

    adminToken = adminLogin.body.data.token;
    patientToken = patientLogin.body.data.token;
  });

  afterAll(async () => {
    if (createdBedIds.length > 0) {
      await prisma.bed.deleteMany({ where: { id: { in: createdBedIds } } });
    }
    if (createdRoomIds.length > 0) {
      await prisma.room.deleteMany({ where: { id: { in: createdRoomIds } } });
    }
    if (createdServiceIds.length > 0) {
      await prisma.service.deleteMany({ where: { id: { in: createdServiceIds } } });
    }
    if (createdMedicineIds.length > 0) {
      await prisma.medicine.deleteMany({ where: { id: { in: createdMedicineIds } } });
    }
    if (createdDepartmentIds.length > 0) {
      await prisma.department.deleteMany({ where: { id: { in: createdDepartmentIds } } });
    }
    await prisma.$disconnect();
  });

  it('blocks non-ADMIN role from /api/admin endpoints with 403', async () => {
    const res = await request(app)
      .get('/api/admin/departments')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(res.status).toBe(403);
  });

  it('runs full CRUD on Departments, Rooms, Beds (status transitions & hierarchy)', async () => {
    // 1. Department CRUD
    const deptCreate = await request(app)
      .post('/api/admin/departments')
      .set(adminAuth())
      .send({
        code: `tk-${STAMP}`.slice(0, 24),
        name: `Khoa Test CRUD ${STAMP}`,
        location: 'Tầng 5 - Khu C',
        consultationFee: 220000
      });
    expect(deptCreate.status).toBe(201);
    const deptId = deptCreate.body.data.id as string;
    createdDepartmentIds.push(deptId);
    expect(deptCreate.body.data.code).toBe(`TK-${STAMP}`.slice(0, 24));

    const deptPatch = await request(app)
      .patch(`/api/admin/departments/${deptId}`)
      .set(adminAuth())
      .send({ consultationFee: 260000 });
    expect(deptPatch.status).toBe(200);
    expect(deptPatch.body.data.consultationFee).toBe(260000);

    // 2. Room CRUD
    const roomCreate = await request(app)
      .post('/api/admin/rooms')
      .set(adminAuth())
      .send({
        code: `TRM-${STAMP}`.slice(0, 24),
        name: `Phòng Nội Trú Test ${STAMP}`,
        roomType: 'INPATIENT_WARD',
        floor: 'Tầng 5',
        departmentId: deptId
      });
    expect(roomCreate.status).toBe(201);
    const roomId = roomCreate.body.data.id as string;
    createdRoomIds.push(roomId);

    const roomList = await request(app)
      .get(`/api/admin/rooms?departmentId=${deptId}`)
      .set(adminAuth());
    expect(roomList.status).toBe(200);
    expect(roomList.body.data.some((r: { id: string }) => r.id === roomId)).toBe(true);

    const roomPatch = await request(app)
      .patch(`/api/admin/rooms/${roomId}`)
      .set(adminAuth())
      .send({ floor: 'Tầng 6' });
    expect(roomPatch.status).toBe(200);
    expect(roomPatch.body.data.floor).toBe('Tầng 6');

    // 3. Bed CRUD
    const bedCreate = await request(app)
      .post('/api/admin/beds')
      .set(adminAuth())
      .send({
        bedNumber: `G-${String(STAMP).slice(-4)}`,
        roomId,
        status: 'AVAILABLE',
        notes: 'Giường test E2E'
      });
    expect(bedCreate.status).toBe(201);
    const bedId = bedCreate.body.data.id as string;
    createdBedIds.push(bedId);

    const bedPatch = await request(app)
      .patch(`/api/admin/beds/${bedId}`)
      .set(adminAuth())
      .send({ status: 'MAINTENANCE', notes: 'Đang bảo trì' });
    expect(bedPatch.status).toBe(200);
    expect(bedPatch.body.data.status).toBe('MAINTENANCE');

    const bedDelete = await request(app).delete(`/api/admin/beds/${bedId}`).set(adminAuth());
    expect(bedDelete.status).toBe(200);

    const roomDelete = await request(app).delete(`/api/admin/rooms/${roomId}`).set(adminAuth());
    expect(roomDelete.status).toBe(200);

    const deptDelete = await request(app)
      .delete(`/api/admin/departments/${deptId}`)
      .set(adminAuth());
    expect(deptDelete.status).toBe(200);
  });

  it('runs full CRUD on Medicines (contraindications JSONB deduplication) & Services', async () => {
    const medCreate = await request(app)
      .post('/api/admin/medicines')
      .set(adminAuth())
      .send({
        code: `TMED-${STAMP}`.slice(0, 24),
        name: `Thuốc Kiểm Thử ${STAMP}`,
        genericName: 'Amoxicillin Trihydrate',
        unit: 'Viên',
        unitPrice: 12000,
        stockQuantity: 100,
        contraindications: {
          allergens: ['Penicillin', 'penicillin', 'Beta-lactam'],
          conditions: ['Suy thận nặng'],
          warningText: 'Tránh dùng khi dị ứng nhóm Penicillin'
        }
      });
    expect(medCreate.status).toBe(201);
    const medId = medCreate.body.data.id as string;
    createdMedicineIds.push(medId);
    expect(medCreate.body.data.contraindications.allergens).toEqual(['Penicillin', 'Beta-lactam']);

    const medPatch = await request(app)
      .patch(`/api/admin/medicines/${medId}`)
      .set(adminAuth())
      .send({ unitPrice: 15000, stockQuantity: 80 });
    expect(medPatch.status).toBe(200);
    expect(medPatch.body.data.unitPrice).toBe(15000);

    const medDelete = await request(app).delete(`/api/admin/medicines/${medId}`).set(adminAuth());
    expect(medDelete.status).toBe(200);

    const srvCreate = await request(app)
      .post('/api/admin/services')
      .set(adminAuth())
      .send({
        code: `TSRV-${STAMP}`.slice(0, 24),
        name: `Xét nghiệm Test ${STAMP}`,
        category: 'LAB_TEST',
        unitPrice: 185000
      });
    expect(srvCreate.status).toBe(201);
    const srvId = srvCreate.body.data.id as string;
    createdServiceIds.push(srvId);

    const srvPatch = await request(app)
      .patch(`/api/admin/services/${srvId}`)
      .set(adminAuth())
      .send({ unitPrice: 200000 });
    expect(srvPatch.status).toBe(200);
    expect(srvPatch.body.data.unitPrice).toBe(200000);

    const srvDelete = await request(app).delete(`/api/admin/services/${srvId}`).set(adminAuth());
    expect(srvDelete.status).toBe(200);
  });

  it('reads Doctors & Nurses (TV5-03 GET); dashboard, schedules and CSV export moved to the Director portal', async () => {
    const [docsRes, nursesRes] = await Promise.all([
      request(app).get('/api/admin/doctors').set(adminAuth()),
      request(app).get('/api/admin/nurses').set(adminAuth())
    ]);

    expect(docsRes.status).toBe(200);
    expect(Array.isArray(docsRes.body.data)).toBe(true);
    expect(docsRes.body.data.length).toBeGreaterThanOrEqual(1);

    expect(nursesRes.status).toBe(200);
    expect(Array.isArray(nursesRes.body.data)).toBe(true);

    const directorLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'director@antam.vn', password: '123456' });
    expect(directorLogin.status).toBe(200);
    expect(directorLogin.body.data.user.role).toBe('DIRECTOR');
    const directorAuth = () => ({ Authorization: `Bearer ${directorLogin.body.data.token}` });

    const [dashRes, schedsRes, csvRes, adminDash, invalidDocCreate] = await Promise.all([
      request(app).get('/api/director/dashboard').set(directorAuth()),
      request(app).get('/api/director/schedules').set(directorAuth()),
      request(app).get('/api/director/reports/export?type=appointments').set(directorAuth()),
      request(app).get('/api/director/dashboard').set(adminAuth()),
      request(app).post('/api/admin/doctors').set(adminAuth()).send({})
    ]);

    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.kpis).toBeDefined();
    expect(schedsRes.status).toBe(200);
    expect(Array.isArray(schedsRes.body.data)).toBe(true);
    expect(csvRes.status).toBe(200);
    expect(adminDash.status).toBe(403);
    expect(invalidDocCreate.status).toBe(400);
  });
});
