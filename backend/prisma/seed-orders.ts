import crypto from 'crypto';
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Y lệnh gắn với người bệnh + phân công buồng theo ca (demo).
 *  - Điều dưỡng trưởng: ĐD. Phạm Thị Mai (Nội), ĐD. Nguyễn Hoàng Yến (Ngoại).
 *  - Thêm ĐD. Trần Thị Lan (Nội) để minh họa chia buồng.
 *  - Phòng thủ thuật / lưu theo dõi cho y lệnh ngoại trú của khoa Nội và Ngoại.
 *  - Phân công ca hôm nay và sáng mai; vài y lệnh mẫu cho người bệnh buồng P.1 khoa Nội.
 * Idempotent: chạy lại không tạo trùng.
 */

const SHIFTS = ['MORNING', 'AFTERNOON', 'NIGHT'] as const;

function todayVn(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dateOnly(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function vnTime(date: string, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00.000+07:00`);
}

function code(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

export async function seedOrders(prisma: PrismaClient): Promise<void> {
  const deptNoi = await prisma.department.findUnique({ where: { code: 'NOI_TQ' } });
  const deptNgoai = await prisma.department.findUnique({ where: { code: 'NGOAI' } });
  if (!deptNoi || !deptNgoai) {
    console.warn('seedOrders: thiếu khoa Nội / Ngoại, bỏ qua');
    return;
  }

  // 1. Điều dưỡng trưởng khoa
  await prisma.nurse.updateMany({ where: { nurseCode: { in: ['DD-001', 'DD-002'] } }, data: { position: 'HEAD' } });

  // 2. Thêm điều dưỡng khoa Nội
  const passwordHash = await bcrypt.hash('123456', 10);
  const lanEmail = 'lan.nurse@antam.vn';
  if (!(await prisma.user.findUnique({ where: { email: lanEmail } }))) {
    await prisma.user.create({
      data: {
        email: lanEmail,
        passwordHash,
        fullName: 'ĐD. Trần Thị Lan',
        phone: '0903000004',
        role: Role.NURSE,
        nurseProfile: { create: { nurseCode: 'DD-004', departmentId: deptNoi.id, shift: 'MORNING' } }
      }
    });
  }

  // 3. Phòng thủ thuật / lưu theo dõi
  for (const [dept, roomCode, name, floor] of [
    [deptNoi, 'TT-NOI', 'Phòng thủ thuật & lưu theo dõi Nội (P.110)', 'Tầng 1'],
    [deptNgoai, 'TT-NGOAI', 'Phòng thủ thuật & lưu theo dõi Ngoại (P.120)', 'Tầng 1']
  ] as const) {
    if (!(await prisma.room.findUnique({ where: { code: roomCode } }))) {
      await prisma.room.create({ data: { code: roomCode, name, roomType: 'PROCEDURE', floor, departmentId: dept.id } });
    }
  }

  // 4. Phân công ca hôm nay + sáng mai
  const today = todayVn();
  const assign = async (deptId: string, date: string, shift: string, rows: Array<[string, string[]]>) => {
    const exists = await prisma.nurseShiftAssignment.count({ where: { departmentId: deptId, shiftDate: dateOnly(date), shift } });
    if (exists > 0) return;
    const rooms = await prisma.room.findMany({ where: { code: { in: rows.map(([c]) => c) } }, select: { id: true, code: true } });
    const nurses = await prisma.nurse.findMany({
      where: { nurseCode: { in: [...new Set(rows.flatMap(([, n]) => n))] } },
      select: { id: true, nurseCode: true }
    });
    const roomId = new Map(rooms.map((r) => [r.code, r.id]));
    const nurseId = new Map(nurses.map((n) => [n.nurseCode, n.id]));
    const head = await prisma.nurse.findFirst({ where: { departmentId: deptId, position: 'HEAD' }, select: { userId: true } });
    await prisma.nurseShiftAssignment.createMany({
      data: rows.flatMap(([room, codes]) =>
        codes
          .filter((c) => roomId.has(room) && nurseId.has(c))
          .map((c) => ({
            departmentId: deptId,
            shiftDate: dateOnly(date),
            shift,
            roomId: roomId.get(room)!,
            nurseId: nurseId.get(c)!,
            assignedByUserId: head?.userId ?? nurseId.get(c)!
          }))
      ),
      skipDuplicates: true
    });
  };

  const noiRooms = ['W-NOI-01', 'W-NOI-02', 'W-NOI-03', 'W-NOI-04', 'W-NOI-05', 'W-NOI-06'];
  const ngoaiRooms = ['W-NGOAI-01', 'W-NGOAI-02', 'W-NGOAI-03', 'W-NGOAI-04', 'W-NGOAI-05', 'TT-NGOAI'];
  const plan: Record<(typeof SHIFTS)[number], Array<[string, string[]]>> = {
    // Ca sáng: Lan buồng 1–3 + phòng thủ thuật, Tuấn buồng 4–6
    MORNING: [
      ...noiRooms.slice(0, 3).map((r) => [r, ['DD-004']] as [string, string[]]),
      ['TT-NOI', ['DD-004']],
      ...noiRooms.slice(3).map((r) => [r, ['DD-003']] as [string, string[]])
    ],
    // Ca chiều: đổi buồng
    AFTERNOON: [
      ...noiRooms.slice(0, 3).map((r) => [r, ['DD-003']] as [string, string[]]),
      ['TT-NOI', ['DD-003']],
      ...noiRooms.slice(3).map((r) => [r, ['DD-004']] as [string, string[]])
    ],
    // Ca đêm: Tuấn trực toàn khoa
    NIGHT: [...noiRooms, 'TT-NOI'].map((r) => [r, ['DD-003']] as [string, string[]])
  };
  for (const shift of SHIFTS) {
    await assign(deptNoi.id, today, shift, plan[shift]);
    await assign(deptNgoai.id, today, shift, ngoaiRooms.map((r) => [r, ['DD-002']] as [string, string[]]));
  }
  await assign(deptNoi.id, addDays(today, 1), 'MORNING', plan.MORNING);

  // 5. Y lệnh mẫu cho 3 người bệnh buồng P.1 khoa Nội (bác sĩ Nam ra, đã ký)
  const doctor = await prisma.doctor.findFirst({ where: { doctorCode: 'BS-008' }, select: { id: true } });
  const ward = await prisma.room.findUnique({ where: { code: 'W-NOI-01' }, select: { id: true } });
  if (!doctor || !ward) return;
  const beds = await prisma.bed.findMany({
    where: { roomId: ward.id, status: 'OCCUPIED', currentPatientId: { not: null } },
    orderBy: { bedNumber: 'asc' },
    take: 3
  });
  const templates = [
    { orderType: 'MEDICATION', title: 'Ceftriaxone 1g · 1 lọ · Tiêm tĩnh mạch chậm', medicationName: 'Ceftriaxone', strength: '1g', dose: '1 lọ', route: 'Tiêm tĩnh mạch chậm', times: ['08:00', '20:00'] },
    { orderType: 'MEDICATION', title: 'Paracetamol 500mg · 1 viên · Uống', medicationName: 'Paracetamol', strength: '500mg', dose: '1 viên', route: 'Uống', times: ['08:00', '14:00', '20:00'] },
    { orderType: 'MONITORING', title: 'Theo dõi mạch, nhiệt độ, huyết áp', medicationName: null, strength: null, dose: null, route: null, times: ['06:00', '14:00', '20:00'] }
  ] as const;
  for (const bed of beds) {
    const stay = await prisma.inpatientStay.findFirst({
      where: { patientId: bed.currentPatientId!, status: 'ACTIVE' },
      select: { id: true, patientId: true, departmentId: true }
    });
    if (!stay) continue;
    if ((await prisma.medicalOrder.count({ where: { stayId: stay.id } })) > 0) continue;
    const signedAt = vnTime(today, '07:30');
    for (const t of templates) {
      const order = await prisma.medicalOrder.create({
        data: {
          orderCode: code('YL'),
          patientId: stay.patientId,
          stayId: stay.id,
          departmentId: stay.departmentId,
          orderType: t.orderType,
          title: t.title,
          medicationName: t.medicationName,
          strength: t.strength,
          dose: t.dose,
          route: t.route,
          timesPerDay: t.times.length,
          scheduleTimes: [...t.times],
          startDate: dateOnly(today),
          durationDays: 1,
          status: 'ACTIVE',
          orderedByDoctorId: doctor.id,
          signedAt,
          signatureHash: crypto.createHash('sha256').update(`${stay.id}:${t.title}:${today}`).digest('hex').toUpperCase()
        }
      });
      await prisma.orderAdministration.createMany({
        data: t.times.map((hhmm) => ({ orderId: order.id, patientId: stay.patientId, scheduledAt: vnTime(today, hhmm) }))
      });
    }
  }
}
