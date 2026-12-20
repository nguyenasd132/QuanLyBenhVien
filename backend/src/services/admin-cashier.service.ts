import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { CreateCashierInput, UpdateCashierInput } from '../schemas/admin.schemas';
import { badRequest, conflict, notFound } from '../utils/errors';
import { assertPhoneAvailable } from '../utils/phone';
import { BCRYPT_SALT_ROUNDS } from '../config/security';

/** Quản lý tài khoản thu ngân (Role CASHIER) cho Giám đốc / quản trị. */

export interface CashierDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  confirmedPaymentsCount: number;
}

const SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  isActive: true,
  createdAt: true,
  _count: { select: { cashierConfirmedPayments: true } }
} satisfies Prisma.UserSelect;

function toDto(u: Prisma.UserGetPayload<{ select: typeof SELECT }>): CashierDto {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    isActive: u.isActive,
    createdAt: u.createdAt.toISOString(),
    confirmedPaymentsCount: u._count.cashierConfirmedPayments
  };
}

async function getCashierOrThrow(id: string) {
  const u = await prisma.user.findUnique({ where: { id }, select: { ...SELECT, role: true } });
  if (!u || u.role !== 'CASHIER') throw notFound('Không tìm thấy nhân viên thu ngân');
  return u;
}

export async function listCashiers(query: { search?: string; includeInactive?: string }) {
  const where: Prisma.UserWhereInput = { role: 'CASHIER' };
  if (query.includeInactive !== 'true') where.isActive = true;
  if (query.search) {
    where.OR = [
      { fullName: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { phone: { contains: query.search } }
    ];
  }
  const rows = await prisma.user.findMany({ where, select: SELECT, orderBy: { fullName: 'asc' } });
  return rows.map(toDto);
}

export async function createCashier(input: CreateCashierInput) {
  const exists = await prisma.user.findFirst({
    where: { email: { equals: input.email, mode: 'insensitive' } },
    select: { id: true }
  });
  if (exists) throw conflict(`Email "${input.email}" đã được sử dụng`);
  await assertPhoneAvailable(input.phone);
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);
  try {
    const u = await prisma.user.create({
      data: { email: input.email, passwordHash, fullName: input.fullName, phone: input.phone ?? null, role: 'CASHIER' },
      select: SELECT
    });
    return toDto(u);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('Email hoặc số điện thoại đã được sử dụng');
    }
    throw err;
  }
}

export async function updateCashier(id: string, input: UpdateCashierInput) {
  await getCashierOrThrow(id);
  if (input.phone) await assertPhoneAvailable(input.phone, id);
  const data: Prisma.UserUpdateInput = {};
  if (input.fullName !== undefined) data.fullName = input.fullName;
  if (input.phone !== undefined) data.phone = input.phone;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.password) {
    data.passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);
    // Đổi mật khẩu thì thu hồi các phiên đăng nhập cũ
    data.tokenVersion = { increment: 1 };
  }
  if (input.isActive === false) data.tokenVersion = { increment: 1 };
  if (Object.keys(data).length === 0) throw badRequest('Không có thông tin cần cập nhật');
  const u = await prisma.user.update({ where: { id }, data, select: SELECT });
  return toDto(u);
}

/** Xóa mềm: ngưng tài khoản, giữ lịch sử thu tiền. */
export async function deactivateCashier(id: string) {
  const u = await getCashierOrThrow(id);
  if (u.isActive) {
    await prisma.user.update({ where: { id }, data: { isActive: false, tokenVersion: { increment: 1 } } });
  }
  return { deleted: true };
}
