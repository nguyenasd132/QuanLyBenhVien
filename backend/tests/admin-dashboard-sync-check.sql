-- =====================================================================================
-- ĐỐI CHIẾU SỐ LIỆU DASHBOARD ADMIN VỚI DB (chỉ ĐỌC, không sửa dữ liệu)
-- Dùng cho hạng mục "Kiểm tra đồng bộ" (29/11 – 01/12) và TC-10.
-- Cách dùng: mở psql / DBeaver / pgAdmin vào DB của dự án, chạy từng khối, rồi so với
-- GET /api/admin/dashboard  (mỗi khối ghi rõ so với trường nào trong JSON).
-- Tên bảng/cột lấy đúng từ prisma/schema.prisma (@@map / @map).
-- Giờ Việt Nam (UTC+7): các cột thời điểm lưu theo UTC nên cần đổi múi giờ khi nói "hôm nay".

-- ---- Bước 0. Ngày hôm nay theo giờ Việt Nam (các khối dưới dùng lại giá trị này) ----
SELECT (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS hom_nay_gio_vn;

-- 1) GIƯỜNG BỆNH            -> kpis.bedOccupancy  và  bedOccupancyByDepartment
-- Mong đợi trên DB vừa seed: total = 200, occupied = 156, occupancyRate = 78.0

-- 1a. Toàn viện: đếm giường theo từng trạng thái.
SELECT status, COUNT(*) AS so_giuong
FROM beds
GROUP BY status
ORDER BY status;

-- 1b. Công suất = số giường OCCUPIED / TỔNG số giường (tính cả giường bảo trì), làm tròn 1 chữ số.
SELECT
  COUNT(*)                                        AS total,
  COUNT(*) FILTER (WHERE status = 'OCCUPIED')     AS occupied,
  COUNT(*) FILTER (WHERE status = 'AVAILABLE')    AS available,
  COUNT(*) FILTER (WHERE status = 'MAINTENANCE')  AS maintenance,
  ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'OCCUPIED') / NULLIF(COUNT(*), 0), 1) AS occupancy_rate
FROM beds;

-- 1c. Theo từng chuyên khoa (chỉ khoa có giường).
SELECT
  d.code AS departmentCode,
  d.name AS departmentName,
  COUNT(*)                                        AS total,
  COUNT(*) FILTER (WHERE b.status = 'OCCUPIED')   AS occupied,
  COUNT(*) FILTER (WHERE b.status = 'AVAILABLE')  AS available,
  COUNT(*) FILTER (WHERE b.status = 'MAINTENANCE') AS maintenance,
  ROUND(100.0 * COUNT(*) FILTER (WHERE b.status = 'OCCUPIED') / COUNT(*), 1) AS occupancy_rate
FROM beds b
JOIN departments d ON d.id = b.department_id
GROUP BY d.code, d.name
ORDER BY d.code;

-- 2) LỊCH HẸN HÔM NAY       -> kpis.todayAppointments
--    upcoming = BOOKED + CHECKED_IN ; cancelled = CANCELLED + NO_SHOW
SELECT status, COUNT(*) AS so_lich_hen
FROM appointments
WHERE appointment_date = (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
GROUP BY status
ORDER BY status;


-- 3) LƯỢT KHÁM 14 NGÀY      -> kpis.todayVisits  và  visitsComparison7Days
--    "Lượt khám" = lịch hẹn COMPLETED, tính theo ngày hẹn.
--    currentWeekCount = 7 ngày gần nhất ; previousWeekCount = đúng ngày đó của 7 ngày trước đó.
SELECT appointment_date, COUNT(*) AS luot_kham
FROM appointments
WHERE status = 'COMPLETED'
  AND appointment_date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 13
  AND appointment_date <= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
GROUP BY appointment_date
ORDER BY appointment_date;

-- 4) BÁC SĨ ĐANG TRỰC       -> kpis.onDutyDoctors (count, totalDoctors, byDepartment)
--    Chỉ tính bác sĩ có tài khoản đang hoạt động.
SELECT
  COUNT(*) FILTER (WHERE doc.is_on_duty) AS dang_truc,
  COUNT(*)                               AS tong_bac_si
FROM doctors doc
JOIN users u ON u.id = doc.user_id
WHERE u.is_active = TRUE;

SELECT d.name AS departmentName, COUNT(*) AS count
FROM doctors doc
JOIN users u       ON u.id = doc.user_id
JOIN departments d ON d.id = doc.department_id
WHERE u.is_active = TRUE AND doc.is_on_duty = TRUE
GROUP BY d.name
ORDER BY count DESC, d.name;

-- 5) DOANH THU              -> revenueSummary
--    Dùng total_amount (đã trừ giảm BHYT). PAID = đã thu ; chưa thu = UNPAID + PENDING_VERIFICATION.

-- 5a. Tổng theo trạng thái và loại hóa đơn.
--     totalPaid = tổng PAID ; hospitalFeesPaid = PAID + HOSPITAL_FEE ; prescriptionsPaid = PAID + PRESCRIPTION
--     totalUnpaid = tổng UNPAID + PENDING_VERIFICATION
SELECT status, invoice_type, COUNT(*) AS so_hoa_don, COALESCE(SUM(total_amount), 0) AS tong_tien
FROM invoices
GROUP BY status, invoice_type
ORDER BY status, invoice_type;

-- 5b. Doanh thu HÔM NAY và THÁNG NÀY theo giờ VN (todayRevenue, monthRevenue), chỉ hóa đơn PAID, tính theo paid_at.
--     paid_at lưu UTC: ngày VN bắt đầu lúc (ngày - 7 giờ) theo UTC.
WITH moc AS (
  SELECT
    (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS hom_nay,
    date_trunc('month', (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh'))::date AS dau_thang
)
SELECT
  COALESCE(SUM(i.total_amount) FILTER (
    WHERE i.paid_at >= moc.hom_nay::timestamp - INTERVAL '7 hours'
      AND i.paid_at <  moc.hom_nay::timestamp + INTERVAL '17 hours'), 0) AS todayRevenue,
  COALESCE(SUM(i.total_amount) FILTER (
    WHERE i.paid_at >= moc.dau_thang::timestamp - INTERVAL '7 hours'
      AND i.paid_at <  moc.hom_nay::timestamp + INTERVAL '17 hours'), 0) AS monthRevenue
FROM invoices i, moc
WHERE i.status = 'PAID';

-- 6) KIỂM TRA CHẤT LƯỢNG DỮ LIỆU (mỗi truy vấn PHẢI trả 0 dòng nếu TV3/TV4 ghi đúng)
--    Nếu có dòng, dashboard sẽ lệch dù code admin đúng — báo cho thành viên phụ trách.

-- 6a. Hóa đơn PAID nhưng thiếu paid_at  -> todayRevenue / monthRevenue sẽ bị thiếu (liên quan TV4: thu ngân).
SELECT id, invoice_code, total_amount
FROM invoices
WHERE status = 'PAID' AND paid_at IS NULL;

-- 6b. Lịch hẹn COMPLETED nhưng thiếu completed_at (liên quan TV3: bác sĩ kết thúc ca khám).
SELECT id, appointment_code, appointment_date
FROM appointments
WHERE status = 'COMPLETED' AND completed_at IS NULL;

-- 6c. Giường OCCUPIED nhưng không có bệnh nhân  -> công suất giường tính sai (liên quan TV4: xếp giường).
SELECT id, bed_number
FROM beds
WHERE status = 'OCCUPIED' AND current_patient_id IS NULL;

-- 6d. Giường có bệnh nhân nhưng không ở trạng thái OCCUPIED (xuất viện/chuyển giường chưa trả giường).
SELECT id, bed_number, status
FROM beds
WHERE current_patient_id IS NOT NULL AND status <> 'OCCUPIED';

-- 6e. Bác sĩ đang trực nhưng tài khoản đã bị ngưng.
SELECT doc.id, doc.doctor_code
FROM doctors doc
JOIN users u ON u.id = doc.user_id
WHERE doc.is_on_duty = TRUE AND u.is_active = FALSE;
