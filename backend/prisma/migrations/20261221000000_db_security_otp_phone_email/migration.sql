-- Đợt 1 rà soát CSDL: OTP tách khỏi nhật ký, SĐT và email duy nhất, nhật ký chỉ ghi thêm.

-- =====================================================================
-- 1. Email: luôn lưu chữ thường, nên unique index hiện có trở thành không phân biệt hoa/thường
-- =====================================================================
DO $$
DECLARE dup TEXT;
BEGIN
  SELECT lower(trim(email)) INTO dup FROM "tai_khoan"
  GROUP BY lower(trim(email)) HAVING count(*) > 1 LIMIT 1;
  IF dup IS NOT NULL THEN
    RAISE EXCEPTION 'Có nhiều tài khoản trùng email "%" (khác hoa/thường). Hãy xử lý trùng trước khi chạy migration này.', dup;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION antam_normalize_email() RETURNS trigger AS $$
BEGIN
  NEW.email := lower(trim(NEW.email));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

UPDATE "tai_khoan" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));

CREATE TRIGGER "tai_khoan_normalize_email"
  BEFORE INSERT OR UPDATE OF "email" ON "tai_khoan"
  FOR EACH ROW EXECUTE FUNCTION antam_normalize_email();

-- =====================================================================
-- 2. Số điện thoại: cột chuẩn hóa (0xxxxxxxxx) do trigger tính, mỗi SĐT chỉ một tài khoản
-- =====================================================================
CREATE OR REPLACE FUNCTION antam_normalize_phone(raw TEXT) RETURNS TEXT AS $$
DECLARE d TEXT;
BEGIN
  IF raw IS NULL THEN RETURN NULL; END IF;
  d := regexp_replace(raw, '[^0-9+]', '', 'g');
  IF d LIKE '+84%' THEN
    d := '0' || regexp_replace(substr(d, 4), '[^0-9]', '', 'g');
  ELSIF d LIKE '84%' AND length(d) >= 10 THEN
    d := '0' || regexp_replace(substr(d, 3), '[^0-9]', '', 'g');
  ELSE
    d := regexp_replace(d, '[^0-9]', '', 'g');
  END IF;
  RETURN NULLIF(d, '');
END;
$$ LANGUAGE plpgsql IMMUTABLE;

ALTER TABLE "tai_khoan" ADD COLUMN "phone_normalized" TEXT;
UPDATE "tai_khoan" SET "phone_normalized" = antam_normalize_phone("phone");

-- Tài khoản tạo sau mà trùng SĐT với tài khoản cũ: bỏ SĐT, ghi lại số cũ vào nhật ký để khôi phục nếu cần.
WITH ranked AS (
  SELECT "id", "phone", "phone_normalized",
         row_number() OVER (PARTITION BY "phone_normalized" ORDER BY "created_at", "id") AS rn
  FROM "tai_khoan" WHERE "phone_normalized" IS NOT NULL
), dups AS (
  SELECT * FROM ranked WHERE rn > 1
), logged AS (
  INSERT INTO "nhat_ky_he_thong" ("id", "actor_user_id", "action", "entity_type", "entity_id", "metadata", "created_at")
  SELECT gen_random_uuid()::text, NULL, 'PHONE_DEDUPLICATED', 'USER', d."id",
         jsonb_build_object('removedPhone', d."phone", 'reason', 'Trùng SĐT với tài khoản tạo trước'),
         CURRENT_TIMESTAMP
  FROM dups d
  RETURNING "entity_id"
)
UPDATE "tai_khoan" t SET "phone" = NULL, "phone_normalized" = NULL
FROM dups d WHERE t."id" = d."id";

CREATE OR REPLACE FUNCTION antam_set_phone_normalized() RETURNS trigger AS $$
BEGIN
  NEW.phone_normalized := antam_normalize_phone(NEW.phone);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "tai_khoan_set_phone_normalized"
  BEFORE INSERT OR UPDATE OF "phone", "phone_normalized" ON "tai_khoan"
  FOR EACH ROW EXECUTE FUNCTION antam_set_phone_normalized();

CREATE UNIQUE INDEX "tai_khoan_phone_normalized_key" ON "tai_khoan"("phone_normalized");

-- =====================================================================
-- 3. OTP: bảng riêng thay vì lưu trong nhat_ky_he_thong
-- =====================================================================
CREATE TABLE "xac_thuc_otp" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "xac_thuc_otp_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_xac_thuc_otp_attempts" CHECK ("attempts" >= 0 AND "attempts" <= 5)
);
CREATE INDEX "xac_thuc_otp_phone_created_at_idx" ON "xac_thuc_otp"("phone", "created_at" DESC);
CREATE INDEX "xac_thuc_otp_user_id_idx" ON "xac_thuc_otp"("user_id");
ALTER TABLE "xac_thuc_otp" ADD CONSTRAINT "xac_thuc_otp_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "tai_khoan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Xóa mã băm OTP cũ khỏi nhật ký (giữ lại dòng nhật ký để truy vết)
UPDATE "nhat_ky_he_thong"
SET "metadata" = "metadata" - 'codeHash' - 'attempts' - 'consumedAt'
WHERE "entity_type" = 'AUTH_OTP' AND "metadata" ? 'codeHash';

-- =====================================================================
-- 4. Nhật ký hệ thống chỉ ghi thêm với tài khoản ứng dụng (nếu đã tạo role antam_app)
-- =====================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'antam_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "xac_thuc_otp" TO antam_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON "nhat_ky_he_thong" FROM antam_app;
    REVOKE ALL ON "_prisma_migrations" FROM antam_app;
  END IF;
END $$;
