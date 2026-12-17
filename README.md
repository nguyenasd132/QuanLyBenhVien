# Hệ thống Quản lý Bệnh viện & Cổng Sức Khỏe An Tâm

Hệ thống quản lý khám chữa bệnh đa khoa và cổng sức khỏe trực tuyến với 4 vai trò: **Bệnh nhân (`PATIENT`)**, **Bác sĩ (`DOCTOR`)**, **Điều dưỡng (`NURSE`)**, **Quản trị (`ADMIN`)**.

## Mục lục

1. [Tổng quan](#1-tổng-quan)
2. [Công cụ cần cài](#2-công-cụ-cần-cài)
3. [Chạy dự án](#3-chạy-dự-án)
4. [Quy trình Git](#4-quy-trình-git)

## 1. Tổng quan

**Công nghệ**
- **Frontend (`frontend/`):** React 18, TypeScript, Vite, Tailwind CSS, React Router, Recharts.
- **Backend (`backend/`):** Node.js 22, Express, TypeScript, Zod, JWT, bcryptjs.
- **Database:** PostgreSQL 16 + Prisma ORM (17 bảng, cột `JSONB`, chỉ mục `GIN`, Partial Unique Index chống trùng STT).
- **Hạ tầng & test:** Docker Compose, Vitest, Supertest.

**Hiện trạng nhánh `main`**
- Đã có: toàn bộ giao diện 4 vai trò, schema + migration + seed, Docker Compose, middleware JWT/RBAC/Zod, cấu trúc router, `GET /api/health`, và Auth (`/api/auth/login|register|me|profile`, 11 test).
- Cần làm tiếp: các service nghiệp vụ trong `backend/src/services/` và 6 router (`public`, `notification`, `patient`, `doctor`, `nurse`, `admin`) đang trả `501 NOT_IMPLEMENTED` kèm `TODO`; bổ sung test trong `backend/tests/`.

**Giao diện Cổng Bệnh nhân**

| Trang chủ | Tìm bác sĩ |
| :---: | :---: |
| ![Trang chủ bệnh nhân](docs/images/patient/trang-chu.png) | ![Tìm bác sĩ](docs/images/patient/tim-bac-si.png) |
| **Phiếu khám & STT (QR check-in)** | **Hồ sơ sức khỏe điện tử** |
| ![Phiếu khám](docs/images/patient/phieu-kham.png) | ![Hồ sơ sức khỏe](docs/images/patient/ho-so-suc-khoe.png) |

**Tài liệu liên quan**

| Tài liệu | Nội dung |
| :--- | :--- |
| [backend/API_CONTRACT.md](backend/API_CONTRACT.md) | Hợp đồng API: DTO, endpoint, response, tài khoản demo |
| [backend/prisma/schema.prisma](backend/prisma/schema.prisma) | Lược đồ CSDL |
| [backend/prisma/seed.ts](backend/prisma/seed.ts) | Dữ liệu mẫu tiếng Việt |
| [backend/src/services/README.md](backend/src/services/README.md) | Phân công file service |
| [backend/tests/README.md](backend/tests/README.md) | Hướng dẫn kiểm thử |
| [docs/BAO_CAO_CNPM_AN_TAM.md](docs/BAO_CAO_CNPM_AN_TAM.md) | Báo cáo đồ án CNPM |

## 2. Công cụ cần cài

### 2.1. Git
- Tải: https://git-scm.com/downloads — kiểm tra: `git --version`

![Git](docs/images/setup/git-download.png)

### 2.2. Docker Desktop
- Tải: https://www.docker.com/products/docker-desktop/
- Windows: bật Virtualization trong BIOS, chạy `wsl --install` (Admin), dùng WSL 2 engine.
- Kiểm tra: `docker --version`, `docker compose version`

![Docker Desktop](docs/images/setup/docker-download.png)

### 2.3. Node.js 22 LTS (≥ 20)
- Tải: https://nodejs.org/en/download — kiểm tra: `node -v`, `npm -v`

![Node.js](docs/images/setup/nodejs-download.png)

### 2.4. PostgreSQL 16 (tùy chọn)
- Tải: https://www.postgresql.org/download/
- **Không bắt buộc** vì đã có trong Docker Compose. Nếu máy đã cài sẵn, hãy đặt `POSTGRES_PORT=5433` để tránh xung đột cổng `5432`.

![PostgreSQL](docs/images/setup/postgres-download.png)

### 2.5. VS Code
- Tải: https://code.visualstudio.com/download
- Extension gợi ý: Prisma, ESLint, Tailwind CSS IntelliSense, Prettier, Docker.

![VS Code](docs/images/setup/vscode-download.png)


## 3. Chạy dự án

### Bước 1: Clone
```bash
git clone https://github.com/nguyenasd132/QuanLyBenhVien.git
cd QuanLyBenhVien
```

### Bước 2: Tạo `.env`
```powershell
Copy-Item .env.example .env          # Windows
# cp .env.example .env               # macOS / Linux
Copy-Item .env backend\.env          # Prisma CLI chỉ đọc backend/.env
```
> Nếu máy đã có PostgreSQL chiếm cổng `5432`: đặt `POSTGRES_PORT=5433` và đổi cổng trong `DATABASE_URL` thành `5433`.
> `.env` và `backend/.env` đã nằm trong `.gitignore`.

### Bước 3: Chạy bằng Docker Compose
Mở Docker Desktop rồi chạy:
```bash
docker compose up --build -d
```
Khởi động 3 container: `antam-postgres` (DB), `antam-backend` (migrate + seed + API cổng `4000`), `antam-frontend` (Vite cổng `5173`).

Kiểm tra container: `docker ps`

![3 container Docker Compose](docs/images/setup/step-docker-ps.png)

- Tắt: `docker compose down`
- Xóa DB để seed lại: `docker compose down -v && docker compose up --build -d`

### Bước 4: Kiểm tra
- Web: http://localhost:5173/login

  ![Đăng nhập](docs/images/setup/app-login.png)

- Trợ giúp: http://localhost:5173/help

  ![Trợ giúp](docs/images/setup/app-help.png)

**Tài khoản demo** (mật khẩu chung `123456`):

| Vai trò | Họ tên | Email |
| :--- | :--- | :--- |
| `PATIENT` | Lê Minh Anh | `minhanh.patient@antam.vn` |
| `DOCTOR` | BS. Hoàng Minh Long | `long.doctor@antam.vn` |
| `DOCTOR` | BS. Trần Thảo Nguyên | `nguyen.doctor@antam.vn` |
| `DOCTOR` | BS. Nguyễn Quốc Huy | `huy.doctor@antam.vn` |
| `NURSE` | ĐD. Phạm Thị Mai | `mai.nurse@antam.vn` |
| `ADMIN` | Minh Anh (Giám đốc) | `admin@antam.vn` |

### Bước 5: Chế độ Hybrid khi code (hot reload)
Giữ PostgreSQL trong Docker, chạy backend/frontend trên máy:
```bash
docker compose stop backend frontend
docker compose up -d postgres

# Terminal 1
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
npx prisma db seed        # chỉ cần lần đầu
npm run dev

# Terminal 2
cd frontend
npm install
npm run dev
```
Vite tự proxy `/api` về `http://localhost:4000`.

![Chế độ Hybrid](docs/images/setup/step-hybrid-dev.png)

**Lệnh hữu ích**
- Backend (`backend/`): `npx tsc --noEmit`, `npm run build`, `npm test` (cần Postgres chạy), `npx prisma validate`, `npx prisma studio` (http://localhost:5555).
- Frontend (`frontend/`): `npm run typecheck`, `npm run build`.

## 4. Quy trình Git

Chi tiết công việc: [services/README.md](backend/src/services/README.md), [tests/README.md](backend/tests/README.md) và các comment `TODO` trong `backend/src/routes/*.routes.ts`.

```bash
git checkout main && git pull origin main
git checkout -b feat/tv2-patient
# code, rồi kiểm tra:
cd backend && npx tsc --noEmit && npm run build
git add <file> && git commit -m "feat(tv2): ..."
git push -u origin feat/tv2-patient
```
Sau đó tạo Pull Request vào `main` và nhờ TV1 review.
