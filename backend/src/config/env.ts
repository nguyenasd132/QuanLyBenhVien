import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || process.env.BACKEND_PORT || 4000),
  DATABASE_URL:
    process.env.DATABASE_URL ||
    'postgresql://antam_user:antam_password@localhost:5432/antam_hospital?schema=public',
  JWT_SECRET: process.env.JWT_SECRET || 'antam-hospital-dev-jwt-secret-change-in-production',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  ORTHANC_URL: process.env.ORTHANC_URL || 'http://localhost:8042',
  ORTHANC_USER: process.env.ORTHANC_USER || 'antam_pacs',
  ORTHANC_PASSWORD: process.env.ORTHANC_PASSWORD || 'antam_pacs_secret',
  ORTHANC_AET: process.env.ORTHANC_AET || 'ANTAM_PACS',
  MINIO_ENDPOINT: process.env.MINIO_ENDPOINT || 'http://localhost:9000',
  MINIO_PUBLIC_URL: process.env.MINIO_PUBLIC_URL || 'http://localhost:9000',
  MINIO_ACCESS_KEY: process.env.MINIO_ACCESS_KEY || 'antam_minio',
  MINIO_SECRET_KEY: process.env.MINIO_SECRET_KEY || 'antam_minio_secret',
  MINIO_BUCKET: process.env.MINIO_BUCKET || 'antam-medical'
};
