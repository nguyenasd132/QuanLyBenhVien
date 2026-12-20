import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Prisma, PrismaClient, SessionType } from '@prisma/client';
import { billPendingClsOrders } from '../src/services/billing.service';
import {
  buildHospitalFeeItems,
  buildInvoiceTotalsWithBhyt,
  buildPrescriptionInvoiceItems,
  MedicineBhytInfo
} from '../src/services/invoice.formatter';
import type { LabOrderItem, PrescriptionItemJson } from '../src/types';

/**
 * Nạp dữ liệu demo cho MỘT NGÀY (mặc định: hôm nay theo giờ Việt Nam) trên CSDL đã có sẵn.
 *
 *   npm run seed:today                       # hôm nay
 *   SEED_TODAY_DATE=2026-12-20 npm run seed:today
 *
 * - Không xóa gì. Chạy lại cùng ngày sẽ bỏ qua (không tạo trùng).
 * - Đúng các luật nghiệp vụ: STT liên tục theo bác sĩ/buổi, mỗi bệnh nhân chỉ 1 lịch trong ngày,
 *   CLS lập hóa đơn thu trước, BHYT tính theo từng dòng.
 * - Tạo đủ trạng thái để các màn hình không trống: chờ check-in, chờ đo sinh hiệu, chờ khám,
 *   đang khám (có CLS chờ thu tiền), đã khám (hóa đơn đã thu / chờ đối soát QR / chưa thu, đơn thuốc chờ phát).
 */

export function getTodayVn(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

const toDateOnly = (d: string) => new Date(`${d}T00:00:00.000Z`);
const vn = (d: string, minutes: number) =>
  new Date(
    `${d}T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00+07:00`
  );
const SESSION_START = { MORNING: 7 * 60 + 30, AFTERNOON: 13 * 60 + 30 } as const;
const estTime = (session: SessionType, stt: number, avg: number) => {
  const t = SESSION_START[session] + (stt - 1) * avg;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
const rand = () => crypto.randomBytes(3).toString('hex').toUpperCase();

type Kind =
  | 'BOOKED'
  | 'CHECKED_IN'
  | 'TRIAGED'
  | 'IN_PROGRESS'
  | 'WAITING_CLS_PAYMENT'
  | 'DONE_PAID_RX_TO_DISPENSE'
  | 'DONE_QR_PENDING'
  | 'DONE_UNPAID'
  | 'DONE_DISPENSED';

interface Slot {
  doctorIdx: number;
  session: SessionType;
  kind: Kind;
  complaint: string;
  priority?: boolean;
  walkIn?: boolean;
}

/** Kịch bản trong ngày: buổi sáng đã chạy được một lúc, buổi chiều phần lớn còn chờ. */
const SLOTS: Slot[] = [
  // Bác sĩ 0 (ưu tiên BS demo Quốc Thịnh nếu có)
  { doctorIdx: 0, session: 'MORNING', kind: 'DONE_DISPENSED', complaint: 'Tái khám tăng huyết áp, xin đơn thuốc định kỳ' },
  { doctorIdx: 0, session: 'MORNING', kind: 'DONE_PAID_RX_TO_DISPENSE', complaint: 'Đau thượng vị, ợ chua sau ăn 1 tuần' },
  { doctorIdx: 0, session: 'MORNING', kind: 'WAITING_CLS_PAYMENT', complaint: 'Sốt 38.2°C, ho khan 3 ngày' },
  { doctorIdx: 0, session: 'MORNING', kind: 'IN_PROGRESS', complaint: 'Chóng mặt, mệt mỏi buổi sáng' },
  { doctorIdx: 0, session: 'MORNING', kind: 'TRIAGED', complaint: 'Đau đầu vùng chẩm, huyết áp cao tại nhà' },
  { doctorIdx: 0, session: 'MORNING', kind: 'TRIAGED', complaint: 'Khó ngủ, hồi hộp', priority: true },
  { doctorIdx: 0, session: 'MORNING', kind: 'CHECKED_IN', complaint: 'Khám sức khỏe định kỳ', walkIn: true },
  { doctorIdx: 0, session: 'AFTERNOON', kind: 'BOOKED', complaint: 'Kiểm tra đường huyết, mỡ máu' },
  { doctorIdx: 0, session: 'AFTERNOON', kind: 'BOOKED', complaint: 'Đầy bụng, khó tiêu kéo dài' },
  // Bác sĩ 1
  { doctorIdx: 1, session: 'MORNING', kind: 'DONE_QR_PENDING', complaint: 'Đau ngực trái khi gắng sức' },
  { doctorIdx: 1, session: 'MORNING', kind: 'DONE_UNPAID', complaint: 'Phù nhẹ hai chân buổi chiều' },
  { doctorIdx: 1, session: 'MORNING', kind: 'TRIAGED', complaint: 'Hồi hộp, tim đập nhanh' },
  { doctorIdx: 1, session: 'MORNING', kind: 'CHECKED_IN', complaint: 'Khó thở khi nằm' },
  { doctorIdx: 1, session: 'AFTERNOON', kind: 'BOOKED', complaint: 'Tái khám rối loạn nhịp tim' },
  // Bác sĩ 2
  { doctorIdx: 2, session: 'MORNING', kind: 'DONE_PAID_RX_TO_DISPENSE', complaint: 'Sốt, sổ mũi, quấy khóc 2 ngày' },
  { doctorIdx: 2, session: 'MORNING', kind: 'TRIAGED', complaint: 'Ho đờm, thở khò khè', priority: true },
  { doctorIdx: 2, session: 'MORNING', kind: 'BOOKED', complaint: 'Tiêu chảy 3 lần/ngày' },
  { doctorIdx: 2, session: 'AFTERNOON', kind: 'BOOKED', complaint: 'Phát ban đỏ toàn thân' },
  // Bác sĩ 3
  { doctorIdx: 3, session: 'MORNING', kind: 'IN_PROGRESS', complaint: 'Đau lưng lan xuống chân' },
  { doctorIdx: 3, session: 'MORNING', kind: 'CHECKED_IN', complaint: 'Đau khớp gối khi leo cầu thang', walkIn: true },
  { doctorIdx: 3, session: 'AFTERNOON', kind: 'BOOKED', complaint: 'Ngứa da, nổi mẩn sau ăn hải sản' },
  // Bác sĩ 4
  { doctorIdx: 4, session: 'MORNING', kind: 'DONE_UNPAID', complaint: 'Viêm họng, nuốt đau' },
  { doctorIdx: 4, session: 'AFTERNOON', kind: 'BOOKED', complaint: 'Khám thai định kỳ' }
];

const VITALS = [
  { sys: 128, dia: 82, hr: 78, temp: 36.8, spo2: 98, h: 165, w: 62 },
  { sys: 145, dia: 92, hr: 84, temp: 37.0, spo2: 97, h: 170, w: 74 },
  { sys: 118, dia: 76, hr: 96, temp: 38.2, spo2: 96, h: 158, w: 51 },
  { sys: 110, dia: 70, hr: 72, temp: 36.6, spo2: 99, h: 175, w: 80 }
];

const LAST_NAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Huỳnh', 'Phan', 'Trương'];
const MIDDLE = { MALE: ['Văn', 'Minh', 'Quốc', 'Hữu', 'Đức', 'Gia'], FEMALE: ['Thị', 'Ngọc', 'Thu', 'Mỹ', 'Bảo', 'Thanh'] };
const FIRST = {
  MALE: ['An', 'Bình', 'Cường', 'Dũng', 'Hải', 'Khoa', 'Long', 'Nam', 'Phúc', 'Quân', 'Sơn', 'Tài', 'Vinh'],
  FEMALE: ['Anh', 'Châu', 'Diễm', 'Hà', 'Hương', 'Lan', 'Mai', 'Nhi', 'Oanh', 'Phương', 'Trang', 'Vy', 'Yến']
};

/** Tạo bệnh nhân ngoại trú mẫu (mật khẩu 123456), SĐT và mã BN không trùng. */
async function createOutpatients(prisma: PrismaClient, count: number, dateStr: string) {
  const shift = (days: number) => {
    const d = toDateOnly(dateStr);
    d.setUTCDate(d.getUTCDate() + days);
    return d;
  };
  const passwordHash = await bcrypt.hash('123456', 10);
  const out = [];
  for (let i = 0; i < count; i++) {
    const gender = i % 2 === 0 ? 'MALE' : 'FEMALE';
    const pick = <T,>(arr: readonly T[]) => arr[crypto.randomInt(arr.length)];
    const fullName = `${pick(LAST_NAMES)} ${pick(MIDDLE[gender])} ${pick(FIRST[gender])}`;
    let phone = '';
    for (let tries = 0; tries < 20; tries++) {
      const candidate = `098${String(crypto.randomInt(0, 10_000_000)).padStart(7, '0')}`;
      const used = await prisma.user.findFirst({ where: { phone: candidate }, select: { id: true } });
      if (!used) {
        phone = candidate;
        break;
      }
    }
    const code = `BN-${String(crypto.randomInt(10_000, 99_999))}${rand().slice(0, 2)}`;
    const year = 1950 + crypto.randomInt(0, 60);
    const user = await prisma.user.create({
      data: {
        email: `ngoaitru.${code.toLowerCase()}@antam.vn`,
        passwordHash,
        fullName,
        phone: phone || null,
        role: 'PATIENT',
        patientProfile: {
          create: {
            patientCode: code,
            gender,
            dateOfBirth: toDateOnly(`${year}-${String(1 + crypto.randomInt(12)).padStart(2, '0')}-15`),
            address: 'TP. Hồ Chí Minh',
            ...(i % 3 === 2
              ? {}
              : {
                  insuranceNumber: `DN479${String(crypto.randomInt(0, 1e10)).padStart(10, '0')}`,
                  insuranceValidFrom: shift(-180),
                  insuranceValidTo: shift(185),
                  registeredFacilityCode: process.env.HOSPITAL_BHYT_CODE || '79999',
                  registeredFacilityName: 'Bệnh viện Đa khoa An Tâm'
                })
          }
        }
      },
      include: { patientProfile: true }
    });
    out.push({ ...user.patientProfile!, user: { email: user.email, fullName: user.fullName } });
  }
  return out;
}

export async function seedToday(prisma: PrismaClient, dateStr = getTodayVn()): Promise<void> {
  const ymd = dateStr.replace(/-/g, '');
  const date = toDateOnly(dateStr);

  const already = await prisma.appointment.count({ where: { appointmentDate: date } });
  if (already >= 10) {
    console.log(`Ngày ${dateStr} đã có ${already} lịch hẹn: bỏ qua nạp dữ liệu hôm nay.`);
    return;
  }
  console.log(`Nạp dữ liệu demo cho ngày ${dateStr}...`);

  // ---------- Nhân sự ----------
  const allDoctors = await prisma.doctor.findMany({
    where: { user: { isActive: true } },
    include: { user: { select: { fullName: true } }, department: { select: { name: true } } },
    orderBy: { doctorCode: 'asc' }
  });
  if (allDoctors.length === 0) throw new Error('Chưa có bác sĩ: hãy chạy `npx prisma db seed` trước.');
  const preferred = ['BS-009', 'BS-002', 'BS-003', 'BS-001'];
  const doctors = [
    ...preferred.map((c) => allDoctors.find((d) => d.doctorCode === c)).filter(Boolean),
    ...allDoctors.filter((d) => !preferred.includes(d.doctorCode))
  ] as typeof allDoctors;

  const nurse =
    (await prisma.nurse.findFirst({ where: { user: { email: 'vantuan.nurse@antam.vn' } }, include: { user: true } })) ??
    (await prisma.nurse.findFirst({ include: { user: true } }));
  const cashier = await prisma.user.findFirst({ where: { role: 'CASHIER', isActive: true }, orderBy: { email: 'asc' } });

  // ---------- Bệnh nhân: chưa có lịch trong ngày, ưu tiên tài khoản demo ----------
  const busy = await prisma.appointment.findMany({
    where: { appointmentDate: date, status: { not: 'CANCELLED' } },
    select: { patientId: true }
  });
  const busyIds = new Set(busy.map((b) => b.patientId));
  const candidates = await prisma.patient.findMany({
    where: {
      id: { notIn: [...busyIds] },
      user: {
        isActive: true,
        role: 'PATIENT',
        NOT: [
          { email: { startsWith: 'tv2.' } },
          { email: { startsWith: 'tv4.' } },
          { email: { startsWith: 'walkin.' } },
          { email: { startsWith: 'test.' } },
          { email: { startsWith: 'e2e.' } },
          { email: { startsWith: 'dup.' } }
        ]
      },
      inpatientStays: { none: { status: 'ACTIVE' } }
    },
    include: { user: { select: { email: true, fullName: true } } },
    orderBy: { patientCode: 'asc' }
  });
  // Phần lớn bệnh nhân mẫu đang nằm viện: thiếu thì tạo thêm bệnh nhân ngoại trú (giữ lại cho các ngày sau)
  const outpatientsNeeded = SLOTS.length - candidates.length;
  if (outpatientsNeeded > 0) {
    const extra = await createOutpatients(prisma, outpatientsNeeded, dateStr);
    candidates.push(...extra);
  }
  const demoFirst = ['khanhduy.patient@antam.vn', 'minhanh.patient@antam.vn'];
  const patients = [
    ...demoFirst.map((e) => candidates.find((p) => p.user.email === e)).filter(Boolean),
    ...candidates.filter((p) => !demoFirst.includes(p.user.email))
  ] as typeof candidates;
  if (patients.length === 0) {
    console.log('Không còn bệnh nhân trống lịch trong ngày: bỏ qua.');
    return;
  }

  // ---------- Danh mục ----------
  const clsServices = await prisma.service.findMany({
    where: { isActive: true, code: { in: ['DV-XN-01', 'DV-CD-01'] } }
  });
  const meds = await prisma.medicine.findMany({
    where: { isActive: true, stockQuantity: { gt: 50 } },
    orderBy: { code: 'asc' },
    take: 6
  });
  const medBhyt = new Map<string, MedicineBhytInfo>(
    meds.map((m) => [m.id, { bhytCovered: m.bhytCovered, bhytPrice: m.bhytPrice }])
  );

  // ---------- Lịch trực ----------
  const usedDoctorIdx = [...new Set(SLOTS.map((s) => s.doctorIdx))].filter((i) => i < doctors.length);
  const schedules = new Map<string, { id: string; avg: number }>();
  for (const i of usedDoctorIdx) {
    for (const session of ['MORNING', 'AFTERNOON'] as const) {
      const d = doctors[i];
      const existing = await prisma.doctorSchedule.findFirst({
        where: { doctorId: d.id, scheduleDate: date, session }
      });
      const sch =
        existing ??
        (await prisma.doctorSchedule.create({
          data: {
            doctorId: d.id,
            scheduleDate: date,
            session,
            startTime: session === 'MORNING' ? '07:30' : '13:30',
            endTime: session === 'MORNING' ? '11:30' : '17:00',
            maxPatients: 30,
            avgMinutesPerPatient: 12,
            isAvailable: true
          }
        }));
      schedules.set(`${d.id}|${session}`, { id: sch.id, avg: sch.avgMinutesPerPatient });
    }
  }

  async function nextStt(doctorId: string, session: SessionType) {
    const agg = await prisma.appointment.aggregate({
      where: { doctorId, appointmentDate: date, session, status: { not: 'CANCELLED' } },
      _max: { queueNumber: true }
    });
    return (agg._max.queueNumber ?? 0) + 1;
  }

  let seq = 1;
  let pIdx = 0;
  let created = 0;

  for (const slot of SLOTS) {
    if (slot.doctorIdx >= doctors.length) continue;
    const patient = patients[pIdx++];
    if (!patient) break;
    const doctor = doctors[slot.doctorIdx];
    const sch = schedules.get(`${doctor.id}|${slot.session}`)!;
    const stt = await nextStt(doctor.id, slot.session);
    const startMin = SESSION_START[slot.session] + (stt - 1) * sch.avg;
    const at = (plus: number) => vn(dateStr, startMin + plus);

    const k = slot.kind;
    const reached = k !== 'BOOKED';
    const triaged = reached && k !== 'CHECKED_IN';
    const started = ['IN_PROGRESS', 'WAITING_CLS_PAYMENT'].includes(k) || k.startsWith('DONE');
    const done = k.startsWith('DONE');
    const bhytRate = patient.insuranceNumber ? 80 : 0;
    const v = VITALS[seq % VITALS.length];

    const triageData = triaged
      ? {
          id: crypto.randomUUID(),
          nurseId: nurse?.id ?? null,
          nurseName: nurse?.user.fullName ?? 'Điều dưỡng',
          vitals: {
            bloodPressureSystolic: v.sys,
            bloodPressureDiastolic: v.dia,
            heartRate: v.hr,
            temperature: v.temp,
            spo2: v.spo2,
            heightCm: v.h,
            weightKg: v.w,
            bmi: Math.round((v.w / Math.pow(v.h / 100, 2)) * 10) / 10
          },
          checklistData: {
            bhytVerified: !!patient.insuranceNumber,
            identityVerified: true,
            allergyScreened: true,
            consentSigned: true
          },
          triageNotes: null,
          recordedAt: at(-6).toISOString()
        }
      : undefined;

    const clinicalStage = done
      ? 'COMPLETED'
      : k === 'WAITING_CLS_PAYMENT'
        ? 'WAITING_CLS'
        : k === 'IN_PROGRESS'
          ? 'WAITING_DOCTOR'
          : k === 'TRIAGED'
            ? 'WAITING_DOCTOR'
            : k === 'CHECKED_IN'
              ? 'SCREENING'
              : 'PENDING_RECEPTION';

    const appt = await prisma.appointment.create({
      data: {
        appointmentCode: `LH-${ymd}-${String(seq).padStart(3, '0')}-${rand()}`,
        patientId: patient.id,
        doctorId: doctor.id,
        departmentId: doctor.departmentId,
        scheduleId: sch.id,
        appointmentDate: date,
        session: slot.session,
        queueNumber: stt,
        estimatedTime: estTime(slot.session, stt, sch.avg),
        bookingType: slot.walkIn ? 'WALK_IN' : 'ONLINE',
        bookingFlow: slot.walkIn ? 'WALK_IN' : 'BY_DEPARTMENT',
        bhytApplied: bhytRate > 0,
        bhytCoverageRate: bhytRate,
        visitType: bhytRate > 0 ? 'BHYT' : 'SERVICE',
        bhytRouting: bhytRate > 0 ? 'DANG_KY_BAN_DAU' : null,
        bhytCardRate: bhytRate,
        clinicalStage,
        status: done ? 'COMPLETED' : started ? 'IN_PROGRESS' : reached ? 'CHECKED_IN' : 'BOOKED',
        isPriority: !!slot.priority,
        chiefComplaint: slot.complaint,
        checkedInAt: reached ? at(-15) : null,
        startedAt: started ? at(0) : null,
        completedAt: done ? at(20) : null,
        ...(triageData ? { triageData: triageData as Prisma.InputJsonValue } : {})
      }
    });
    seq++;
    created++;

    // ---------- Đang khám: chỉ định CLS, hóa đơn CLS chờ bệnh nhân thanh toán ----------
    if (k === 'WAITING_CLS_PAYMENT' && clsServices.length > 0) {
      const labOrders: LabOrderItem[] = clsServices.map((s) => ({
        id: crypto.randomUUID(),
        serviceId: s.id,
        testName: s.name,
        category: s.category,
        status: 'ORDERED',
        orderedAt: at(8).toISOString()
      }));
      await prisma.medicalRecord.create({
        data: {
          recordCode: `HS-${ymd}-${rand()}`,
          appointmentId: appt.id,
          patientId: patient.id,
          doctorId: doctor.id,
          symptoms: slot.complaint,
          diagnosis: 'Theo dõi viêm đường hô hấp, chờ kết quả cận lâm sàng',
          icdCode: 'J06.9',
          specialtyResults: { labOrders } as unknown as Prisma.InputJsonValue,
          status: 'DRAFT'
        }
      });
      await prisma.$transaction((tx) =>
        billPendingClsOrders(tx, {
          appointmentId: appt.id,
          patientId: patient.id,
          labOrders,
          bhytCoverageRate: bhytRate
        })
      );
      continue;
    }

    if (!done) continue;

    // ---------- Đã khám: bệnh án công bố + đơn thuốc + hóa đơn ----------
    const record = await prisma.medicalRecord.create({
      data: {
        recordCode: `HS-${ymd}-${rand()}`,
        appointmentId: appt.id,
        patientId: patient.id,
        doctorId: doctor.id,
        symptoms: slot.complaint,
        diagnosis: 'Đã khám, kê đơn điều trị ngoại trú',
        icdCode: 'K29.7',
        clinicalNotes: 'Tỉnh táo, sinh hiệu ổn định.',
        treatmentPlan: 'Dùng thuốc theo đơn, tái khám sau 7 ngày hoặc khi có dấu hiệu bất thường.',
        specialtyResults: { examFindings: 'Chưa ghi nhận bất thường đáng kể.', labOrders: [] },
        status: 'PUBLISHED',
        publishedAt: at(20)
      }
    });

    const rxLines: PrescriptionItemJson[] = meds.slice(0, 2 + (seq % 2)).map((m, i) => {
      const qty = 10 + i * 4;
      return {
        id: crypto.randomUUID(),
        medicineId: m.id,
        medicineCode: m.code,
        medicineName: m.name,
        genericName: m.genericName,
        unit: m.unit,
        quantity: qty,
        dosage: '1 viên',
        frequency: '2 lần/ngày',
        durationDays: 5,
        instructions: 'Uống sau ăn',
        unitPrice: m.unitPrice,
        lineTotal: m.unitPrice * qty
      };
    });

    const feePaid = k === 'DONE_DISPENSED' || k === 'DONE_PAID_RX_TO_DISPENSE';
    const rxPaid = feePaid;
    const rx =
      rxLines.length > 0
        ? await prisma.prescription.create({
            data: {
              prescriptionCode: `DT-${ymd}-${rand()}`,
              medicalRecordId: record.id,
              patientId: patient.id,
              doctorId: doctor.id,
              notes: 'Tái khám nếu triệu chứng không cải thiện sau 5 ngày.',
              allergyWarnings: [],
              items: rxLines as unknown as Prisma.InputJsonValue,
              totalAmount: rxLines.reduce((a, l) => a + l.lineTotal, 0),
              status: k === 'DONE_DISPENSED' ? 'DISPENSED' : rxPaid ? 'PAID' : 'PENDING_PAYMENT',
              ...(k === 'DONE_DISPENSED' && nurse ? { dispensedByNurseId: nurse.id, dispensedAt: at(45) } : {})
            }
          })
        : null;

    const fee = buildInvoiceTotalsWithBhyt(
      buildHospitalFeeItems(
        { description: `Phí khám ${doctor.department.name} - ${doctor.doctorCode}`, fee: doctor.consultationFee },
        []
      ),
      bhytRate
    );
    const invoices: { id: string; code: string; total: number; patientId: string }[] = [];
    const feeInv = await prisma.invoice.create({
      data: {
        invoiceCode: `HD-${ymd}-${rand()}`,
        patientId: patient.id,
        appointmentId: appt.id,
        invoiceType: 'HOSPITAL_FEE',
        items: fee.items as unknown as Prisma.InputJsonValue,
        subtotal: fee.subtotal,
        insuranceDiscount: fee.insuranceDiscount,
        totalAmount: fee.totalAmount,
        status: feePaid ? 'PAID' : k === 'DONE_QR_PENDING' ? 'PENDING_VERIFICATION' : 'UNPAID',
        paidAt: feePaid ? at(25) : null
      }
    });
    invoices.push({ id: feeInv.id, code: feeInv.invoiceCode, total: fee.totalAmount, patientId: patient.id });

    if (rx) {
      const rxTotals = buildInvoiceTotalsWithBhyt(buildPrescriptionInvoiceItems(rxLines, medBhyt), bhytRate);
      const rxInv = await prisma.invoice.create({
        data: {
          invoiceCode: `HD-${ymd}-${rand()}`,
          patientId: patient.id,
          appointmentId: appt.id,
          prescriptionId: rx.id,
          invoiceType: 'PRESCRIPTION',
          items: rxTotals.items as unknown as Prisma.InputJsonValue,
          subtotal: rxTotals.subtotal,
          insuranceDiscount: rxTotals.insuranceDiscount,
          totalAmount: rxTotals.totalAmount,
          status: rxPaid ? 'PAID' : k === 'DONE_QR_PENDING' ? 'PENDING_VERIFICATION' : 'UNPAID',
          paidAt: rxPaid ? at(26) : null
        }
      });
      invoices.push({ id: rxInv.id, code: rxInv.invoiceCode, total: rxTotals.totalAmount, patientId: patient.id });
    }

    // Phiếu thanh toán: đã thu (thu ngân xác nhận) hoặc QR chờ đối soát
    if (feePaid || k === 'DONE_QR_PENDING') {
      for (const inv of invoices) {
        if (inv.total <= 0) continue;
        await prisma.payment.create({
          data: {
            paymentCode: `TT-${ymd}-${rand()}`,
            invoiceId: inv.id,
            patientId: inv.patientId,
            amount: inv.total,
            method: feePaid && seq % 2 === 0 ? 'COUNTER_CASH' : 'QR_TRANSFER',
            status: feePaid ? 'CONFIRMED' : 'PENDING',
            qrReference: `ANTAM ${inv.code}`,
            confirmedByUserId: feePaid ? cashier?.id ?? null : null,
            confirmedAt: feePaid ? at(25) : null,
            notes: feePaid ? null : 'Bệnh nhân đã chuyển khoản VietQR, chờ thu ngân đối soát'
          }
        });
      }
    }

    // Đơn đã phát: trừ tồn kho cho khớp số liệu
    if (k === 'DONE_DISPENSED') {
      for (const l of rxLines) {
        await prisma.medicine.update({
          where: { id: l.medicineId },
          data: { stockQuantity: { decrement: l.quantity } }
        });
      }
    }
  }

  // Đồng bộ con trỏ STT của lịch trực
  for (const [key, sch] of schedules) {
    const [doctorId, session] = key.split('|') as [string, SessionType];
    const agg = await prisma.appointment.aggregate({
      where: { doctorId, appointmentDate: date, session },
      _max: { queueNumber: true }
    });
    await prisma.doctorSchedule.update({
      where: { id: sch.id },
      data: { lastQueueNumber: Math.max(agg._max.queueNumber ?? 0, 0) }
    });
  }

  console.log(`Đã tạo ${created} lịch hẹn cho ngày ${dateStr}.`);
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedToday(prisma, process.env.SEED_TODAY_DATE || getTodayVn())
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
