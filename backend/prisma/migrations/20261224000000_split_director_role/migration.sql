-- Tách vai trò Giám đốc (DIRECTOR) khỏi Quản trị hệ thống (ADMIN).
-- ADMIN: quản lý tài khoản, khoa, phòng, giường, danh mục thuốc & dịch vụ.
-- DIRECTOR: bảng điều khiển, báo cáo tổng hợp, nhật ký hệ thống, xem/chỉnh lịch bác sĩ.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'DIRECTOR';
