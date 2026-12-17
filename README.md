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

Hệ thống có 4 cổng theo vai trò:

| Vai trò | Chức năng chính |
| :--- | :--- |
| **Bệnh nhân** (`PATIENT`) | Đăng ký/đăng nhập (kể cả OTP), đặt lịch theo chuyên khoa / bác sĩ / ngày và nhận số thứ tự kèm mã QR check-in; đổi hoặc hủy lịch; hồ sơ sức khỏe (dị ứng, bệnh nền, BHYT); xem kết quả khám, đơn thuốc; thanh toán QR; nhận thông báo; đánh giá lượt khám |
| **Bác sĩ** (`DOCTOR`) | Hàng đợi khám theo buổi, ghi bệnh án, chỉ định cận lâm sàng, xem kết quả xét nghiệm/chẩn đoán hình ảnh, kê đơn có **cảnh báo dị ứng tự động**, công bố kết quả cho bệnh nhân |
| **Điều dưỡng** (`NURSE`) | Tiếp nhận & check-in (quét QR), đo sinh hiệu/phân luồng, thu ngân (QR, tiền mặt) và đối soát thanh toán, phát thuốc (trừ kho), quản lý giường bệnh (nhập/chuyển/xuất viện, bảo trì) |
| **Quản trị** (`ADMIN`) | Dashboard KPI, so sánh 7 ngày, công suất giường, quản lý danh mục & nhân sự, tra cứu toàn viện, xuất báo cáo CSV |

Điểm nổi bật: chống trùng số thứ tự bằng ràng buộc cơ sở dữ liệu, tính BHYT trên hóa đơn, lưu trữ ảnh DICOM (PACS) và tệp y tế, phân quyền theo vai trò (RBAC).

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
├── frontend/     Ứng dụng React (4 cổng theo vai trò)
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

**3. Khởi chạy** (mở Docker Desktop trước)
```bash
docker compose up --build -d
```
Lệnh này dựng toàn bộ hệ thống: PostgreSQL, MinIO, Orthanc, backend (tự migrate + nạp dữ liệu mẫu) và frontend. Kiểm tra bằng `docker ps`:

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

Mật khẩu chung: `123456`. Trang đăng nhập có sẵn các thẻ **Đăng nhập nhanh** cho từng tài khoản.

| Vai trò | Họ tên | Email |
| :--- | :--- | :--- |
| `PATIENT` | Dương Vũ Khánh Duy | `khanhduy.patient@antam.vn` |
| `DOCTOR` | BS. Phạm Trần Quốc Thịnh | `quocthinh.doctor@antam.vn` |
| `NURSE` | ĐD. Nguyễn Văn Tuấn | `vantuan.nurse@antam.vn` |
| `ADMIN` | Dương Trung Nguyên | `trungnguyen.admin@antam.vn` |
| `ADMIN` | Châu Kiến Lâm | `kienlam.admin@antam.vn` |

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
