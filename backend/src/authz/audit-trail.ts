import { Request } from 'express';
import { prisma } from '../config/prisma';
import { recordAuditEvent } from './audit';

/**
 * Tiện ích ghi nhật ký cho các thao tác ghi (tạo / sửa / khóa / xóa) ở tầng route.
 * - Không bao giờ lưu mật khẩu, OTP, token: chỉ đánh dấu là "có thay đổi".
 * - Với thao tác sửa: lưu giá trị trước và sau của từng trường được gửi lên (`changes`).
 * - Ghi log chỉ sau khi nghiệp vụ thành công; lỗi ghi log không làm hỏng request (fail-safe).
 */

const SENSITIVE_KEY = /pass(word)?|otp|token|secret|hash/i;

export type AuditSnapshot = Record<string, unknown>;
export type AuditChanges = Record<string, { from: unknown; to: unknown }>;

/** Bỏ các trường nhạy cảm khỏi dữ liệu trước khi lưu vào nhật ký. */
export function redactAuditInput(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (value === undefined) continue;
    if (SENSITIVE_KEY.test(key)) {
      out[`${key}Changed`] = true;
      continue;
    }
    out[key] = value;
  }
  return out;
}

function normalize(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (value === undefined) return null;
  return value;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

/** So sánh dữ liệu gửi lên với bản ghi trước khi sửa, chỉ giữ các trường thật sự thay đổi. */
export function diffForAudit(before: AuditSnapshot | null, input: unknown): AuditChanges {
  const changes: AuditChanges = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return changes;
  for (const [key, to] of Object.entries(input as Record<string, unknown>)) {
    if (to === undefined || SENSITIVE_KEY.test(key)) continue;
    const from = before ? before[key] : undefined;
    if (!before || !sameValue(from, to)) {
      changes[key] = { from: normalize(from), to: normalize(to) };
    }
  }
  return changes;
}

/** Trường mật khẩu có được gửi lên (đặt lại mật khẩu) hay không. */
export function hasPasswordReset(input: unknown): boolean {
  if (!input || typeof input !== 'object') return false;
  const value = (input as Record<string, unknown>).password;
  return typeof value === 'string' && value.length > 0;
}

/** Ghi nhật ký với người thực hiện, vai trò và IP lấy từ request. */
export async function auditFromRequest(
  req: Request,
  event: { action: string; entityType: string; entityId?: string | null; details?: Record<string, unknown> }
): Promise<void> {
  await recordAuditEvent({
    userId: req.user?.userId ?? null,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId ?? null,
    details: {
      ...(event.details ?? {}),
      actorRole: req.user?.role ?? undefined,
      ipAddress: req.ip ?? undefined,
      occurredAt: new Date().toISOString()
    }
  });
}

/* ---------- Ảnh chụp bản ghi trước khi sửa (để lưu giá trị cũ) ---------- */

export type AuditEntityType =
  | 'DEPARTMENT'
  | 'ROOM'
  | 'BED'
  | 'MEDICINE'
  | 'SERVICE'
  | 'DOCTOR'
  | 'NURSE'
  | 'CASHIER'
  | 'DOCTOR_SCHEDULE';

/** Đọc bản ghi hiện tại để so sánh. Trả về null nếu không tìm thấy hoặc lỗi (không chặn nghiệp vụ). */
export async function loadAuditSnapshot(type: AuditEntityType, id: string): Promise<AuditSnapshot | null> {
  try {
    switch (type) {
      case 'DEPARTMENT':
        return (await prisma.department.findUnique({ where: { id } })) as AuditSnapshot | null;
      case 'ROOM':
        return (await prisma.room.findUnique({ where: { id } })) as AuditSnapshot | null;
      case 'BED':
        return (await prisma.bed.findUnique({ where: { id } })) as AuditSnapshot | null;
      case 'MEDICINE':
        return (await prisma.medicine.findUnique({ where: { id } })) as AuditSnapshot | null;
      case 'SERVICE':
        return (await prisma.service.findUnique({ where: { id } })) as AuditSnapshot | null;
      case 'DOCTOR': {
        const row = await prisma.doctor.findUnique({
          where: { id },
          include: { user: { select: { email: true, fullName: true, phone: true, isActive: true, role: true } } }
        });
        if (!row) return null;
        const { user, ...doctor } = row;
        return { ...doctor, ...user };
      }
      case 'NURSE': {
        const row = await prisma.nurse.findUnique({
          where: { id },
          include: { user: { select: { email: true, fullName: true, phone: true, isActive: true, role: true } } }
        });
        if (!row) return null;
        const { user, ...nurse } = row;
        return { ...nurse, ...user };
      }
      case 'CASHIER':
        return (await prisma.user.findUnique({
          where: { id },
          select: { id: true, email: true, fullName: true, phone: true, isActive: true, role: true }
        })) as AuditSnapshot | null;
      case 'DOCTOR_SCHEDULE':
        return (await prisma.doctorSchedule.findUnique({ where: { id } })) as AuditSnapshot | null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** Tóm tắt nhận diện bản ghi (mã, tên) để người đọc nhật ký không phải tra id. */
export function describeSnapshot(snapshot: AuditSnapshot | null | undefined): Record<string, unknown> {
  if (!snapshot) return {};
  const keys = [
    'code',
    'name',
    'bedNumber',
    'doctorCode',
    'nurseCode',
    'email',
    'fullName',
    'role',
    'doctorId',
    'scheduleDate',
    'session'
  ];
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (snapshot[key] !== undefined && snapshot[key] !== null) out[key] = normalize(snapshot[key]);
  }
  return out;
}

/** Chọn mã thao tác cho tài khoản nhân viên: khóa / mở khóa / cập nhật. */
export function accountAction(before: AuditSnapshot | null, input: unknown): string {
  const nextActive = (input as { isActive?: unknown } | null)?.isActive;
  const wasActive = before?.isActive;
  if (nextActive === false && wasActive !== false) return 'ACCOUNT_LOCKED';
  if (nextActive === true && wasActive === false) return 'ACCOUNT_UNLOCKED';
  return 'ACCOUNT_UPDATED';
}

const PRICE_FIELDS = ['unitPrice', 'bhytPrice', 'bhytCovered', 'consultationFee', 'bedDailyRate', 'bhytBedDailyRate'];

/** Có thay đổi giá / mức chi trả BHYT không. */
export function hasPriceChange(changes: AuditChanges): boolean {
  return PRICE_FIELDS.some((key) => key in changes);
}

/** Lấy các trường liên quan đến giá từ changes để hiển thị nổi bật. */
export function priceChanges(changes: AuditChanges): AuditChanges {
  const out: AuditChanges = {};
  for (const key of PRICE_FIELDS) if (changes[key]) out[key] = changes[key];
  return out;
}
