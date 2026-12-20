# Thư mục Services (Phần xử lý nghiệp vụ Backend)

Mỗi tệp chứa nghiệp vụ của một nhóm chức năng; route trong `../routes` chỉ kiểm tra đầu vào rồi gọi service.
Đặc tả request/response xem tại `backend/API_CONTRACT.md`.

| Tệp | Nội dung |
| --- | --- |
| `auth.service.ts` | Đăng nhập JWT, OTP qua SĐT, đăng ký bệnh nhân, hồ sơ và đổi mật khẩu |
| `appointment.service.ts` | Đặt lịch theo buổi, cấp STT chống trùng, đổi lịch, hủy lịch |
| `record.service.ts`, `record.formatter.ts` | Hàng đợi bác sĩ, bệnh án, kê đơn có cảnh báo dị ứng, công bố kết quả, lịch trực |
| `clinical-workflow.service.ts` | Y lệnh, chỉ định CLS và luồng khám lâm sàng |
| `patient-result.service.ts` | Kết quả khám và đơn thuốc phía bệnh nhân |
| `pacs-storage.service.ts` | Chẩn đoán hình ảnh: PACS (Orthanc) và lưu trữ MinIO |
| `bed.service.ts` | Điều phối giường nội trú: xếp, chuyển, xuất viện, bảo trì |
| `inpatient-care.service.ts` | Chăm sóc nội trú hằng ngày, tờ điều trị, giấy ra viện |
| `bhyt-referral.service.ts` | Tuyến BHYT và giấy chuyển tuyến |
| `billing.service.ts`, `invoice.formatter.ts` | Tính tiền CLS, BHYT, viện phí nội trú; chuẩn hóa hóa đơn |
| `payment.service.ts` | Thanh toán QR/tiền mặt, xác nhận của thu ngân, cấp phát thuốc |
| `cashier.service.ts` | Tra cứu và lập phiếu thu tại quầy, hủy phiếu |
| `admin.service.ts`, `admin-cashier.service.ts` | Dashboard, danh mục, nhân sự, lịch trực, báo cáo CSV, tài khoản thu ngân |

Hàm tiện ích dùng chung đặt trong `../utils` (ví dụ `json.ts`, `query.ts`, `date.ts`, `allergy.ts`),
hằng số cấu hình đặt trong `../config` (ví dụ `security.ts`).
