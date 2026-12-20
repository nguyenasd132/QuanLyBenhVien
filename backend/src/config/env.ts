import crypto from 'crypto';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';

/** Khóa mặc định chỉ dùng cho môi trường phát triển và kiểm thử. */
export const DEV_JWT_SECRET = 'antam-hospital-dev-jwt-secret-change-in-production';

/**
 * Khi chạy thật (NODE_ENV=production) mà chưa đặt JWT_SECRET, hoặc vẫn dùng khóa mặc định,
 * hệ thống tự sinh khóa ngẫu nhiên cho tiến trình (mọi phiên cũ sẽ phải đăng nhập lại khi khởi động lại)
 * và cảnh báo, thay vì ký token bằng một khóa ai cũng biết.
 */
function resolveJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  const isWeak = !configured || configured === DEV_JWT_SECRET || configured.length < 32;
  if (NODE_ENV !== 'production') {
    return configured || DEV_JWT_SECRET;
  }
  if (isWeak) {
    // eslint-disable-next-line no-console
    console.warn(
      '[SECURITY] JWT_SECRET chưa được đặt hoặc quá yếu (cần ≥ 32 ký tự, khác khóa mặc định). ' +
        'Đang dùng khóa ngẫu nhiên cho phiên chạy này; hãy đặt JWT_SECRET trong .env.'
    );
    return crypto.randomBytes(48).toString('hex');
  }
  return configured;
}

const JWT_SECRET = resolveJwtSecret();

export const env = {
  NODE_ENV,
  PORT: Number(process.env.PORT || process.env.BACKEND_PORT || 4000),
  DATABASE_URL:
    process.env.DATABASE_URL ||
    'postgresql://antam_user:antam_password@localhost:5432/antam_hospital?schema=public',
  JWT_SECRET,
  /** Khóa HMAC để băm mã OTP trong DB; mặc định dùng chung JWT_SECRET */
  OTP_HMAC_SECRET: process.env.OTP_HMAC_SECRET?.trim() || JWT_SECRET,
  /** Mặc định 8 giờ (một ca làm việc) thay vì 7 ngày */
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  ORTHANC_URL: process.env.ORTHANC_URL || 'http://localhost:8042',
  ORTHANC_USER: process.env.ORTHANC_USER || 'antam_pacs',
  ORTHANC_PASSWORD: process.env.ORTHANC_PASSWORD || 'antam_pacs_secret',
  ORTHANC_AET: process.env.ORTHANC_AET || 'ANTAM_PACS',
  MINIO_ENDPOINT: process.env.MINIO_ENDPOINT || 'http://localhost:9000',
  MINIO_PUBLIC_URL: process.env.MINIO_PUBLIC_URL || 'http://localhost:9000',
  MINIO_ACCESS_KEY: process.env.MINIO_ACCESS_KEY || 'antam_minio',
  MINIO_SECRET_KEY: process.env.MINIO_SECRET_KEY || 'antam_minio_secret',
  /** Mã cơ sở KCB BHYT của bệnh viện (5 số, theo danh mục BHXH) — dùng để xác định đăng ký KCB ban đầu */
  HOSPITAL_BHYT_CODE: (process.env.HOSPITAL_BHYT_CODE || '79999').trim(),
  HOSPITAL_NAME: process.env.HOSPITAL_NAME || 'Bệnh viện Đa khoa An Tâm',
  /** Cấp chuyên môn kỹ thuật: BAN_DAU | CO_BAN | CHUYEN_SAU (Luật KCB 2023) */
  HOSPITAL_TECH_LEVEL: (process.env.HOSPITAL_TECH_LEVEL || 'CO_BAN').trim().toUpperCase(),
  /** Tỷ lệ hưởng khi tự đến khám ngoại trú tại cơ sở cấp cơ bản (50 hoặc 100 tùy cơ sở) */
  BHYT_SELF_REFERRAL_OUTPATIENT_RATE: Number(process.env.BHYT_SELF_REFERRAL_OUTPATIENT_RATE || 50),
  MINIO_BUCKET: process.env.MINIO_BUCKET || 'antam-medical'
};
