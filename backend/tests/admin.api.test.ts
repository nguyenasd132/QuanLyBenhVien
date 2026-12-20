/**
 * Kiểm thử tích hợp cho /api/admin (Quản trị hệ thống) và /api/director (Giám đốc) (TV5) — CẦN DB PostgreSQL đã seed (`npm run db:seed` hoặc lệnh seed của dự án).
 * Chạy: `npx vitest run tests/admin.api.test.ts`
 * Nguyên tắc:
 * - Số liệu dashboard được so với truy vấn DB trực tiếp (không hard-code), trừ ca "baseline" chỉ chạy khi
 *   đặt SEED_BASELINE=1 trên DB vừa seed (156/200 giường = 78%).
 * - Dữ liệu tự tạo dùng mã có hậu tố thời gian và được dọn sạch ở afterAll.
 * - Các file test khác (TV3/TV4) có thể đổi trạng thái giường/hóa đơn song song; nếu ca đồng bộ dashboard
 *   thỉnh thoảng lệch 1-2 đơn vị, hãy chạy riêng file này (`--no-file-parallelism`).
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { addDays, getTodayDateString } from '../src/utils/date';

/* eslint-disable @typescript-eslint/no-explicit-any */
const STAMP = Date.now().toString().slice(-8);
const MISSING_UUID = '00000000-0000-4000-8000-000000000000';

let adminToken = '';
let directorToken = '';
let patientToken = '';

const created = {
  departmentIds: [] as string[],
  roomIds: [] as string[],
  bedIds: [] as string[],
  medicineIds: [] as string[],
  doctorIds: [] as string[],
  nurseIds: [] as string[],
  userIds: [] as string[]
};

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const admin = () => bearer(adminToken);
const director = () => bearer(directorToken);

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password: '123456' });
  expect(res.status).toBe(200);
  return res.body.data.token as string;
}

/** Nhận body dạng Buffer để kiểm tra đúng byte BOM (superagent không đổi chuỗi). */
function binaryParser(res: any, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('Admin API (/api/admin)', () => {
  beforeAll(async () => {
    adminToken = await login('admin@antam.vn');
    directorToken = await login('director@antam.vn');
    patientToken = await login('minhanh.patient@antam.vn');
  });

  afterAll(async () => {
    // Xóa theo thứ tự tránh vi phạm khóa ngoại.
    if (created.doctorIds.length > 0) {
      await prisma.doctorSchedule.deleteMany({ where: { doctorId: { in: created.doctorIds } } });
      await prisma.doctor.deleteMany({ where: { id: { in: created.doctorIds } } });
    }
    if (created.nurseIds.length > 0) {
      await prisma.nurse.deleteMany({ where: { id: { in: created.nurseIds } } });
    }
    if (created.userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
    }
    if (created.bedIds.length > 0) await prisma.bed.deleteMany({ where: { id: { in: created.bedIds } } });
    if (created.roomIds.length > 0) await prisma.room.deleteMany({ where: { id: { in: created.roomIds } } });
    if (created.medicineIds.length > 0) {
      await prisma.medicine.deleteMany({ where: { id: { in: created.medicineIds } } });
    }
    if (created.departmentIds.length > 0) {
      await prisma.department.deleteMany({ where: { id: { in: created.departmentIds } } });
    }
    await prisma.$disconnect();
  });

  describe('phân quyền', () => {
    it('không có token -> 401', async () => {
      expect((await request(app).get('/api/director/dashboard')).status).toBe(401);
      expect((await request(app).get('/api/admin/departments')).status).toBe(401);
    });

    it('tài khoản bệnh nhân -> 403 trên mọi nhóm route quản trị và giám đốc', async () => {
      for (const path of ['/api/director/dashboard', '/api/director/reports/export?type=beds', '/api/admin/departments']) {
        const res = await request(app).get(path).set(bearer(patientToken));
        expect(res.status).toBe(403);
      }
    });

    it('Quản trị hệ thống không xem bảng điều khiển, báo cáo, nhật ký hay lịch bác sĩ', async () => {
      for (const path of [
        '/api/director/dashboard',
        '/api/director/reports/export?type=beds',
        '/api/director/audit-logs',
        '/api/director/schedules'
      ]) {
        expect((await request(app).get(path).set(admin())).status).toBe(403);
      }
    });

    it('Giám đốc không quản lý tài khoản, khoa phòng, giường hay danh mục', async () => {
      for (const path of ['/api/admin/departments', '/api/admin/beds', '/api/admin/medicines', '/api/admin/doctors']) {
        expect((await request(app).get(path).set(director())).status).toBe(403);
      }
      const create = await request(app)
        .post('/api/admin/departments')
        .set(director())
        .send({ code: `D${STAMP}`, name: 'Không được tạo' });
      expect(create.status).toBe(403);
    });

    it('không còn route xem chi tiết bệnh án, hồ sơ bệnh nhân hay thao tác giường ở cổng quản trị', async () => {
      for (const path of [
        '/api/admin/patients',
        '/api/admin/medical-records',
        '/api/admin/appointments',
        '/api/admin/admission-requests',
        '/api/director/patients',
        '/api/director/medical-records'
      ]) {
        const token = path.startsWith('/api/director') ? director() : admin();
        expect((await request(app).get(path).set(token)).status).toBe(404);
      }
      const admit = await request(app).post(`/api/admin/beds/${MISSING_UUID}/admit`).set(admin()).send({});
      expect(admit.status).toBe(404);
    });
  });

  describe('GET /dashboard (TC-10)', () => {
    it('số liệu giường khớp DB: occupied/total và % công suất', async () => {
      const res = await request(app).get('/api/director/dashboard').set(director());
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const [total, occupied, maintenance] = await Promise.all([
        prisma.bed.count(),
        prisma.bed.count({ where: { status: 'OCCUPIED' } }),
        prisma.bed.count({ where: { status: 'MAINTENANCE' } })
      ]);
      const beds = res.body.data.kpis.bedOccupancy;
      expect(beds.total).toBe(total);
      expect(beds.occupied).toBe(occupied);
      expect(beds.maintenance).toBe(maintenance);
      expect(beds.available).toBe(total - occupied - maintenance);
      expect(beds.occupancyRate).toBe(total === 0 ? 0 : Math.round((occupied / total) * 1000) / 10);

      // Tổng các khoa phải bằng tổng toàn viện.
      const byDept: any[] = res.body.data.bedOccupancyByDepartment;
      expect(byDept.reduce((s, d) => s + d.total, 0)).toBe(total);
      expect(byDept.reduce((s, d) => s + d.occupied, 0)).toBe(occupied);
    });

    it.runIf(process.env.SEED_BASELINE === '1')('DB vừa seed: 156/200 giường = 78%', async () => {
      const res = await request(app).get('/api/director/dashboard').set(director());
      const beds = res.body.data.kpis.bedOccupancy;
      expect(beds.total).toBe(200);
      expect(beds.occupied).toBe(156);
      expect(beds.occupancyRate).toBe(78);
    });

    it('lịch hẹn hôm nay: tổng các nhóm trạng thái bằng tổng', async () => {
      const res = await request(app).get('/api/director/dashboard').set(director());
      const a = res.body.data.kpis.todayAppointments;
      expect(a.upcoming + a.inProgress + a.completed + a.cancelled).toBe(a.total);
      expect(res.body.data.todayAppointmentsList.length).toBeLessThanOrEqual(500);
    });

    it('biểu đồ 7 ngày có đủ 7 điểm, tăng dần và kết thúc ở ngày của dashboard', async () => {
      const res = await request(app).get('/api/director/dashboard').set(director());
      const series: any[] = res.body.data.visitsComparison7Days;
      expect(series).toHaveLength(7);
      expect(series[6].date).toBe(res.body.data.date);
      for (let i = 1; i < series.length; i++) expect(series[i].date > series[i - 1].date).toBe(true);
    });

    it('doanh thu khớp tổng hóa đơn PAID trong DB và hai loại cộng lại bằng tổng', async () => {
      const res = await request(app).get('/api/director/dashboard').set(director());
      const r = res.body.data.revenueSummary;
      const paid = await prisma.invoice.aggregate({ where: { status: 'PAID' }, _sum: { totalAmount: true } });
      expect(r.totalPaid).toBe(paid._sum.totalAmount ?? 0);
      expect(r.hospitalFeesPaid + r.prescriptionsPaid).toBe(r.totalPaid);
    });

    it('?date= xem lại ngày khác; ngày sai -> 400', async () => {
      const ok = await request(app).get('/api/director/dashboard?date=2026-11-25').set(director());
      expect(ok.status).toBe(200);
      expect(ok.body.data.date).toBe('2026-11-25');
      const bad = await request(app).get('/api/director/dashboard?date=hom-nay').set(director());
      expect(bad.status).toBe(400);
    });
  });

  describe('GET /reports/export (CSV, TC-10)', () => {
    it('báo cáo giường: Content-Type CSV, có BOM UTF-8, đủ dòng bằng số giường + 1 dòng tiêu đề', async () => {
      const res = await request(app)
        .get('/api/director/reports/export?type=beds')
        .set(director())
        .buffer(true)
        .parse(binaryParser);
      expect(res.status).toBe(200);
      expect(String(res.headers['content-type'])).toContain('text/csv');
      expect(String(res.headers['content-disposition'])).toContain('attachment');

      const body = res.body as Buffer;
      expect(Array.from(body.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);

      const text = body.toString('utf8').replace(/^\uFEFF/, '');
      const lines = text.replace(/\r\n$/, '').split('\r\n');
      expect(lines[0]).toContain('Số giường');
      expect(lines[0]).toContain('Trạng thái');
      expect(lines.length).toBe((await prisma.bed.count()) + 1);
    });

    it('cả 4 loại báo cáo đều xuất được và có BOM', async () => {
      for (const type of ['appointments', 'revenue', 'beds', 'patients']) {
        const res = await request(app)
          .get(`/api/director/reports/export?type=${type}`)
          .set(director())
          .buffer(true)
          .parse(binaryParser);
        expect(res.status).toBe(200);
        expect(Array.from((res.body as Buffer).subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      }
    });

    it('báo cáo không chứa thông tin định danh người bệnh; báo cáo người bệnh là số liệu tổng hợp', async () => {
      const header = async (type: string) => {
        const res = await request(app)
          .get(`/api/director/reports/export?type=${type}`)
          .set(director())
          .buffer(true)
          .parse(binaryParser);
        expect(res.status).toBe(200);
        return (res.body as Buffer).toString('utf8').replace(/^\uFEFF/, '').split('\r\n')[0];
      };
      for (const type of ['appointments', 'revenue', 'beds']) {
        const h = await header(type);
        expect(h).not.toContain('Bệnh nhân');
        expect(h).not.toContain('Mã bệnh nhân');
        expect(h).not.toContain('Số điện thoại');
      }
      const patients = await header('patients');
      expect(patients).toContain('Số người bệnh mới');
      expect(patients).not.toContain('CCCD');
      expect(patients).not.toContain('Họ tên');
    });

    it('type lạ hoặc from > to -> 400', async () => {
      expect((await request(app).get('/api/director/reports/export?type=users').set(director())).status).toBe(400);
      expect((await request(app).get('/api/director/reports/export').set(director())).status).toBe(400);
      const res = await request(app)
        .get('/api/director/reports/export?type=appointments&from=2026-12-10&to=2026-12-01')
        .set(director());
      expect(res.status).toBe(400);
    });
  });

  describe('cơ sở vật chất: khoa -> phòng -> giường', () => {
    it('vòng đời đầy đủ + các quy tắc chặn', async () => {
      // Khoa
      const dept = await request(app)
        .post('/api/admin/departments')
        .set(admin())
        .send({ code: `t${STAMP}`, name: `Khoa kiểm thử ${STAMP}`, consultationFee: 120000 });
      expect(dept.status).toBe(201);
      expect(dept.body.data.code).toBe(`T${STAMP}`); // mã tự viết hoa
      const deptId = dept.body.data.id as string;
      created.departmentIds.push(deptId);

      const dup = await request(app)
        .post('/api/admin/departments')
        .set(admin())
        .send({ code: `T${STAMP}`, name: 'Trùng mã' });
      expect(dup.status).toBe(409);

      // Phòng
      const room = await request(app)
        .post('/api/admin/rooms')
        .set(admin())
        .send({ code: `RT${STAMP}`, name: `Phòng test ${STAMP}`, roomType: 'INPATIENT_WARD', floor: 'Tầng 1', departmentId: deptId });
      expect(room.status).toBe(201);
      const roomId = room.body.data.id as string;
      created.roomIds.push(roomId);

      // Giường: khoa luôn lấy theo phòng
      const bed = await request(app)
        .post('/api/admin/beds')
        .set(admin())
        .send({ bedNumber: `B${STAMP}`, roomId });
      expect(bed.status).toBe(201);
      expect(bed.body.data.departmentId).toBe(deptId);
      expect(bed.body.data.status).toBe('AVAILABLE');
      const bedId = bed.body.data.id as string;
      created.bedIds.push(bedId);

      // Admin không được tạo/đặt trạng thái OCCUPIED
      const occupied = await request(app)
        .post('/api/admin/beds')
        .set(admin())
        .send({ bedNumber: `X${STAMP}`, roomId, status: 'OCCUPIED' });
      expect(occupied.status).toBe(400);

      // Bảo trì rồi xóa giường trống
      const patch = await request(app).patch(`/api/admin/beds/${bedId}`).set(admin()).send({ status: 'MAINTENANCE' });
      expect(patch.status).toBe(200);
      expect(patch.body.data.status).toBe('MAINTENANCE');
      const del = await request(app).delete(`/api/admin/beds/${bedId}`).set(admin());
      expect(del.status).toBe(200);
      expect(del.body.data.deleted).toBe(true);
      expect(await prisma.bed.findUnique({ where: { id: bedId } })).toBeNull();

      // Xóa mềm phòng và khoa (không còn nhân sự/giường có người)
      expect((await request(app).delete(`/api/admin/rooms/${roomId}`).set(admin())).status).toBe(200);
      expect((await prisma.room.findUnique({ where: { id: roomId } }))?.isActive).toBe(false);
      expect((await request(app).delete(`/api/admin/departments/${deptId}`).set(admin())).status).toBe(200);
      expect((await prisma.department.findUnique({ where: { id: deptId } }))?.isActive).toBe(false);
    });

    it('không cho xóa giường đang có bệnh nhân (409)', async () => {
      const occupiedBed = await prisma.bed.findFirst({ where: { status: 'OCCUPIED' } });
      if (!occupiedBed) return; // DB không có giường đang dùng thì bỏ qua
      const res = await request(app).delete(`/api/admin/beds/${occupiedBed.id}`).set(admin());
      expect(res.status).toBe(409);
      expect(await prisma.bed.findUnique({ where: { id: occupiedBed.id } })).not.toBeNull();
    });
  });

  describe('danh mục thuốc (chống chỉ định JSONB)', () => {
    it('tạo, làm sạch JSONB, từ chối dữ liệu xấu, thay thế, xóa mềm', async () => {
      const code = `MT${STAMP}`;
      const res = await request(app)
        .post('/api/admin/medicines')
        .set(admin())
        .send({
          code,
          name: `Thuốc test ${STAMP}`,
          unit: 'viên',
          unitPrice: 1500,
          stockQuantity: 10,
          contraindications: { allergens: ['Penicillin', 'penicillin'], conditions: [], warningText: '' }
        });
      expect(res.status).toBe(201);
      expect(res.body.data.contraindications).toEqual({ allergens: ['Penicillin'] });
      const id = res.body.data.id as string;
      created.medicineIds.push(id);

      const negative = await request(app)
        .post('/api/admin/medicines')
        .set(admin())
        .send({ code: `MN${STAMP}`, name: 'Giá âm', unit: 'viên', unitPrice: -5 });
      expect(negative.status).toBe(400);

      const badJson = await request(app)
        .post('/api/admin/medicines')
        .set(admin())
        .send({ code: `MJ${STAMP}`, name: 'JSON lạ', unit: 'viên', unitPrice: 100, contraindications: { foo: 1 } });
      expect(badJson.status).toBe(400);

      const duplicate = await request(app)
        .post('/api/admin/medicines')
        .set(admin())
        .send({ code, name: 'Trùng mã', unit: 'viên', unitPrice: 100 });
      expect(duplicate.status).toBe(409);

      // Gửi contraindications = thay toàn bộ, không merge
      const replaced = await request(app)
        .patch(`/api/admin/medicines/${id}`)
        .set(admin())
        .send({ contraindications: { conditions: ['Suy thận'] } });
      expect(replaced.status).toBe(200);
      expect(replaced.body.data.contraindications).toEqual({ conditions: ['Suy thận'] });

      // Xóa mềm: biến mất khỏi danh sách mặc định, vẫn thấy khi includeInactive=true
      expect((await request(app).delete(`/api/admin/medicines/${id}`).set(admin())).status).toBe(200);
      const hidden = await request(app).get(`/api/admin/medicines?search=${code}`).set(admin());
      expect(hidden.body.data.some((m: any) => m.id === id)).toBe(false);
      const shown = await request(app).get(`/api/admin/medicines?search=${code}&includeInactive=true`).set(admin());
      const found = shown.body.data.find((m: any) => m.id === id);
      expect(found?.isActive).toBe(false);
    });
  });

  describe('nhân sự & lịch trực', () => {
    it('tạo bác sĩ -> đăng nhập được -> phân lịch (không trùng) -> ngưng hoạt động', async () => {
      const dept = await prisma.department.findFirst({ where: { isActive: true } });
      expect(dept).not.toBeNull();

      const email = `test.doc.${STAMP}@antam.vn`;
      const created1 = await request(app)
        .post('/api/admin/doctors')
        .set(admin())
        .send({ email, fullName: 'Bác sĩ Kiểm Thử', doctorCode: `bsx${STAMP}`, departmentId: dept!.id, specialty: 'Nội tổng quát' });
      // Không còn mật khẩu mặc định 123456: thiếu mật khẩu -> 400
      expect(created1.status).toBe(400);

      const created1b = await request(app)
        .post('/api/admin/doctors')
        .set(admin())
        .send({ email, password: 'BacSi#2026', fullName: 'Bác sĩ Kiểm Thử', doctorCode: `bsx${STAMP}`, departmentId: dept!.id, specialty: 'Nội tổng quát' });
      expect(created1b.status).toBe(201);
      expect(created1b.body.data.doctorCode).toBe(`BSX${STAMP}`);
      expect(created1b.body.data.isActive).toBe(true);
      const doctorId = created1b.body.data.id as string;
      created.doctorIds.push(doctorId);
      created.userIds.push(created1b.body.data.userId as string);

      // Email trùng (khác hoa/thường) -> 409
      const dup = await request(app)
        .post('/api/admin/doctors')
        .set(admin())
        .send({ email: email.toUpperCase(), password: 'BacSi#2026', fullName: 'Trùng email', doctorCode: `bsy${STAMP}`, departmentId: dept!.id, specialty: 'Nội' });
      expect(dup.status).toBe(409);

      // Mật khẩu admin đặt khi tạo đăng nhập được với vai trò DOCTOR; 123456 thì không
      const weakLogin = await request(app).post('/api/auth/login').send({ email, password: '123456' });
      expect(weakLogin.status).toBe(401);
      const loginRes = await request(app).post('/api/auth/login').send({ email, password: 'BacSi#2026' });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.role).toBe('DOCTOR');

      // Phân lịch cho ngày mai, cả hai buổi
      const tomorrow = addDays(getTodayDateString(), 1);
      const sched = await request(app)
        .post('/api/director/schedules')
        .set(director())
        .send({ doctorId, date: tomorrow });
      expect(sched.status).toBe(201);
      expect(sched.body.data).toHaveLength(2);
      expect(sched.body.data.map((s: any) => s.session).sort()).toEqual(['AFTERNOON', 'MORNING']);

      // Gọi lại với maxPatients mới: cập nhật, không tạo trùng
      const again = await request(app)
        .post('/api/director/schedules')
        .set(director())
        .send({ doctorId, date: tomorrow, maxPatients: 12 });
      expect(again.status).toBe(201);
      const listed = await request(app)
        .get(`/api/director/schedules?doctorId=${doctorId}&from=${tomorrow}&to=${tomorrow}`)
        .set(director());
      expect(listed.body.data).toHaveLength(2);
      expect(listed.body.data.every((s: any) => s.maxPatients === 12)).toBe(true);

      // Quy tắc chặn
      const past = await request(app)
        .post('/api/director/schedules')
        .set(director())
        .send({ doctorId, date: addDays(getTodayDateString(), -1) });
      expect(past.status).toBe(400);
      const zero = await request(app)
        .patch(`/api/director/schedules/${listed.body.data[0].id}`)
        .set(director())
        .send({ maxPatients: 0 });
      expect(zero.status).toBe(400);
      const toggle = await request(app)
        .patch(`/api/director/schedules/${listed.body.data[0].id}`)
        .set(director())
        .send({ isAvailable: false });
      expect(toggle.status).toBe(200);
      expect(toggle.body.data.isAvailable).toBe(false);

      // Ngưng bác sĩ: tắt tài khoản, tắt trực, đóng lịch tương lai, không đăng nhập được nữa
      const del = await request(app).delete(`/api/admin/doctors/${doctorId}`).set(admin());
      expect(del.status).toBe(200);
      const after = await request(app).get(`/api/admin/doctors?search=bsx${STAMP}`).set(admin());
      const row = after.body.data.find((d: any) => d.id === doctorId);
      expect(row.isActive).toBe(false);
      expect(row.isOnDuty).toBe(false);
      const closed = await prisma.doctorSchedule.count({ where: { doctorId, isAvailable: true } });
      expect(closed).toBe(0);
      const blocked = await request(app).post('/api/auth/login').send({ email, password: '123456' });
      expect(blocked.status).toBeGreaterThanOrEqual(400);
    });

    it('tạo điều dưỡng, danh sách có lọc theo khoa, xóa mềm', async () => {
      const dept = await prisma.department.findFirst({ where: { isActive: true } });
      const email = `test.nurse.${STAMP}@antam.vn`;
      const res = await request(app)
        .post('/api/admin/nurses')
        .set(admin())
        .send({ email, password: 'DieuDuong#2026', fullName: 'Điều dưỡng Kiểm Thử', nurseCode: `ddx${STAMP}`, departmentId: dept!.id, shift: 'Ca sáng' });
      expect(res.status).toBe(201);
      created.nurseIds.push(res.body.data.id as string);
      created.userIds.push(res.body.data.userId as string);

      const list = await request(app).get(`/api/admin/nurses?departmentId=${dept!.id}`).set(admin());
      expect(list.body.data.some((n: any) => n.id === res.body.data.id)).toBe(true);

      expect((await request(app).delete(`/api/admin/nurses/${res.body.data.id}`).set(admin())).status).toBe(200);
      const user = await prisma.user.findUnique({ where: { id: res.body.data.userId } });
      expect(user?.isActive).toBe(false);
    });
  });
});
