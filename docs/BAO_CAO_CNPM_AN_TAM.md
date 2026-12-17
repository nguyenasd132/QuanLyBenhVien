# BÁO CÁO ĐỒ ÁN MÔN HỌC: CÔNG NGHỆ PHẦN MỀM

## HỆ THỐNG QUẢN LÝ BỆNH VIỆN VÀ CỔNG SỨC KHỎE AN TÂM

---

| Thông tin đề tài | Chi tiết |
| :--- | :--- |
| **Tên đề tài** | Hệ thống Quản lý Bệnh viện và Cổng Sức khỏe An Tâm |
| **Học phần** | Công nghệ Phần mềm |
| **Kiến trúc phần mềm** | Ứng dụng Web 3 tầng Client – Server (RESTful API) |
| **Công nghệ chủ đạo** | React 18, TypeScript, Vite, Tailwind CSS, Node.js 22, Express, Prisma ORM, PostgreSQL 16 (JSONB) |
| **Kiểm thử & Triển khai** | Vitest, Supertest, Playwright, Docker Compose, Tailscale |

---

## MỤC LỤC

- [LỜI NÓI ĐẦU](#lời-nói-đầu)
- [PHÂN CÔNG NHIỆM VỤ TRONG NHÓM](#phân-công-nhiệm-vụ-trong-nhóm)
- [CHƯƠNG 1. TỔNG QUAN VÀ KHẢO SÁT NGHIỆP VỤ](#chương-1-tổng-quan-và-khảo-sát-nghiệp-vụ)
- [CHƯƠNG 2. ĐẶC TẢ YÊU CẦU HỆ THỐNG](#chương-2-đặc-tả-yêu-cầu-hệ-thống)
- [CHƯƠNG 3. PHÂN TÍCH HỆ THỐNG](#chương-3-phân-tích-hệ-thống)
- [CHƯƠNG 4. THIẾT KẾ HỆ THỐNG](#chương-4-thiết-kế-hệ-thống)
- [CHƯƠNG 5. XÂY DỰNG CHƯƠNG TRÌNH VÀ MINH HỌA GIAO DIỆN](#chương-5-xây-dựng-chương-trình-và-minh-họa-giao-diện)
- [CHƯƠNG 6. KIỂM THỬ PHẦN MỀM](#chương-6-kiểm-thử-phần-mềm)
- [CHƯƠNG 7. HƯỚNG DẪN CÀI ĐẶT VÀ SỬ DỤNG HỆ THỐNG](#chương-7-hướng-dẫn-cài-đặt-và-sử-dụng-hệ-thống)
- [KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN](#kết-luận-và-hướng-phát-triển)
- [TÀI LIỆU THAM KHẢO](#tài-liệu-tham-khảo)
- [PHỤ LỤC](#phụ-lục)

---

# LỜI NÓI ĐẦU

Trong xu thế chuyển đổi số toàn diện của lĩnh vực chăm sóc sức khỏe, yêu cầu kết nối liền mạch giữa người bệnh, đội ngũ bác sĩ lâm sàng, bộ phận điều dưỡng – thu ngân và ban giám đốc điều hành trở thành bài toán cốt lõi tại các phòng khám đa khoa cũng như bệnh viện quy mô vừa. Các phương thức quản lý thủ công hoặc vận hành nhiều phần mềm rời rạc thường dẫn đến tình trạng quá tải tại khu vực tiếp đón đầu giờ, độ trễ trong việc chuyển giao chỉ số sinh hiệu và kết quả cận lâm sàng, cũng như nguy cơ sai sót khi kê đơn thuốc cho bệnh nhân có cơ địa dị ứng.

Xuất phát từ nhu cầu thực tiễn đó, nhóm đã nghiên cứu và xây dựng đề tài **“Hệ thống Quản lý Bệnh viện và Cổng Sức khỏe An Tâm”** trong khuôn khổ môn học Công nghệ Phần mềm. Hệ thống hướng tới mục tiêu số hóa khép kín chu trình khám chữa bệnh trên một nền tảng web thống nhất, hỗ trợ cả máy tính để bàn tại bệnh viện lẫn thiết bị di động của người dân, xoay quanh bốn cổng nghiệp vụ chuyên biệt: **Cổng Bệnh nhân**, **Cổng Điều dưỡng và Thu ngân**, **Cổng Bác sĩ** và **Cổng Giám đốc Bệnh viện**.

Nội dung báo cáo được biên soạn có hệ thống theo quy trình kỹ thuật phần mềm gồm bảy chương: từ khảo sát nghiệp vụ và lập kế hoạch dự án, đặc tả chi tiết toàn bộ 25 ca sử dụng (Use Case), phân tích hệ thống bằng hệ thống biểu đồ , thiết kế kiến trúc – cơ sở dữ liệu – giao diện, đến xây dựng chương trình minh họa thực tế, kiểm thử chất lượng phần mềm và hướng dẫn triển khai sử dụng.

---

# PHÂN CÔNG NHIỆM VỤ TRONG NHÓM

Đồ án được thực hiện bởi nhóm năm thành viên theo mô hình phân chia rõ ràng theo từng phân hệ tác nhân kết hợp tích hợp tập trung. Trong giai đoạn nền tảng đầu dự án (khảo sát nghiệp vụ, phân tích logic, thiết kế kiến trúc & lược đồ dữ liệu, khởi tạo cơ sở dữ liệu và thiết kế giao diện), tất cả năm thành viên cùng tham gia nghiên cứu chuyên sâu ở phân hệ tác nhân mình đảm nhận; nhóm trưởng tìm hiểu tổng quan toàn bộ các tác nhân, điều phối phân chia công việc và tổng hợp thành thiết kế thống nhất trước khi cả nhóm tiến hành lập trình nghiệp vụ chuyên sâu và kiểm thử tích hợp.

| Mã TV | Họ và tên | MSSV | Vai trò | Khảo sát, Phân tích & Thiết kế nền tảng | Phát triển chức năng & Kiểm thử tích hợp |
| :---: | :--- | :---: | :---: | :--- | :--- |
| **TV1** | **Dương Trung Nguyên** | `50.01.104.102` | Nhóm trưởng | Điều phối chung; nghiên cứu tổng quan cả 4 tác nhân, phân chia phạm vi và tổng hợp tài liệu khảo sát, đặc tả Use Case, kiến trúc, lược đồ ERD 17 bảng và chuẩn giao diện toàn hệ thống. | Thiết lập hạ tầng Docker Compose và quy trình tích hợp mã nguồn; xây dựng bộ kiểm thử tự động phía máy chủ và kịch bản kiểm thử tích hợp liên thông 4 cổng vai trò. |
| **TV2** | **Dương Vũ Khánh Duy** | `50.01.103.014` | Thành viên | Khảo sát nghiệp vụ, phân tích Use Case, thiết kế phân hệ dữ liệu (tài khoản, hồ sơ bệnh nhân, lịch hẹn, thông báo) và thiết kế giao diện Cổng Bệnh nhân. | Xây dựng dịch vụ xác thực JWT/OTP, danh mục tra cứu công khai, thuật toán đặt lịch 3 luồng cấp số thứ tự tự động, quản lý hồ sơ sức khỏe điện tử và thông báo. |
| **TV3** | **Phạm Trần Quốc Thịnh** | `51.01.104.098` | Thành viên | Khảo sát quy trình khám lâm sàng, phân tích Use Case, thiết kế phân hệ dữ liệu (bác sĩ, lịch trực, bệnh án, đơn thuốc) và thiết kế giao diện Cổng Bác sĩ. | Xây dựng phân hệ hàng đợi phòng khám, gọi số thứ tự, hồ sơ bệnh án điện tử chuẩn ICD-10, chỉ định cận lâm sàng, bộ kiểm tra dị ứng thuốc tự động, ký số công bố bệnh án và hẹn tái khám. |
| **TV4** | **Nguyễn Văn Tuấn** | `50.01.104.175` | Thành viên | Khảo sát quy trình tiếp đón – thu ngân – nội trú, phân tích Use Case, thiết kế phân hệ dữ liệu (điều dưỡng, hóa đơn, thanh toán, giường bệnh) và giao diện Cổng Điều dưỡng. | Xây dựng chức năng tiếp đón QR/vãng lai, đo sinh hiệu Triage, phòng cận lâm sàng, thực hiện y lệnh, thanh toán VietQR, đối soát thu ngân nguyên tử, cấp phát thuốc và điều phối giường bệnh. |
| **TV5** | **Châu Kiến Lâm** | `50.01.104.082` | Thành viên | Khảo sát nghiệp vụ quản trị bệnh viện, phân tích chỉ số điều hành, thiết kế phân hệ danh mục (khoa, phòng, thuốc, dịch vụ, nhật ký) và thiết kế giao diện Cổng Giám đốc. | Xây dựng bảng điều khiển thống kê KPI thời gian thực, biểu đồ xu hướng 7 ngày, công suất giường theo khoa, quản trị cơ sở vật chất – nhân sự – danh mục y tế và xuất báo cáo CSV. |

---

# CHƯƠNG 1. TỔNG QUAN VÀ KHẢO SÁT NGHIỆP VỤ

## 1.1. Đặt vấn đề và Lý do chọn đề tài

Tại các cơ sở khám chữa bệnh đa khoa quy mô vừa, hoạt động tiếp nhận hàng trăm lượt khám ngoại trú mỗi ngày cùng công tác điều phối hàng trăm giường bệnh nội trú đặt ra yêu cầu rất cao về tính chính xác, an toàn người bệnh và tốc độ luân chuyển thông tin. Năm điểm nghẽn thực tế cần giải quyết gồm:

1. **Ùn tắc cục bộ tại quầy phát số đầu giờ:** Người bệnh tập trung đến lấy phiếu số thứ tự giấy vào đầu buổi sáng mà không biết trước tình trạng tải của từng phòng khám hay thời điểm dự kiến đến lượt mình.
2. **Độ trễ thông tin giữa các khâu lâm sàng và cận lâm sàng:** Chỉ số sinh hiệu do điều dưỡng đo lúc tiếp đón, kết quả xét nghiệm/X-quang từ phòng cận lâm sàng và trạng thái nộp viện phí tại quầy thu ngân nếu không được đồng bộ tức thì sẽ làm gián đoạn mạch thăm khám của bác sĩ.
3. **Rủi ro an toàn trong kê đơn thuốc:** Việc khai thác tiền sử dị ứng thuốc hoặc bệnh lý nền chỉ qua hỏi đáp nhanh dễ dẫn tới sơ suất kê nhầm hoạt chất cùng nhóm dị nguyên (như kê Amoxicillin cho người bệnh dị ứng nhóm Penicillin).
4. **Hạn chế của mô hình đặt lịch theo khung giờ cứng:** Thời lượng khám thực tế biến thiên mạnh giữa ca tái khám đơn giản và ca phức tạp cần cận lâm sàng. Mô hình quản lý theo **Buổi khám (Sáng/Chiều) kết hợp cấp Số thứ tự (STT) tự động** vừa sát thực tế bệnh viện Việt Nam vừa linh hoạt điều tiết hàng đợi.
5. **Thiếu công cụ giám sát điều hành theo thời gian thực:** Ban giám đốc cần nắm bắt tức thời lưu lượng khám trong ngày, xu hướng 7 ngày, tỷ lệ lấp đầy giường nội trú ở từng khoa và cơ cấu doanh thu.

## 1.2. Khảo sát quy trình nghiệp vụ thực tế với 4 tác nhân

| STT | Tác nhân | Phạm vi chức năng và nghiệp vụ trong bệnh viện |
| :---: | :--- | :--- |
| 1 | **Bệnh nhân** | Đăng ký/đăng nhập (mật khẩu hoặc OTP); tra cứu bác sĩ và chuyên khoa; đặt lịch khám trước theo 3 luồng kèm xác thực thẻ BHYT; theo dõi STT đang khám trực tiếp tại phòng; đổi hoặc hủy lịch hẹn; quản lý hồ sơ sức khỏe điện tử (dị ứng, bệnh nền, BHYT); xem bệnh án ký số, kết quả cận lâm sàng, lịch nhắc uống thuốc; thanh toán VietQR, nhận hóa đơn điện tử và đánh giá chất lượng dịch vụ. |
| 2 | **Điều dưỡng & Thu ngân** | Tiếp đón quét mã QR Check-in cho bệnh nhân đặt trước; đăng ký cấp STT cho bệnh nhân vãng lai (Walk-in, gắn cờ ưu tiên); đo chỉ số sinh hiệu Triage (tự tính BMI, cảnh báo sốt) và điều phối phòng khám; tiếp nhận và cập nhật kết quả tại Phòng Cận lâm sàng (CLS); thực hiện Y lệnh điều trị tại chỗ; đối soát thu ngân nguyên tử, cấp phát thuốc trừ tồn kho và điều phối 200 giường bệnh nội trú. |
| 3 | **Bác sĩ** | Quản lý lịch làm việc theo buổi (Sáng/Chiều) và định mức nhận bệnh; theo dõi hàng đợi STT kèm nhãn ưu tiên, cảnh báo sốt và dị ứng; gọi số bệnh nhân tiếp theo; khám lâm sàng chuẩn ICD-10; chỉ định cận lâm sàng và y lệnh điều trị; kê đơn thuốc có cơ chế tự động cảnh báo/chặn dị ứng; ký số công bố bệnh án EMR (tự động tách 2 hóa đơn khấu trừ BHYT), hẹn tái khám hoặc chỉ định nhập viện. |
| 4 | **Giám đốc Bệnh viện** | Giám sát bảng điều khiển KPI toàn viện theo thời gian thực (lượt khám, xu hướng 7 ngày, bác sĩ đang trực, công suất giường 78%, doanh thu); quản trị cơ sở vật chất (khoa, phòng, giường), nhân sự và lịch trực; quản trị danh mục thuốc (kèm dị nguyên chống chỉ định) và dịch vụ kỹ thuật; tra cứu hồ sơ toàn viện và xuất báo cáo thống kê CSV. |

```mermaid
flowchart LR
    subgraph S1["1. Tiếp nhận & Sàng lọc"]
        A["Đặt lịch 3 luồng / Walk-in"] --> B["Check-in QR & Cấp STT"]
        B --> C["Đo sinh hiệu Triage & Kiểm BHYT"]
    end
    subgraph S2["2. Khám lâm sàng, CLS & Kê đơn"]
        D["Bác sĩ gọi số STT"] --> E["Khám ICD-10, CLS & Y lệnh"]
        E --> F["Kê đơn chặn dị ứng & Ký số EMR"]
    end
    subgraph S3["3. Thanh toán, Dược & Hậu khám"]
        G["Tách 2 hóa đơn trừ BHYT"] --> H["VietQR / Đối soát Thu ngân"]
        H --> I["Phát thuốc / Nhập viện / Đánh giá"]
    end
    S1 --> S2 --> S3
```

## 1.3. Mô hình thông tin nghiệp vụ Input – Process – Output

| Quy trình | Input (Đầu vào) | Process (Xử lý nghiệp vụ) | Output (Đầu ra) |
| :--- | :--- | :--- | :--- |
| **1. Đặt lịch & Hồ sơ Bệnh nhân** | Tài khoản, chuyên khoa/bác sĩ/ngày, buổi (Sáng/Chiều), mã thẻ BHYT, tiền sử dị ứng & bệnh nền. | Kiểm tra chỉ tiêu ca trực; xác thực mức hưởng BHYT; khóa dòng tuần tự cấp STT không trùng; tính giờ khám dự kiến; giữ nguyên STT của người khác khi có ca hủy. | Phiếu khám ngoại trú có STT (`#01..#20`), mã QR check-in, mức hưởng BHYT và thông báo xác nhận. |
| **2. Tiếp đón, CLS, Y lệnh & Nội trú** | Mã hẹn/QR (hoặc hồ sơ vãng lai), chỉ số sinh hiệu, mẫu xét nghiệm/chụp chiếu, y lệnh bác sĩ, mã giường bệnh. | Check-in hoặc cấp STT Walk-in; tự tính BMI & cảnh báo sốt; trả chỉ số CLS có gắn cờ Cao/Thấp; thực hiện y lệnh & đo lại sinh hiệu; xếp/chuyển/xuất giường nội trú. | Hồ sơ Triage và kết quả CLS đồng bộ tức thì về bác sĩ; biên bản hoàn tất y lệnh; sơ đồ công suất giường cập nhật. |
| **3. Khám lâm sàng & Kê đơn an toàn** | Hàng đợi bệnh nhân, triệu chứng, kết quả CLS, mã bệnh ICD-10, danh mục thuốc và liều chỉ định. | Gọi số tiếp theo; đối chiếu tự động hoạt chất thuốc với tiền sử dị ứng (chặn cảnh báo Đỏ) và bệnh nền (cảnh báo Vàng); ký số khóa EMR; tách 2 hóa đơn có khấu trừ BHYT. | Bệnh án điện tử (EMR) đã ký số, đơn thuốc an toàn, hóa đơn Viện phí & hóa đơn Thuốc tách biệt, phiếu tái khám/nhập viện. |
| **4. Thu ngân, Phát thuốc & Điều hành** | Mã hóa đơn, giao dịch VietQR/tiền mặt, đơn thuốc chờ phát, bộ lọc thời gian và chuyên khoa thống kê. | Đối soát xác nhận thu tiền nguyên tử mở khóa đơn thuốc; kiểm tra và trừ tồn kho khi phát thuốc; tổng hợp KPI, so sánh lượt khám 7 ngày và doanh thu. | Hóa đơn điện tử hợp lệ, tồn kho dược chính xác, Dashboard KPI thời gian thực và tệp báo cáo CSV UTF-8. |

## 1.4. Phân cấp chức năng hệ thống (BFD) và Cơ chế đặt lịch 3 luồng

```mermaid
flowchart TD
    ROOT["HỆ THỐNG QUẢN LÝ BỆNH VIỆN & CỔNG SỨC KHỎE AN TÂM"]
    ROOT --> M1["1. Cổng Bệnh nhân"]
    ROOT --> M2["2. Cổng Điều dưỡng & Thu ngân"]
    ROOT --> M3["3. Cổng Bác sĩ"]
    ROOT --> M4["4. Cổng Giám đốc Bệnh viện"]

    M1 --> M1a["1.1 Đăng ký, OTP & Tra cứu bác sĩ"]
    M1 --> M1b["1.2 Đặt lịch 3 luồng, BHYT & QR/STT"]
    M1 --> M1c["1.3 Theo dõi STT, Đổi/Hủy & Hồ sơ dị ứng"]
    M1 --> M1d["1.4 Bệnh án ký số, VietQR, HĐĐT & Đánh giá"]

    M2 --> M2a["2.1 Check-in QR, Walk-in & Sinh hiệu Triage"]
    M2 --> M2b["2.2 Phòng CLS Xét nghiệm & Y lệnh điều trị"]
    M2 --> M2c["2.3 Thu ngân nguyên tử & Phát thuốc trừ kho"]
    M2 --> M2d["2.4 Điều phối 200 Giường bệnh nội trú"]

    M3 --> M3a["3.1 Hàng đợi theo Buổi & Gọi số tiếp theo"]
    M3 --> M3b["3.2 Khám ICD-10, Chỉ định CLS & Y lệnh"]
    M3 --> M3c["3.3 Kê đơn chặn dị ứng & Ký số tách hóa đơn"]
    M3 --> M3d["3.4 Hẹn tái khám, Nhập viện & Lịch trực"]

    M4 --> M4a["4.1 Dashboard KPI, Biểu đồ 7 ngày & Giường"]
    M4 --> M4b["4.2 Quản trị Khoa, Phòng, Giường & Nhân sự"]
    M4 --> M4c["4.3 Danh mục Thuốc (chống chỉ định) & Dịch vụ"]
    M4 --> M4d["4.4 Tra cứu toàn viện & Xuất báo cáo CSV"]
```

- **Tổ chức ca trực theo 2 buổi chuẩn:** Buổi Sáng (`07:30 – 11:30`) và Buổi Chiều (`13:30 – 17:00`), định mức mặc định 20 lượt/buổi.
- **Cấp Số thứ tự tăng dần & Bảo toàn STT khi hủy:** Hệ thống cấp STT duy nhất (`#01, #02...`) kèm giờ khám dự kiến; khi một ca hủy, các ca sau vẫn giữ nguyên STT để không làm xáo trộn mã QR và phiếu hẹn đã cấp.
- **Ba luồng đặt lịch linh hoạt:** Đặt theo Chuyên khoa, đặt theo Bác sĩ hoặc đặt theo Ngày rảnh.

## 1.5. Kế hoạch triển khai và Quản lý rủi ro dự án

| Giai đoạn | Thời lượng | Nội dung thực hiện và Sản phẩm bàn giao | Nhân sự thực hiện |
| :--- | :---: | :--- | :--- |
| **1. Khảo sát & Phân tích yêu cầu** | 5 ngày | Khảo sát quy trình bệnh viện thực tế theo 4 tác nhân; xác định mô hình IPO, cây chức năng BFD và đặc tả toàn bộ 25 Use Case. | Cả nhóm (TV1 điều phối & tổng hợp) |
| **2. Thiết kế Hệ thống, CSDL & Giao diện** | 4 ngày | Thiết kế kiến trúc 3 tầng, các biểu đồ phân tích và thiết kế (Use Case, BCE, Tuần tự, Mô hình thực thể 20 bảng, Lớp, Gói), tích hợp cụm Orthanc PACS & MinIO/S3, chuẩn hóa hợp đồng API và thiết kế giao diện 4 cổng. | Cả nhóm theo phân hệ tác nhân |
| **3. Xây dựng Phân hệ nền tảng & Xác thực** | 3 ngày | Thiết lập môi trường Docker Compose, lược đồ Prisma/PostgreSQL 16, dữ liệu khởi tạo, xác thực JWT/OTP, phân quyền RBAC và danh mục công khai. | Cả nhóm (5 nhánh phân hệ) |
| **4. Phát triển Nghiệp vụ lõi & Ghép nối UI** | 9 ngày | Hiện thực hóa các dịch vụ đặt lịch khóa STT, tiếp đón – CLS – y lệnh, khám ICD-10 – cảnh báo dị ứng – ký số EMR, thu ngân – giường bệnh, Dashboard KPI và ghép nối giao diện. | Cả nhóm (TV1–TV5) |
| **5. Kiểm thử tích hợp & Hoàn thiện** | 3 ngày | Thực thi bộ kiểm thử tự động API (Vitest), kiểm thử hành trình liên hoàn trên trình duyệt (Playwright), đánh giá đa thiết bị và hoàn thiện báo cáo. | Cả nhóm (TV1 chủ trì kiểm thử) |

---

# CHƯƠNG 2. ĐẶC TẢ YÊU CẦU HỆ THỐNG

## 2.1. Danh mục Tác nhân và Tổng hợp 25 Use Case

| STT | Mã UC | Tên ca sử dụng (Use Case) | Tác nhân chính | Mức độ |
| :---: | :---: | :--- | :--- | :---: |
| 1 | `UC01` | Đăng nhập hệ thống (Email/Mật khẩu hoặc OTP) và Phân cổng vai trò | Bệnh nhân, Bác sĩ, Điều dưỡng, Giám đốc Bệnh viện | Trung bình |
| 2 | `UC02` | Đăng ký tài khoản Bệnh nhân mới | Khách vãng lai | Đơn giản |
| 3 | `UC03` | Tra cứu công khai Đội ngũ Bác sĩ, Chuyên khoa và Trung tâm Trợ giúp | Khách vãng lai, Bệnh nhân | Đơn giản |
| 4 | `UC04` | Nhận, theo dõi và quản lý Thông báo hệ thống | Bệnh nhân, Bác sĩ, Điều dưỡng, Giám đốc Bệnh viện | Đơn giản |
| 5 | `UC05` | Đặt lịch khám 3 luồng theo Buổi (Sáng/Chiều), Xác thực BHYT và Cấp Số thứ tự | Bệnh nhân | Phức tạp |
| 6 | `UC06` | Theo dõi Số thứ tự trực tiếp, Đổi lịch và Hủy lịch hẹn (giữ nguyên STT) | Bệnh nhân | Trung bình |
| 7 | `UC07` | Quản lý Hồ sơ sức khỏe điện tử (Dị ứng, Bệnh nền, BHYT, Liên hệ khẩn cấp) | Bệnh nhân | Trung bình |
| 8 | `UC08` | Tra cứu Bệnh án điện tử đã ký số, Kết quả Cận lâm sàng và Lịch nhắc uống thuốc | Bệnh nhân | Trung bình |
| 9 | `UC09` | Thanh toán Viện phí / Đơn thuốc qua VietQR và Xem Hóa đơn điện tử | Bệnh nhân | Trung bình |
| 10 | `UC10` | Đánh giá chất lượng dịch vụ sau buổi khám | Bệnh nhân | Đơn giản |
| 11 | `UC11` | Tiếp đón Check-in mã QR và Đăng ký khám trực tiếp vãng lai (Walk-in) | Điều dưỡng | Trung bình |
| 12 | `UC12` | Đo chỉ số sinh hiệu Triage, Sàng lọc dị ứng/BHYT và Điều phối phòng khám | Điều dưỡng | Trung bình |
| 13 | `UC13` | Tiếp nhận chỉ định và Cập nhật kết quả Cận lâm sàng (Xét nghiệm / Hình ảnh) | Điều dưỡng / Kỹ thuật viên CLS | Trung bình |
| 14 | `UC14` | Thực hiện Y lệnh điều trị ngoại trú và Theo dõi sinh hiệu sau xử trí | Điều dưỡng | Trung bình |
| 15 | `UC15` | Đối soát Thu ngân nguyên tử và Cấp phát thuốc tự động trừ tồn kho | Điều dưỡng (Thu ngân / Dược) | Phức tạp |
| 16 | `UC16` | Điều phối Giường bệnh nội trú (Tiếp nhận nhập viện, Chuyển giường, Xuất viện) | Điều dưỡng | Trung bình |
| 17 | `UC17` | Quản lý Hàng đợi phòng khám theo Buổi và Gọi số thứ tự tiếp theo | Bác sĩ | Trung bình |
| 18 | `UC18` | Khám lâm sàng chuẩn ICD-10, Chỉ định Cận lâm sàng và Y lệnh điều trị | Bác sĩ | Phức tạp |
| 19 | `UC19` | Kê đơn thuốc với cơ chế Đối chiếu Cảnh báo và Chặn Dị ứng tự động | Bác sĩ | Phức tạp |
| 20 | `UC20` | Ký số Công bố Bệnh án (tự động tách 2 Hóa đơn trừ BHYT), Hẹn tái khám và Chỉ định nhập viện | Bác sĩ | Phức tạp |
| 21 | `UC21` | Quản lý Lịch làm việc cá nhân theo Buổi (Sáng/Chiều) | Bác sĩ | Đơn giản |
| 22 | `UC22` | Giám sát Bảng điều khiển KPI thời gian thực, Biểu đồ 7 ngày và Công suất giường | Giám đốc Bệnh viện (Quản trị) | Trung bình |
| 23 | `UC23` | Quản trị Cơ sở vật chất (Khoa, Phòng, Giường) và Đội ngũ Nhân sự, Lịch trực | Giám đốc Bệnh viện | Trung bình |
| 24 | `UC24` | Quản trị Danh mục Thuốc (kèm Dị nguyên chống chỉ định) và Dịch vụ kỹ thuật | Giám đốc Bệnh viện | Trung bình |
| 25 | `UC25` | Tra cứu Hồ sơ toàn viện và Xuất Báo cáo thống kê CSV | Giám đốc Bệnh viện | Đơn giản |

## 2.2. Hệ thống Biểu đồ Use Case

### 2.2.1. Biểu đồ Use Case tổng quan toàn hệ thống

```mermaid
flowchart LR
    G(["👤 Khách vãng lai"])
    P(["👤 Bệnh nhân"])
    N(["👤 Điều dưỡng"])
    D(["👤 Bác sĩ"])
    A(["👤 Giám đốc BV"])

    subgraph SYS["uc Hệ thống Quản lý Bệnh viện & Cổng Sức khỏe An Tâm"]
        UC_AUTH(["Đăng nhập, OTP, Đăng ký & Tra cứu công khai"])
        UC_BOOK(["Đặt lịch 3 luồng, BHYT & Theo dõi STT"])
        UC_PROF(["Hồ sơ sức khỏe, Bệnh án ký số & Nhắc thuốc"])
        UC_PAY(["Thanh toán VietQR, HĐĐT & Đánh giá dịch vụ"])
        UC_REC(["Tiếp đón QR, Walk-in & Đo sinh hiệu Triage"])
        UC_CLS(["Phòng CLS Xét nghiệm & Thực hiện Y lệnh"])
        UC_CASH(["Thu ngân nguyên tử, Phát thuốc & 200 Giường"])
        UC_EXAM(["Hàng đợi, Khám ICD-10, Chặn dị ứng & Ký số EMR"])
        UC_ADM(["Dashboard KPI, Quản trị Khoa/Nhân sự/DM & CSV"])
    end

    P -- "|>" --> G
    G --- UC_AUTH
    P --- UC_BOOK & UC_PROF & UC_PAY
    N --- UC_REC & UC_CLS & UC_CASH
    D --- UC_AUTH & UC_EXAM
    A --- UC_AUTH & UC_ADM
```

### 2.2.2. Biểu đồ Use Case phân rã mức 2 theo 4 vai trò

#### a) Phân hệ Cổng Bệnh nhân (`UC05` – `UC10`)

```mermaid
flowchart LR
    P(["👤 Bệnh nhân"])
    B1(["Đặt lịch khám 3 luồng (UC05)"])
    B2(["Theo dõi Lịch hẹn & STT (UC06)"])
    B3(["Quản lý Hồ sơ sức khỏe (UC07)"])
    B4(["Xem Bệnh án ký số & Thanh toán (UC08, UC09)"])
    B1a(["Xác thực thẻ BHYT & Khóa cấp STT"])
    B2a(["Đổi lịch / Hủy lịch giữ nguyên STT"])
    B4a(["Kích hoạt lịch nhắc uống thuốc (.ics)"])
    B4b(["Quét VietQR & Xuất Hóa đơn điện tử"])
    B4c(["Đánh giá chất lượng sau khám (UC10)"])

    P --- B1 & B2 & B3 & B4
    B1 -. "<<include>>" .-> B1a
    B2a -. "<<extend>>" .-> B2
    B4a -. "<<extend>>" .-> B4
    B4b -. "<<extend>>" .-> B4
    B4c -. "<<extend>>" .-> B4
```

#### b) Phân hệ Cổng Điều dưỡng và Thu ngân (`UC11` – `UC16`)

```mermaid
flowchart LR
    N(["👤 Điều dưỡng"])
    N1(["Tiếp đón QR & Walk-in (UC11)"])
    N2(["Phòng CLS & Thực hiện Y lệnh (UC13, UC14)"])
    N3(["Đối soát Thu ngân nguyên tử (UC15)"])
    N4(["Điều phối Giường nội trú (UC16)"])
    N1a(["Đo sinh hiệu Triage & Tính BMI (UC12)"])
    N1b(["Điều phối sang phòng khám ít tải"])
    N3a(["Mở khóa đơn thuốc & Trừ tồn kho dược"])
    N4a(["Xếp giường, Chuyển giường & Xuất viện"])

    N --- N1 & N2 & N3 & N4
    N1 -. "<<include>>" .-> N1a
    N1b -. "<<extend>>" .-> N1
    N3 -. "<<include>>" .-> N3a
    N4a -. "<<extend>>" .-> N4
```

#### c) Phân hệ Cổng Bác sĩ (`UC17` – `UC21`)

```mermaid
flowchart LR
    D(["👤 Bác sĩ"])
    D1(["Hàng đợi Buổi & Gọi số STT (UC17)"])
    D2(["Khám ICD-10 & Kê đơn thuốc (UC18, UC19)"])
    D3(["Quản lý Lịch làm việc cá nhân (UC21)"])
    D2a(["Đối chiếu Cảnh báo / Chặn dị ứng thuốc"])
    D2b(["Ký số EMR & Tách 2 hóa đơn BHYT (UC20)"])
    D2c(["Chỉ định CLS & Y lệnh điều trị"])
    D2d(["Hẹn tái khám / Chỉ định nhập viện"])

    D --- D1 & D2 & D3
    D2 -. "<<include>>" .-> D2a
    D2 -. "<<include>>" .-> D2b
    D2c -. "<<extend>>" .-> D2
    D2d -. "<<extend>>" .-> D2
```

#### d) Phân hệ Cổng Giám đốc Bệnh viện (`UC22` – `UC25`)

```mermaid
flowchart LR
    A(["👤 Giám đốc BV"])
    A1(["Giám sát Dashboard KPI & 7 ngày (UC22)"])
    A2(["Quản trị Khoa, Giường, Nhân sự, DM (UC23, UC24)"])
    A3(["Tra cứu Hồ sơ toàn viện (UC25)"])
    A1a(["Trích xuất báo cáo CSV UTF-8"])
    A2a(["Ghi nhận Nhật ký quản trị AuditLog"])
    A3a(["Xem chi tiết Bệnh án & Lịch sử Hóa đơn"])

    A --- A1 & A2 & A3
    A1a -. "<<extend>>" .-> A1
    A2 -. "<<include>>" .-> A2a
    A3a -. "<<extend>>" .-> A3
```

## 2.3. Đặc tả chi tiết toàn bộ 25 Use Case của hệ thống

### Đặc tả các Use Case Xác thực và Dùng chung (UC01 -- UC04)

#### UC01: Đăng nhập hệ thống (Email/Mật khẩu hoặc OTP) và Phân cổng vai trò

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC01 – Đăng nhập hệ thống (Email/Mật khẩu hoặc OTP) và Phân cổng vai trò** |
| **Tác nhân** | Bệnh nhân, Bác sĩ, Điều dưỡng, Giám đốc Bệnh viện |
| **Mục đích** | Xác thực danh tính người dùng bằng tài khoản mật khẩu hoặc mã OTP điện thoại, cấp mã phiên JWT và tự động điều hướng vào đúng cổng nghiệp vụ tương ứng. |
| **Tiền điều kiện** | Người dùng đã có tài khoản hoạt động trong hệ thống và mở trang Đăng nhập. |
| **Hậu điều kiện** | Phiên đăng nhập hợp lệ được thiết lập; người dùng được chuyển đến trang chủ của vai trò tương ứng. |
| **Luồng sự kiện chính** | 1. Người dùng chọn phương thức đăng nhập bằng Email/Mật khẩu hoặc Số điện thoại nhận mã OTP.<br/>2. Người dùng nhập thông tin định danh và gửi yêu cầu xác thực.<br/>3. Hệ thống kiểm tra thông tin tài khoản, đối chiếu mật khẩu băm (bcrypt) hoặc mã xác thực OTP còn hiệu lực.<br/>4. Hệ thống phát hành mã thông báo JWT chứa định danh cùng vai trò người dùng và trả về trình duyệt.<br/>5. Giao diện lưu phiên đăng nhập và điều hướng tự động về cổng Bệnh nhân, Bác sĩ, Điều dưỡng hoặc Giám đốc. |
| **Luồng sự kiện thay thế** | • 3a. Thông tin đăng nhập sai hoặc mã OTP hết hạn: Hệ thống từ chối yêu cầu và hiển thị thông báo rõ ràng để người dùng nhập lại.<br/>• 3b. Tài khoản đang tạm khóa: Hệ thống thông báo trạng thái tài khoản không khả dụng và hướng dẫn liên hệ bộ phận quản trị. |

#### UC02: Đăng ký tài khoản Bệnh nhân mới

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC02 – Đăng ký tài khoản Bệnh nhân mới** |
| **Tác nhân** | Khách vãng lai |
| **Mục đích** | Cho phép người dân tự tạo tài khoản Cổng Sức khỏe trực tuyến kèm mã bệnh nhân định danh để đặt lịch và lưu trữ hồ sơ y tế lâu dài. |
| **Tiền điều kiện** | Khách vãng lai chưa đăng nhập và truy cập màn hình Đăng ký tài khoản. |
| **Hậu điều kiện** | Bản ghi tài khoản (vai trò PATIENT) và hồ sơ bệnh nhân kèm mã định danh duy nhất được khởi tạo. |
| **Luồng sự kiện chính** | 1. Khách nhập họ tên, email, số điện thoại, mật khẩu và các thông tin tùy chọn (ngày sinh, giới tính, CCCD, số thẻ BHYT, địa chỉ).<br/>2. Hệ thống kiểm tra định dạng dữ liệu đầu vào và tính duy nhất của địa chỉ email.<br/>3. Hệ thống mã hóa mật khẩu, sinh mã bệnh nhân tự động và khởi tạo đồng thời tài khoản cùng hồ sơ sức khỏe ban đầu.<br/>4. Hệ thống tự động đăng nhập và chuyển người dùng vào Trang chủ Cổng Bệnh nhân. |
| **Luồng sự kiện thay thế** | • 2a. Email đã tồn tại trên hệ thống: Hệ thống thông báo email đã được đăng ký và gợi ý chuyển sang màn hình đăng nhập.<br/>• 2b. Mật khẩu xác nhận không khớp hoặc thiếu trường bắt buộc: Hệ thống đánh dấu vị trí cần bổ sung ngay trên biểu mẫu. |

#### UC03: Tra cứu công khai Đội ngũ Bác sĩ, Chuyên khoa và Trung tâm Trợ giúp

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC03 – Tra cứu công khai Đội ngũ Bác sĩ, Chuyên khoa và Trung tâm Trợ giúp** |
| **Tác nhân** | Khách vãng lai, Bệnh nhân |
| **Mục đích** | Giúp người dân tra cứu thông tin chuyên khoa, học vị, kinh nghiệm, phí khám, trạng thái trực của bác sĩ và hướng dẫn quy trình khám trước khi đặt lịch. |
| **Tiền điều kiện** | Người dùng truy cập trang Danh mục Bác sĩ (/doctors) hoặc Trung tâm Trợ giúp (/help). |
| **Hậu điều kiện** | Danh sách bác sĩ phù hợp bộ lọc hoặc nội dung hướng dẫn chi tiết theo từng vai trò được hiển thị. |
| **Luồng sự kiện chính** | 1. Người dùng mở trang Đội ngũ Bác sĩ, nhập từ khóa tìm kiếm hoặc chọn bộ lọc chuyên khoa và trạng thái đang trực hôm nay.<br/>2. Hệ thống truy vấn danh sách bác sĩ đang hoạt động kèm thông tin phòng khám, mức phí và điểm đánh giá trung bình.<br/>3. Giao diện hiển thị các thẻ thông tin bác sĩ trực quan cùng nút chuyển nhanh sang quy trình Đặt lịch khám.<br/>4. Khi người dùng chuyển sang mục Hỗ trợ, hệ thống trình bày quy trình khám 4 bước và hướng dẫn thao tác chi tiết. |
| **Luồng sự kiện thay thế** | • 2a. Không có bác sĩ khớp điều kiện lọc: Hệ thống hiển thị thông báo trống lịch sự kèm nút xóa nhanh bộ lọc. |

#### UC04: Nhận, theo dõi và quản lý Thông báo hệ thống

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC04 – Nhận, theo dõi và quản lý Thông báo hệ thống** |
| **Tác nhân** | Bệnh nhân, Bác sĩ, Điều dưỡng, Giám đốc Bệnh viện |
| **Mục đích** | Cung cấp kênh thông báo tập trung về lịch hẹn, lượt gọi số phòng khám, kết quả cận lâm sàng, bệnh án mới và xác nhận thanh toán. |
| **Tiền điều kiện** | Người dùng đã đăng nhập vào một trong bốn cổng vai trò. |
| **Hậu điều kiện** | Danh sách thông báo và bộ đếm thông báo chưa đọc được đồng bộ chính xác. |
| **Luồng sự kiện chính** | 1. Biểu tượng chuông trên thanh tiêu đề hiển thị số lượng thông báo mới chưa đọc của người dùng.<br/>2. Người dùng nhấn mở bảng thông báo để xem chi tiết nội dung và thời điểm phát sinh từng sự kiện.<br/>3. Người dùng chọn đánh dấu đã đọc từng thông báo hoặc đánh dấu đã đọc tất cả.<br/>4. Hệ thống cập nhật trạng thái đã đọc và làm mới bộ đếm trên giao diện. |
| **Luồng sự kiện thay thế** | • 2a. Người dùng chưa có thông báo nào: Hệ thống hiển thị trạng thái hộp thư thông báo trống. |

### Đặc tả các Use Case Phân hệ Cổng Bệnh nhân (UC05 -- UC10)

#### UC05: Đặt lịch khám 3 luồng theo Buổi (Sáng/Chiều), Xác thực BHYT và Cấp Số thứ tự

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC05 – Đặt lịch khám 3 luồng theo Buổi (Sáng/Chiều), Xác thực BHYT và Cấp Số thứ tự** |
| **Tác nhân** | Bệnh nhân |
| **Mục đích** | Cho phép bệnh nhân đặt lịch linh hoạt theo Chuyên khoa, theo Bác sĩ hoặc theo Ngày khám; kiểm tra quyền lợi BHYT và cấp Số thứ tự (STT) không trùng lặp. |
| **Tiền điều kiện** | Bệnh nhân đã đăng nhập; bác sĩ có lịch trực mở nhận bệnh trong buổi được chọn. |
| **Hậu điều kiện** | Lịch hẹn mới ở trạng thái BOOKED được tạo kèm STT duy nhất, mã QR check-in, giờ khám dự kiến và thông báo xác nhận. |
| **Luồng sự kiện chính** | 1. Bệnh nhân chọn một trong 3 luồng đặt lịch: Theo Chuyên khoa, Theo Bác sĩ hoặc Theo Ngày khám.<br/>2. Hệ thống trả về các buổi khám (Sáng 07:30–11:30, Chiều 13:30–17:00) còn chỉ tiêu kèm STT dự kiến tiếp theo.<br/>3. Bệnh nhân chọn buổi khám, nhập lý do khám và tùy chọn kiểm tra áp dụng mã thẻ BHYT.<br/>4. Khi xác nhận đặt lịch, hệ thống mở giao dịch cơ sở dữ liệu, khóa tuần tự ca trực của bác sĩ để kiểm tra chỉ tiêu và chặn trùng lịch cùng buổi.<br/>5. Hệ thống tăng bộ đếm STT lên 1, tính khung giờ dự kiến, lưu lịch hẹn, sinh mã QR check-in và gửi thông báo xác nhận. |
| **Luồng sự kiện thay thế** | • 4a. Ca trực vừa đủ số lượng tối đa: Hệ thống hủy giao dịch và đề nghị bệnh nhân chọn buổi hoặc bác sĩ khác.<br/>• 4b. Bệnh nhân đã có lịch hẹn hiệu lực với cùng bác sĩ trong buổi đó: Hệ thống từ chối tạo trùng và hiển thị mã lịch hẹn hiện có.<br/>• 3a. Mã thẻ BHYT sai quy cách: Hệ thống cảnh báo thẻ không hợp lệ và cho phép sửa lại hoặc tiếp tục khám dịch vụ. |

#### UC06: Theo dõi Số thứ tự trực tiếp, Đổi lịch và Hủy lịch hẹn (giữ nguyên STT)

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC06 – Theo dõi Số thứ tự trực tiếp, Đổi lịch và Hủy lịch hẹn (giữ nguyên STT)** |
| **Tác nhân** | Bệnh nhân |
| **Mục đích** | Giúp bệnh nhân theo dõi STT đang phục vụ tại phòng khám để chủ động thời gian đến viện, hoặc chủ động đổi/hủy lịch khi bận đột xuất. |
| **Tiền điều kiện** | Bệnh nhân đã đăng nhập và có lịch hẹn trong danh sách Lịch hẹn của tôi. |
| **Hậu điều kiện** | Thông tin tiến trình STT được cập nhật; nếu đổi lịch sẽ nhận STT ở buổi mới; nếu hủy lịch sẽ chuyển trạng thái CANCELLED mà không làm xáo trộn STT của người khác. |
| **Luồng sự kiện chính** | 1. Bệnh nhân mở trang Lịch hẹn của tôi để xem danh sách lịch sắp tới, đang khám, đã hoàn thành và đã hủy.<br/>2. Với lịch hẹn trong ngày, hệ thống hiển thị STT của bệnh nhân đối chiếu với STT đang khám hiện tại tại phòng.<br/>3. Nếu chọn Đổi lịch: Bệnh nhân chọn ngày/buổi mới còn chỗ; hệ thống hủy ca cũ và cấp STT mới ở ca đích trong cùng giao dịch.<br/>4. Nếu chọn Hủy lịch: Bệnh nhân nhập lý do hủy và xác nhận; hệ thống đổi trạng thái sang CANCELLED và giữ nguyên bộ đếm STT của buổi khám. |
| **Luồng sự kiện thay thế** | • 3a. Lịch hẹn đã bước sang trạng thái Đang khám hoặc Hoàn thành: Hệ thống ẩn thao tác đổi/hủy để bảo vệ dữ liệu lâm sàng. |

#### UC07: Quản lý Hồ sơ sức khỏe điện tử (Dị ứng, Bệnh nền, BHYT, Liên hệ khẩn cấp)

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC07 – Quản lý Hồ sơ sức khỏe điện tử (Dị ứng, Bệnh nền, BHYT, Liên hệ khẩn cấp)** |
| **Tác nhân** | Bệnh nhân |
| **Mục đích** | Lưu trữ tập trung thông tin hành chính, thẻ BHYT, nhóm máu, danh sách dị ứng và bệnh lý nền để liên thông tự động sang màn hình Bác sĩ khi kê đơn. |
| **Tiền điều kiện** | Bệnh nhân đã đăng nhập và truy cập trang Hồ sơ sức khỏe. |
| **Hậu điều kiện** | Dữ liệu hành chính và cấu trúc JSONB dị ứng, bệnh nền, liên hệ khẩn cấp được cập nhật an toàn. |
| **Luồng sự kiện chính** | 1. Bệnh nhân xem thông tin cá nhân, số CCCD, số thẻ BHYT, nhóm máu và người liên hệ khẩn cấp hiện tại.<br/>2. Bệnh nhân thêm hoặc cập nhật các mục Tiền sử dị ứng (tên dị nguyên, mức độ Nhẹ/Trung bình/Nặng, biểu hiện phản ứng).<br/>3. Bệnh nhân bổ sung danh sách Bệnh lý nền mạn tính kèm năm phát hiện và ghi chú điều trị.<br/>4. Hệ thống kiểm tra tính hợp lệ và lưu toàn bộ thay đổi vào hồ sơ bệnh nhân. |
| **Luồng sự kiện thay thế** | • 4a. Định dạng số điện thoại hoặc ngày sinh chưa hợp lệ: Hệ thống thông báo cụ thể trường cần điều chỉnh. |

#### UC08: Tra cứu Bệnh án điện tử đã ký số, Kết quả Cận lâm sàng và Lịch nhắc uống thuốc

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC08 – Tra cứu Bệnh án điện tử đã ký số, Kết quả Cận lâm sàng và Lịch nhắc uống thuốc** |
| **Tác nhân** | Bệnh nhân |
| **Mục đích** | Cho phép bệnh nhân xem đầy đủ chẩn đoán, chỉ số sinh hiệu, kết quả xét nghiệm/chẩn đoán hình ảnh, đơn thuốc và tải lịch nhắc uống thuốc sau khi bác sĩ công bố. |
| **Tiền điều kiện** | Bác sĩ đã công bố và ký số hồ sơ bệnh án của lượt khám. |
| **Hậu điều kiện** | Bệnh nhân xem/in được phiếu kết quả khám, đơn thuốc điện tử và kích hoạt được lịch nhắc uống thuốc (.ics). |
| **Luồng sự kiện chính** | 1. Bệnh nhân mở trang Kết quả khám & Đơn thuốc, chọn hồ sơ bệnh án cần tra cứu.<br/>2. Hệ thống hiển thị thông tin chứng thư ký số của bác sĩ, chỉ số sinh hiệu, chẩn đoán ICD-10, kết quả cận lâm sàng và hướng điều trị.<br/>3. Bệnh nhân chuyển sang thẻ Đơn thuốc điện tử để xem chi tiết từng thuốc, liều dùng, số ngày và lời dặn.<br/>4. Bệnh nhân có thể nhấn In phiếu kết quả hoặc Kích hoạt lịch nhắc uống thuốc theo khung giờ Sáng/Trưa/Tối. |
| **Luồng sự kiện thay thế** | • 1a. Hồ sơ đang được bác sĩ soạn nháp chưa công bố: Hệ thống chưa hiển thị để đảm bảo tính chính xác chuyên môn. |

#### UC09: Thanh toán Viện phí / Đơn thuốc qua VietQR và Xem Hóa đơn điện tử

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC09 – Thanh toán Viện phí / Đơn thuốc qua VietQR và Xem Hóa đơn điện tử** |
| **Tác nhân** | Bệnh nhân |
| **Mục đích** | Hỗ trợ bệnh nhân kiểm tra chi tiết khoản thu đã khấu trừ BHYT, thực hiện thanh toán chuyển khoản VietQR hoặc đăng ký nộp tiền mặt và nhận hóa đơn điện tử. |
| **Tiền điều kiện** | Bệnh nhân có hóa đơn Viện phí hoặc Hóa đơn Đơn thuốc ở trạng thái UNPAID hoặc PAID. |
| **Hậu điều kiện** | Giao dịch thanh toán được ghi nhận; hóa đơn chuyển sang chờ đối soát hoặc hoàn tất kèm chứng từ Hóa đơn điện tử. |
| **Luồng sự kiện chính** | 1. Bệnh nhân mở trang Thanh toán để xem danh sách hóa đơn tách riêng theo Viện phí khám/CLS và Đơn thuốc, kèm số tiền BHYT đồng chi trả.<br/>2. Bệnh nhân chọn một hóa đơn chưa thanh toán và chọn phương thức Chuyển khoản VietQR (hoặc Tiền mặt tại quầy).<br/>3. Hệ thống sinh mã VietQR chuẩn chứa số tài khoản bệnh viện, số tiền chính xác và nội dung chuyển khoản định danh mã hóa đơn.<br/>4. Sau khi xác nhận thanh toán, bệnh nhân có thể mở xem và tải Hóa đơn điện tử hợp lệ ngay trên cổng. |
| **Luồng sự kiện thay thế** | • 2a. Hóa đơn đã có giao dịch đang chờ thu ngân đối soát: Hệ thống hiển thị trạng thái chờ xác nhận và không tạo giao dịch trùng. |

#### UC10: Đánh giá chất lượng dịch vụ sau buổi khám

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC10 – Đánh giá chất lượng dịch vụ sau buổi khám** |
| **Tác nhân** | Bệnh nhân |
| **Mục đích** | Thu thập phản hồi khách quan của người bệnh về khâu tiếp đón và bác sĩ điều trị sau khi hoàn tất lượt khám. |
| **Tiền điều kiện** | Lượt khám của bệnh nhân đã chuyển sang trạng thái Hoàn thành (COMPLETED). |
| **Hậu điều kiện** | Điểm đánh giá (1–5 sao) và nhận xét được lưu gắn với lượt khám, cập nhật điểm uy tín trung bình của bác sĩ. |
| **Luồng sự kiện chính** | 1. Trên chi tiết lịch hẹn hoặc hồ sơ khám đã hoàn thành, bệnh nhân mở mục Đánh giá trải nghiệm khám.<br/>2. Bệnh nhân chấm điểm mức độ hài lòng cho khâu Tiếp đón/Điều dưỡng, Bác sĩ thăm khám và nhập nhận xét góp ý.<br/>3. Hệ thống ghi nhận đánh giá và cập nhật thống kê chất lượng phục vụ của bác sĩ tương ứng. |
| **Luồng sự kiện thay thế** | • 1a. Lượt khám đã được đánh giá trước đó: Hệ thống hiển thị lại nội dung đánh giá đã gửi ở chế độ chỉ xem. |

### Đặc tả các Use Case Phân hệ Cổng Điều dưỡng và Thu ngân (UC11 -- UC16)

#### UC11: Tiếp đón Check-in mã QR và Đăng ký khám trực tiếp vãng lai (Walk-in)

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC11 – Tiếp đón Check-in mã QR và Đăng ký khám trực tiếp vãng lai (Walk-in)** |
| **Tác nhân** | Điều dưỡng |
| **Mục đích** | Xác nhận bệnh nhân đặt lịch trước đã có mặt tại viện và hỗ trợ cấp STT ngay tại quầy cho người bệnh đến khám trực tiếp. |
| **Tiền điều kiện** | Điều dưỡng đã đăng nhập và mở màn hình Tiếp nhận & Sinh hiệu. |
| **Hậu điều kiện** | Lịch hẹn chuyển sang trạng thái CHECKED_IN (hoặc phiếu khám Walk-in mới được cấp STT và check-in ngay). |
| **Luồng sự kiện chính** | 1. Với bệnh nhân đặt trước: Điều dưỡng quét mã QR hoặc nhập mã lịch hẹn / SĐT / STT để tra cứu nhanh và nhấn Xác nhận Check-in.<br/>2. Với bệnh nhân vãng lai: Điều dưỡng mở biểu mẫu Đăng ký Walk-in, tìm hồ sơ cũ hoặc nhập thông tin bệnh nhân mới.<br/>3. Điều dưỡng chọn chuyên khoa/bác sĩ, buổi khám, đánh dấu cờ Ưu tiên (nếu là người cao tuổi, trẻ nhỏ, cấp cứu nhẹ) và xác nhận.<br/>4. Hệ thống khóa dòng ca trực cấp STT kế tiếp, đánh dấu CHECKED_IN và đưa bệnh nhân vào danh sách chờ đo sinh hiệu. |
| **Luồng sự kiện thay thế** | • 1a. Mã lịch hẹn không tồn tại hoặc không thuộc ngày hiện tại: Hệ thống báo lỗi cụ thể để điều dưỡng kiểm tra lại phiếu hẹn.<br/>• 3a. Phòng khám đã đạt giới hạn nhận bệnh trong buổi: Hệ thống gợi ý điều phối sang bác sĩ cùng chuyên khoa còn trống. |

#### UC12: Đo chỉ số sinh hiệu Triage, Sàng lọc dị ứng/BHYT và Điều phối phòng khám

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC12 – Đo chỉ số sinh hiệu Triage, Sàng lọc dị ứng/BHYT và Điều phối phòng khám** |
| **Tác nhân** | Điều dưỡng |
| **Mục đích** | Ghi nhận sinh hiệu ban đầu, tự động tính BMI, phát hiện bất thường (sốt cao, tăng huyết áp), xác thực thẻ BHYT và phân luồng vào phòng khám phù hợp. |
| **Tiền điều kiện** | Bệnh nhân đã được Check-in tại quầy tiếp đón. |
| **Hậu điều kiện** | Dữ liệu sinh hiệu, BMI, checklist BHYT và cảnh báo dị ứng được lưu và hiển thị tức thì trên màn hình Bác sĩ. |
| **Luồng sự kiện chính** | 1. Điều dưỡng chọn bệnh nhân đã check-in để mở phiếu Đo sinh hiệu & Sàng lọc.<br/>2. Điều dưỡng nhập huyết áp tâm thu/tâm trương, mạch, thân nhiệt, SpO2, chiều cao và cân nặng; hệ thống tự động tính chỉ số BMI.<br/>3. Điều dưỡng tích chọn danh mục kiểm tra thẻ BHYT, giấy tờ tùy thân và hỏi sàng lọc bổ sung tiền sử dị ứng thuốc.<br/>4. Nếu phòng khám ban đầu đang quá tải, điều dưỡng có thể xem tải thực tế các phòng cùng khoa và điều phối sang phòng ít chờ hơn.<br/>5. Hệ thống lưu phiếu thủ thuật điều dưỡng và đẩy hồ sơ bệnh nhân vào hàng đợi trực tiếp của bác sĩ. |
| **Luồng sự kiện thay thế** | • 2a. Chỉ số sinh hiệu vượt ngưỡng an toàn (như nhiệt độ >= 38.0°C): Giao diện tự động gắn nhãn cảnh báo nổi bật để bác sĩ chú ý ưu tiên. |

#### UC13: Tiếp nhận chỉ định và Cập nhật kết quả Cận lâm sàng (Xét nghiệm / Hình ảnh)

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC13 – Tiếp nhận chỉ định và Cập nhật kết quả Cận lâm sàng (Xét nghiệm / Hình ảnh)** |
| **Tác nhân** | Điều dưỡng / Kỹ thuật viên CLS |
| **Mục đích** | Xử lý các phiếu chỉ định xét nghiệm máu, sinh hóa, X-quang, siêu âm từ bác sĩ và trả kết quả định lượng trực tiếp về phòng khám. |
| **Tiền điều kiện** | Bác sĩ đã gửi chỉ định cận lâm sàng trong quá trình thăm khám. |
| **Hậu điều kiện** | Phiếu CLS chuyển trạng thái COMPLETED kèm chỉ số/kết luận; bác sĩ và bệnh nhân nhận được thông báo có kết quả. |
| **Luồng sự kiện chính** | 1. Điều dưỡng mở trang Phòng CLS & Xét nghiệm để xem danh sách các phiếu chỉ định đang chờ thực hiện.<br/>2. Điều dưỡng chọn phiếu chỉ định, cập nhật trạng thái Đang thực hiện khi lấy mẫu hoặc chụp chiếu.<br/>3. Sau khi có kết quả, điều dưỡng nhập các chỉ số xét nghiệm (kèm ngưỡng bình thường, cờ Cao/Thấp) hoặc kết luận chẩn đoán hình ảnh.<br/>4. Hệ thống lưu kết quả vào bệnh án điện tử, tự động kiểm tra nếu toàn bộ CLS của ca khám đã xong thì gửi thông báo mời bác sĩ đọc kết quả. |
| **Luồng sự kiện thay thế** | • 3a. Thiếu kết luận hoặc giá trị chỉ số bắt buộc: Hệ thống nhắc bổ sung đầy đủ trước khi hoàn tất phiếu CLS. |

#### UC14: Thực hiện Y lệnh điều trị ngoại trú và Theo dõi sinh hiệu sau xử trí

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC14 – Thực hiện Y lệnh điều trị ngoại trú và Theo dõi sinh hiệu sau xử trí** |
| **Tác nhân** | Điều dưỡng |
| **Mục đích** | Quản lý thực hiện các y lệnh chăm sóc tại chỗ do bác sĩ chỉ định (như uống thuốc hạ sốt, khí dung, tiêm truyền, theo dõi tại phòng lưu) trước khi cho bệnh nhân ra về. |
| **Tiền điều kiện** | Bác sĩ đã tạo y lệnh điều trị trên hồ sơ bệnh án của bệnh nhân. |
| **Hậu điều kiện** | Y lệnh được ghi nhận hoàn tất kèm chỉ số sinh hiệu đo lại, thời gian thực hiện và tên điều dưỡng phụ trách. |
| **Luồng sự kiện chính** | 1. Điều dưỡng mở màn hình Y lệnh cần thực hiện để xem các bệnh nhân đang có y lệnh chờ xử trí.<br/>2. Điều dưỡng thực hiện thuốc/thủ thuật theo đúng liều lượng và thời gian theo dõi bác sĩ yêu cầu.<br/>3. Sau thời gian theo dõi, điều dưỡng đo lại thân nhiệt/huyết áp, nhập ghi chú đáp ứng lâm sàng và xác nhận Hoàn tất y lệnh.<br/>4. Hệ thống lưu lịch sử theo dõi sinh hiệu vào hồ sơ bệnh án và cập nhật tiến trình lượt khám. |
| **Luồng sự kiện thay thế** | • 3a. Sinh hiệu sau xử trí chưa ổn định: Điều dưỡng ghi nhận diễn biến bất thường để báo lại bác sĩ điều trị xử lý tiếp. |

#### UC15: Đối soát Thu ngân nguyên tử và Cấp phát thuốc tự động trừ tồn kho

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC15 – Đối soát Thu ngân nguyên tử và Cấp phát thuốc tự động trừ tồn kho** |
| **Tác nhân** | Điều dưỡng (Thu ngân / Dược) |
| **Mục đích** | Đảm bảo quy trình thu viện phí và tiền thuốc diễn ra đồng bộ, chỉ mở khóa cấp phát thuốc sau khi hóa đơn đã thanh toán và quản lý chính xác tồn kho dược. |
| **Tiền điều kiện** | Hóa đơn đã được sinh từ bệnh án; bệnh nhân thanh toán tại quầy hoặc đã gửi xác nhận chuyển khoản VietQR. |
| **Hậu điều kiện** | Payment chuyển CONFIRMED, Invoice chuyển PAID, Đơn thuốc chuyển PAID rồi DISPENSED, tồn kho thuốc giảm đúng số lượng cấp phát. |
| **Luồng sự kiện chính** | 1. Tại thẻ Thu ngân & Xác nhận thanh toán, điều dưỡng kiểm tra các hóa đơn chưa thu hoặc đang chờ đối soát QR.<br/>2. Điều dưỡng nhấn Xác nhận thu tiền; hệ thống thực thi giao dịch nguyên tử cập nhật đồng thời bảng Thanh toán, Hóa đơn và mở khóa trạng thái Đơn thuốc sang Đã thanh toán.<br/>3. Tại thẻ Cấp phát thuốc (Quầy dược), điều dưỡng chọn đơn thuốc đã thanh toán, kiểm đối danh mục thuốc và nhấn Xác nhận Phát thuốc.<br/>4. Hệ thống kiểm tra tồn kho từng mặt hàng trong một giao dịch khóa dòng, trừ số lượng tồn kho, chuyển đơn sang Đã cấp thuốc và gửi thông báo cho bệnh nhân. |
| **Luồng sự kiện thay thế** | • 1a. Chứng từ chuyển khoản QR không khớp: Điều dưỡng chọn Từ chối đối soát kèm lý do để hóa đơn quay về trạng thái UNPAID.<br/>• 3a. Hóa đơn đơn thuốc chưa thanh toán hoặc tồn kho không đủ: Hệ thống khóa thao tác phát thuốc và thông báo nguyên nhân cụ thể. |

#### UC16: Điều phối Giường bệnh nội trú (Tiếp nhận nhập viện, Chuyển giường, Xuất viện)

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC16 – Điều phối Giường bệnh nội trú (Tiếp nhận nhập viện, Chuyển giường, Xuất viện)** |
| **Tác nhân** | Điều dưỡng |
| **Mục đích** | Quản lý trực quan sơ đồ 200 giường bệnh theo từng chuyên khoa, xử lý yêu cầu nhập viện từ bác sĩ, chuyển giường, xuất viện và bảo trì giường. |
| **Tiền điều kiện** | Điều dưỡng đăng nhập và mở trang Quản lý Giường bệnh. |
| **Hậu điều kiện** | Trạng thái giường, thông tin bệnh nhân nằm giường, nhật ký lịch sử giường và tỷ lệ lấp đầy toàn viện được cập nhật tức thì. |
| **Luồng sự kiện chính** | 1. Hệ thống hiển thị tổng quan công suất giường toàn viện và danh sách thẻ giường trực quan theo từng chuyên khoa, phòng bệnh.<br/>2. Khi xếp giường nhập viện (thủ công hoặc tự động từ phiếu chỉ định nhập viện của bác sĩ): Hệ thống kiểm tra giường trống, gắn bệnh nhân vào giường và chuyển trạng thái sang Đang sử dụng.<br/>3. Khi chuyển giường: Hệ thống thực hiện nguyên tử việc giải phóng giường cũ sang Trống và gán bệnh nhân sang giường đích.<br/>4. Khi làm thủ tục xuất viện: Hệ thống gỡ bệnh nhân khỏi giường, ghi nhận thời điểm xuất viện vào lịch sử JSONB và mở giường sẵn sàng đón bệnh nhân mới. |
| **Luồng sự kiện thay thế** | • 2a. Giường đích đang có người nằm hoặc đang bảo trì: Hệ thống từ chối thao tác và yêu cầu chọn giường trống hợp lệ. |

### Đặc tả các Use Case Phân hệ Cổng Bác sĩ (UC17 -- UC21)

#### UC17: Quản lý Hàng đợi phòng khám theo Buổi và Gọi số thứ tự tiếp theo

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC17 – Quản lý Hàng đợi phòng khám theo Buổi và Gọi số thứ tự tiếp theo** |
| **Tác nhân** | Bác sĩ |
| **Mục đích** | Giúp bác sĩ nắm bắt danh sách bệnh nhân chờ khám trong buổi Sáng/Chiều theo đúng trật tự ưu tiên – STT và gọi bệnh nhân kế tiếp vào phòng. |
| **Tiền điều kiện** | Bác sĩ đã đăng nhập và có ca trực trong ngày. |
| **Hậu điều kiện** | Bệnh nhân kế tiếp đã check-in được chuyển sang trạng thái IN_PROGRESS và nhận được thông báo mời vào phòng khám. |
| **Luồng sự kiện chính** | 1. Bác sĩ mở màn hình Hàng đợi khám bệnh, chọn ngày và buổi trực để xem thống kê tổng lượt, đang chờ, đang khám và đã hoàn thành.<br/>2. Danh sách hiển thị rõ STT, họ tên, nhãn Ưu tiên, cảnh báo nhiệt độ sốt cao và tóm tắt tiền sử dị ứng ngay trên từng dòng.<br/>3. Bác sĩ nhấn nút Gọi số tiếp theo (hoặc chọn trực tiếp một bệnh nhân đã check-in).<br/>4. Hệ thống cập nhật bệnh nhân sang trạng thái Đang khám, cập nhật chỉ số STT đang phục vụ của phòng và phát thông báo gọi số tới Cổng Bệnh nhân. |
| **Luồng sự kiện thay thế** | • 3a. Bệnh nhân được gọi không có mặt tại cửa phòng: Bác sĩ đánh dấu Vắng mặt (NO_SHOW) để chuyển sang gọi STT kế tiếp. |

#### UC18: Khám lâm sàng chuẩn ICD-10, Chỉ định Cận lâm sàng và Y lệnh điều trị

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC18 – Khám lâm sàng chuẩn ICD-10, Chỉ định Cận lâm sàng và Y lệnh điều trị** |
| **Tác nhân** | Bác sĩ |
| **Mục đích** | Cho phép bác sĩ xem toàn diện tiền sử/sinh hiệu, ghi nhận triệu chứng, tra cứu mã bệnh ICD-10, gửi chỉ định xét nghiệm/chẩn đoán hình ảnh và y lệnh chăm sóc. |
| **Tiền điều kiện** | Lượt khám đang ở trạng thái Đang khám (IN_PROGRESS). |
| **Hậu điều kiện** | Bản nháp bệnh án điện tử được lưu; các phiếu chỉ định CLS và y lệnh điều trị được chuyển tức thì sang Cổng Điều dưỡng. |
| **Luồng sự kiện chính** | 1. Bác sĩ mở màn hình Khám bệnh & Kê đơn; hệ thống tự động nạp hồ sơ bệnh nhân, băng cảnh báo dị ứng, bệnh nền, sinh hiệu Triage và lịch sử các lần khám trước.<br/>2. Bác sĩ nhập triệu chứng cơ năng, kết quả khám thực thể và tìm chọn mã chẩn đoán bệnh theo danh mục chuẩn ICD-10 tiếng Việt.<br/>3. Nếu cần cận lâm sàng, bác sĩ chọn các dịch vụ xét nghiệm/X-quang/siêu âm và nhấn Gửi chỉ định CLS sang phòng xét nghiệm.<br/>4. Nếu cần xử trí tại chỗ (hạ sốt, theo dõi sinh hiệu), bác sĩ lập Y lệnh điều trị để điều dưỡng thực hiện và lưu nháp bệnh án. |
| **Luồng sự kiện thay thế** | • 3a. Kết quả CLS trả về có chỉ số bất thường: Hệ thống hiển thị nổi bật trên màn hình khám để bác sĩ bổ sung chẩn đoán xác định. |

#### UC19: Kê đơn thuốc với cơ chế Đối chiếu Cảnh báo và Chặn Dị ứng tự động

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC19 – Kê đơn thuốc với cơ chế Đối chiếu Cảnh báo và Chặn Dị ứng tự động** |
| **Tác nhân** | Bác sĩ |
| **Mục đích** | Ngăn ngừa sai sót y khoa thông qua việc tự động đối chiếu hoạt chất/nhóm dị nguyên của từng thuốc với tiền sử dị ứng và bệnh nền của bệnh nhân ngay khi kê đơn. |
| **Tiền điều kiện** | Bác sĩ đang lập đơn thuốc trong màn hình Khám bệnh & Kê đơn. |
| **Hậu điều kiện** | Đơn thuốc an toàn được thiết lập đầy đủ liều lượng, tần suất, số ngày dùng và hướng dẫn sử dụng. |
| **Luồng sự kiện chính** | 1. Bác sĩ tìm kiếm và thêm thuốc từ danh mục dược bệnh viện vào đơn thuốc điện tử.<br/>2. Ngay khi thêm thuốc, hệ thống tự động gọi bộ kiểm tra đối chiếu danh sách dị nguyên/chống chỉ định của thuốc với tiền sử dị ứng và bệnh lý nền của bệnh nhân.<br/>3. Nếu không có xung đột, bác sĩ nhập số lượng, liều dùng, số ngày uống và lời dặn cho từng thuốc.<br/>4. Hệ thống tính toán tạm tính chi phí đơn thuốc và lưu kèm hồ sơ bệnh án. |
| **Luồng sự kiện thay thế** | • 2a. Phát hiện trùng khớp dị ứng nghiêm trọng (ví dụ kê Amoxicillin cho bệnh nhân dị ứng nặng Penicillin): Hệ thống bật hộp thoại cảnh báo đỏ và chặn kê thuốc để bác sĩ gỡ bỏ, đổi sang nhóm thuốc thay thế an toàn.<br/>• 2b. Phát hiện xung đột mức trung bình với bệnh lý nền (ví dụ kê Ibuprofen trên bệnh nhân viêm loét dạ dày): Hệ thống hiển thị băng cảnh báo vàng nhắc bác sĩ cân nhắc liều hoặc thuốc bảo vệ dạ dày. |

#### UC20: Ký số Công bố Bệnh án (tự động tách 2 Hóa đơn trừ BHYT), Hẹn tái khám và Chỉ định nhập viện

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC20 – Ký số Công bố Bệnh án (tự động tách 2 Hóa đơn trừ BHYT), Hẹn tái khám và Chỉ định nhập viện** |
| **Tác nhân** | Bác sĩ |
| **Mục đích** | Hoàn tất quy trình khám bằng chữ ký số khóa bệnh án EMR, đồng bộ sinh hóa đơn viện phí & đơn thuốc đã khấu trừ BHYT, đồng thời hỗ trợ đặt lịch tái khám hoặc yêu cầu nhập viện. |
| **Tiền điều kiện** | Bác sĩ đã nhập chẩn đoán xác định và đơn thuốc không còn cảnh báo dị ứng nghiêm trọng bị chặn. |
| **Hậu điều kiện** | EMR chuyển PUBLISHED kèm chữ ký số và khóa chỉnh sửa; 2 hóa đơn (HOSPITAL_FEE & PRESCRIPTION) được sinh tự động; lượt khám hoàn tất và gửi thông báo cho bệnh nhân. |
| **Luồng sự kiện chính** | 1. Bác sĩ rà soát toàn bộ chẩn đoán, kết quả CLS, hướng điều trị, đơn thuốc và tùy chọn chỉ định Nhập viện nội trú hoặc chọn ngày Hẹn tái khám.<br/>2. Bác sĩ nhấn nút Công bố & Gửi kết quả • Ký số.<br/>3. Trong một giao dịch nguyên tử, hệ thống gắn chứng thư ký số bác sĩ, khóa chỉnh sửa bệnh án, chốt đơn thuốc ở trạng thái chờ thanh toán.<br/>4. Hệ thống tự động tổng hợp phí khám + phí dịch vụ CLS thành Hóa đơn Viện phí và tổng tiền thuốc thành Hóa đơn Đơn thuốc, áp dụng tỷ lệ khấu trừ BHYT (nếu có).<br/>5. Hệ thống chuyển trạng thái lịch khám sang Hoàn thành (hoặc chuyển bàn giao y lệnh) và gửi thông báo kết quả khám cùng hóa đơn tới bệnh nhân. |
| **Luồng sự kiện thay thế** | • 1a. Bác sĩ đặt lịch tái khám cho bệnh nhân: Hệ thống cấp sẵn STT ở ngày/buổi hẹn tái khám với loại lịch FOLLOW_UP.<br/>• 1b. Bác sĩ bật chỉ định nhập viện nội trú: Hệ thống sinh phiếu yêu cầu nhập viện chuyển sang màn hình Quản lý Giường bệnh của Điều dưỡng. |

#### UC21: Quản lý Lịch làm việc cá nhân theo Buổi (Sáng/Chiều)

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC21 – Quản lý Lịch làm việc cá nhân theo Buổi (Sáng/Chiều)** |
| **Tác nhân** | Bác sĩ |
| **Mục đích** | Cho phép bác sĩ xem lịch trực trong tuần/tháng, đăng ký ca trực mới hoặc điều chỉnh hạn mức số lượt khám tối đa mỗi buổi. |
| **Tiền điều kiện** | Bác sĩ đã đăng nhập và mở trang Lịch làm việc. |
| **Hậu điều kiện** | Thông tin ca trực, thời lượng khám trung bình và giới hạn số bệnh nhân mỗi buổi được cập nhật trên lịch trống công khai. |
| **Luồng sự kiện chính** | 1. Bác sĩ xem danh sách các buổi trực Sáng/Chiều đã được phân công kèm số lượng bệnh nhân đã đặt hiện tại.<br/>2. Bác sĩ tạo buổi trực mới hoặc chỉnh sửa giới hạn lượt khám tối đa, thời gian trung bình mỗi ca và trạng thái Mở nhận bệnh.<br/>3. Hệ thống kiểm tra ràng buộc (không cho giảm chỉ tiêu xuống thấp hơn số lịch đã đặt) và lưu cấu hình ca trực. |
| **Luồng sự kiện thay thế** | • 3a. Bác sĩ muốn tạm đóng ca trực đã có bệnh nhân đặt hẹn: Hệ thống cảnh báo số lịch hẹn hiện hữu để phối hợp điều dưỡng chuyển lịch trước. |

### Đặc tả các Use Case Phân hệ Cổng Giám đốc Bệnh viện (UC22 -- UC25)

#### UC22: Giám sát Bảng điều khiển KPI thời gian thực, Biểu đồ 7 ngày và Công suất giường

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC22 – Giám sát Bảng điều khiển KPI thời gian thực, Biểu đồ 7 ngày và Công suất giường** |
| **Tác nhân** | Giám đốc Bệnh viện (Quản trị) |
| **Mục đích** | Cung cấp bức tranh điều hành toàn viện theo thời gian thực về lưu lượng khám, tiến độ lịch hẹn, nhân sự trực, tỷ lệ lấp đầy giường nội trú và cơ cấu doanh thu. |
| **Tiền điều kiện** | Giám đốc Bệnh viện đã đăng nhập vào Cổng Quản trị (/admin). |
| **Hậu điều kiện** | Toàn bộ thẻ chỉ số KPI, biểu đồ so sánh 7 ngày, danh sách bác sĩ trực và biểu đồ công suất giường hiển thị chính xác theo ngày chọn. |
| **Luồng sự kiện chính** | 1. Giám đốc mở trang Tổng quan bệnh viện và chọn ngày cần giám sát (mặc định là ngày hiện tại).<br/>2. Hệ thống tổng hợp trực tiếp từ cơ sở dữ liệu 4 chỉ số KPI: Lượt khám hôm nay (% tăng giảm so với hôm qua), Tiến độ lịch hẹn, Số bác sĩ đang trực và Tỷ lệ sử dụng giường nội trú.<br/>3. Hệ thống hiển thị biểu đồ xu hướng lượt khám 7 ngày gần nhất so sánh với 7 ngày tuần trước, biểu đồ công suất giường theo từng khoa và tổng hợp doanh thu Viện phí/Thuốc. |
| **Luồng sự kiện thay thế** | • 1a. Ngày được chọn chưa phát sinh lượt khám: Các thẻ KPI hiển thị giá trị 0 rõ ràng mà không gây lỗi biểu đồ. |

#### UC23: Quản trị Cơ sở vật chất (Khoa, Phòng, Giường) và Đội ngũ Nhân sự, Lịch trực

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC23 – Quản trị Cơ sở vật chất (Khoa, Phòng, Giường) và Đội ngũ Nhân sự, Lịch trực** |
| **Tác nhân** | Giám đốc Bệnh viện |
| **Mục đích** | Quản lý đồng bộ cơ cấu tổ chức chuyên khoa, phòng chức năng, danh mục 200 giường bệnh cùng hồ sơ bác sĩ, điều dưỡng và phân công lịch trực toàn viện. |
| **Tiền điều kiện** | Giám đốc đã đăng nhập và mở mục Khoa & Phòng hoặc Bác sĩ & Điều dưỡng. |
| **Hậu điều kiện** | Thông tin chuyên khoa, phòng khám, giường bệnh, tài khoản nhân sự y tế và lịch phân ca được cập nhật nhất quán. |
| **Luồng sự kiện chính** | 1. Tại trang Khoa & Phòng: Giám đốc thêm mới hoặc cập nhật thông tin Chuyên khoa (mã khoa, vị trí, đơn giá khám chuẩn), Phòng khám/Buồng bệnh và danh sách Giường bệnh.<br/>2. Tại trang Bác sĩ & Điều dưỡng: Giám đốc tạo hồ sơ bác sĩ/điều dưỡng mới gắn với chuyên khoa, phòng khám hoặc điều chỉnh trạng thái công tác.<br/>3. Tại thẻ Lịch trực: Giám đốc lập lịch trực hàng loạt theo khoảng ngày và buổi Sáng/Chiều cho các bác sĩ trong viện.<br/>4. Hệ thống kiểm tra ràng buộc toàn vẹn khóa ngoại và ghi nhận nhật ký thao tác quản trị (AuditLog). |
| **Luồng sự kiện thay thế** | • 1a. Yêu cầu xóa chuyên khoa hoặc giường đang có dữ liệu khám/bệnh nhân nội trú: Hệ thống chặn xóa vật lý và chuyển sang chế độ ngưng kích hoạt an toàn. |

#### UC24: Quản trị Danh mục Thuốc (kèm Dị nguyên chống chỉ định) và Dịch vụ kỹ thuật

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC24 – Quản trị Danh mục Thuốc (kèm Dị nguyên chống chỉ định) và Dịch vụ kỹ thuật** |
| **Tác nhân** | Giám đốc Bệnh viện |
| **Mục đích** | Duy trì bảng giá, số lượng tồn kho, dữ liệu hoạt chất/dị nguyên chống chỉ định của kho thuốc và danh mục dịch vụ khám, xét nghiệm, chẩn đoán hình ảnh. |
| **Tiền điều kiện** | Giám đốc truy cập trang Danh mục Thuốc & Dịch vụ (/admin/catalog). |
| **Hậu điều kiện** | Danh mục thuốc và dịch vụ kỹ thuật được cập nhật, phục vụ tức thì cho nghiệp vụ kê đơn cảnh báo dị ứng và tính viện phí. |
| **Luồng sự kiện chính** | 1. Giám đốc chuyển đổi giữa hai phân mục Kho Thuốc và Dịch vụ & Xét nghiệm, sử dụng ô tìm kiếm hoặc bộ lọc nhóm dịch vụ.<br/>2. Khi thêm/sửa thuốc: Giám đốc nhập mã thuốc, tên thương mại, hoạt chất gốc, đơn vị, đơn giá, tồn kho và danh sách dị nguyên/bệnh lý chống chỉ định.<br/>3. Khi thêm/sửa dịch vụ kỹ thuật: Giám đốc nhập mã dịch vụ, tên dịch vụ, phân nhóm (Khám, Xét nghiệm, Chẩn đoán hình ảnh, Thủ thuật), khoa phụ trách và đơn giá.<br/>4. Hệ thống lưu dữ liệu chuẩn hóa và ghi nhật ký thay đổi danh mục. |
| **Luồng sự kiện thay thế** | • 2a. Mã thuốc hoặc mã dịch vụ bị trùng: Hệ thống cảnh báo mã đã tồn tại và yêu cầu nhập mã định danh khác. |

#### UC25: Tra cứu Hồ sơ toàn viện và Xuất Báo cáo thống kê CSV

| Mục đặc tả | Nội dung chi tiết |
| :--- | :--- |
| **Mã & Tên Use Case** | **UC25 – Tra cứu Hồ sơ toàn viện và Xuất Báo cáo thống kê CSV** |
| **Tác nhân** | Giám đốc Bệnh viện |
| **Mục đích** | Cho phép ban giám đốc tra cứu chéo toàn bộ lịch hẹn, danh sách bệnh nhân, hồ sơ bệnh án điện tử và trích xuất dữ liệu thống kê ra tệp CSV phục vụ báo cáo quản trị. |
| **Tiền điều kiện** | Giám đốc truy cập các trang Lịch hẹn, Bệnh nhân, Hồ sơ bệnh án hoặc Báo cáo & Doanh thu. |
| **Hậu điều kiện** | Kết quả tra cứu phân trang hiển thị chính xác; tệp báo cáo CSV mã hóa UTF-8 (có BOM) được tải về máy tính. |
| **Luồng sự kiện chính** | 1. Giám đốc lọc và tìm kiếm lịch hẹn toàn viện, xem hồ sơ chi tiết từng bệnh nhân (lịch sử khám, bệnh án, hóa đơn) hoặc tra cứu bệnh án theo khoa/bác sĩ/khoảng ngày.<br/>2. Tại trang Báo cáo & Doanh thu, Giám đốc chọn khoảng thời gian thống kê để xem biểu đồ cơ cấu nguồn thu.<br/>3. Giám đốc chọn loại báo cáo cần trích xuất (Lượt khám & Lịch hẹn, Doanh thu & Hóa đơn, Công suất Giường bệnh hoặc Hồ sơ Bệnh nhân) và nhấn Xuất CSV.<br/>4. Hệ thống truy vấn dữ liệu thực, kết xuất luồng tệp CSV chuẩn tiếng Việt UTF-8 mở trực tiếp trên Microsoft Excel và tải xuống trình duyệt. |
| **Luồng sự kiện thay thế** | • 3a. Khoảng ngày chọn không có bản ghi phát sinh: Hệ thống vẫn xuất tệp CSV hợp lệ chứa dòng tiêu đề cột chuẩn. |

## 2.4. Đặc tả các yêu cầu phi chức năng

- **Toàn vẹn dữ liệu và Xử lý tương tranh:** Đảm bảo không cấp trùng Số thứ tự khi đặt lịch đồng thời cao điểm; mọi nghiệp vụ tài chính – dược phẩm – giường bệnh đều thực thi trong giao dịch nguyên tử ACID.
- **Bảo mật và Kiểm soát truy cập:** Mật khẩu băm `bcrypt`, phiên làm việc ký số `JWT` kết hợp phân quyền `RBAC` chặt chẽ cho 4 vai trò; hồ sơ bệnh án sau công bố được gắn chứng thư ký số bác sĩ và khóa chỉnh sửa.
- **Tính khả dụng và Trải nghiệm đa thiết bị:** Giao diện chuẩn y tế tương phản cao, thích ứng mượt mà trên cả Desktop tại bệnh viện và điện thoại di động của người bệnh; thời gian phản hồi API trung bình dưới 300 ms.
- **Khả năng đóng gói và Mở rộng:** Triển khai đồng nhất cụm 5 dịch vụ bằng một lệnh Docker Compose (`postgres`, `minio`, `orthanc`, `backend`, `frontend`).

---

# CHƯƠNG 3. PHÂN TÍCH HỆ THỐNG

## 3.1. Phân tích lớp nghiệp vụ theo mô hình Boundary – Control – Entity

| Phân hệ | Lớp biên (`<<boundary>>`) | Lớp điều khiển (`<<control>>`) | Lớp thực thể (`<<entity>>`) |
| :--- | :--- | :--- | :--- |
| **Xác thực & Công khai** | `LoginPage`, `RegisterPage`, `DoctorsDirectoryPage`, `HelpCenterPage`, `NotificationBell` | `AuthService`, `PublicController`, `NotificationController` | `User`, `Patient`, `Department`, `Doctor`, `Notification` |
| **Cổng Bệnh nhân** | `PatientHomePage`, `BookingWizardPage`, `MyAppointmentsPage`, `HealthProfilePage`, `ExamResultsPage`, `BillingPage` | `AppointmentService`, `PatientResultService`, `PaymentService` | `Patient`, `DoctorSchedule`, `Appointment`, `MedicalRecord`, `Prescription`, `Invoice` |
| **Cổng Điều dưỡng & Thu ngân** | `NurseReceptionPage`, `NurseClsPage`, `NurseOrdersPage`, `NurseCashierPage`, `NurseBedsPage` | `ClinicalWorkflowService`, `PaymentService`, `BedService` | `Nurse`, `NursingProcedure`, `MedicalRecord`, `Invoice`, `Payment`, `Medicine`, `Bed` |
| **Cổng Bác sĩ** | `DoctorQueuePage`, `DoctorExamPage`, `DoctorSchedulePage` | `RecordService`, `AllergyChecker`, `ClinicalWorkflowService`, `InvoiceFormatter` | `Doctor`, `DoctorSchedule`, `Appointment`, `MedicalRecord`, `Medicine`, `Prescription`, `Invoice` |
| **Cổng Giám đốc Bệnh viện** | `AdminDashboardPage`, `AdminFacilitiesPage`, `AdminStaffPage`, `AdminCatalogPage`, `AdminAppointmentsPage`, `AdminPatientsPage`, `AdminRecordsPage`, `AdminReportsPage` | `AdminService` | `Department`, `Room`, `Bed`, `Doctor`, `Nurse`, `Medicine`, `Service`, `AuditLog` |

## 3.2. Phân tích động thái với Biểu đồ Hoạt động và Biểu đồ Tuần tự

### 3.2.1. Biểu đồ tuần tự: Đặt lịch khám 3 luồng và Khóa cấp STT

```mermaid
sequenceDiagram
    actor BN as Bệnh nhân
    participant UI as BookingWizardPage
    participant SVC as AppointmentService
    participant DB as PostgreSQL 16

    BN->>UI: Chọn luồng, Bác sĩ, Ngày/Buổi & thẻ BHYT
    UI->>SVC: POST /api/patient/appointments
    SVC->>DB: BEGIN + SELECT schedule FOR UPDATE
    alt Ca trực còn chỗ & chưa đặt trùng buổi
        SVC->>DB: UPDATE last_queue_number + 1 & INSERT Appointment
        SVC->>DB: INSERT Notification & COMMIT
        SVC-->>UI: Phiếu khám (STT, Mã QR, BHYT 80%)
    else Hết chỗ hoặc trùng buổi
        SVC->>DB: ROLLBACK
        SVC-->>UI: Thông báo từ chối hợp lệ (409)
    end
```

### 3.2.2. Biểu đồ tuần tự: Chỉ định Cận lâm sàng và Đồng bộ kết quả xét nghiệm

```mermaid
sequenceDiagram
    actor BS as Bác sĩ
    participant UI as Giao diện Web
    participant CLS as ClinicalWorkflowService
    participant DB as PostgreSQL 16
    actor DD as Điều dưỡng CLS

    BS->>UI: Chọn dịch vụ Xét nghiệm / X-quang & gửi chỉ định
    UI->>CLS: POST /api/doctor/appointments/:id/dispatch-cls
    CLS->>DB: Lưu JSONB labOrders (ORDERED)
    CLS-->>UI: Hiển thị phiếu chờ tại Phòng CLS (/nurse/cls)
    DD->>UI: Nhập chỉ số xét nghiệm & kết luận X-quang
    UI->>CLS: PATCH /api/nurse/cls/orders/:recId/:key/result
    CLS->>DB: Cập nhật COMPLETED, gắn cờ HIGH/NORMAL & tạo Notification
    CLS-->>BS: Đồng bộ kết quả trực tiếp lên màn hình Khám bệnh
```

### 3.2.3. Biểu đồ tuần tự: Khám bệnh, Chặn dị ứng thuốc và Ký số Công bố

```mermaid
sequenceDiagram
    actor BS as Bác sĩ
    participant UI as DoctorExamPage
    participant REC as RecordService / AllergyChecker
    participant DB as PostgreSQL 16

    BS->>UI: Chọn thuốc thêm vào đơn
    UI->>REC: POST /api/doctor/prescriptions/check-allergies
    REC->>DB: Đối chiếu Patient.allergies & Medicine.contraindications
    REC-->>UI: Cảnh báo Đỏ (chặn Penicillin) / Cảnh báo Vàng (bệnh nền)
    BS->>UI: Đổi thuốc an toàn & nhấn Công bố • Ký số
    UI->>REC: POST /api/doctor/records/:id/publish
    REC->>DB: Transaction: Ký số khóa EMR + Tạo Đơn thuốc + Tách 2 Hóa đơn trừ BHYT
    REC-->>UI: Hoàn tất ca khám & gửi thông báo cho Bệnh nhân
```

### 3.2.4. Biểu đồ tuần tự: Thanh toán VietQR, Thu ngân nguyên tử và Phát thuốc

```mermaid
sequenceDiagram
    actor BN as Bệnh nhân
    actor DD as Điều dưỡng Thu ngân
    participant PAY as PaymentService
    participant DB as PostgreSQL 16

    BN->>PAY: POST /api/patient/payments (VietQR)
    PAY->>DB: Tạo Payment PENDING & chuyển Invoice PENDING_VERIFICATION
    DD->>PAY: POST /api/nurse/payments/:id/confirm
    PAY->>DB: Transaction: Payment CONFIRMED + Invoice PAID + Đơn thuốc PAID
    DD->>PAY: POST /api/nurse/prescriptions/:id/dispense
    PAY->>DB: Transaction: Kiểm tra & trừ tồn kho Medicine + Đơn thuốc DISPENSED
```

## 3.3. Mô hình Thực thể – Liên kết (ERD)

Hệ thống cơ sở dữ liệu gồm **17 thực thể quan hệ** chia thành 4 phân hệ: *(1) Tài khoản, Hồ sơ & Thông báo (`users`, `patients`, `doctors`, `nurses`, `notifications`, `audit_logs`)*; *(2) Cơ sở vật chất (`departments`, `rooms`, `beds`)*; *(3) Lịch trực & Khám chữa bệnh (`lich_truc_bac_si`, `appointments`, `nursing_procedures`, `medical_records`)*; và *(4) Dược, Dịch vụ & Thanh toán (`medicines`, `services`, `prescriptions`, `invoices`, `payments`)*.

---

# CHƯƠNG 4. THIẾT KẾ HỆ THỐNG

## 4.1. Thiết kế Kiến trúc tổng thể và Lựa chọn công nghệ

- **Kiến trúc 3 tầng Client – Server:** Tách biệt hoàn toàn giao diện React SPA (`frontend`), máy chủ RESTful API Node.js/Express (`backend`) và hệ quản trị cơ sở dữ liệu `PostgreSQL 16`.
- **Lựa chọn PostgreSQL 16 kết hợp JSONB:** Bảo đảm tính toàn vẹn giao dịch ACID tuyệt đối cho bài toán khóa cấp STT, tách hóa đơn BHYT, đối soát thu ngân và trừ tồn kho dược, đồng thời tận dụng 14 cột `JSONB` (có chỉ mục `GIN`) để lưu trữ linh hoạt sinh hiệu, kết quả cận lâm sàng, thông số DICOM, chữ ký số và lịch sử giường bệnh.
- **Kiến trúc tích hợp Chẩn đoán hình ảnh (Orthanc PACS) & Lưu trữ tệp (MinIO/S3) đã triển khai:**
  - **PostgreSQL 16 (+ JSONB):** Hai bảng `ca_chup_pacs` và `tep_luu_tru` lưu trữ hồ sơ ca chụp, `study_instance_uid`, `orthanc_study_id`, `object_key`, `checksum_sha256`, thông số máy chụp `dicom_metadata` và kết luận của bác sĩ chẩn đoán hình ảnh.
  - **Orthanc PACS (container `antam_orthanc`, GPLv3 miễn phí):** Tiếp nhận chuỗi phim X-quang, CT 64 lát, MRI 1.5T chuẩn DICOM (`AET: ANTAM_PACS`, cổng `:4242`) và cung cấp chuẩn `DICOMweb` (`:8042`) phục vụ Trình xem phim DICOM tương tác đa lát cắt ngay trên giao diện web.
  - **MinIO / AWS S3 (container `antam_minio`, cổng `:9000/:9001`):** Lưu trữ vật lý tệp DICOM gốc, PDF hóa đơn điện tử và ảnh thẻ BHYT trong bucket riêng tư `antam-medical`, cấp quyền tải qua cơ chế **AWS SigV4 Presigned URL** (TTL 15 phút) phía sau tầng kiểm soát quyền **JWT + RBAC** (`/api/imaging/*`).

## 4.2. Thiết kế chi tiết Gói và Lớp

```mermaid
classDiagram
    class AppointmentService {
        -PrismaClient prisma
        +getAvailableSlots(query) ScheduleAvailabilityDto[]
        +verifyBhyt(cardNumber) BhytVerificationDto
        +createAppointment(dto) AppointmentDto
        +reschedule(id, dto) AppointmentDto
        +cancelKeepSTT(id, reason) AppointmentDto
    }
    class ClinicalWorkflowService {
        -PrismaClient prisma
        +dispatchClsOrders(apptId, orders) MedicalRecordDto
        +submitClsResult(recId, key, res) ClsOrderTicketDto
        +executeNursingOrder(recId, dto) NursingOrderTicketDto
        +submitReview(apptId, dto) AppointmentReviewDto
    }
    class RecordService {
        -PrismaClient prisma
        -AllergyChecker allergy
        +checkAllergies(patientId, medIds) AllergyWarningDto[]
        +saveDraft(apptId, dto) MedicalRecordDto
        +publishSignAndInvoice(id) SaveRecordResponse
        +bookFollowUp(dto) AppointmentDto
    }
    class PaymentAndBedService {
        -PrismaClient prisma
        +createPayment(invId, method) PaymentDto
        +confirmPaymentAtomic(payId) InvoiceDto
        +dispensePrescription(rxId) PrescriptionDto
        +assignTransferDischargeBed(dto) BedDto
    }
```

## 4.3. Thiết kế Cơ sở dữ liệu vật lý và Cơ chế chống trùng STT

- **20 bảng dữ liệu chuẩn hóa:** `users`, `departments`, `rooms`, `beds`, `patients`, `doctors`, `nurses`, `lich_truc_bac_si`, `appointments`, `medical_records`, `medicines`, `services`, `prescriptions`, `invoices`, `payments`, `notifications`, `audit_logs`, `appointment_reviews`, `ca_chup_pacs`, `tep_luu_tru`.
- **Cơ chế chống trùng Số thứ tự hai lớp:** Kết hợp khóa dòng tuần tự `SELECT ... FOR UPDATE` trên bảng `lich_truc_bac_si` trong giao dịch cấp số và ràng buộc `Partial Unique Index` trên `(doctor_id, appointment_date, session, queue_number) WHERE status <> 'CANCELLED'`.

## 4.4. Thiết kế Giao diện và Cấu trúc 26 màn hình theo vai trò

Hệ thống gồm **26 màn hình chức năng** sử dụng bảng màu xanh y tế An Tâm (`#1D5BB8` / `#10356E`) độ tương phản cao, hỗ trợ đáp ứng trên cả máy tính và điện thoại:
- **Xác thực & Công khai (4 trang):** Đăng nhập (`/login`), Đăng ký (`/register`), Đội ngũ Bác sĩ (`/doctors`), Trung tâm Trợ giúp (`/help`).
- **Cổng Bệnh nhân (6 trang):** Trang chủ (`/patient`), Đặt lịch khám (`/patient/book`), Lịch hẹn của tôi (`/patient/appointments`), Hồ sơ sức khỏe (`/patient/profile`), Kết quả khám & Đơn thuốc (`/patient/records`), Thanh toán (`/patient/billing`).
- **Cổng Điều dưỡng & Thu ngân (5 trang):** Tiếp nhận & Sinh hiệu (`/nurse`), Phòng CLS & Xét nghiệm (`/nurse/cls`), Y lệnh cần thực hiện (`/nurse/orders`), Thu ngân & Phát thuốc (`/nurse/cashier`), Quản lý Giường bệnh (`/nurse/beds`).
- **Cổng Bác sĩ (3 trang):** Hàng đợi khám (`/doctor`), Khám bệnh & Kê đơn (`/doctor/exam/:id`), Lịch làm việc (`/doctor/schedules`).
- **Cổng Giám đốc Bệnh viện (8 trang):** Tổng quan bệnh viện (`/admin`), Lịch hẹn (`/admin/appointments`), Bệnh nhân (`/admin/patients`), Bác sĩ & Điều dưỡng (`/admin/staff`), Khoa & Phòng (`/admin/facilities`), Hồ sơ bệnh án (`/admin/records`), Danh mục Thuốc & DV (`/admin/catalog`), Báo cáo & Doanh thu (`/admin/reports`).

---

# CHƯƠNG 5. XÂY DỰNG CHƯƠNG TRÌNH VÀ MINH HỌA GIAO DIỆN

## 5.1. Công nghệ và Quy mô thực hiện

| Phân hệ mã nguồn | Đường dẫn | Số tệp | Số dòng mã | Thành phần bao gồm |
| :--- | :--- | :---: | :---: | :--- |
| **Máy chủ nghiệp vụ** | `backend/src/` | 36 | 11.596 | Routes, Middleware JWT/RBAC, Schemas Zod, 12 Services (gồm `pacs-storage.service.ts`) |
| **Lược đồ & Dữ liệu mẫu** | `backend/prisma/` | 4 | 2.790 | `schema.prisma` (20 bảng), SQL Migrations (gồm PACS/MinIO), `seed.ts` |
| **Kiểm thử API máy chủ** | `backend/tests/` | 18 | 6.002 | Các bộ kiểm thử tự động nghiệp vụ, phân quyền và Orthanc PACS/MinIO S3 |
| **Giao diện 4 cổng & Biểu mẫu CLS** | `frontend/src/` | 64 | 19.350 | 26 trang giao diện, `DicomPacsViewerModal`, `ClinicalReportFormModal`, Biểu đồ, API Client |
| **Kiểm thử giao diện E2E** | `e2e/` | 12 | 1.304 | Kịch bản kiểm thử trình duyệt tự động Playwright |
| **Tổng cộng toàn dự án** | — | **134** | **41.390** | Đóng gói triển khai 5 container đồng bộ qua `docker-compose.yml` |

## 5.2. Minh họa đầy đủ giao diện và chức năng theo từng vai trò

### 5.2.1. Giao diện Xác thực và Tra cứu công khai

Nhóm giao diện đầu tiên phục vụ mọi đối tượng truy cập trước và trong khi xác thực vào hệ thống, đảm bảo trải nghiệm rõ ràng, thân thiện ngay từ điểm chạm đầu tiên.

![Màn hình Đăng nhập hệ thống](images/ui/clean-01-login.png)
*Màn hình Đăng nhập hệ thống*

![Màn hình Đăng ký tài khoản Bệnh nhân](images/ui/clean-02-register.png)
*Màn hình Đăng ký tài khoản Bệnh nhân*

![Trang Danh mục Đội ngũ Bác sĩ](images/ui/clean-03-public-doctors.png)
*Trang Danh mục Đội ngũ Bác sĩ*

![Trang Trung tâm Trợ giúp](images/setup/app-help.png)
*Trang Trung tâm Trợ giúp*


### 5.2.2. Giao diện Phân hệ Cổng Bệnh nhân

Cổng Bệnh nhân gồm 6 màn hình chuyên biệt, đồng hành cùng người bệnh xuyên suốt hành trình từ lúc đặt lịch, theo dõi số thứ tự tại phòng khám, quản lý tiền sử dị ứng đến nhận kết quả bệnh án ký số và thanh toán viện phí.

![Trang chủ Cổng Bệnh nhân](images/ui/clean-04-patient-home.png)
*Trang chủ Cổng Bệnh nhân*

![Màn hình Đặt lịch khám ngoại trú](images/ui/clean-05-patient-book.png)
*Màn hình Đặt lịch khám ngoại trú*

![Màn hình Lịch hẹn của tôi](images/ui/clean-06-patient-appointments.png)
*Màn hình Lịch hẹn của tôi*

![Màn hình Hồ sơ sức khỏe điện tử](images/ui/clean-07-patient-profile.png)
*Màn hình Hồ sơ sức khỏe điện tử*

![Màn hình Kết quả khám và Đơn thuốc](images/ui/clean-08-patient-records.png)
*Màn hình Kết quả khám và Đơn thuốc*

![Màn hình Thanh toán viện phí và đơn thuốc](images/ui/clean-09-patient-billing.png)
*Màn hình Thanh toán viện phí và đơn thuốc*


### 5.2.3. Giao diện Phân hệ Cổng Điều dưỡng và Thu ngân

Cổng Điều dưỡng tích hợp 5 màn hình vận hành tuyến đầu tại bệnh viện: từ quầy tiếp đón đo sinh hiệu, phòng thực hiện cận lâm sàng, phòng lưu theo dõi y lệnh đến quầy thu ngân – phát thuốc và điều phối giường bệnh nội trú.

![Màn hình Tiếp nhận Bệnh nhân và Đo sinh hiệu](images/ui/clean-10-nurse-reception.png)
*Màn hình Tiếp nhận Bệnh nhân và Đo sinh hiệu*

![Màn hình Phòng Xét nghiệm và Chẩn đoán hình ảnh](images/ui/clean-23-nurse-pacs-cls.png)
*Màn hình Phòng Xét nghiệm và Chẩn đoán hình ảnh*

![Trình xem hình ảnh y tế (DICOM) chuyên dụng](images/ui/clean-24-dicom-pacs-viewer.png)
*Trình xem hình ảnh y tế (DICOM) chuyên dụng*

![Biểu mẫu Phiếu kết quả Chẩn đoán hình ảnh](images/ui/clean-27-cls-form-imaging.png)
*Biểu mẫu Phiếu kết quả Chẩn đoán hình ảnh*

![Biểu mẫu Phiếu kết quả Xét nghiệm](images/ui/clean-28-cls-form-lab-iso.png)
*Biểu mẫu Phiếu kết quả Xét nghiệm*) các chỉ số ngoài khoảng tham chiếu và Barcode định danh mẫu*

![Màn hình Thực hiện Y lệnh điều trị](images/ui/clean-12-nurse-orders.png)
*Màn hình Thực hiện Y lệnh điều trị*

![Màn hình Thu ngân Viện phí và Cấp phát thuốc](images/ui/clean-13-nurse-cashier.png)
*Màn hình Thu ngân Viện phí và Cấp phát thuốc*

![Màn hình Quản lý Giường bệnh nội trú](images/ui/clean-14-nurse-beds.png)
*Màn hình Quản lý Giường bệnh nội trú*


### 5.2.4. Giao diện Phân hệ Cổng Bác sĩ

Cổng Bác sĩ được thiết kế tối ưu cho thao tác lâm sàng cường độ cao, giúp bác sĩ bao quát hàng đợi STT kèm cảnh báo sinh hiệu/dị ứng, thăm khám chuẩn ICD-10, kiểm soát an toàn kê đơn và chủ động lịch trực.

![Màn hình Hàng đợi Khám bệnh theo buổi](images/ui/clean-15-doctor-queue.png)
*Màn hình Hàng đợi Khám bệnh theo buổi*

![Màn hình Khám bệnh và Kê đơn thuốc](images/ui/clean-16-doctor-exam.png)
*Màn hình Khám bệnh và Kê đơn thuốc*

![Kho phim Chẩn đoán hình ảnh trong màn hình Khám bệnh](images/ui/clean-25-doctor-pacs-exam.png)
*Kho phim Chẩn đoán hình ảnh trong màn hình Khám bệnh*

![Màn hình Quản lý Lịch làm việc của Bác sĩ](images/ui/clean-17-doctor-schedules.png)
*Màn hình Quản lý Lịch làm việc của Bác sĩ*


### 5.2.5. Giao diện Phân hệ Cổng Giám đốc Bệnh viện

Cổng Giám đốc cung cấp hệ thống quản trị toàn diện từ bảng điều khiển chỉ số thời gian thực, quản lý hạ tầng khoa/phòng/giường, đội ngũ y bác sĩ, danh mục dược/dịch vụ đến kết xuất báo cáo phân tích.

![Màn hình Tổng quan Bệnh viện An Tâm](images/ui/clean-18-admin-dashboard.png)
*Màn hình Tổng quan Bệnh viện An Tâm*

![Màn hình Quản lý Khoa, Phòng và Giường bệnh](images/ui/clean-19-admin-facilities.png)
*Màn hình Quản lý Khoa, Phòng và Giường bệnh*

![Màn hình Giám sát hạ tầng PACS và lưu trữ tệp](images/ui/clean-26-admin-pacs-minio.png)
*Màn hình Giám sát hạ tầng PACS và lưu trữ tệp*

![Màn hình Quản lý Bác sĩ, Điều dưỡng và Lịch trực](images/ui/clean-20-admin-staff.png)
*Màn hình Quản lý Bác sĩ, Điều dưỡng và Lịch trực*

![Màn hình Quản lý Danh mục Thuốc và Dịch vụ](images/ui/clean-21-admin-catalog.png)
*Màn hình Quản lý Danh mục Thuốc và Dịch vụ*

![Màn hình Báo cáo và Thống kê Doanh thu](images/ui/clean-22-admin-reports.png)
*Màn hình Báo cáo và Thống kê Doanh thu*

---

# CHƯƠNG 6. KIỂM THỬ PHẦN MỀM

## 6.1. Phương pháp kiểm thử đa tầng

1. **Kiểm tra tĩnh kiểu dữ liệu & lược đồ:** TypeScript, Zod và Prisma bảo đảm tính nhất quán giữa giao diện, API và cơ sở dữ liệu.
2. **Kiểm thử đơn vị & tích hợp API:** Vitest và Supertest kiểm chứng độc lập các thuật toán khóa cấp STT, cảnh báo dị ứng, giao dịch thu ngân nguyên tử, trừ tồn kho và phân quyền RBAC.
3. **Kiểm thử đầu – cuối trên trình duyệt:** Playwright tự động hóa toàn bộ hành trình liên thông giữa 4 cổng vai trò trên giao diện thực tế.

## 6.2. Kịch bản và Kết quả kiểm thử chức năng toàn diện

| Mã TC | Phân hệ | Kịch bản kiểm thử | Thao tác & Dữ liệu đầu vào | Kết quả kỳ vọng | Kết quả |
| :---: | :--- | :--- | :--- | :--- | :---: |
| `TC-01` | Xác thực | Đăng nhập 4 vai trò & OTP | Đăng nhập bằng tài khoản Bệnh nhân, Bác sĩ, Điều dưỡng, Giám đốc và xác thực OTP SĐT. | Cấp JWT hợp lệ, điều hướng đúng cổng vai trò; báo lỗi rõ khi sai mật khẩu/OTP. | **Đạt** |
| `TC-02` | Xác thực | Đăng ký tài khoản Bệnh nhân | Nhập thông tin cá nhân, thẻ BHYT trên trang Đăng ký; thử lại với email đã tồn tại. | Tạo tài khoản & mã BN thành công; chặn trùng email với mã lỗi 409. | **Đạt** |
| `TC-03` | Bệnh nhân | Đặt lịch 3 luồng & Xác thực BHYT | Đặt lịch lần lượt theo Khoa, Bác sĩ, Ngày ở Buổi Sáng có áp dụng thẻ BHYT hợp lệ. | Cấp STT tăng dần, sinh mã QR check-in, ghi nhận mức hưởng BHYT 80% và gửi thông báo. | **Đạt** |
| `TC-04` | Bệnh nhân | Đổi lịch & Hủy lịch giữ nguyên STT | Có STT #01, #02, #03; người #02 hủy lịch, người mới đặt tiếp vào cùng buổi. | Lịch #02 chuyển Đã hủy; #03 giữ nguyên STT #03; người đặt mới nhận STT #04. | **Đạt** |
| `TC-05` | Bệnh nhân | Cập nhật Hồ sơ dị ứng & Bệnh nền | Thêm dị ứng Penicillin (Nặng) và bệnh nền Viêm loét dạ dày trên trang Hồ sơ sức khỏe. | Lưu chính xác vào cột JSONB và đồng bộ tức thì sang màn hình khám của Bác sĩ. | **Đạt** |
| `TC-06` | Bệnh nhân | Thanh toán VietQR & Hóa đơn điện tử | Chọn hóa đơn chưa trả, khởi tạo thanh toán VietQR, đối soát và mở Hóa đơn điện tử. | Hiển thị đúng số tiền sau trừ BHYT, mã VietQR hợp lệ và xuất chứng từ hóa đơn điện tử. | **Đạt** |
| `TC-07` | Bệnh nhân | Xem Bệnh án ký số & Đánh giá dịch vụ | Mở Kết quả khám đã công bố, tải lịch nhắc thuốc và gửi đánh giá 5 sao sau khám. | Hiển thị chứng thư ký số, kết quả CLS, đơn thuốc và cập nhật điểm đánh giá bác sĩ. | **Đạt** |
| `TC-08` | Điều dưỡng | Check-in QR, Walk-in & Đo sinh hiệu | Quét mã hẹn Check-in; tạo ca Walk-in ưu tiên; nhập HA, mạch, nhiệt độ 38.6°C, chiều cao, cân nặng. | Cấp STT chuẩn, tự tính BMI, bật nhãn cảnh báo sốt 38.6°C và chuyển vào hàng đợi bác sĩ. | **Đạt** |
| `TC-09` | Điều dưỡng | Thực hiện CLS & Trả kết quả xét nghiệm | Mở Phòng CLS, tiếp nhận phiếu CBC và X-quang ngực, nhập chỉ số WBC 11.8 G/L và hoàn tất. | Phiếu CLS chuyển Đã trả kết quả, gắn cờ chỉ số Cao và thông báo ngay cho bác sĩ. | **Đạt** |
| `TC-10` | Điều dưỡng | Thực hiện Y lệnh điều trị tại chỗ | Mở màn hình Y lệnh, xác nhận cho uống thuốc hạ sốt và nhập thân nhiệt đo lại sau 30 phút. | Lưu lịch sử sinh hiệu sau xử trí và đánh dấu hoàn tất y lệnh điều trị. | **Đạt** |
| `TC-11` | Điều dưỡng | Thu ngân nguyên tử & Phát thuốc trừ kho | Xác nhận thu tiền hóa đơn đơn thuốc; chuyển sang Quầy dược nhấn Xác nhận Phát thuốc. | Mở khóa đơn thuốc nguyên tử, trừ chính xác tồn kho thuốc; chặn phát nếu chưa thanh toán. | **Đạt** |
| `TC-12` | Điều dưỡng | Điều phối Giường bệnh nội trú | Xếp bệnh nhân vào giường trống, chuyển sang giường khác rồi làm thủ tục xuất viện. | Cập nhật đúng trạng thái giường, công suất khoa và nhật ký JSONB; chặn xếp giường đang có người. | **Đạt** |
| `TC-13` | Bác sĩ | Hàng đợi theo Buổi & Gọi số tiếp theo | Xem hàng đợi Buổi Sáng và nhấn nút Gọi số tiếp theo. | Chuyển bệnh nhân kế tiếp đã check-in sang Đang khám và gửi thông báo mời vào phòng. | **Đạt** |
| `TC-14` | Bác sĩ | Cảnh báo & Chặn kê đơn thuốc dị ứng | Trên bệnh nhân dị ứng Penicillin và loét dạ dày, thử kê Amoxicillin 500mg và Ibuprofen 400mg. | Bật cảnh báo đỏ chặn kê Amoxicillin; cảnh báo vàng với Ibuprofen; cho phép kê Azithromycin. | **Đạt** |
| `TC-15` | Bác sĩ | Ký số Công bố EMR & Tách 2 hóa đơn | Nhập chẩn đoán ICD-10 J20.9, đơn thuốc an toàn và nhấn Công bố & Ký số. | Khóa chỉnh sửa EMR kèm chữ ký số, sinh tách biệt Hóa đơn Viện phí & Hóa đơn Thuốc đã trừ BHYT. | **Đạt** |
| `TC-16` | Giám đốc BV | Dashboard KPI, Quản trị DM & Xuất CSV | Kiểm tra số liệu Tổng quan bệnh viện, thêm/sửa danh mục thuốc và xuất 4 loại báo cáo CSV. | Hiển thị chính xác KPI, biểu đồ 7 ngày, công suất giường 78% và tải tệp CSV tiếng Việt UTF-8. | **Đạt** |
| `TC-17` | Hệ thống | Chống trùng STT khi đặt lịch đồng thời | Gửi đồng thời nhiều yêu cầu đặt lịch vào cùng một bác sĩ và cùng một buổi khám. | Cơ chế khóa dòng tuần tự cấp các STT liên tiếp duy nhất, không xảy ra trùng số. | **Đạt** |
| `TC-18` | Bảo mật | Kiểm soát phân quyền RBAC 4 vai trò | Truy cập trái quyền giữa các cổng (ví dụ tài khoản Bệnh nhân gọi API Bác sĩ hoặc Quản trị). | Middleware RBAC chặn truy cập với mã HTTP 401/403 và giao diện tự điều hướng về cổng hợp lệ. | **Đạt** |
| `TC-19` | CĐHA / PACS | Tự động mô phỏng KTV Hình ảnh trả phim sau 5s | Bác sĩ gửi phiếu chỉ định CT 64 lát / X-Quang / MRI qua `POST /api/doctor/appointments/:id/dispatch-cls`, chờ đồng hồ đếm ngược 5 giây và mở Trình xem DICOM. | Hệ thống tự mô phỏng KTV CĐHA hoàn tất sau 5 giây, ghi nguyên tử `ca_chup_pacs` + `tep_luu_tru` kèm ảnh chụp thực tế và tự làm mới kết quả cho Bác sĩ. | **Đạt** |
| `TC-20` | Lưu trữ S3 | Cấp MinIO/S3 Presigned URL & Chặn xem chéo | Yêu cầu xem chi tiết phim của bệnh nhân khác bằng tài khoản Bệnh nhân; kiểm tra chữ ký URL tải tệp. | Chặn truy cập phim của bệnh nhân khác với mã HTTP 403; sinh liên kết AWS4-HMAC-SHA256 hợp lệ với TTL 900 giây cho chủ sở hữu và bác sĩ. | **Đạt** |

---

# CHƯƠNG 7. HƯỚNG DẪN CÀI ĐẶT VÀ SỬ DỤNG HỆ THỐNG

## 7.1. Yêu cầu môi trường và Quy trình cài đặt

- **Yêu cầu môi trường:** Máy tính 64-bit RAM từ 8 GB, cài đặt **Docker Desktop** (hỗ trợ Windows WSL 2, macOS, Linux) và trình duyệt web hiện đại.
- **Các bước khởi chạy:**
  1. Sao chép tệp cấu hình môi trường: `cp .env.example .env`.
  2. Khởi chạy đồng bộ toàn hệ thống 5 container (`postgres`, `minio`, `orthanc`, `backend`, `frontend`): `docker compose up -d --build`.
  3. Kiểm tra trạng thái container bằng `docker compose ps`, xác nhận API tại `http://localhost:4000/api/health`, Orthanc PACS tại `http://localhost:8042`, MinIO Console tại `http://localhost:9001` và truy cập ứng dụng tại `http://localhost:5173`.

![Trạng thái 3 container dịch vụ vận hành trên Docker Compose](images/setup/step-docker-ps.png)

![Phản hồi kiểm tra sức khỏe máy chủ API](images/setup/api-health.png)

## 7.2. Hướng dẫn sử dụng theo từng vai trò

| Cổng vai trò | Tài khoản Email | Mật khẩu | Quy trình thao tác tiêu biểu |
| :--- | :--- | :---: | :--- |
| **Bệnh nhân** | `minhanh.patient@antam.vn` | `123456` | Khai báo dị ứng/BHYT tại *Hồ sơ sức khỏe* → đặt lịch nhận STT & QR tại *Đặt lịch khám* → xem bệnh án ký số tại *Kết quả khám* → thanh toán VietQR tại *Thanh toán*. |
| **Điều dưỡng** | `huong.nurse@antam.vn` | `123456` | Check-in/Walk-in & đo Triage tại *Tiếp nhận & Sinh hiệu* → trả kết quả tại *Phòng CLS* → xử trí tại *Y lệnh* → đối soát thu tiền & xuất thuốc tại *Thu ngân* → xếp giường tại *Quản lý Giường bệnh*. |
| **Bác sĩ** | `long.doctor@antam.vn` | `123456` | Gọi bệnh nhân tại *Hàng đợi khám* → khám ICD-10, chỉ định CLS, kê đơn kiểm tra dị ứng & nhấn *Công bố • Ký số* tại *Khám bệnh & Kê đơn*. |
| **Giám đốc BV** | `director@antam.vn` | `123456` | Giám sát KPI tại *Tổng quan bệnh viện* → quản trị tại *Khoa & Phòng*, *Bác sĩ & Điều dưỡng*, *Danh mục Thuốc & DV* → xuất CSV tại *Báo cáo & Doanh thu*. |

---

# KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

## 1. Kết quả đạt được
- Xây dựng hoàn chỉnh nền tảng web 4 cổng vai trò khép kín với **25 ca sử dụng** và **26 màn hình chức năng**, đáp ứng xuyên suốt quy trình khám ngoại trú, cận lâm sàng, y lệnh, thu ngân – dược và điều phối giường bệnh nội trú.
- Bảo đảm an toàn người bệnh và toàn vẹn dữ liệu thông qua bộ lọc cảnh báo – chặn kê đơn thuốc dị ứng, chữ ký số khóa bệnh án điện tử, giao dịch thu ngân nguyên tử và khóa dòng chống trùng STT trên **PostgreSQL 16 + JSONB (20 bảng, 14 cột JSONB)**.
- Tích hợp hoàn chỉnh cụm **Chẩn đoán hình ảnh Orthanc PACS** và **Kho lưu trữ đối tượng MinIO/S3** xuyên suốt từ hạ tầng Docker Compose (5 container), lược đồ CSDL, tầng API bảo mật AWS SigV4 Presigned URL đến Trình xem phim DICOM đa lát cắt trên giao diện web.
- Giao diện trực quan, thích ứng tốt trên cả máy tính và điện thoại, đóng gói chuẩn hóa qua Docker Compose.

## 2. Định hướng phát triển mở rộng
1. **Truyền tải hàng đợi tức thời qua WebSocket** cho màn hình tivi phòng chờ và ứng dụng di động.
2. **Kết nối phần cứng máy chụp DICOM trực tiếp trên mạng nội bộ bệnh viện** (`C-STORE :4242`) và nâng cấp trình tái tạo đa mặt phẳng 3D (MPR/Volume Rendering) bằng **OHIF / Cornerstone3D**.
3. **Kết nối tự động cổng thanh toán ngân hàng (Webhook VietQR)** và cổng giám định thông tuyến Bảo hiểm Y tế.
4. **Tích hợp trợ lý gợi ý lâm sàng thông minh** hỗ trợ tóm tắt bệnh sử dài hạn cho bệnh nhân mạn tính.

---

# TÀI LIỆU THAM KHẢO

1. Ian Sommerville, *Software Engineering* (10th Edition), Pearson Education, 2016.
2. Object Management Group (OMG), *OMG Unified Modeling Language (OMG UML) Specification, Version 2.5.1*, https://www.omg.org/spec/UML/.
3. PostgreSQL Global Development Group, *PostgreSQL 16 Documentation — JSON Types (JSONB) and Explicit Locking*, https://www.postgresql.org/docs/16/.
4. Prisma Data, Inc., *Prisma ORM Documentation — Schema, Migrations and Interactive Transactions*, https://www.prisma.io/docs/.
5. Orthanc Team, *Orthanc Book — Lightweight, RESTful DICOM Server for Healthcare*, https://orthanc.uclouvain.be/book/.
6. Meta Open Source, *React 18 and TypeScript Documentation*, https://react.dev/.
7. Microsoft, *Playwright End-to-End Testing Documentation*, https://playwright.dev/.

---

# PHỤ LỤC

- **Kho mã nguồn GitHub:** https://github.com/nguyenasd132/QuanLyBenhVien
- **Kho hình ảnh minh họa & kiểm thử (Google Drive):** https://drive.google.com/drive/folders/1zzu4qtM5enMDQ2sPoZcQ7yGiZKkkPC-n?usp=sharing
- **Đặc tả giao tiếp API:** `backend/API_CONTRACT.md`
- **Lược đồ CSDL & Dữ liệu mẫu:** `backend/prisma/schema.prisma`, `backend/prisma/seed.ts`
- **Cấu hình triển khai:** `docker-compose.yml`, `.env.example`
- **Bộ kiểm thử tự động:** `backend/tests/` (Vitest + Supertest) và `e2e/tests/` (Playwright)
