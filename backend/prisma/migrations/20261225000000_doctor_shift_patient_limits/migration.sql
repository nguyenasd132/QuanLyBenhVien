-- Giới hạn số bệnh nhân mỗi buổi khám cho từng bác sĩ (Giám đốc đặt trong "Lịch bác sĩ").
-- NULL = không giới hạn. Số lượt tối đa của mỗi buổi trong lich_truc_bac_si phải nằm trong khoảng này.
ALTER TABLE "bac_si"
  ADD COLUMN IF NOT EXISTS "min_patients_per_shift" INTEGER,
  ADD COLUMN IF NOT EXISTS "max_patients_per_shift" INTEGER;

ALTER TABLE "bac_si"
  ADD CONSTRAINT "bac_si_shift_patient_limits_check" CHECK (
    ("min_patients_per_shift" IS NULL OR "min_patients_per_shift" BETWEEN 1 AND 100)
    AND ("max_patients_per_shift" IS NULL OR "max_patients_per_shift" BETWEEN 1 AND 100)
    AND (
      "min_patients_per_shift" IS NULL
      OR "max_patients_per_shift" IS NULL
      OR "min_patients_per_shift" <= "max_patients_per_shift"
    )
  );
