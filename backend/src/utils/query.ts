/** Lấy tham số query dạng chuỗi đã cắt khoảng trắng; chuỗi rỗng hoặc không phải chuỗi trả về undefined. */
export function getQueryString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
