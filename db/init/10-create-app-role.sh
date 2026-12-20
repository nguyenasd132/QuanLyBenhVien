#!/bin/sh
# Tạo tài khoản CSDL riêng cho backend (antam_app): chỉ đọc/ghi dữ liệu, không tạo/xóa bảng,
# không sửa/xóa nhật ký hệ thống. Tài khoản POSTGRES_USER chỉ dùng để chạy migration.
#
# Postgres tự chạy script này khi khởi tạo volume mới. Với volume đã có dữ liệu, chạy tay:
#   docker compose exec postgres sh /docker-entrypoint-initdb.d/10-create-app-role.sh
set -eu

: "${APP_DB_PASSWORD:?Cần đặt APP_DB_PASSWORD trong .env}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$APP_DB_PASSWORD" -v owner="$POSTGRES_USER" -v dbname="$POSTGRES_DB" <<'SQL'
SELECT 'CREATE ROLE antam_app LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'antam_app') \gexec
ALTER ROLE antam_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';

GRANT CONNECT ON DATABASE :"dbname" TO antam_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO antam_app;

-- Bảng đã có (khi chạy tay trên volume cũ) và bảng tạo sau này bởi migration
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO antam_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO antam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO antam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO antam_app;

-- Nhật ký chỉ ghi thêm; bảng lịch sử migration chỉ tài khoản migrate được đụng tới
SELECT 'REVOKE UPDATE, DELETE, TRUNCATE ON nhat_ky_he_thong FROM antam_app'
WHERE to_regclass('public.nhat_ky_he_thong') IS NOT NULL \gexec
SELECT 'REVOKE ALL ON _prisma_migrations FROM antam_app'
WHERE to_regclass('public._prisma_migrations') IS NOT NULL \gexec
SQL

echo "Đã cấu hình tài khoản CSDL antam_app."
