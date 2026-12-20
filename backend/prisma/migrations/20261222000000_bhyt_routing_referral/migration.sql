-- Tuyến BHYT, đối tượng khám (BHYT / dịch vụ), nơi đăng ký KCB ban đầu và giấy chuyển tuyến.
-- Căn cứ: Luật BHYT sửa đổi 2024 (51/2024/QH15), hiệu lực 01/7/2025.

CREATE TYPE "VisitType" AS ENUM ('BHYT', 'SERVICE');
CREATE TYPE "BhytRouting" AS ENUM ('DANG_KY_BAN_DAU', 'CHUYEN_TUYEN', 'CAP_CUU', 'TU_DEN', 'BENH_HIEM');
CREATE TYPE "ReferralDirection" AS ENUM ('IN', 'OUT');

ALTER TABLE "benh_nhan"
  ADD COLUMN "registered_facility_code" TEXT,
  ADD COLUMN "registered_facility_name" TEXT;

ALTER TABLE "lich_hen"
  ADD COLUMN "visit_type" "VisitType" NOT NULL DEFAULT 'SERVICE',
  ADD COLUMN "bhyt_routing" "BhytRouting",
  ADD COLUMN "bhyt_card_rate" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "referral_id" TEXT;

-- Dữ liệu cũ: lượt đã áp BHYT coi như khám BHYT đúng tuyến, mức theo thẻ = mức đang áp.
UPDATE "lich_hen"
   SET "visit_type" = 'BHYT',
       "bhyt_routing" = 'DANG_KY_BAN_DAU',
       "bhyt_card_rate" = "bhyt_coverage_rate"
 WHERE "bhyt_applied" = true;

ALTER TABLE "dot_dieu_tri_noi_tru" ADD COLUMN "bhyt_routing" "BhytRouting";

CREATE TABLE "giay_chuyen_tuyen" (
    "id" TEXT NOT NULL,
    "referral_code" TEXT NOT NULL,
    "direction" "ReferralDirection" NOT NULL,
    "patient_id" TEXT NOT NULL,
    "document_number" TEXT,
    "from_facility_code" TEXT,
    "from_facility_name" TEXT NOT NULL,
    "to_facility_code" TEXT,
    "to_facility_name" TEXT NOT NULL,
    "issued_at" DATE NOT NULL,
    "valid_until" DATE NOT NULL,
    "diagnosis" TEXT NOT NULL,
    "icd_code" TEXT,
    "reason" TEXT,
    "treatment_summary" TEXT,
    "transport_mode" TEXT,
    "is_chronic" BOOLEAN NOT NULL DEFAULT false,
    "medical_record_id" TEXT,
    "inpatient_stay_id" TEXT,
    "doctor_id" TEXT,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "giay_chuyen_tuyen_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "giay_chuyen_tuyen_valid_range" CHECK ("valid_until" >= "issued_at")
);

CREATE UNIQUE INDEX "giay_chuyen_tuyen_referral_code_key" ON "giay_chuyen_tuyen"("referral_code");
CREATE INDEX "giay_chuyen_tuyen_patient_id_direction_issued_at_idx" ON "giay_chuyen_tuyen"("patient_id", "direction", "issued_at");

ALTER TABLE "giay_chuyen_tuyen" ADD CONSTRAINT "giay_chuyen_tuyen_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "benh_nhan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lich_hen" ADD CONSTRAINT "lich_hen_referral_id_fkey"
  FOREIGN KEY ("referral_id") REFERENCES "giay_chuyen_tuyen"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "lich_hen" ADD CONSTRAINT "lich_hen_bhyt_card_rate_range" CHECK ("bhyt_card_rate" BETWEEN 0 AND 100);
