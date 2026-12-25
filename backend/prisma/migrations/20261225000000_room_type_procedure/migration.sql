-- Phòng thủ thuật / lưu theo dõi của khoa khám bệnh: nơi điều dưỡng thực hiện y lệnh ngoại trú.
-- Tách riêng vì giá trị enum mới không dùng được trong cùng giao dịch với lệnh thêm.
ALTER TYPE "RoomType" ADD VALUE IF NOT EXISTS 'PROCEDURE';
