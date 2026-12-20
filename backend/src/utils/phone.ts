import { prisma } from '../config/prisma';
import { conflict } from './errors';

/**
 * Chuẩn hóa SĐT Việt Nam về dạng 0xxxxxxxxx (bỏ khoảng trắng, dấu chấm, +84/84).
 * Hàm SQL antam_normalize_phone trong migration 20261221000000 làm đúng như hàm này.
 */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+84')) return `0${digits.slice(3).replace(/\D/g, '')}`;
  if (digits.startsWith('84') && digits.length >= 10) return `0${digits.slice(2).replace(/\D/g, '')}`;
  return digits.replace(/\D/g, '');
}

type UserLookupClient = { user: Pick<typeof prisma.user, 'findUnique'> };

/**
 * Báo lỗi 409 dễ hiểu nếu SĐT đã thuộc về tài khoản khác.
 * Unique index tai_khoan.phone_normalized ở DB vẫn là chốt chặn cuối khi hai yêu cầu đến cùng lúc.
 */
export async function assertPhoneAvailable(
  phone: string | null | undefined,
  exceptUserId?: string,
  db: UserLookupClient = prisma
): Promise<void> {
  if (!phone) return;
  const normalized = normalizePhone(phone);
  if (!normalized) return;
  const owner = await db.user.findUnique({ where: { phoneNormalized: normalized }, select: { id: true } });
  if (owner && owner.id !== exceptUserId) {
    throw conflict(
      `Số điện thoại ${normalized} đã được dùng cho một tài khoản khác`,
      { field: 'phone' },
      'PHONE_ALREADY_USED'
    );
  }
}
