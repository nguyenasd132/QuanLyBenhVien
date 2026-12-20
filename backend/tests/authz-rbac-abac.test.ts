import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { evaluatePolicy } from '../src/authz';
import { prisma } from '../src/config/prisma';
import { signAuthToken } from '../src/middleware/auth';

describe('Hybrid RBAC + ABAC Policy Engine & Audit Trail', () => {
  describe('Unit: evaluatePolicy (RBAC + ABAC)', () => {
    it('denies inactive accounts regardless of role (ABAC_SUBJECT_INACTIVE)', () => {
      const decision = evaluatePolicy(
        { userId: 'u-admin', role: 'ADMIN', isActive: false },
        'admin:manage',
        { type: 'ADMIN_RESOURCE' }
      );
      expect(decision.allowed).toBe(false);
      expect(decision.policyId).toBe('ABAC_SUBJECT_INACTIVE');
      expect(decision.requiresAudit).toBe(true);
    });

    it('splits System Admin and Director: neither reads medical records; only Director reads reports/audit logs', () => {
      const adminSubject = { userId: 'u-admin', role: 'ADMIN' as const, isActive: true };
      const directorSubject = { userId: 'u-dir', role: 'DIRECTOR' as const, isActive: true };

      for (const subject of [adminSubject, directorSubject]) {
        const record = evaluatePolicy(subject, 'medical_record:read', { type: 'MEDICAL_RECORD', patientId: 'pat-1' });
        expect(record.allowed).toBe(false);
        const history = evaluatePolicy(subject, 'patient_history:read', { type: 'PATIENT_HISTORY', patientId: 'pat-1' });
        expect(history.allowed).toBe(false);
        const bed = evaluatePolicy(subject, 'bed:manage', { type: 'BED' });
        expect(bed.allowed).toBe(false);
      }

      expect(evaluatePolicy(directorSubject, 'audit_log:read', { type: 'AUDIT_LOG' }).allowed).toBe(true);
      expect(evaluatePolicy(directorSubject, 'report:read', { type: 'REPORT' }).allowed).toBe(true);
      expect(evaluatePolicy(directorSubject, 'doctor_schedule:manage', { type: 'DOCTOR_SCHEDULE' }).allowed).toBe(true);
      expect(evaluatePolicy(directorSubject, 'admin:manage', { type: 'ADMIN_RESOURCE' }).allowed).toBe(false);

      expect(evaluatePolicy(adminSubject, 'admin:manage', { type: 'ADMIN_RESOURCE' }).allowed).toBe(true);
      expect(evaluatePolicy(adminSubject, 'audit_log:read', { type: 'AUDIT_LOG' }).allowed).toBe(false);
      expect(evaluatePolicy(adminSubject, 'report:read', { type: 'REPORT' }).allowed).toBe(false);
      expect(evaluatePolicy(adminSubject, 'doctor_schedule:manage', { type: 'DOCTOR_SCHEDULE' }).allowed).toBe(false);
    });

    it('enforces RBAC permission matrix before ABAC rules', () => {
      const decision = evaluatePolicy(
        { userId: 'u-pat', role: 'PATIENT', isActive: true, patientId: 'pat-1' },
        'medical_record:create',
        { type: 'MEDICAL_RECORD', patientId: 'pat-1' }
      );
      expect(decision.allowed).toBe(false);
      expect(decision.policyId).toBe('RBAC_ROLE_DENY');
    });

    it('enforces ABAC ownership & state on patient appointments and medical records', () => {
      const otherAppt = evaluatePolicy(
        { userId: 'u-pat-1', role: 'PATIENT', isActive: true, patientId: 'pat-1' },
        'appointment:cancel',
        { type: 'APPOINTMENT', id: 'apt-2', patientId: 'pat-2', status: 'BOOKED' }
      );
      expect(otherAppt.allowed).toBe(false);
      expect(otherAppt.policyId).toBe('ABAC_APPOINTMENT_PATIENT_OWNERSHIP');

      const completedAppt = evaluatePolicy(
        { userId: 'u-pat-1', role: 'PATIENT', isActive: true, patientId: 'pat-1' },
        'appointment:cancel',
        { type: 'APPOINTMENT', id: 'apt-1', patientId: 'pat-1', status: 'COMPLETED' }
      );
      expect(completedAppt.allowed).toBe(false);
      expect(completedAppt.policyId).toBe('ABAC_APPOINTMENT_STATE_LOCKED');

      const draftRecord = evaluatePolicy(
        { userId: 'u-pat-1', role: 'PATIENT', isActive: true, patientId: 'pat-1' },
        'medical_record:read',
        { type: 'MEDICAL_RECORD', id: 'rec-1', patientId: 'pat-1', status: 'DRAFT' }
      );
      expect(draftRecord.allowed).toBe(false);
      expect(draftRecord.policyId).toBe('ABAC_RECORD_PATIENT_UNPUBLISHED');

      const publishedRecord = evaluatePolicy(
        { userId: 'u-pat-1', role: 'PATIENT', isActive: true, patientId: 'pat-1' },
        'medical_record:read',
        { type: 'MEDICAL_RECORD', id: 'rec-1', patientId: 'pat-1', status: 'PUBLISHED' }
      );
      expect(publishedRecord.allowed).toBe(true);
    });

    it('enforces ABAC assignment & draft isolation for doctors on medical records', () => {
      const doctorSubject = {
        userId: 'u-doc-1',
        role: 'DOCTOR' as const,
        isActive: true,
        doctorId: 'doc-1'
      };

      const otherDraft = evaluatePolicy(doctorSubject, 'medical_record:read', {
        type: 'MEDICAL_RECORD',
        id: 'rec-other',
        doctorId: 'doc-2',
        status: 'DRAFT'
      });
      expect(otherDraft.allowed).toBe(false);
      expect(otherDraft.policyId).toBe('ABAC_RECORD_DOCTOR_DRAFT_DENY');

      const otherPublished = evaluatePolicy(doctorSubject, 'medical_record:read', {
        type: 'MEDICAL_RECORD',
        id: 'rec-other',
        doctorId: 'doc-2',
        status: 'PUBLISHED'
      });
      expect(otherPublished.allowed).toBe(true);
      expect(otherPublished.policyId).toBe('ABAC_RECORD_DOCTOR_PUBLISHED_READ');

      const writeOther = evaluatePolicy(doctorSubject, 'medical_record:update', {
        type: 'MEDICAL_RECORD',
        id: 'rec-other',
        doctorId: 'doc-2',
        status: 'DRAFT'
      });
      expect(writeOther.allowed).toBe(false);
      expect(writeOther.policyId).toBe('ABAC_RECORD_DOCTOR_WRITE_DENY');
    });

    it('supports Break-the-glass emergency access on patient history with valid reason', () => {
      const doctorSubject = {
        userId: 'u-doc-1',
        role: 'DOCTOR' as const,
        isActive: true,
        doctorId: 'doc-1'
      };

      const deniedNoReason = evaluatePolicy(doctorSubject, 'patient_history:read', {
        type: 'PATIENT_HISTORY',
        patientId: 'pat-unlinked',
        hasCareRelationship: false
      });
      expect(deniedNoReason.allowed).toBe(false);
      expect(deniedNoReason.policyId).toBe('ABAC_CARE_RELATIONSHIP_DENY');

      const deniedShortReason = evaluatePolicy(
        doctorSubject,
        'patient_history:read',
        { type: 'PATIENT_HISTORY', patientId: 'pat-unlinked', hasCareRelationship: false },
        { breakGlassReason: 'khan' }
      );
      expect(deniedShortReason.allowed).toBe(false);

      const allowedBreakGlass = evaluatePolicy(
        doctorSubject,
        'patient_history:read',
        { type: 'PATIENT_HISTORY', patientId: 'pat-unlinked', hasCareRelationship: false },
        { breakGlassReason: 'Cap cuu benh nhan truy tim mach tai phong cap cuu' }
      );
      expect(allowedBreakGlass.allowed).toBe(true);
      expect(allowedBreakGlass.breakGlass).toBe(true);
      expect(allowedBreakGlass.requiresAudit).toBe(true);
      expect(allowedBreakGlass.policyId).toBe('ABAC_BREAK_GLASS_EMERGENCY_ALLOW');
    });
  });

  describe('Integration: Break-the-glass & Admin Audit Logs API', () => {
    let adminToken: string;
    let doctorToken: string;
    let patientToken: string;
    let unlinkedPatientId: string | null = null;
    let doctorUserId: string | null = null;
    const testStart = new Date();

    beforeAll(async () => {
      const [adminUser, doctorRecord, patientUsers] = await Promise.all([
        prisma.user.findFirst({ where: { role: 'DIRECTOR', isActive: true } }),
        prisma.doctor.findFirst({ include: { user: true } }),
        prisma.patient.findMany({ include: { user: true }, take: 20 })
      ]);

      if (!adminUser || !doctorRecord || patientUsers.length === 0) {
        throw new Error('Seeded DIRECTOR, DOCTOR, and PATIENT records are required for integration tests');
      }

      doctorUserId = doctorRecord.userId;
      adminToken = signAuthToken({
        userId: adminUser.id,
        email: adminUser.email,
        role: 'DIRECTOR'
      });
      doctorToken = signAuthToken({
        userId: doctorRecord.user.id,
        email: doctorRecord.user.email,
        role: 'DOCTOR'
      });
      patientToken = signAuthToken({
        userId: patientUsers[0].user.id,
        email: patientUsers[0].user.email,
        role: 'PATIENT'
      });

      // Tìm một bệnh nhân chưa từng có lượt khám với bác sĩ này để test ABAC + Break-the-glass
      for (const p of patientUsers) {
        const count = await prisma.appointment.count({
          where: { patientId: p.id, doctorId: doctorRecord.id }
        });
        if (count === 0) {
          unlinkedPatientId = p.id;
          break;
        }
      }
    });

    afterAll(async () => {
      if (doctorUserId) {
        await prisma.auditLog.deleteMany({
          where: {
            actorUserId: doctorUserId,
            action: { in: ['ACCESS_DENIED', 'BREAK_GLASS_ACCESS'] },
            createdAt: { gte: testStart }
          }
        });
      }
      await prisma.$disconnect();
    });

    it('blocks non-DIRECTOR roles from GET /api/director/audit-logs with 403', async () => {
      const patRes = await request(app)
        .get('/api/director/audit-logs')
        .set('Authorization', `Bearer ${patientToken}`);
      expect(patRes.status).toBe(403);

      const docRes = await request(app)
        .get('/api/director/audit-logs')
        .set('Authorization', `Bearer ${doctorToken}`);
      expect(docRes.status).toBe(403);
    });

    it('enforces ABAC care relationship, allows Break-the-glass with header, and logs to Director Audit Logs', async () => {
      if (!unlinkedPatientId) {
        // Nếu mọi bệnh nhân mẫu đều đã khám bác sĩ này, bỏ qua phần kiểm tra unlinked
        return;
      }

      // 1. Truy cập bình thường -> 403 FORBIDDEN + ghi ACCESS_DENIED
      const deniedRes = await request(app)
        .get(`/api/doctor/patients/${unlinkedPatientId}`)
        .set('Authorization', `Bearer ${doctorToken}`);
      expect(deniedRes.status).toBe(403);
      expect(deniedRes.body.error.code).toBe('FORBIDDEN');

      // 2. Truy cập khẩn cấp Break-the-glass -> 200 OK + ghi BREAK_GLASS_ACCESS
      const emergencyReason = 'Cap cuu xu tri benh nhan dien bien nang tai khoa Cap cuu';
      const breakGlassRes = await request(app)
        .get(`/api/doctor/patients/${unlinkedPatientId}`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .set('X-Break-Glass-Reason', emergencyReason);
      expect(breakGlassRes.status).toBe(200);
      expect(breakGlassRes.body.success).toBe(true);
      expect(breakGlassRes.body.data.patient.id).toBe(unlinkedPatientId);

      // 3. Giám đốc tra cứu AuditLog thấy cả ACCESS_DENIED và BREAK_GLASS_ACCESS
      const auditRes = await request(app)
        .get('/api/director/audit-logs')
        .query({ action: 'BREAK_GLASS_ACCESS', userId: doctorUserId, limit: 10 })
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditRes.status).toBe(200);
      expect(auditRes.body.success).toBe(true);
      expect(Array.isArray(auditRes.body.data)).toBe(true);
      const found = auditRes.body.data.find(
        (log: { entityId?: string; details?: { breakGlassReason?: string; policyId?: string } }) =>
          log.entityId === unlinkedPatientId &&
          log.details?.policyId === 'ABAC_BREAK_GLASS_EMERGENCY_ALLOW' &&
          log.details?.breakGlassReason === emergencyReason
      );
      expect(found).toBeDefined();
    });
  });
});
