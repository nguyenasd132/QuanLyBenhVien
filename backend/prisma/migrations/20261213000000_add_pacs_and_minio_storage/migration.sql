-- Migration: Add Orthanc PACS Imaging Studies and MinIO/S3 Storage Assets
CREATE TYPE "ImagingModality" AS ENUM ('XRAY', 'CT', 'MRI', 'ULTRASOUND');

CREATE TYPE "StorageAssetCategory" AS ENUM (
  'DICOM_STUDY',
  'E_INVOICE_PDF',
  'BHYT_CARD_IMAGE',
  'MEDICAL_REPORT',
  'BACKUP_ARCHIVE'
);

CREATE TABLE "imaging_studies" (
  "id" TEXT NOT NULL,
  "study_code" TEXT NOT NULL,
  "study_instance_uid" TEXT NOT NULL,
  "orthanc_study_id" TEXT,
  "medical_record_id" TEXT,
  "appointment_id" TEXT,
  "patient_id" TEXT NOT NULL,
  "ordered_by_doctor_id" TEXT,
  "modality" "ImagingModality" NOT NULL,
  "body_part" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "slice_count" INTEGER NOT NULL DEFAULT 1,
  "radiologist_note" TEXT,
  "technician_name" TEXT,
  "storage_bucket" TEXT NOT NULL DEFAULT 'antam-medical',
  "dicom_object_key" TEXT NOT NULL,
  "preview_url" TEXT NOT NULL,
  "dicom_metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "imaging_studies_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "storage_assets" (
  "id" TEXT NOT NULL,
  "bucket" TEXT NOT NULL DEFAULT 'antam-medical',
  "object_key" TEXT NOT NULL,
  "original_name" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "category" "StorageAssetCategory" NOT NULL,
  "checksum_sha256" TEXT,
  "patient_id" TEXT,
  "imaging_study_id" TEXT,
  "invoice_id" TEXT,
  "uploaded_by_user_id" TEXT,
  "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "storage_assets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "imaging_studies_study_code_key" ON "imaging_studies"("study_code");
CREATE UNIQUE INDEX "imaging_studies_study_instance_uid_key" ON "imaging_studies"("study_instance_uid");
CREATE INDEX "imaging_studies_patient_id_captured_at_idx" ON "imaging_studies"("patient_id", "captured_at");
CREATE INDEX "imaging_studies_medical_record_id_idx" ON "imaging_studies"("medical_record_id");
CREATE INDEX "imaging_studies_modality_captured_at_idx" ON "imaging_studies"("modality", "captured_at");
CREATE INDEX "imaging_studies_dicom_metadata_gin_idx" ON "imaging_studies" USING GIN ("dicom_metadata");

CREATE UNIQUE INDEX "storage_assets_object_key_key" ON "storage_assets"("object_key");
CREATE INDEX "storage_assets_category_created_at_idx" ON "storage_assets"("category", "created_at");
CREATE INDEX "storage_assets_patient_id_created_at_idx" ON "storage_assets"("patient_id", "created_at");
CREATE INDEX "storage_assets_metadata_gin_idx" ON "storage_assets" USING GIN ("metadata");

ALTER TABLE "imaging_studies"
  ADD CONSTRAINT "imaging_studies_medical_record_id_fkey"
  FOREIGN KEY ("medical_record_id") REFERENCES "medical_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "imaging_studies"
  ADD CONSTRAINT "imaging_studies_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "imaging_studies"
  ADD CONSTRAINT "imaging_studies_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "imaging_studies"
  ADD CONSTRAINT "imaging_studies_ordered_by_doctor_id_fkey"
  FOREIGN KEY ("ordered_by_doctor_id") REFERENCES "doctors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "storage_assets"
  ADD CONSTRAINT "storage_assets_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "storage_assets"
  ADD CONSTRAINT "storage_assets_imaging_study_id_fkey"
  FOREIGN KEY ("imaging_study_id") REFERENCES "imaging_studies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "storage_assets"
  ADD CONSTRAINT "storage_assets_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "storage_assets"
  ADD CONSTRAINT "storage_assets_uploaded_by_user_id_fkey"
  FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
