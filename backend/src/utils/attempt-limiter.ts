import { tooManyAttempts } from './errors';

/**
 * Bộ đếm số lần thử theo cửa sổ thời gian, lưu trong bộ nhớ tiến trình.
 * Dùng để chống dò mật khẩu / OTP: quá `maxAttempts` lần trong `windowMs` thì khóa tạm `lockMs`.
 *
 * Lưu ý: bộ đếm nằm trong RAM của một tiến trình backend. Nếu chạy nhiều bản backend
 * sau load balancer thì cần chuyển sang Redis hoặc bảng DB dùng chung.
 */
export class AttemptLimiter {
  private readonly entries = new Map<string, { count: number; windowStart: number; lockedUntil: number }>();

  constructor(
    private readonly options: { maxAttempts: number; windowMs: number; lockMs: number; message: string }
  ) {}

  /** Ném lỗi 429 nếu khóa đang bị tạm khóa. */
  assertNotLocked(key: string, now = Date.now()): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    if (entry.lockedUntil > now) {
      const retryAfterSeconds = Math.ceil((entry.lockedUntil - now) / 1000);
      const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
      throw tooManyAttempts(`${this.options.message} Vui lòng thử lại sau khoảng ${minutes} phút.`, retryAfterSeconds);
    }
    if (now - entry.windowStart > this.options.windowMs) {
      this.entries.delete(key);
    }
  }

  /** Ghi nhận một lần thử (thất bại hoặc một lượt yêu cầu). Trả về true nếu vừa bị khóa. */
  hit(key: string, now = Date.now()): boolean {
    let entry = this.entries.get(key);
    if (!entry || now - entry.windowStart > this.options.windowMs) {
      entry = { count: 0, windowStart: now, lockedUntil: 0 };
      this.entries.set(key, entry);
    }
    entry.count += 1;
    if (entry.count >= this.options.maxAttempts) {
      entry.lockedUntil = now + this.options.lockMs;
      entry.count = 0;
      entry.windowStart = now;
      return true;
    }
    this.pruneIfLarge(now);
    return false;
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  clearAll(): void {
    this.entries.clear();
  }

  private pruneIfLarge(now: number) {
    if (this.entries.size < 10_000) return;
    for (const [key, entry] of this.entries) {
      if (entry.lockedUntil <= now && now - entry.windowStart > this.options.windowMs) {
        this.entries.delete(key);
      }
    }
  }
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** Sai mật khẩu 5 lần / 15 phút cho cùng một email → khóa đăng nhập 15 phút. */
export const loginFailureByAccount = new AttemptLimiter({
  maxAttempts: 5,
  windowMs: FIFTEEN_MINUTES,
  lockMs: FIFTEEN_MINUTES,
  message: 'Bạn đã nhập sai mật khẩu quá 5 lần nên tài khoản tạm thời bị khóa đăng nhập.'
});

/** Một địa chỉ IP sai 20 lần / 15 phút (dò nhiều tài khoản) → chặn 15 phút. */
export const loginFailureByIp = new AttemptLimiter({
  maxAttempts: 20,
  windowMs: FIFTEEN_MINUTES,
  lockMs: FIFTEEN_MINUTES,
  message: 'Có quá nhiều lần đăng nhập sai từ thiết bị này.'
});

/** Mỗi số điện thoại được yêu cầu tối đa 5 mã OTP / 15 phút. */
export const otpRequestByPhone = new AttemptLimiter({
  maxAttempts: 5,
  windowMs: FIFTEEN_MINUTES,
  lockMs: FIFTEEN_MINUTES,
  message: 'Bạn đã yêu cầu quá nhiều mã OTP.'
});

/** Nhập sai OTP 10 lần / 15 phút (cộng dồn qua nhiều mã) → khóa đăng nhập OTP 15 phút. */
export const otpFailureByPhone = new AttemptLimiter({
  maxAttempts: 10,
  windowMs: FIFTEEN_MINUTES,
  lockMs: FIFTEEN_MINUTES,
  message: 'Bạn đã nhập sai mã OTP quá nhiều lần.'
});

export function resetAllAuthLimiters() {
  loginFailureByAccount.clearAll();
  loginFailureByIp.clearAll();
  otpRequestByPhone.clearAll();
  otpFailureByPhone.clearAll();
}
