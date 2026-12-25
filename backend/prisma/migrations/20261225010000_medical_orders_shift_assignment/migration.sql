-- Y lệnh gắn với người bệnh (y_lenh), từng lần thực hiện (lan_thuc_hien_y_lenh)
-- và phân công buồng cho điều dưỡng theo ca (phan_cong_ca_dieu_duong).
-- Điều dưỡng thực hiện không lưu trong y lệnh: hệ thống dò theo người bệnh → giường → buồng → phân công ca.

-- CreateEnum
CREATE TYPE "NursePosition" AS ENUM ('STAFF', 'HEAD');

-- CreateEnum
CREATE TYPE "MedicalOrderType" AS ENUM ('MEDICATION', 'PROCEDURE', 'MONITORING', 'CARE', 'DIET');

-- CreateEnum
CREATE TYPE "MedicalOrderStatus" AS ENUM ('DRAFT', 'ACTIVE', 'STOPPED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AdministrationStatus" AS ENUM ('DUE', 'DONE', 'NOT_DONE', 'CANCELLED');

-- AlterTable
ALTER TABLE "dieu_duong" ADD COLUMN "position" "NursePosition" NOT NULL DEFAULT 'STAFF';

-- CreateTable
CREATE TABLE "y_lenh" (
    "id" TEXT NOT NULL,
    "order_code" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "stay_id" TEXT,
    "medical_record_id" TEXT,
    "treatment_sheet_id" TEXT,
    "department_id" TEXT NOT NULL,
    "execution_room_id" TEXT,
    "order_type" "MedicalOrderType" NOT NULL,
    "title" TEXT NOT NULL,
    "medicine_id" TEXT,
    "medication_name" TEXT,
    "strength" TEXT,
    "dose" TEXT,
    "route" TEXT,
    "times_per_day" INTEGER,
    "schedule_times" JSONB NOT NULL DEFAULT '[]',
    "start_date" DATE NOT NULL,
    "duration_days" INTEGER NOT NULL DEFAULT 1,
    "is_stat" BOOLEAN NOT NULL DEFAULT false,
    "monitoring_minutes" INTEGER,
    "instructions" TEXT,
    "status" "MedicalOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "ordered_by_doctor_id" TEXT NOT NULL,
    "signed_at" TIMESTAMP(3),
    "signature_hash" TEXT,
    "stopped_at" TIMESTAMP(3),
    "stopped_by_user_id" TEXT,
    "stop_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "y_lenh_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lan_thuc_hien_y_lenh" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "status" "AdministrationStatus" NOT NULL DEFAULT 'DUE',
    "performed_at" TIMESTAMP(3),
    "performed_by_nurse_id" TEXT,
    "performed_by_name" TEXT,
    "rights_check" JSONB,
    "vitals" JSONB,
    "notes" TEXT,
    "not_done_reason" TEXT,
    "room_name" TEXT,
    "bed_number" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lan_thuc_hien_y_lenh_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "phan_cong_ca_dieu_duong" (
    "id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "shift_date" DATE NOT NULL,
    "shift" TEXT NOT NULL,
    "room_id" TEXT NOT NULL,
    "nurse_id" TEXT NOT NULL,
    "assigned_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phan_cong_ca_dieu_duong_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "y_lenh_order_code_key" ON "y_lenh"("order_code");

-- CreateIndex
CREATE INDEX "y_lenh_patient_id_status_idx" ON "y_lenh"("patient_id", "status");

-- CreateIndex
CREATE INDEX "y_lenh_department_id_status_idx" ON "y_lenh"("department_id", "status");

-- CreateIndex
CREATE INDEX "y_lenh_medical_record_id_idx" ON "y_lenh"("medical_record_id");

-- CreateIndex
CREATE INDEX "y_lenh_stay_id_start_date_idx" ON "y_lenh"("stay_id", "start_date");

-- CreateIndex
CREATE INDEX "lan_thuc_hien_y_lenh_order_id_scheduled_at_idx" ON "lan_thuc_hien_y_lenh"("order_id", "scheduled_at");

-- CreateIndex
CREATE INDEX "lan_thuc_hien_y_lenh_status_scheduled_at_idx" ON "lan_thuc_hien_y_lenh"("status", "scheduled_at");

-- CreateIndex
CREATE INDEX "lan_thuc_hien_y_lenh_patient_id_scheduled_at_idx" ON "lan_thuc_hien_y_lenh"("patient_id", "scheduled_at");

-- CreateIndex
CREATE INDEX "phan_cong_ca_dieu_duong_department_id_shift_date_shift_idx" ON "phan_cong_ca_dieu_duong"("department_id", "shift_date", "shift");

-- CreateIndex
CREATE INDEX "phan_cong_ca_dieu_duong_nurse_id_shift_date_shift_idx" ON "phan_cong_ca_dieu_duong"("nurse_id", "shift_date", "shift");

-- CreateIndex
CREATE UNIQUE INDEX "phan_cong_ca_dieu_duong_shift_date_shift_room_id_nurse_id_key" ON "phan_cong_ca_dieu_duong"("shift_date", "shift", "room_id", "nurse_id");

-- AddForeignKey
ALTER TABLE "y_lenh" ADD CONSTRAINT "y_lenh_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "benh_nhan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "y_lenh" ADD CONSTRAINT "y_lenh_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "dot_dieu_tri_noi_tru"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "y_lenh" ADD CONSTRAINT "y_lenh_medical_record_id_fkey" FOREIGN KEY ("medical_record_id") REFERENCES "ho_so_benh_an"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "y_lenh" ADD CONSTRAINT "y_lenh_treatment_sheet_id_fkey" FOREIGN KEY ("treatment_sheet_id") REFERENCES "to_dieu_tri"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "y_lenh" ADD CONSTRAINT "y_lenh_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "chuyen_khoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "y_lenh" ADD CONSTRAINT "y_lenh_execution_room_id_fkey" FOREIGN KEY ("execution_room_id") REFERENCES "phong"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "y_lenh" ADD CONSTRAINT "y_lenh_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "thuoc"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "y_lenh" ADD CONSTRAINT "y_lenh_ordered_by_doctor_id_fkey" FOREIGN KEY ("ordered_by_doctor_id") REFERENCES "bac_si"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lan_thuc_hien_y_lenh" ADD CONSTRAINT "lan_thuc_hien_y_lenh_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "y_lenh"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lan_thuc_hien_y_lenh" ADD CONSTRAINT "lan_thuc_hien_y_lenh_performed_by_nurse_id_fkey" FOREIGN KEY ("performed_by_nurse_id") REFERENCES "dieu_duong"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phan_cong_ca_dieu_duong" ADD CONSTRAINT "phan_cong_ca_dieu_duong_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "chuyen_khoa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phan_cong_ca_dieu_duong" ADD CONSTRAINT "phan_cong_ca_dieu_duong_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "phong"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phan_cong_ca_dieu_duong" ADD CONSTRAINT "phan_cong_ca_dieu_duong_nurse_id_fkey" FOREIGN KEY ("nurse_id") REFERENCES "dieu_duong"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Chuyển y lệnh điều dưỡng cũ (JSON specialty_results.nursingOrders) sang bảng mới
CREATE TEMP TABLE _legacy_orders AS
SELECT
  r.id AS record_id,
  r.patient_id,
  r.doctor_id,
  d.department_id,
  r.published_at,
  r.created_at AS record_created_at,
  o.value AS item,
  o.ordinality AS idx
FROM "ho_so_benh_an" r
JOIN "bac_si" d ON d.id = r.doctor_id
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(r.specialty_results -> 'nursingOrders') = 'array'
       THEN r.specialty_results -> 'nursingOrders' ELSE '[]'::jsonb END
) WITH ORDINALITY AS o(value, ordinality);

ALTER TABLE _legacy_orders ADD COLUMN order_id TEXT;
UPDATE _legacy_orders SET order_id = md5(record_id || ':' || idx::text || ':' || clock_timestamp()::text);

INSERT INTO "y_lenh" (
  "id", "order_code", "patient_id", "medical_record_id", "department_id", "order_type", "title",
  "medication_name", "dose", "monitoring_minutes", "instructions", "start_date", "duration_days",
  "status", "ordered_by_doctor_id", "signed_at", "created_at", "updated_at"
)
SELECT
  l.order_id,
  'YL-' || upper(substr(l.order_id, 1, 10)),
  l.patient_id,
  l.record_id,
  l.department_id,
  (CASE WHEN COALESCE(l.item ->> 'medicationName', '') <> '' THEN 'MEDICATION' ELSE 'MONITORING' END)::"MedicalOrderType",
  COALESCE(NULLIF(l.item ->> 'title', ''), 'Y lệnh điều dưỡng'),
  NULLIF(l.item ->> 'medicationName', ''),
  NULLIF(l.item ->> 'dosage', ''),
  CASE WHEN (l.item ->> 'monitoringMinutes') ~ '^[0-9]+$' THEN (l.item ->> 'monitoringMinutes')::int END,
  NULLIF(l.item ->> 'instructions', ''),
  COALESCE((l.item ->> 'orderedAt')::timestamptz, l.record_created_at)::date,
  1,
  (CASE WHEN l.item ->> 'status' = 'COMPLETED' THEN 'COMPLETED'
        WHEN l.published_at IS NULL THEN 'DRAFT'
        ELSE 'ACTIVE' END)::"MedicalOrderStatus",
  l.doctor_id,
  l.published_at,
  COALESCE((l.item ->> 'orderedAt')::timestamptz, l.record_created_at),
  CURRENT_TIMESTAMP
FROM _legacy_orders l;

INSERT INTO "lan_thuc_hien_y_lenh" (
  "id", "order_id", "patient_id", "scheduled_at", "status", "performed_at", "performed_by_name", "notes", "vitals", "created_at", "updated_at"
)
SELECT
  md5(l.order_id || ':adm'),
  l.order_id,
  l.patient_id,
  COALESCE((l.item ->> 'orderedAt')::timestamptz, l.record_created_at),
  (CASE WHEN l.item ->> 'status' = 'COMPLETED' THEN 'DONE' ELSE 'DUE' END)::"AdministrationStatus",
  (l.item ->> 'completedAt')::timestamptz,
  NULLIF(l.item ->> 'completedByNurseName', ''),
  NULLIF(l.item ->> 'executionNotes', ''),
  CASE WHEN (l.item ->> 'followUpTemperature') IS NOT NULL
       THEN jsonb_build_object('temperature', (l.item ->> 'followUpTemperature')::numeric) END,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM _legacy_orders l
WHERE l.published_at IS NOT NULL OR l.item ->> 'status' = 'COMPLETED';

UPDATE "ho_so_benh_an"
SET "specialty_results" = "specialty_results" - 'nursingOrders'
WHERE "specialty_results" ? 'nursingOrders';

DROP TABLE _legacy_orders;
