/**
 * Kiểm thử đơn vị cho Cổng Trưởng bệnh viện (TV5) — KHÔNG cần DB, chạy được ngay: `npx vitest run tests/admin.unit.test.ts`
 * Gồm các ca hồi quy của TC-10: công suất giường 78% và xuất CSV tiếng Việt (BOM UTF-8).
 */
import { describe, expect, it } from 'vitest';
import {
  createBedSchema,
  createDoctorSchema,
  createMedicineSchema,
  createSchedulesSchema,
  exportReportQuerySchema,
  listAppointmentsQuerySchema,
  listMedicinesQuerySchema
} from '../src/schemas/admin.schemas';
import { buildCsv, CSV_BOM, escapeCsvCell, formatDateTimeVi, formatDateVi } from '../src/utils/csv';
import {
  buildVisitsComparison,
  occupancyRate,
  percentChange,
  vnDayStart,
  vnMonthStart,
  vnNextDayStart,
  weekdayLabel
} from '../src/utils/dashboard';

const UUID = '123e4567-e89b-42d3-a456-426614174000';

describe('Dashboard helpers (TC-10: công suất giường)', () => {
  it('seed 156/200 giường = 78%', () => {
    expect(occupancyRate(156, 200)).toBe(78);
  });

  it('làm tròn 1 chữ số thập phân và an toàn khi tổng bằng 0', () => {
    expect(occupancyRate(48, 60)).toBe(80);
    expect(occupancyRate(1, 3)).toBe(33.3);
    expect(occupancyRate(0, 0)).toBe(0);
  });

  it('tính % thay đổi so với hôm qua, kể cả khi hôm qua bằng 0', () => {
    expect(percentChange(25, 20)).toBe(25);
    expect(percentChange(5, 10)).toBe(-50);
    expect(percentChange(7, 0)).toBe(100);
    expect(percentChange(0, 0)).toBe(0);
  });

  it('thứ trong tuần đúng (23/11/2026 là Thứ Hai, 29/11/2026 là Chủ nhật)', () => {
    expect(weekdayLabel('2026-11-23')).toBe('T2');
    expect(weekdayLabel('2026-11-29')).toBe('CN');
  });

  it('mốc ngày/tháng theo giờ Việt Nam (UTC+7)', () => {
    expect(vnDayStart('2026-11-25').toISOString()).toBe('2026-11-24T17:00:00.000Z');
    expect(vnNextDayStart('2026-11-30').toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(vnMonthStart('2026-11-25').toISOString()).toBe('2026-10-31T17:00:00.000Z');
  });

  it('biểu đồ 7 ngày: mỗi ngày so với đúng ngày đó của tuần trước, ngày trống = 0', () => {
    const counts = new Map<string, number>([
      ['2026-11-25', 9],
      ['2026-11-24', 4],
      ['2026-11-18', 6],
      ['2026-11-19', 2]
    ]);
    const series = buildVisitsComparison('2026-11-25', counts);
    expect(series).toHaveLength(7);
    expect(series[0].date).toBe('2026-11-19');
    expect(series[6].date).toBe('2026-11-25');
    expect(series[6].currentWeekCount).toBe(9);
    expect(series[6].previousWeekCount).toBe(6);
    expect(series[0].currentWeekCount).toBe(2);
    expect(series[0].previousWeekCount).toBe(0);
    expect(series.map((p) => p.label).join(',')).toBe('T5,T6,T7,CN,T2,T3,T4');
  });
});

describe('CSV (TC-10: xuất báo cáo mở bằng Excel không lỗi font)', () => {
  it('có BOM UTF-8 ở đầu file (3 byte EF BB BF)', () => {
    const csv = buildCsv(['Mã', 'Tên'], [['BN001', 'Nguyễn Văn An']]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    const bytes = Array.from(Buffer.from(csv, 'utf8').subarray(0, 3));
    expect(bytes).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('dùng CRLF và có dòng tiêu đề', () => {
    const csv = buildCsv(['Mã', 'Tên'], [['BN001', 'An'], ['BN002', null]]);
    expect(csv.slice(1)).toBe('Mã,Tên\r\nBN001,An\r\nBN002,\r\n');
  });

  it('bọc ngoặc kép khi có dấu phẩy, ngoặc kép hoặc xuống dòng', () => {
    expect(escapeCsvCell('Hà Nội, Việt Nam')).toBe('"Hà Nội, Việt Nam"');
    expect(escapeCsvCell('Bác "sĩ"')).toBe('"Bác ""sĩ"""');
    expect(escapeCsvCell('a\nb')).toBe('"a\nb"');
  });

  it('chặn CSV/Formula injection (=, +, -, @) nhưng không đụng tới số', () => {
    expect(escapeCsvCell('@SUM(1)')).toBe("'@SUM(1)");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('=1+1')).toBe("'=1+1");
    expect(escapeCsvCell(-5)).toBe('-5');
  });

  it('định dạng ngày giờ theo giờ Việt Nam', () => {
    expect(formatDateVi('2026-11-05')).toBe('05/11/2026');
    expect(formatDateTimeVi(new Date('2026-11-24T17:30:00.000Z'))).toBe('25/11/2026 00:30');
  });
});

describe('Zod schemas của /api/admin', () => {
  it('query phân trang: chuỗi -> số; không có thì để trống (service tự đặt mặc định)', () => {
    const ok = listAppointmentsQuerySchema.safeParse({ page: '2', limit: '50', status: 'BOOKED' });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.page).toBe(2);
      expect(ok.data.limit).toBe(50);
    }
    const empty = listAppointmentsQuerySchema.safeParse({});
    expect(empty.success).toBe(true);
    if (empty.success) expect(empty.data.page).toBeUndefined();
  });

  it('từ chối limit > 100, page = 0, trạng thái lạ và ngày sai', () => {
    expect(listAppointmentsQuerySchema.safeParse({ limit: '1000' }).success).toBe(false);
    expect(listAppointmentsQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(listAppointmentsQuerySchema.safeParse({ status: 'DONE' }).success).toBe(false);
    expect(listAppointmentsQuerySchema.safeParse({ from: '2026-02-30' }).success).toBe(false);
  });

  it('includeInactive: "true"/"false" -> boolean, giá trị lạ bị từ chối', () => {
    const t = listMedicinesQuerySchema.safeParse({ includeInactive: 'true' });
    expect(t.success && t.data.includeInactive).toBe(true);
    const f = listMedicinesQuerySchema.safeParse({ includeInactive: 'false' });
    expect(f.success && f.data.includeInactive).toBe(false);
    expect(listMedicinesQuerySchema.safeParse({ includeInactive: 'abc' }).success).toBe(false);
  });

  it('xuất báo cáo: chỉ nhận 4 loại hợp lệ', () => {
    for (const type of ['appointments', 'revenue', 'beds', 'patients']) {
      expect(exportReportQuerySchema.safeParse({ type }).success).toBe(true);
    }
    expect(exportReportQuerySchema.safeParse({}).success).toBe(false);
    expect(exportReportQuerySchema.safeParse({ type: 'users' }).success).toBe(false);
  });

  it('thuốc: chống chỉ định JSONB được làm sạch (loại trùng, bỏ rỗng) và từ chối khóa lạ', () => {
    const base = { code: 'amox', name: 'Amoxicillin', unit: 'viên', unitPrice: 2000 };
    const ok = createMedicineSchema.parse({
      ...base,
      contraindications: { allergens: ['Penicillin', 'penicillin'], conditions: [], warningText: '' }
    });
    expect(ok.code).toBe('AMOX');
    expect(ok.contraindications).toEqual({ allergens: ['Penicillin'] });
    expect(createMedicineSchema.safeParse({ ...base, contraindications: { foo: 1 } }).success).toBe(false);
    expect(createMedicineSchema.safeParse({ ...base, unitPrice: -5 }).success).toBe(false);
  });

  it('giường: admin không được tạo giường ở trạng thái OCCUPIED', () => {
    expect(createBedSchema.safeParse({ bedNumber: 'G-01', roomId: UUID, status: 'OCCUPIED' }).success).toBe(false);
    expect(createBedSchema.safeParse({ bedNumber: 'G-01', roomId: UUID, status: 'MAINTENANCE' }).success).toBe(true);
  });

  it('bác sĩ: chuẩn hóa email/số điện thoại/mã, kiểm tra mật khẩu', () => {
    const base = {
      email: '  BS.An@AnTam.VN ',
      fullName: 'Nguyễn Văn An',
      phone: '090 200-0001',
      doctorCode: 'bs-008',
      departmentId: UUID,
      specialty: 'Nội tổng quát',
      password: 'MatKhau#2026'
    };
    const d = createDoctorSchema.parse(base);
    expect(d.email).toBe('bs.an@antam.vn');
    expect(d.phone).toBe('0902000001');
    expect(d.doctorCode).toBe('BS-008');
    expect(createDoctorSchema.safeParse({ ...base, phone: '12345' }).success).toBe(false);
    expect(createDoctorSchema.safeParse({ ...base, email: 'abc' }).success).toBe(false);
    expect(createDoctorSchema.safeParse({ ...base, password: '123' }).success).toBe(false);
    // Không còn mật khẩu mặc định: tạo tài khoản nhân sự phải đặt mật khẩu
    expect(createDoctorSchema.safeParse({ ...base, password: undefined }).success).toBe(false);
    expect(createDoctorSchema.safeParse({ ...base, password: 'x'.repeat(73) }).success).toBe(false);
  });

  it('lịch trực: một ngày hoặc khoảng ngày (tối đa 62 ngày), không được trộn hai kiểu', () => {
    const S = { doctorId: UUID };
    expect(createSchedulesSchema.safeParse({ ...S, date: '2026-12-01' }).success).toBe(true);
    expect(createSchedulesSchema.safeParse({ ...S, fromDate: '2026-12-01', toDate: '2027-01-31' }).success).toBe(true);
    expect(createSchedulesSchema.safeParse({ ...S, fromDate: '2026-12-01', toDate: '2027-02-01' }).success).toBe(false);
    expect(createSchedulesSchema.safeParse({ ...S }).success).toBe(false);
    expect(createSchedulesSchema.safeParse({ ...S, fromDate: '2026-12-01' }).success).toBe(false);
    expect(createSchedulesSchema.safeParse({ ...S, fromDate: '2026-12-10', toDate: '2026-12-01' }).success).toBe(false);
    expect(
      createSchedulesSchema.safeParse({ ...S, date: '2026-12-01', fromDate: '2026-12-01', toDate: '2026-12-02' }).success
    ).toBe(false);
    expect(createSchedulesSchema.safeParse({ ...S, date: '2026-12-01', sessions: ['NIGHT'] }).success).toBe(false);
    expect(createSchedulesSchema.safeParse({ ...S, date: '2026-12-01', maxPatients: 0 }).success).toBe(false);
  });
});
