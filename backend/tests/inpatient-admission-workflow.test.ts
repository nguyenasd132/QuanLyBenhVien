import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { fuzzyMatchPatient } from '../src/utils/fuzzy';

const STAMP = Date.now();
const TEST_DATE = new Date('2097-10-15T00:00:00.000Z');

describe('Inpatient Floor Plan, Vietnamese Fuzzy Search & Cross-Role Admission Workflow', () => {
  describe('A. fuzzyMatchPatient Unit Tests', () => {
    const samplePatients = [
      {
        patientCode: 'BN-08250',
        fullName: 'Lê Minh Anh',
        phone: '0909123450',
        email: 'minhanh.patient@antam.vn'
      },
      {
        patientCode: 'BN-08251',
        fullName: 'Phạm Hoàng Nam',
        phone: '0909123451',
        email: 'nam.patient@antam.vn'
      },
      {
        patientCode: 'BN-08252',
        fullName: 'Nguyễn Thị Hoài Thu',
        phone: '0909123452',
        email: 'thu.patient@antam.vn'
      }
    ];

    const topMatchFor = (query: string) => {
      return samplePatients
        .map((p) => ({ p, res: fuzzyMatchPatient(p, query) }))
        .filter((x) => x.res.matched)
        .sort((a, b) => b.res.score - a.res.score)[0];
    };

    it.each(['8251', 'bn08251', 'hoang nam', 'pham nam', 'phn', 'hoang nma'])(
      'matches Phạm Hoàng Nam (BN-08251) for fuzzy query "%s"',
      (query) => {
        const top = topMatchFor(query);
        expect(top).toBeDefined();
        expect(top!.p.patientCode).toBe('BN-08251');
      }
    );

    it.each(['minh anh', 'minh anhh'])(
      'matches Lê Minh Anh (BN-08250) for fuzzy query "%s"',
      (query) => {
        const top = topMatchFor(query);
        expect(top).toBeDefined();
        expect(top!.p.patientCode).toBe('BN-08250');
      }
    );
  });

  describe('B. Cross-Role Admission Order -> Auto-Assign -> Transfer -> Discharge API Lifecycle', () => {
    let doctorToken = '';
    let nurseToken = '';
    let adminToken = '';
    let patientToken = '';

    let doctorId = '';
    let noiDeptId = '';
    let patientUserId = '';
    let patientId = '';
    let patientCode = '';
    let apt1Id = '';
    let apt2Id = '';
    let record1Id = '';
    let record2Id = '';

    const touchedBedIds = new Set<string>();

    beforeAll(async () => {
      const [docLogin, nurseLogin, adminLogin] = await Promise.all([
        request(app).post('/api/auth/login').send({ email: 'long.doctor@antam.vn', password: '123456' }),
        request(app).post('/api/auth/login').send({ email: 'mai.nurse@antam.vn', password: '123456' }),
        request(app).post('/api/auth/login').send({ email: 'admin@antam.vn', password: '123456' })
      ]);

      expect(docLogin.status).toBe(200);
      expect(nurseLogin.status).toBe(200);
      expect(adminLogin.status).toBe(200);

      doctorToken = docLogin.body.data.token;
      nurseToken = nurseLogin.body.data.token;
      adminToken = adminLogin.body.data.token;
      doctorId = docLogin.body.data.user.doctorProfile.id;

      const docRow = await prisma.doctor.findUniqueOrThrow({
        where: { id: doctorId },
        select: { departmentId: true }
      });
      noiDeptId = docRow.departmentId;

      const regRes = await request(app)
        .post('/api/auth/register')
        .send({
          email: `inpatient.flow.${STAMP}@antam.vn`,
          password: 'Password123!',
          fullName: `Trần Minh Khôi ${String(STAMP).slice(-4)}`,
          phone: `098${String(STAMP).slice(-7)}`
        });
      expect(regRes.status).toBe(201);
      patientToken = regRes.body.data.token;
      patientUserId = regRes.body.data.user.id;
      patientId = regRes.body.data.user.patientProfile.id;
      patientCode = regRes.body.data.user.patientProfile.patientCode;

      const apt1 = await prisma.appointment.create({
        data: {
          appointmentCode: `LH-ADM1-${STAMP}`,
          patientId,
          doctorId,
          departmentId: noiDeptId,
          appointmentDate: TEST_DATE,
          session: 'MORNING',
          queueNumber: 951,
          estimatedTime: '09:00',
          status: 'IN_PROGRESS'
        }
      });
      apt1Id = apt1.id;

      const apt2 = await prisma.appointment.create({
        data: {
          appointmentCode: `LH-ADM2-${STAMP}`,
          patientId,
          doctorId,
          departmentId: noiDeptId,
          appointmentDate: TEST_DATE,
          session: 'AFTERNOON',
          queueNumber: 952,
          estimatedTime: '14:00',
          status: 'IN_PROGRESS'
        }
      });
      apt2Id = apt2.id;
    });

    afterAll(async () => {
      if (patientId) {
        const occupied = await prisma.bed.findMany({
          where: { currentPatientId: patientId },
          select: { id: true }
        });
        occupied.forEach((b) => touchedBedIds.add(b.id));

        await prisma.bed.updateMany({
          where: { currentPatientId: patientId },
          data: { status: 'AVAILABLE', currentPatientId: null, admittedAt: null, notes: null }
        });

        for (const bid of touchedBedIds) {
          const b = await prisma.bed.findUnique({ where: { id: bid } });
          if (b && Array.isArray(b.assignmentHistory)) {
            const cleaned = (b.assignmentHistory as Array<Record<string, unknown>>).filter(
              (item) => item.patientId !== patientId
            );
            await prisma.bed.update({
              where: { id: bid },
              data: { assignmentHistory: cleaned as never }
            });
          }
        }

        await prisma.payment.deleteMany({ where: { patientId } });
        await prisma.invoice.deleteMany({ where: { patientId } });
        await prisma.prescription.deleteMany({ where: { patientId } });
        await prisma.medicalRecord.deleteMany({ where: { patientId } });
        await prisma.appointment.deleteMany({ where: { patientId } });
      }
      if (patientUserId) {
        await prisma.notification.deleteMany({ where: { userId: patientUserId } });
        await prisma.auditLog.deleteMany({ where: { actorUserId: patientUserId } });
      }
      if (patientId) {
        await prisma.patient.deleteMany({ where: { id: patientId } });
      }
      if (patientUserId) {
        await prisma.user.deleteMany({ where: { id: patientUserId } });
      }
      await prisma.$disconnect();
    });

    it('lists inpatient departments with bed stats for Doctor', async () => {
      const res = await request(app)
        .get('/api/doctor/inpatient-departments')
        .set('Authorization', `Bearer ${doctorToken}`);
      expect(res.status).toBe(200);
      const noi = res.body.data.find((d: { departmentId: string }) => d.departmentId === noiDeptId);
      expect(noi).toBeDefined();
      expect(noi.total).toBeGreaterThan(0);
      expect(noi.available).toBeGreaterThan(0);
    });

    it('supports Vietnamese fuzzy patient search for Nurse and Admin', async () => {
      const queries = ['8251', 'hoang nma', 'phn'];
      for (const q of queries) {
        const [nurseRes, nurseAvailRes, adminRes, adminAvailRes] = await Promise.all([
          request(app)
            .get(`/api/nurse/patients?search=${encodeURIComponent(q)}`)
            .set('Authorization', `Bearer ${nurseToken}`),
          request(app)
            .get(`/api/nurse/patients?search=${encodeURIComponent(q)}&excludeAdmitted=true`)
            .set('Authorization', `Bearer ${nurseToken}`),
          request(app)
            .get(`/api/admin/beds/patients?search=${encodeURIComponent(q)}`)
            .set('Authorization', `Bearer ${adminToken}`),
          request(app)
            .get(`/api/admin/beds/patients?search=${encodeURIComponent(q)}&excludeAdmitted=true`)
            .set('Authorization', `Bearer ${adminToken}`)
        ]);

        expect(nurseRes.status).toBe(200);
        expect(nurseRes.body.data.some((p: { patientCode: string }) => p.patientCode === 'BN-08251')).toBe(
          true
        );
        expect(nurseAvailRes.status).toBe(200);
        expect(nurseAvailRes.body.data[0].patientCode).toBe('BN-08251');

        expect(adminRes.status).toBe(200);
        expect(adminRes.body.data.some((p: { patientCode: string }) => p.patientCode === 'BN-08251')).toBe(
          true
        );
        expect(adminAvailRes.status).toBe(200);
        expect(adminAvailRes.body.data[0].patientCode).toBe('BN-08251');
      }

      const byUnaccented = await request(app)
        .get(`/api/nurse/patients?search=${encodeURIComponent('tran minh khoi')}`)
        .set('Authorization', `Bearer ${nurseToken}`);
      expect(byUnaccented.status).toBe(200);
      expect(byUnaccented.body.data.some((p: { id: string }) => p.id === patientId)).toBe(true);
    });

    it('runs Doctor admission order -> Nurse auto-assign -> Admin transfer & discharge', async () => {
      // 1. Doctor saves & publishes record with URGENT admission order
      const createRes = await request(app)
        .post('/api/doctor/records')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          appointmentId: apt1Id,
          symptoms: 'Sốt cao liên tục 3 ngày',
          diagnosis: 'Sốt xuất huyết có dấu hiệu cảnh báo',
          icdCode: 'A97.1',
          treatmentPlan: 'Nhập viện theo dõi công thức máu hằng ngày',
          admissionOrder: {
            required: true,
            departmentId: noiDeptId,
            priority: 'URGENT',
            reason: 'Truyền dịch & theo dõi Hct'
          },
          publish: true
        });
      expect(createRes.status).toBe(201);
      record1Id = createRes.body.data.medicalRecord.id;
      expect(createRes.body.data.medicalRecord.specialtyResults.admission).toMatchObject({
        required: true,
        status: 'PENDING',
        departmentId: noiDeptId,
        priority: 'URGENT'
      });

      // 2. Both Nurse and Admin see the pending admission request
      const [nurseQueue, adminQueue] = await Promise.all([
        request(app)
          .get('/api/nurse/admission-requests?status=PENDING')
          .set('Authorization', `Bearer ${nurseToken}`),
        request(app)
          .get('/api/admin/admission-requests?status=PENDING')
          .set('Authorization', `Bearer ${adminToken}`)
      ]);
      expect(nurseQueue.status).toBe(200);
      expect(adminQueue.status).toBe(200);
      expect(nurseQueue.body.data.some((r: { recordId: string }) => r.recordId === record1Id)).toBe(true);
      expect(adminQueue.body.data.some((r: { recordId: string }) => r.recordId === record1Id)).toBe(true);

      // 3. Nurse auto-assigns (must pick an AVAILABLE bed in noiDeptId)
      const assignRes = await request(app)
        .post(`/api/nurse/admission-requests/${record1Id}/assign`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ mode: 'AUTO' });
      expect(assignRes.status).toBe(200);
      const assignedBed = assignRes.body.data.bed;
      touchedBedIds.add(assignedBed.id);
      expect(assignedBed.departmentId).toBe(noiDeptId);
      expect(assignedBed.status).toBe('OCCUPIED');
      expect(assignedBed.currentPatient.id).toBe(patientId);
      expect(assignRes.body.data.admissionRequest.admission.status).toBe('ASSIGNED');
      expect(assignRes.body.data.admissionRequest.admission.assignmentMode).toBe('AUTO');

      // 4. Blocking modifications or cancellation once ASSIGNED
      const patchBlocked = await request(app)
        .patch(`/api/doctor/records/${record1Id}/admission`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ required: false });
      expect(patchBlocked.status).toBe(409);

      const cancelBlocked = await request(app)
        .post(`/api/nurse/admission-requests/${record1Id}/cancel`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ reason: 'Thử hủy sau khi đã xếp giường' });
      expect(cancelBlocked.status).toBe(409);

      // 5. Admin inspects bed overview, finds another free bed, transfers patient & discharges
      const overviewRes = await request(app)
        .get('/api/admin/beds/overview?status=AVAILABLE')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(overviewRes.status).toBe(200);
      expect(overviewRes.body.data.summary.total).toBeGreaterThanOrEqual(200);

      const secondFreeBed = overviewRes.body.data.beds.find(
        (b: { id: string; departmentId: string }) =>
          b.id !== assignedBed.id && b.departmentId === noiDeptId
      );
      expect(secondFreeBed).toBeDefined();
      touchedBedIds.add(secondFreeBed.id);

      const transferRes = await request(app)
        .post(`/api/admin/beds/${assignedBed.id}/transfer`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ targetBedId: secondFreeBed.id, notes: 'Giám đốc điều phối chuyển phòng' });
      expect(transferRes.status).toBe(200);
      expect(transferRes.body.data.id).toBe(secondFreeBed.id);
      expect(transferRes.body.data.currentPatient.id).toBe(patientId);

      const dischargeRes = await request(app)
        .post(`/api/admin/beds/${secondFreeBed.id}/discharge`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ notes: 'Xuất viện hoàn tất' });
      expect(dischargeRes.status).toBe(200);
      expect(dischargeRes.body.data.status).toBe('AVAILABLE');
      expect(dischargeRes.body.data.currentPatient).toBeNull();
    });

    it('allows Admin direct auto-admit and Doctor post-publish admission order + Nurse cancel', async () => {
      // 1. Admin direct auto-admit
      const autoRes = await request(app)
        .post('/api/admin/beds/auto-admit')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          patientId,
          departmentId: noiDeptId,
          notes: `Auto admit ${patientCode}`
        });
      expect(autoRes.status).toBe(200);
      expect(autoRes.body.data.departmentId).toBe(noiDeptId);
      expect(autoRes.body.data.status).toBe('OCCUPIED');
      touchedBedIds.add(autoRes.body.data.id);

      const adminDisRes = await request(app)
        .post(`/api/admin/beds/${autoRes.body.data.id}/discharge`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(adminDisRes.status).toBe(200);

      // 2. Doctor publishes record without admission, then adds admission via PATCH /records/:id/admission
      const pubRes = await request(app)
        .post('/api/doctor/records')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          appointmentId: apt2Id,
          diagnosis: 'Theo dõi viêm phổi nhẹ',
          icdCode: 'J18.9',
          publish: true
        });
      expect(pubRes.status).toBe(201);
      record2Id = pubRes.body.data.medicalRecord.id;
      expect(pubRes.body.data.medicalRecord.specialtyResults.admission).toBeUndefined();

      const addAdmRes = await request(app)
        .patch(`/api/doctor/records/${record2Id}/admission`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          required: true,
          departmentId: noiDeptId,
          priority: 'NORMAL',
          reason: 'Bổ sung nhập viện sau kết quả X-quang'
        });
      expect(addAdmRes.status).toBe(200);
      expect(addAdmRes.body.data.specialtyResults.admission).toMatchObject({
        required: true,
        status: 'PENDING',
        departmentId: noiDeptId
      });

      const cancelRes = await request(app)
        .post(`/api/nurse/admission-requests/${record2Id}/cancel`)
        .set('Authorization', `Bearer ${nurseToken}`)
        .send({ reason: 'Bệnh nhân xin điều trị ngoại trú' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.admission.status).toBe('CANCELLED');
    });

    it('preserves strict cross-role RBAC on Nurse/Admin/Doctor bed & admission routes', async () => {
      const checks = [
        { token: adminToken, method: 'get' as const, path: '/api/nurse/beds' },
        { token: adminToken, method: 'get' as const, path: '/api/nurse/admission-requests' },
        { token: nurseToken, method: 'get' as const, path: '/api/admin/beds/overview' },
        { token: nurseToken, method: 'get' as const, path: '/api/admin/admission-requests' },
        { token: patientToken, method: 'get' as const, path: '/api/doctor/inpatient-departments' },
        { token: patientToken, method: 'get' as const, path: '/api/admin/beds/overview' }
      ];

      for (const c of checks) {
        const res = await request(app)[c.method](c.path).set('Authorization', `Bearer ${c.token}`);
        expect(res.status).toBe(403);
      }
    });
  });
});
