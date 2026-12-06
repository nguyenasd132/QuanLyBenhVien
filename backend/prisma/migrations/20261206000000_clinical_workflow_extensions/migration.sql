-- AlterTable
ALTER TABLE "appointments"
  ADD COLUMN IF NOT EXISTS "time_slot" TEXT,
  ADD COLUMN IF NOT EXISTS "bhyt_applied" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "bhyt_coverage_rate" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "clinical_stage" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "appointment_reviews" (
    "id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "reception_rating" INTEGER NOT NULL,
    "doctor_rating" INTEGER NOT NULL,
    "overall_rating" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appointment_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "appointment_reviews_appointment_id_key" ON "appointment_reviews"("appointment_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "appointment_reviews_doctor_id_created_at_idx" ON "appointment_reviews"("doctor_id", "created_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "appointment_reviews_patient_id_created_at_idx" ON "appointment_reviews"("patient_id", "created_at");

-- AddForeignKey
ALTER TABLE "appointment_reviews" ADD CONSTRAINT "appointment_reviews_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_reviews" ADD CONSTRAINT "appointment_reviews_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_reviews" ADD CONSTRAINT "appointment_reviews_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
