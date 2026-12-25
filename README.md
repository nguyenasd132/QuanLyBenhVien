# An Tâm — Hệ thống Quản lý Bệnh viện & Cổng Sức Khỏe

**An Tâm Hospital & Health Portal** là ứng dụng web quản lý khám chữa bệnh đa khoa, kèm cổng sức khỏe trực tuyến cho người bệnh. Hệ thống phục vụ trọn quy trình ngoại trú: đặt lịch → tiếp nhận → khám & kê đơn → thanh toán → phát thuốc, cùng quản lý giường bệnh nội trú và báo cáo điều hành.

![Trang chủ bệnh nhân](docs/images/patient/trang-chu.png)

## Mục lục

1. [Tính năng](#1-tính-năng)
2. [Công nghệ & cấu trúc](#2-công-nghệ--cấu-trúc)
3. [Cài đặt & chạy thử](#3-cài-đặt--chạy-thử)
4. [Tài khoản demo](#4-tài-khoản-demo)
5. [Chạy ở chế độ phát triển](#5-chạy-ở-chế-độ-phát-triển)
6. [Kiểm thử](#6-kiểm-thử)
7. [Tài liệu & nhóm thực hiện](#7-tài-liệu--nhóm-thực-hiện)

## 1. Tính năng

Hệ thống có 6 cổng theo vai trò:

| Vai trò | Chức năng chính |
| :--- | :--- |
| **Bệnh nhân** (`PATIENT`) | Đăng ký/đăng nhập (kể cả OTP), đặt lịch theo chuyên khoa / bác sĩ / ngày và nhận số thứ tự kèm mã QR check-in; đổi hoặc hủy lịch; hồ sơ sức khỏe (dị ứng, bệnh nền, BHYT); xem kết quả khám, đơn thuốc; thanh toán QR; nhận thông báo; đánh giá lượt khám |
| **Bác sĩ** (`DOCTOR`) | Hàng đợi khám theo buổi (bệnh nhân đi làm cận lâm sàng không chặn gọi số), ghi bệnh án (Tiptap, tìm mã ICD-10 bằng chữ), chỉ định cận lâm sàng (bệnh nhân phải thanh toán trước khi thực hiện), xem kết quả xét nghiệm/chẩn đoán hình ảnh (PACS Dual-View), kê đơn có **cảnh báo dị ứng tự động**, công bố kết quả và in đơn thuốc; tái khám/chuyển khoa, nội trú, **y lệnh tại giường** (bảng `y_lenh`: ký, sinh lịch thực hiện, điều dưỡng phụ trách buồng nhận theo ca), giấy chuyển tuyến, giấy ra viện; xem lịch làm việc do Giám đốc phân công (định mức bệnh nhân mỗi buổi) và gửi đơn xin nghỉ |
| **Điều dưỡng** (`NURSE`) | Tiếp nhận & check-in (quét QR), đo sinh hiệu/phân luồng, phát thuốc tại quầy dược (trừ kho), quản lý giường bệnh (nhập/chuyển/xuất viện, bảo trì) |
| **Thu ngân** (`CASHIER`) | Thu viện phí, thu trước dịch vụ cận lâm sàng, xác nhận/từ chối thanh toán QR, tạm ứng nội trú, quyết toán khi ra viện và hoàn tạm ứng dư |
| **Quản trị hệ thống** (`ADMIN`) | Tạo và khóa tài khoản nhân viên, phân quyền, quản lý khoa, phòng, giường (hạ tầng: thêm, sửa, xóa) và danh mục thuốc, dịch vụ, giá. Không xem bệnh án, không thao tác nhập/chuyển/xuất giường |
| **Giám đốc bệnh viện** (`DIRECTOR`) | Bảng điều khiển KPI, so sánh 7 ngày, công suất giường, doanh thu, báo cáo CSV (đã ẩn thông tin người bệnh), nhật ký hệ thống, xem và điều chỉnh lịch bác sĩ khi cần. Chỉ xem số liệu tổng hợp, không xem chi tiết bệnh án |

Điểm nổi bật: chống trùng số thứ tự bằng ràng buộc cơ sở dữ liệu, tính BHYT theo từng dòng thuốc/dịch vụ (cờ BHYT, giá trần BHYT, kiểm tra hạn thẻ), tiền giường theo ngày (Thông tư 39/2018), lưu trữ ảnh DICOM (PACS) và tệp y tế, phân quyền theo vai trò (RBAC).

**Giao diện Cổng Bệnh nhân**

| Tìm bác sĩ | Hồ sơ sức khỏe điện tử |
| :---: | :---: |
| ![Tìm bác sĩ](docs/images/patient/tim-bac-si.png) | ![Hồ sơ sức khỏe](docs/images/patient/ho-so-suc-khoe.png) |
| **Phiếu khám & STT (QR check-in)** | |
| ![Phiếu khám](docs/images/patient/phieu-kham.png) | |

## 2. Công nghệ & cấu trúc

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Recharts
- **Backend:** Node.js 22, Express, TypeScript, Zod, JWT, bcryptjs
- **Cơ sở dữ liệu:** PostgreSQL 16 + Prisma ORM (cột `JSONB`, chỉ mục `GIN`, Partial Unique Index)
- **Lưu trữ & PACS:** MinIO (S3), Orthanc (DICOM)
- **Hạ tầng & kiểm thử:** Docker Compose, Vitest + Supertest, Playwright

```
.
├── backend/      API Express (src/routes, src/services, prisma/ schema + migration + seed, tests/)
├── frontend/     Ứng dụng React (6 cổng theo vai trò)
├── e2e/          Kiểm thử giao diện Playwright
├── docs/         Hình ảnh minh họa
└── docker-compose.yml
```

## 3. Cài đặt & chạy thử

**Yêu cầu:** [Git](https://git-scm.com/downloads), [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows: bật Virtualization trong BIOS và cài WSL 2 bằng `wsl --install`). PostgreSQL đã có sẵn trong Docker nên không cần cài riêng.

![Docker Desktop](docs/images/setup/docker-download.png)

**1. Tải mã nguồn**
```bash
git clone https://github.com/nguyenasd132/QuanLyBenhVien.git
cd QuanLyBenhVien
```

**2. Tạo file môi trường**
```powershell
Copy-Item .env.example .env      # Windows
# cp .env.example .env           # macOS / Linux
```
> Nếu máy đã có PostgreSQL chiếm cổng `5432`: đặt `POSTGRES_PORT=5433` và đổi cổng trong `DATABASE_URL` thành `5433`.

Mở `.env` và đặt các biến bắt buộc (Docker Compose sẽ dừng với thông báo lỗi nếu thiếu):

```ini
POSTGRES_PASSWORD=<mật khẩu mạnh, chỉ chữ và số>   # tài khoản chủ CSDL, chỉ dùng khi chạy migration
APP_DB_PASSWORD=<mật khẩu mạnh khác, chỉ chữ và số> # tài khoản antam_app mà backend dùng khi chạy
SEED_DEMO=true                                       # nạp dữ liệu demo; để false hoặc bỏ dòng này khi chạy thật
```

> Backend chạy bằng tài khoản `antam_app`: chỉ đọc/ghi dữ liệu, không tạo/xóa bảng, không sửa/xóa nhật ký hệ thống. Tài khoản này được tạo tự động khi khởi tạo volume mới (`db/init/10-create-app-role.sh`). Nếu volume `postgres_data` đã có từ trước, tạo tài khoản một lần bằng: `docker compose up -d postgres && docker compose exec postgres sh /docker-entrypoint-initdb.d/10-create-app-role.sh`.
>
> Cổng PostgreSQL chỉ mở cho chính máy chạy Docker (`127.0.0.1`), không mở ra mạng ngoài.

**3. Khởi chạy** (mở Docker Desktop trước)
```bash
docker compose up --build -d
```
Lệnh này dựng toàn bộ hệ thống: PostgreSQL, MinIO, Orthanc, backend (tự migrate, và nạp dữ liệu mẫu nếu `SEED_DEMO=true`) và frontend. Kiểm tra bằng `docker ps`:

![Các container Docker Compose](docs/images/setup/step-docker-ps.png)

**4. Truy cập**

| Địa chỉ | Mô tả |
| :--- | :--- |
| http://localhost:5173/login | Giao diện web |
| http://localhost:5173/help | Trung tâm trợ giúp |
| http://localhost:4000/api | Backend API |
| http://localhost:9001 | MinIO Console |

![Đăng nhập](docs/images/setup/app-login.png)

Tắt hệ thống: `docker compose down`. Xóa dữ liệu để nạp lại từ đầu: `docker compose down -v && docker compose up --build -d`.

## 4. Tài khoản demo

Chỉ có khi đặt `SEED_DEMO=true`. Mật khẩu chung: `123456`. Trang đăng nhập có sẵn các thẻ **Đăng nhập nhanh** cho từng tài khoản.

> Đây là tài khoản demo, **không dùng khi chạy thật**. Khi chạy thật (`NODE_ENV=production`) dữ liệu mẫu không được nạp trừ khi bật `SEED_DEMO=true`. Tài khoản nhân sự do admin tạo bắt buộc phải đặt mật khẩu; bệnh nhân vãng lai do điều dưỡng tạo đăng nhập bằng OTP qua SĐT. Mỗi số điện thoại chỉ gắn với một tài khoản.

| Vai trò | Họ tên | Email |
| :--- | :--- | :--- |
| `PATIENT` | Dương Vũ Khánh Duy | `khanhduy.patient@antam.vn` |
| `DOCTOR` | BS. Phạm Trần Quốc Thịnh | `quocthinh.doctor@antam.vn` |
| `NURSE` | ĐD. Nguyễn Văn Tuấn | `vantuan.nurse@antam.vn` |
| `CASHIER` | TN. Trần Thị Lan | `thungan.lan@antam.vn` |
| `DIRECTOR` (Giám đốc) | Dương Trung Nguyên | `trungnguyen.admin@antam.vn` |
| `ADMIN` (Quản trị hệ thống) | Châu Kiến Lâm | `kienlam.admin@antam.vn` |

Dữ liệu mẫu (lịch hẹn, bệnh án, hóa đơn, giường bệnh, lịch sử 2 tuần) được dựng theo **ngày chạy seed**, nên luôn có hàng đợi và số liệu của "hôm nay".

## 5. Chạy ở chế độ phát triển

Giữ PostgreSQL trong Docker, chạy backend/frontend trực tiếp trên máy để có hot reload (cần [Node.js](https://nodejs.org/en/download) 22 LTS):

```bash
cp .env.example .env && cp .env backend/.env     # Prisma CLI đọc backend/.env
docker compose stop backend frontend
docker compose up -d postgres

# Terminal 1 — Backend
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
npx prisma db seed        # lần đầu
npm run dev

# Terminal 2 — Frontend
cd frontend
npm install
npm run dev
```
Vite tự proxy `/api` về `http://localhost:4000`. Xem dữ liệu trực quan bằng `npx prisma studio` (http://localhost:5555).

![Chế độ phát triển](docs/images/setup/step-hybrid-dev.png)

## 6. Kiểm thử

```bash
cd backend  && npm test            # Vitest + Supertest (cần PostgreSQL đang chạy)
cd frontend && npm run typecheck   # kiểm tra kiểu TypeScript
cd e2e      && npm test            # Playwright (cần hệ thống đang chạy)
```

## 7. Tài liệu & nhóm thực hiện

- [backend/API_CONTRACT.md](backend/API_CONTRACT.md) — hợp đồng API: endpoint, DTO, định dạng phản hồi
- [backend/prisma/schema.prisma](backend/prisma/schema.prisma) — lược đồ cơ sở dữ liệu
- [backend/tests/README.md](backend/tests/README.md) — hướng dẫn kiểm thử backend

**Nhóm thực hiện:** Dương Trung Nguyên (nhóm trưởng), Dương Vũ Khánh Duy, Phạm Trần Quốc Thịnh, Nguyễn Văn Tuấn, Châu Kiến Lâm.
