import { Prisma } from '@prisma/client';

/** Đọc cột JSONB dạng mảng; trả về mảng rỗng nếu giá trị không phải mảng. */
export function asJsonArray<T>(value: Prisma.JsonValue | null | undefined): T[] {
  return Array.isArray(value) ? (value as unknown as T[]) : [];
}

/** Giá trị là object thường (không phải null, không phải mảng). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
