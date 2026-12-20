import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { signAuthToken } from '../src/middleware/auth';
import { Role } from '../src/types';

async function getRealOrFallbackToken(email: string, role: Role, fallbackId: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true }
  });
  return signAuthToken({
    userId: user?.id ?? fallbackId,
    email: user?.email ?? email,
    role: user?.role ?? role
  });
}

describe('Routes Auth & RBAC Middleware (/api)', () => {
  let patientToken: string;
  let doctorToken: string;
  let nurseToken: string;
  let adminToken: string;
  let directorToken: string;

  beforeAll(async () => {
    [patientToken, doctorToken, nurseToken, adminToken, directorToken] = await Promise.all([
      getRealOrFallbackToken('minhanh.patient@antam.vn', 'PATIENT', '00000000-0000-0000-0000-000000000011'),
      getRealOrFallbackToken('long.doctor@antam.vn', 'DOCTOR', '00000000-0000-0000-0000-000000000012'),
      getRealOrFallbackToken('mai.nurse@antam.vn', 'NURSE', '00000000-0000-0000-0000-000000000013'),
      getRealOrFallbackToken('admin@antam.vn', 'ADMIN', '00000000-0000-0000-0000-000000000014'),
      getRealOrFallbackToken('director@antam.vn', 'DIRECTOR', '00000000-0000-0000-0000-000000000015')
    ]);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('Public & 404 endpoints', () => {
    it('GET /api/health returns 200 OK without authentication', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ok');
    });

    it('returns 404 NOT_FOUND for unknown API paths', async () => {
      const res = await request(app).get('/api/non-existent-endpoint');
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('401 UNAUTHORIZED when token is missing or invalid', () => {
    const protectedEndpoints = [
      { method: 'get' as const, path: '/api/auth/me' },
      { method: 'patch' as const, path: '/api/auth/profile' },
      { method: 'get' as const, path: '/api/notifications' },
      { method: 'get' as const, path: '/api/patient/appointments' },
      { method: 'get' as const, path: '/api/doctor/queue' },
      { method: 'get' as const, path: '/api/nurse/beds' },
      { method: 'get' as const, path: '/api/cashier/payments' },
      { method: 'post' as const, path: '/api/nurse/appointments/walk-in' },
      { method: 'get' as const, path: '/api/director/dashboard' }
    ];

    it.each(protectedEndpoints)(
      'rejects unauthenticated $method $path with 401',
      async ({ method, path }) => {
        const res = await request(app)[method](path);
        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
      }
    );

    it('rejects malformed or tampered JWT tokens with 401', async () => {
      const malformedRes = await request(app)
        .get('/api/nurse/beds')
        .set('Authorization', 'Token abc123');
      expect(malformedRes.status).toBe(401);

      const tamperedRes = await request(app)
        .get('/api/nurse/beds')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(tamperedRes.status).toBe(401);
      expect(tamperedRes.body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('403 FORBIDDEN on cross-role portal access', () => {
    it('blocks PATIENT from DOCTOR, NURSE, and ADMIN endpoints', async () => {
      const targets = [
        '/api/doctor/queue',
        '/api/nurse/beds',
        '/api/cashier/payments',
        '/api/nurse/patients',
        '/api/admin/departments',
        '/api/director/dashboard'
      ];

      for (const path of targets) {
        const res = await request(app).get(path).set('Authorization', `Bearer ${patientToken}`);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
    });

    it('blocks DOCTOR from PATIENT, NURSE, and ADMIN endpoints', async () => {
      const targets = ['/api/patient/appointments', '/api/nurse/beds', '/api/admin/departments', '/api/director/dashboard'];

      for (const path of targets) {
        const res = await request(app).get(path).set('Authorization', `Bearer ${doctorToken}`);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
    });

    it('blocks NURSE from PATIENT, DOCTOR, and ADMIN endpoints', async () => {
      const targets = ['/api/patient/appointments', '/api/doctor/queue', '/api/admin/departments', '/api/director/dashboard'];

      for (const path of targets) {
        const res = await request(app).get(path).set('Authorization', `Bearer ${nurseToken}`);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
    });

    it('blocks ADMIN from PATIENT, DOCTOR, NURSE, and DIRECTOR endpoints', async () => {
      const targets = [
        '/api/patient/appointments',
        '/api/doctor/queue',
        '/api/nurse/beds',
        '/api/director/dashboard',
        '/api/imaging/studies',
        '/api/imaging/assets'
      ];

      for (const path of targets) {
        const res = await request(app).get(path).set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
    });

    it('blocks DIRECTOR from PATIENT, DOCTOR, NURSE, CASHIER, and ADMIN endpoints', async () => {
      const targets = [
        '/api/patient/appointments',
        '/api/doctor/queue',
        '/api/nurse/beds',
        '/api/cashier/payments',
        '/api/admin/departments',
        '/api/inpatient/stays',
        '/api/imaging/studies',
        '/api/imaging/assets'
      ];

      for (const path of targets) {
        const res = await request(app).get(path).set('Authorization', `Bearer ${directorToken}`);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
      }
    });
  });

  describe('Authorized portal pass-through', () => {
    it('allows each role past requireRole into its own portal prefix', async () => {
      const ownPortalChecks = [
        { token: patientToken, path: '/api/patient/appointments' },
        { token: doctorToken, path: '/api/doctor/queue' },
        { token: nurseToken, path: '/api/nurse/procedures' },
        { token: adminToken, path: '/api/admin/departments' },
        { token: directorToken, path: '/api/director/dashboard' }
      ];

      for (const check of ownPortalChecks) {
        const res = await request(app)
          .get(check.path)
          .set('Authorization', `Bearer ${check.token}`);
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(403);
      }
    });
  });
});
