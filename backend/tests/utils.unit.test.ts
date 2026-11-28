import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema, updateProfileSchema } from '../src/services/auth.service';
import { generateHospitalCode, generateSequentialCode } from '../src/utils/codes';
import {
  addDays,
  computeEstimatedTime,
  formatDateOnly,
  getSessionBounds,
  getSessionLabel,
  toDateOnly
} from '../src/utils/date';

describe('Backend Utils & Auth Schema Unit Tests', () => {
  describe('utils/date.ts', () => {
    it('converts and formats YYYY-MM-DD dates deterministically', () => {
      const date = toDateOnly('2026-11-28');
      expect(formatDateOnly(date)).toBe('2026-11-28');
      expect(addDays('2026-11-28', 3)).toBe('2026-12-01');
      expect(addDays('2026-11-28', -1)).toBe('2026-11-27');
    });

    it('throws error on invalid date input', () => {
      expect(() => toDateOnly('invalid-date')).toThrow();
    });

    it('returns correct session bounds and labels', () => {
      expect(getSessionBounds('MORNING')).toEqual({
        startTime: '07:30',
        endTime: '11:30',
        startMinutes: 450
      });
      expect(getSessionBounds('AFTERNOON')).toEqual({
        startTime: '13:30',
        endTime: '17:00',
        startMinutes: 810
      });
      expect(getSessionLabel('MORNING')).toContain('07:30 - 11:30');
      expect(getSessionLabel('AFTERNOON')).toContain('13:30 - 17:00');
    });

    it('computes estimated appointment times from STT and avg minutes', () => {
      expect(computeEstimatedTime('MORNING', 1, 12)).toBe('07:30');
      expect(computeEstimatedTime('MORNING', 4, 12)).toBe('08:06');
      expect(computeEstimatedTime('AFTERNOON', 1, 15)).toBe('13:30');
      expect(computeEstimatedTime('AFTERNOON', 3, 15)).toBe('14:00');
    });
  });

  describe('utils/codes.ts', () => {
    it('generates hospital codes with prefix, date, and 6-char hex suffix', () => {
      const code = generateHospitalCode('BN');
      expect(code).toMatch(/^BN-\d{8}-[0-9A-F]{6}$/);
    });

    it('generates padded sequential codes', () => {
      expect(generateSequentialCode('BN', 42, 5)).toBe('BN-00042');
      expect(generateSequentialCode('BS', 7, 3)).toBe('BS-007');
    });
  });

  describe('services/auth.service.ts schemas', () => {
    it('normalizes email to lowercase in loginSchema & registerSchema', () => {
      const loginParsed = loginSchema.parse({
        email: '  Admin@AnTam.VN ',
        password: '123456'
      });
      expect(loginParsed.email).toBe('admin@antam.vn');

      const regParsed = registerSchema.parse({
        email: '  NewUser@AnTam.VN ',
        password: 'password123',
        fullName: '  Nguyễn Văn Test ',
        phone: ''
      });
      expect(regParsed.email).toBe('newuser@antam.vn');
      expect(regParsed.fullName).toBe('Nguyễn Văn Test');
      expect(regParsed.phone).toBeUndefined();
    });

    it('rejects short passwords in registerSchema and updateProfileSchema', () => {
      expect(
        registerSchema.safeParse({
          email: 'a@b.vn',
          password: '123',
          fullName: 'Test User'
        }).success
      ).toBe(false);

      expect(
        updateProfileSchema.safeParse({
          currentPassword: '123456',
          newPassword: '123'
        }).success
      ).toBe(false);
    });
  });
});
