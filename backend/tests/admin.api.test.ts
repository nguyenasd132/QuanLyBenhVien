/**
 * Kiểm thử tích hợp cho /api/admin (TV5) — CẦN DB PostgreSQL đã seed (`npm run db:seed` hoặc lệnh seed của dự án).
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
      const res = await request(app).get('/api/admin/dashboard');
      expect(res.status).toBe(401);
    });

    it('tài khoản bệnh nhân -> 403 trên mọi nhóm route admin', async () => {
      for (const path of ['/api/admin/dashboard', '/api/admin/patients', '/api/admin/reports/export?type=beds']) {
        const res = await request(app).get(path).set(bearer(patientToken));
        expect(res.status).toBe(403);
      }
    });
  });

  describe('GET /dashboard (TC-10)', () => {
    it('số liệu giường khớp DB: occupied/total và % công suất', async () => {
      const res = await request(app).get('/api/admin/dashboard').set(admin());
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
      const res = await request(app).get('/api/admin/dashboard').set(admin());
      const beds = res.body.data.kpis.bedOccupancy;
      expect(beds.total).toBe(200);
      expect(beds.occupied).toBe(156);
      expect(beds.occupancyRate).toBe(78);
    });

    it('lịch hẹn hôm nay: tổng các nhóm trạng thái bằng tổng', async () => {
      const res = await request(app).get('/api/admin/dashboard').set(admin());
      const a = res.body.data.kpis.todayAppointments;
      expect(a.upcoming + a.inProgress + a.completed + a.cancelled).toBe(a.total);
      expect(res.body.data.todayAppointmentsList.length).toBeLessThanOrEqual(500);
    });

    it('biểu đồ 7 ngày có đủ 7 điểm, tăng dần và kết thúc ở ngày của dashboard', async () => {
      const res = await request(app).get('/api/admin/dashboard').set(admin());
      const series: any[] = res.body.data.visitsComparison7Days;
      expect(series).toHaveLength(7);
      expect(series[6].date).toBe(res.body.data.date);
      for (let i = 1; i < series.length; i++) expect(series[i].date > series[i - 1].date).toBe(true);
    });

    it('doanh thu khớp tổng hóa đơn PAID trong DB và hai loại cộng lại bằng tổng', async () => {
      const res = await request(app).get('/api/admin/dashboard').set(admin());
      const r = res.body.data.revenueSummary;
      const paid = await prisma.invoice.aggregate({ where: { status: 'PAID' }, _sum: { totalAmount: true } });
      expect(r.totalPaid).toBe(paid._sum.totalAmount ?? 0);
      expect(r.hospitalFeesPaid + r.prescriptionsPaid).toBe(r.totalPaid);
    });

    it('?date= xem lại ngày khác; ngày sai -> 400', async () => {
      const ok = await request(app).get('/api/admin/dashboard?date=2026-11-25').set(admin());
      expect(ok.status).toBe(200);
      expect(ok.body.data.date).toBe('2026-11-25');
      const bad = await request(app).get('/api/admin/dashboard?date=hom-nay').set(admin());
      expect(bad.status).toBe(400);
    });
  });

  describe('GET /reports/export (CSV, TC-10)', () => {
    it('báo cáo giường: Content-Type CSV, có BOM UTF-8, đủ dòng bằng số giường + 1 dòng tiêu đề', async () => {
      const res = await request(app)
        .get('/api/admin/reports/export?type=beds')
        .set(admin())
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
          .get(`/api/admin/reports/export?type=${type}`)
          .set(admin())
          .buffer(true)
          .parse(binaryParser);
        expect(res.status).toBe(200);
        expect(Array.from((res.body as Buffer).subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      }
    });

    it('type lạ hoặc from > to -> 400', async () => {
      expect((await request(app).get('/api/admin/reports/export?type=users').set(admin())).status).toBe(400);
      expect((await request(app).get('/api/admin/reports/export').set(admin())).status).toBe(400);
      const res = await request(app)
        .get('/api/admin/reports/export?type=appointments&from=2026-12-10&to=2026-12-01')
        .set(admin());
      expect(res.status).toBe(400);
    });
  });

  describe('tra cứu toàn viện (phân trang + lọc)', () => {
    it('GET /appointments: meta đúng, trang 2 không trùng trang 1, lọc theo trạng thái và ngày', async () => {
      const p1 = await request(app).get('/api/admin/appointments?limit=5&page=1').set(admin());
      expect(p1.status).toBe(200);
      expect(p1.body.meta.page).toBe(1);
      expect(p1.body.meta.limit).toBe(5);
      expect(p1.body.data.length).toBeLessThanOrEqual(5);
      expect(p1.body.meta.total).toBeGreaterThanOrEqual(p1.body.data.length);

      if (p1.body.meta.total > 5) {
        const p2 = await request(app).get('/api/admin/appointments?limit=5&page=2').set(admin());
        const ids1 = new Set(p1.body.data.map((a: any) => a.id));
        expect(p2.body.data.every((a: any) => !ids1.has(a.id))).toBe(true);
      }

      const done = await request(app).get('/api/admin/appointments?status=COMPLETED&limit=20').set(admin());
      expect(done.body.data.every((a: any) => a.status === 'COMPLETED')).toBe(true);

      if (p1.body.data.length > 0) {
        const day = p1.body.data[0].appointmentDate as string;
        const byDate = await request(app).get(`/api/admin/appointments?date=${day}&limit=50`).set(admin());
        expect(byDate.body.data.every((a: any) => a.appointmentDate === day)).toBe(true);
      }
    });

    it('limit > 100 hoặc trạng thái lạ -> 400', async () => {
      expect((await request(app).get('/api/admin/appointments?limit=1000').set(admin())).status).toBe(400);
      expect((await request(app).get('/api/admin/appointments?status=DONE').set(admin())).status).toBe(400);
    });

    it('GET /patients: tìm theo mã bệnh nhân; GET /patients/:id trả đủ hồ sơ + lịch sử', async () => {
      const list = await request(app).get('/api/admin/patients?limit=5').set(admin());
      expect(list.status).toBe(200);
      expect(list.body.data.length).toBeGreaterThan(0);
      const first = list.body.data[0];

      const found = await request(app).get(`/api/admin/patients?search=${first.patientCode}`).set(admin());
      expect(found.body.data.some((p: any) => p.id === first.id)).toBe(true);

      const detail = await request(app).get(`/api/admin/patients/${first.id}`).set(admin());
      expect(detail.status).toBe(200);
      expect(detail.body.data.patient.id).toBe(first.id);
      expect(Array.isArray(detail.body.data.appointments)).toBe(true);
      expect(Array.isArray(detail.body.data.records)).toBe(true);
      expect(Array.isArray(detail.body.data.invoices)).toBe(true);
    });

    it('GET /patients/:id: id không tồn tại -> 404, id sai định dạng -> 400', async () => {
      expect((await request(app).get(`/api/admin/patients/${MISSING_UUID}`).set(admin())).status).toBe(404);
      expect((await request(app).get('/api/admin/patients/abc').set(admin())).status).toBe(400);
    });

    it('GET /medical-records: có phân trang và mỗi bệnh án có trường prescription (đơn thuốc hoặc null)', async () => {
      const res = await request(app).get('/api/admin/medical-records?limit=5').set(admin());
      expect(res.status).toBe(200);
      expect(res.body.meta.limit).toBe(5);
      for (const r of res.body.data) {
        expect(typeof r.recordCode).toBe('string');
        expect('prescription' in r).toBe(true);
      }
      const drafts = await request(app).get('/api/admin/medical-records?status=DRAFT&limit=20').set(admin());
      expect(drafts.body.data.every((r: any) => r.status === 'DRAFT')).toBe(true);
    });

    it('GET /medical-records/:id: trả đúng bệnh án; id không tồn tại -> 404, sai định dạng -> 400', async () => {
      const list = await request(app).get('/api/admin/medical-records?limit=1').set(admin());
      const first = list.body.data[0];
      if (first) {
        const res = await request(app).get(`/api/admin/medical-records/${first.id}`).set(admin());
        expect(res.status).toBe(200);
        expect(res.body.data.id).toBe(first.id);
        expect(res.body.data.recordCode).toBe(first.recordCode);
      }
      expect((await request(app).get(`/api/admin/medical-records/${MISSING_UUID}`).set(admin())).status).toBe(404);
      expect((await request(app).get('/api/admin/medical-records/abc').set(admin())).status).toBe(400);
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
      expect(created1.status).toBe(201);
      expect(created1.body.data.doctorCode).toBe(`BSX${STAMP}`);
      expect(created1.body.data.isActive).toBe(true);
      const doctorId = created1.body.data.id as string;
      created.doctorIds.push(doctorId);
      created.userIds.push(created1.body.data.userId as string);

      // Email trùng (khác hoa/thường) -> 409
      const dup = await request(app)
        .post('/api/admin/doctors')
        .set(admin())
        .send({ email: email.toUpperCase(), fullName: 'Trùng email', doctorCode: `bsy${STAMP}`, departmentId: dept!.id, specialty: 'Nội' });
      expect(dup.status).toBe(409);

      // Mật khẩu mặc định 123456 đăng nhập được với vai trò DOCTOR
      const loginRes = await request(app).post('/api/auth/login').send({ email, password: '123456' });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.role).toBe('DOCTOR');

      // Phân lịch cho ngày mai, cả hai buổi
      const tomorrow = addDays(getTodayDateString(), 1);
      const sched = await request(app)
        .post('/api/admin/schedules')
        .set(admin())
        .send({ doctorId, date: tomorrow });
      expect(sched.status).toBe(201);
      expect(sched.body.data).toHaveLength(2);
      expect(sched.body.data.map((s: any) => s.session).sort()).toEqual(['AFTERNOON', 'MORNING']);

      // Gọi lại với maxPatients mới: cập nhật, không tạo trùng
      const again = await request(app)
        .post('/api/admin/schedules')
        .set(admin())
        .send({ doctorId, date: tomorrow, maxPatients: 12 });
      expect(again.status).toBe(201);
      const listed = await request(app)
        .get(`/api/admin/schedules?doctorId=${doctorId}&from=${tomorrow}&to=${tomorrow}`)
        .set(admin());
      expect(listed.body.data).toHaveLength(2);
      expect(listed.body.data.every((s: any) => s.maxPatients === 12)).toBe(true);

      // Quy tắc chặn
      const past = await request(app)
        .post('/api/admin/schedules')
        .set(admin())
        .send({ doctorId, date: addDays(getTodayDateString(), -1) });
      expect(past.status).toBe(400);
      const zero = await request(app)
        .patch(`/api/admin/schedules/${listed.body.data[0].id}`)
        .set(admin())
        .send({ maxPatients: 0 });
      expect(zero.status).toBe(400);
      const toggle = await request(app)
        .patch(`/api/admin/schedules/${listed.body.data[0].id}`)
        .set(admin())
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
        .send({ email, fullName: 'Điều dưỡng Kiểm Thử', nurseCode: `ddx${STAMP}`, departmentId: dept!.id, shift: 'Ca sáng' });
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
