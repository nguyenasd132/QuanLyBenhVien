import crypto from 'crypto';

/**
 * SĐT ngẫu nhiên cho dữ liệu test. Mỗi SĐT chỉ thuộc một tài khoản (unique phone_normalized),
 * nên test không được dùng số cố định: chạy lại test hoặc trùng dữ liệu mẫu sẽ báo 409.
 */
export function uniquePhone(prefix = '08'): string {
  return `${prefix}${String(crypto.randomInt(0, 100_000_000)).padStart(8, '0')}`;
}
