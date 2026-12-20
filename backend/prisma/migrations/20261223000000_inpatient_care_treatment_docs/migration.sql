-- Chăm sóc điều dưỡng nội trú (cấp chăm sóc, phiếu chăm sóc, bàn giao ca), tờ điều trị và giấy ra viện.

-- AlterTable
ALTER TABLE "dot_dieu_tri_noi_tru" ADD COLUMN     "care_level" INTEGER;

-- CreateTable
CREATE TABLE "phieu_cham_soc" (
    "id" TEXT NOT NULL,
    "stay_id" TEXT NOT NULL,
    "author_user_id" TEXT NOT NULL,
    "shift" TEXT NOT NULL,
    "recorded_at" TIMESTAMP(3) NOT NULL,
    "care_level" INTEGER,
    "vitals" JSONB NOT NULL DEFAULT '{}',
    "observations" TEXT NOT NULL,
    "nursing_problem" TEXT,
    "interventions" TEXT,
    "evaluation" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phieu_cham_soc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ban_giao_ca" (
    "id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "shift_date" DATE NOT NULL,
    "shift" TEXT NOT NULL,
    "from_user_id" TEXT NOT NULL,
    "to_user_id" TEXT,
    "items" JSONB NOT NULL DEFAULT '[]',
    "general_notes" TEXT,
    "acknowledged_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ban_giao_ca_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "to_dieu_tri" (
    "id" TEXT NOT NULL,
    "stay_id" TEXT NOT NULL,
    "author_user_id" TEXT NOT NULL,
    "sheet_date" DATE NOT NULL,
    "progress" TEXT NOT NULL,
    "orders" TEXT NOT NULL,
    "medications" JSONB NOT NULL DEFAULT '[]',
    "care_level" INTEGER,
    "diet" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "to_dieu_tri_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "giay_ra_vien" (
    "id" TEXT NOT NULL,
    "summary_code" TEXT NOT NULL,
    "stay_id" TEXT NOT NULL,
    "author_user_id" TEXT NOT NULL,
    "admission_diagnosis" TEXT,
    "discharge_diagnosis" TEXT NOT NULL,
    "icd_code" TEXT,
    "treatment_summary" TEXT NOT NULL,
    "procedures" TEXT,
    "condition_at_discharge" TEXT NOT NULL,
    "outcome" TEXT NOT NULL DEFAULT 'DO',
    "follow_up_instructions" TEXT,
    "follow_up_date" DATE,
    "discharge_at" TIMESTAMP(3) NOT NULL,
    "signed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "giay_ra_vien_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "phieu_cham_soc_stay_id_recorded_at_idx" ON "phieu_cham_soc"("stay_id", "recorded_at");

-- CreateIndex
CREATE UNIQUE INDEX "ban_giao_ca_department_id_shift_date_shift_key" ON "ban_giao_ca"("department_id", "shift_date", "shift");

-- CreateIndex
CREATE INDEX "to_dieu_tri_stay_id_sheet_date_idx" ON "to_dieu_tri"("stay_id", "sheet_date");

-- CreateIndex
CREATE UNIQUE INDEX "giay_ra_vien_summary_code_key" ON "giay_ra_vien"("summary_code");

-- CreateIndex
CREATE UNIQUE INDEX "giay_ra_vien_stay_id_key" ON "giay_ra_vien"("stay_id");

-- AddForeignKey
ALTER TABLE "phieu_cham_soc" ADD CONSTRAINT "phieu_cham_soc_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "dot_dieu_tri_noi_tru"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phieu_cham_soc" ADD CONSTRAINT "phieu_cham_soc_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "tai_khoan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ban_giao_ca" ADD CONSTRAINT "ban_giao_ca_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "tai_khoan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ban_giao_ca" ADD CONSTRAINT "ban_giao_ca_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "tai_khoan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "to_dieu_tri" ADD CONSTRAINT "to_dieu_tri_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "dot_dieu_tri_noi_tru"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "to_dieu_tri" ADD CONSTRAINT "to_dieu_tri_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "tai_khoan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giay_ra_vien" ADD CONSTRAINT "giay_ra_vien_stay_id_fkey" FOREIGN KEY ("stay_id") REFERENCES "dot_dieu_tri_noi_tru"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giay_ra_vien" ADD CONSTRAINT "giay_ra_vien_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "tai_khoan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "dot_dieu_tri_noi_tru" ADD CONSTRAINT "dot_dieu_tri_noi_tru_care_level_range" CHECK ("care_level" IS NULL OR "care_level" BETWEEN 1 AND 3);
ALTER TABLE "phieu_cham_soc" ADD CONSTRAINT "phieu_cham_soc_care_level_range" CHECK ("care_level" IS NULL OR "care_level" BETWEEN 1 AND 3);
ALTER TABLE "to_dieu_tri" ADD CONSTRAINT "to_dieu_tri_care_level_range" CHECK ("care_level" IS NULL OR "care_level" BETWEEN 1 AND 3);
ALTER TABLE "phieu_cham_soc" ADD CONSTRAINT "phieu_cham_soc_shift_valid" CHECK ("shift" IN ('MORNING', 'AFTERNOON', 'NIGHT'));
ALTER TABLE "ban_giao_ca" ADD CONSTRAINT "ban_giao_ca_shift_valid" CHECK ("shift" IN ('MORNING', 'AFTERNOON', 'NIGHT'));
ALTER TABLE "giay_ra_vien" ADD CONSTRAINT "giay_ra_vien_outcome_valid" CHECK ("outcome" IN ('KHOI', 'DO', 'KHONG_DOI', 'NANG_HON', 'CHUYEN_VIEN', 'TU_VONG'));
