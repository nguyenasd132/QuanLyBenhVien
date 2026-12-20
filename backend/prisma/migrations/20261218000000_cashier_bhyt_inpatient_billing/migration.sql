-- Vai trò Thu ngân, thu tiền CLS trước, BHYT theo từng dòng, tiền nội trú (tạm ứng, tiền giường, quyết toán)

-- CreateEnum
CREATE TYPE "InpatientStayStatus" AS ENUM ('ACTIVE', 'DISCHARGED', 'SETTLED');
CREATE TYPE "RefundStatus" AS ENUM ('NONE', 'PENDING', 'REFUNDED');

-- AlterEnum
ALTER TYPE "InvoiceType" ADD VALUE 'CLS_SERVICE';
ALTER TYPE "InvoiceType" ADD VALUE 'INPATIENT_DEPOSIT';
ALTER TYPE "InvoiceType" ADD VALUE 'INPATIENT_SETTLEMENT';
ALTER TYPE "Role" ADD VALUE 'CASHIER';

-- Hạn thẻ BHYT
ALTER TABLE "benh_nhan"
  ADD COLUMN "insurance_valid_from" DATE,
  ADD COLUMN "insurance_valid_to" DATE;

-- Danh mục BHYT cho dịch vụ và thuốc
ALTER TABLE "dich_vu"
  ADD COLUMN "bhyt_covered" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "bhyt_price" INTEGER;
ALTER TABLE "thuoc"
  ADD COLUMN "bhyt_covered" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "bhyt_price" INTEGER;

-- Đơn giá ngày giường theo phòng
ALTER TABLE "phong"
  ADD COLUMN "bed_daily_rate" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "bhyt_bed_daily_rate" INTEGER;

-- Hóa đơn: cấn trừ tạm ứng & gắn đợt nội trú
ALTER TABLE "hoa_don"
  ADD COLUMN "deposit_applied" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "inpatient_stay_id" TEXT;

-- Người xác nhận thanh toán (thu ngân)
ALTER TABLE "thanh_toan" ADD COLUMN "confirmed_by_user_id" TEXT;

-- Đợt điều trị nội trú
CREATE TABLE "dot_dieu_tri_noi_tru" (
    "id" TEXT NOT NULL,
    "stay_code" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "admission_record_id" TEXT,
    "status" "InpatientStayStatus" NOT NULL DEFAULT 'ACTIVE',
    "bhyt_coverage_rate" INTEGER NOT NULL DEFAULT 0,
    "bed_segments" JSONB NOT NULL DEFAULT '[]',
    "admitted_at" TIMESTAMP(3) NOT NULL,
    "discharged_at" TIMESTAMP(3),
    "refund_amount" INTEGER NOT NULL DEFAULT 0,
    "refund_status" "RefundStatus" NOT NULL DEFAULT 'NONE',
    "refunded_at" TIMESTAMP(3),
    "refunded_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "dot_dieu_tri_noi_tru_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dot_dieu_tri_noi_tru_stay_code_key" ON "dot_dieu_tri_noi_tru"("stay_code");
CREATE INDEX "dot_dieu_tri_noi_tru_patient_id_status_idx" ON "dot_dieu_tri_noi_tru"("patient_id", "status");
CREATE INDEX "dot_dieu_tri_noi_tru_status_admitted_at_idx" ON "dot_dieu_tri_noi_tru"("status", "admitted_at");
-- Mỗi bệnh nhân chỉ có tối đa 1 đợt nội trú đang mở
CREATE UNIQUE INDEX "dot_dieu_tri_noi_tru_one_active_per_patient" ON "dot_dieu_tri_noi_tru"("patient_id") WHERE "status" = 'ACTIVE';
CREATE INDEX "hoa_don_inpatient_stay_id_idx" ON "hoa_don"("inpatient_stay_id");

ALTER TABLE "hoa_don" ADD CONSTRAINT "hoa_don_inpatient_stay_id_fkey" FOREIGN KEY ("inpatient_stay_id") REFERENCES "dot_dieu_tri_noi_tru"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "dot_dieu_tri_noi_tru" ADD CONSTRAINT "dot_dieu_tri_noi_tru_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "benh_nhan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "thanh_toan" ADD CONSTRAINT "thanh_toan_confirmed_by_user_id_fkey" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "tai_khoan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
