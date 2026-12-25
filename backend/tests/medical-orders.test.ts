import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { resolveResponsibleNurses } from '../src/services/medical-order.service';
import { defaultScheduleTimes, previousShift, shiftOf, shiftWindow, vnDateTime } from '../src/utils/shift';

/**
 * Y lệnh gắn với người bệnh: bác sĩ không chọn điều dưỡng; điều dưỡng phụ trách được dò theo
 * người bệnh → giường → buồng → phân công ca (dữ liệu mẫu seed-orders.ts:
 * ca sáng Lan buồng W-NOI-01..03, Tuấn W-NOI-04..06; ca chiều đổi buồng; ca đêm Tuấn toàn khoa).
 */

function vnToday(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}
function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password: '123456' });
  expect(res.status).toBe(200);
  return res.body.data.token as string;
}

type WorkItem = { id: string; status: string; order: { id: string } };
type Worklist = { rooms: Array<{ roomCode: string | null; mine: boolean; patients: Array<{ patientId: string; items: WorkItem[] }> }> };
const itemsOf = (w: Worklist) => w.rooms.flatMap((r) => r.patients.flatMap((p) => p.items));

describe('Tiện ích ca trực', () => {
  it('xác định ca theo giờ Việt Nam, ca đêm tính theo ngày bắt đầu', () => {
    expect(shiftOf(vnDateTime('2026-12-20', '07:00'))).toEqual({ shiftDate: '2026-12-20', shift: 'MORNING' });
    expect(shiftOf(vnDateTime('2026-12-20', '13:59'))).toEqual({ shiftDate: '2026-12-20', shift: 'MORNING' });
    expect(shiftOf(vnDateTime('2026-12-20', '14:00'))).toEqual({ shiftDate: '2026-12-20', shift: 'AFTERNOON' });
    expect(shiftOf(vnDateTime('2026-12-20', '21:30'))).toEqual({ shiftDate: '2026-12-20', shift: 'NIGHT' });
    expect(shiftOf(vnDateTime('2026-12-21', '03:00'))).toEqual({ shiftDate: '2026-12-20', shift: 'NIGHT' });
    const night = shiftWindow('2026-12-20', 'NIGHT');
    expect(night.start.toISOString()).toBe('2026-12-20T14:00:00.000Z');
    expect(night.end.toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(previousShift('2026-12-20', 'MORNING')).toEqual({ shiftDate: '2026-12-19', shift: 'NIGHT' });
    expect(defaultScheduleTimes(2)).toEqual(['08:00', '20:00']);
  });
});

describe('Y lệnh gắn với người bệnh & phân công buồng theo ca', () => {
  const today = vnToday();
  const tomorrow = addDays(today, 1);
  const farDate = addDays(today, 40);
  let doctorToken = '';
  let lanToken = '';
  let tuanToken = '';
  let maiToken = '';
  let yenToken = '';
  let patientW1 = { patientId: '', stayId: '', departmentId: '' };
  let patientW4 = { patientId: '', departmentId: '' };
  const createdOrderIds: string[] = [];
  const createdSheetIds: string[] = [];

  beforeAll(async () => {
    [doctorToken, lanToken, tuanToken, maiToken, yenToken] = await Promise.all([
      login('nam.doctor@antam.vn'),
      login('lan.nurse@antam.vn'),
      login('vantuan.nurse@antam.vn'),
      login('mai.nurse@antam.vn'),
      login('yen.nurse@antam.vn')
    ]);
    const pick = async (roomCode: string) => {
      const bed = await prisma.bed.findFirst({
        where: { room: { code: roomCode }, status: 'OCCUPIED', currentPatientId: { not: null } },
        orderBy: { bedNumber: 'desc' }
      });
      const stay = await prisma.inpatientStay.findFirst({
        where: { patientId: bed!.currentPatientId!, status: 'ACTIVE' }
      });
      return { patientId: bed!.currentPatientId!, stayId: stay!.id, departmentId: stay!.departmentId };
    };
    patientW1 = await pick('W-NOI-01');
    patientW4 = await pick('W-NOI-04');
  });

  afterAll(async () => {
    await prisma.medicalOrder.deleteMany({ where: { id: { in: createdOrderIds } } });
    await prisma.medicalOrder.deleteMany({ where: { treatmentSheetId: { in: createdSheetIds } } });
    await prisma.treatmentSheet.deleteMany({ where: { id: { in: createdSheetIds } } });
    await prisma.nurseShiftAssignment.deleteMany({ where: { shiftDate: new Date(`${farDate}T00:00:00.000Z`) } });
  });

  it('dò điều dưỡng theo giường → buồng → ca, không cần ghi tên trong y lệnh', async () => {
    const order = { patientId: patientW1.patientId, departmentId: patientW1.departmentId, executionRoom: null };
    const morning = await resolveResponsibleNurses(prisma, order, vnDateTime(today, '09:00'));
    expect(morning.assigned).toBe(true);
    expect(morning.location?.roomCode).toBe('W-NOI-01');
    expect(morning.nurses.map((n) => n.fullName)).toEqual(['ĐD. Trần Thị Lan']);

    const afternoon = await resolveResponsibleNurses(prisma, order, vnDateTime(today, '15:00'));
    expect(afternoon.nurses.map((n) => n.fullName)).toEqual(['ĐD. Nguyễn Văn Tuấn']);

    const otherRoom = await resolveResponsibleNurses(
      prisma,
      { patientId: patientW4.patientId, departmentId: patientW4.departmentId, executionRoom: null },
      vnDateTime(today, '09:00')
    );
    expect(otherRoom.nurses.map((n) => n.fullName)).toEqual(['ĐD. Nguyễn Văn Tuấn']);

    // Ca chưa phân công → báo cả khoa
    const unassigned = await resolveResponsibleNurses(prisma, order, vnDateTime(addDays(today, 20), '09:00'));
    expect(unassigned.assigned).toBe(false);
    expect(unassigned.nurses.length).toBeGreaterThanOrEqual(3);
  });

  it('bác sĩ ra và ký y lệnh cho người bệnh nội trú; điều dưỡng phụ trách buồng thấy trong "của tôi"', async () => {
    const res = await request(app)
      .post('/api/doctor/orders')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        patientId: patientW1.patientId,
        sign: true,
        items: [
          {
            orderType: 'MEDICATION',
            medicationName: 'Ceftriaxone',
            strength: '1g',
            dose: '1 lọ',
            route: 'Tiêm tĩnh mạch chậm',
            scheduleTimes: ['08:00', '20:00'],
            startDate: tomorrow
          },
          { orderType: 'MEDICATION', medicationName: 'Thiếu đường dùng', dose: '1 viên', startDate: tomorrow }
        ]
      });
    // Y lệnh thuốc thiếu đường dùng bị từ chối
    expect(res.status).toBe(400);

    const ok = await request(app)
      .post('/api/doctor/orders')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        patientId: patientW1.patientId,
        sign: true,
        items: [
          {
            orderType: 'MEDICATION',
            medicationName: 'Ceftriaxone',
            strength: '1g',
            dose: '1 lọ',
            route: 'Tiêm tĩnh mạch chậm',
            scheduleTimes: ['08:00', '20:00'],
            startDate: tomorrow
          }
        ]
      });
    expect(ok.status).toBe(201);
    const order = ok.body.data[0];
    createdOrderIds.push(order.id);
    expect(order.status).toBe('ACTIVE');
    expect(order.stayId).toBe(patientW1.stayId);
    expect(order).not.toHaveProperty('nurseId');
    expect(order.administrations).toHaveLength(2);

    const lan = await request(app)
      .get(`/api/nurse/worklist?scope=mine&date=${tomorrow}&shift=MORNING`)
      .set('Authorization', `Bearer ${lanToken}`);
    expect(lan.status).toBe(200);
    expect(lan.body.data.myRooms.map((r: { code: string }) => r.code)).toContain('W-NOI-01');
    expect(itemsOf(lan.body.data).some((i) => i.order.id === order.id)).toBe(true);

    const tuan = await request(app)
      .get(`/api/nurse/worklist?scope=mine&date=${tomorrow}&shift=MORNING`)
      .set('Authorization', `Bearer ${tuanToken}`);
    expect(itemsOf(tuan.body.data).some((i) => i.order.id === order.id)).toBe(false);

    const tuanDept = await request(app)
      .get(`/api/nurse/worklist?scope=department&date=${tomorrow}&shift=MORNING`)
      .set('Authorization', `Bearer ${tuanToken}`);
    expect(itemsOf(tuanDept.body.data).some((i) => i.order.id === order.id)).toBe(true);
  });

  it('thực hiện từng lần y lệnh, khác khoa bị chặn, không làm được thì ghi lý do và báo bác sĩ', async () => {
    const order = await prisma.medicalOrder.findUniqueOrThrow({
      where: { id: createdOrderIds[0] },
      include: { administrations: { orderBy: { scheduledAt: 'asc' } } }
    });
    const [first, second] = order.administrations;

    const otherDept = await request(app)
      .post(`/api/nurse/administrations/${first.id}/perform`)
      .set('Authorization', `Bearer ${yenToken}`)
      .send({ rightsChecked: ['patient', 'drug', 'dose', 'route', 'time'] });
    expect(otherDept.status).toBe(403);

    const done = await request(app)
      .post(`/api/nurse/administrations/${first.id}/perform`)
      .set('Authorization', `Bearer ${lanToken}`)
      .send({ rightsChecked: ['patient', 'drug', 'dose', 'route', 'time'], notes: 'Tiêm chậm 3 phút, không phản ứng' });
    expect(done.status).toBe(200);
    expect(done.body.data.administration.performedByName).toBe('ĐD. Trần Thị Lan');
    expect(done.body.data.administration.roomName).toContain('P.1');

    const again = await request(app)
      .post(`/api/nurse/administrations/${first.id}/perform`)
      .set('Authorization', `Bearer ${lanToken}`)
      .send({ rightsChecked: ['patient', 'drug', 'dose', 'route', 'time'] });
    expect(again.status).toBe(409);

    const notDone = await request(app)
      .post(`/api/nurse/administrations/${second.id}/not-done`)
      .set('Authorization', `Bearer ${tuanToken}`)
      .send({ reason: 'Người bệnh nôn, chưa tiêm được' });
    expect(notDone.status).toBe(200);
    expect(notDone.body.data.administration.status).toBe('NOT_DONE');

    const doctor = await prisma.doctor.findFirstOrThrow({ where: { doctorCode: 'BS-008' } });
    const note = await prisma.notification.findFirst({
      where: { userId: doctor.userId, payload: { path: ['administrationId'], equals: second.id } }
    });
    expect(note?.message).toContain('Người bệnh nôn');

    const finished = await prisma.medicalOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(finished.status).toBe('COMPLETED');
  });

  it('bác sĩ ngưng y lệnh: các lần chưa làm chuyển sang đã hủy', async () => {
    const res = await request(app)
      .post('/api/doctor/orders')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        patientId: patientW1.patientId,
        sign: true,
        items: [{ orderType: 'MONITORING', title: 'Theo dõi huyết áp', timesPerDay: 3, startDate: tomorrow, durationDays: 2 }]
      });
    expect(res.status).toBe(201);
    const order = res.body.data[0];
    createdOrderIds.push(order.id);
    expect(order.scheduleTimes).toEqual(['08:00', '14:00', '20:00']);
    expect(order.administrations).toHaveLength(6);

    const stop = await request(app)
      .post(`/api/doctor/orders/${order.id}/stop`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ reason: 'Huyết áp ổn định' });
    expect(stop.status).toBe(200);
    expect(stop.body.data.status).toBe('STOPPED');
    expect(stop.body.data.administrations.every((a: { status: string }) => a.status === 'CANCELLED')).toBe(true);

    const view = await request(app)
      .get(`/api/doctor/patients/${patientW1.patientId}/orders`)
      .set('Authorization', `Bearer ${doctorToken}`);
    expect(view.status).toBe(200);
    expect(view.body.data.orders.some((o: { id: string }) => o.id === order.id)).toBe(true);
  });

  it('tờ điều trị hôm nay tạo y lệnh có cấu trúc đã ký cho người bệnh', async () => {
    const res = await request(app)
      .post(`/api/inpatient/stays/${patientW1.stayId}/treatment-sheets`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        progress: 'Tỉnh, sốt nhẹ 37.8°C, ho khạc đờm',
        orders: 'Chăm sóc cấp II',
        orderItems: [{ orderType: 'CARE', title: 'Vỗ rung dẫn lưu đờm', timesPerDay: 2 }],
        medications: [{ medicineName: 'Paracetamol 500mg', dosage: '1 viên', route: 'Uống', frequency: '3 lần/ngày' }]
      });
    expect(res.status).toBe(201);
    const sheet = await prisma.treatmentSheet.findFirstOrThrow({
      where: { stayId: patientW1.stayId },
      orderBy: { createdAt: 'desc' }
    });
    createdSheetIds.push(sheet.id);
    const orders = await prisma.medicalOrder.findMany({ where: { treatmentSheetId: sheet.id } });
    expect(orders).toHaveLength(2);
    expect(orders.every((o) => o.status === 'ACTIVE')).toBe(true);
    expect(orders.find((o) => o.orderType === 'MEDICATION')?.timesPerDay).toBe(3);
    expect(Array.isArray(res.body.data.orders)).toBe(true);
    expect(res.body.data.responsibleNurses.location.roomCode).toBe('W-NOI-01');
  });

  it('chỉ điều dưỡng trưởng phân công buồng; chép được ca trước', async () => {
    const lanView = await request(app)
      .get(`/api/nurse/shift-assignments?date=${farDate}&shift=MORNING`)
      .set('Authorization', `Bearer ${lanToken}`);
    expect(lanView.status).toBe(200);
    expect(lanView.body.data.canEdit).toBe(false);

    const lanSave = await request(app)
      .put('/api/nurse/shift-assignments')
      .set('Authorization', `Bearer ${lanToken}`)
      .send({ date: farDate, shift: 'MORNING', assignments: [] });
    expect(lanSave.status).toBe(403);

    const mai = await request(app)
      .get(`/api/nurse/shift-assignments?date=${farDate}&shift=MORNING`)
      .set('Authorization', `Bearer ${maiToken}`);
    expect(mai.body.data.canEdit).toBe(true);
    const rooms = mai.body.data.rooms as Array<{ id: string; code: string }>;
    const nurses = mai.body.data.nurses as Array<{ id: string; fullName: string }>;
    const lan = nurses.find((n) => n.fullName === 'ĐD. Trần Thị Lan')!;
    const w1 = rooms.find((r) => r.code === 'W-NOI-01')!;

    const save = await request(app)
      .put('/api/nurse/shift-assignments')
      .set('Authorization', `Bearer ${maiToken}`)
      .send({ date: farDate, shift: 'MORNING', assignments: [{ roomId: w1.id, nurseIds: [lan.id] }] });
    expect(save.status).toBe(200);
    expect(save.body.data.rooms.find((r: { id: string }) => r.id === w1.id).nurseIds).toEqual([lan.id]);
    expect(save.body.data.unassignedRooms).toBeGreaterThan(0);

    // Phòng khoa khác bị từ chối
    const ngoaiRoom = await prisma.room.findFirstOrThrow({ where: { code: 'W-NGOAI-01' } });
    const wrong = await request(app)
      .put('/api/nurse/shift-assignments')
      .set('Authorization', `Bearer ${maiToken}`)
      .send({ date: farDate, shift: 'MORNING', assignments: [{ roomId: ngoaiRoom.id, nurseIds: [lan.id] }] });
    expect(wrong.status).toBe(400);

    const copy = await request(app)
      .post('/api/nurse/shift-assignments/copy')
      .set('Authorization', `Bearer ${maiToken}`)
      .send({ date: farDate, shift: 'AFTERNOON' });
    expect(copy.status).toBe(200);
    expect(copy.body.data.rooms.find((r: { id: string }) => r.id === w1.id).nurseIds).toEqual([lan.id]);
  });
});
