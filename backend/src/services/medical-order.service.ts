import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { TriageDataJson, VitalsData, VitalsHistoryEntry } from '../types';
import { checkPrescriptionAllergies } from '../utils/allergy';
import { generateHospitalCode } from '../utils/codes';
import { formatDateOnly, getTodayDateString, toDateOnly } from '../utils/date';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import {
  defaultScheduleTimes,
  previousShift,
  SHIFT_LABELS,
  ShiftCode,
  SHIFTS,
  shiftOf,
  shiftWindow,
  vnDateTime,
  vnParts
} from '../utils/shift';
import { parseTriageData } from './record.formatter';

/**
 * Y lệnh gắn với NGƯỜI BỆNH.
 *
 * Bác sĩ ra y lệnh cho người bệnh, không chỉ định điều dưỡng. Điều dưỡng phụ trách được dò lúc cần:
 *   người bệnh → giường đang nằm → buồng (ngoại trú: phòng thực hiện bác sĩ chọn)
 *   → điều dưỡng được điều dưỡng trưởng phân công buồng đó trong ca.
 * Người bệnh chuyển giường hoặc sang ca mới thì người phụ trách tự đổi, y lệnh không phải sửa.
 */

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const dateStr = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có định dạng YYYY-MM-DD');
const hhmm = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ phải có dạng HH:mm');
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const ORDER_TYPES = ['MEDICATION', 'PROCEDURE', 'MONITORING', 'CARE', 'DIET'] as const;

export const orderItemSchema = z
  .object({
    orderType: z.enum(ORDER_TYPES).optional().default('MEDICATION'),
    title: optText(300),
    medicineId: z.string().uuid().optional().nullable(),
    medicationName: optText(200),
    strength: optText(100),
    dose: optText(200),
    route: optText(100),
    timesPerDay: z.coerce.number().int().min(1).max(24).optional().nullable(),
    scheduleTimes: z.array(hhmm).max(24).optional().default([]),
    startDate: dateStr.optional(),
    durationDays: z.coerce.number().int().min(1).max(14).optional().default(1),
    isStat: z.boolean().optional().default(false),
    monitoringMinutes: z.coerce.number().int().min(1).max(1440).optional().nullable(),
    instructions: optText(1000)
  })
  .refine((o) => Boolean(o.title || o.medicationName || o.medicineId), {
    message: 'Nhập nội dung y lệnh hoặc chọn thuốc',
    path: ['title']
  })
  .refine((o) => o.orderType !== 'MEDICATION' || Boolean(o.medicationName || o.medicineId), {
    message: 'Y lệnh thuốc phải có tên thuốc',
    path: ['medicationName']
  })
  .refine((o) => o.orderType !== 'MEDICATION' || Boolean(o.dose && o.route), {
    message: 'Y lệnh thuốc phải ghi liều dùng một lần và đường dùng',
    path: ['dose']
  });
export type OrderItemInput = z.infer<typeof orderItemSchema>;

export const createOrdersSchema = z.object({
  patientId: z.string().uuid('Mã người bệnh không hợp lệ'),
  stayId: z.string().uuid().optional(),
  medicalRecordId: z.string().uuid().optional(),
  executionRoomId: z.string().uuid().optional(),
  sign: z.boolean().optional().default(false),
  items: z.array(orderItemSchema).min(1, 'Cần ít nhất một y lệnh').max(30)
});

export const signOrdersSchema = z.object({
  orderIds: z.array(z.string().uuid()).min(1).max(50)
});

export const stopOrderSchema = z.object({
  reason: z.string().trim().min(3, 'Ghi lý do ngưng y lệnh').max(500)
});

export const patientOrdersQuerySchema = z.object({
  date: dateStr.optional()
});

export const worklistQuerySchema = z.object({
  scope: z.enum(['mine', 'department']).optional().default('mine'),
  date: dateStr.optional(),
  shift: z.enum(SHIFTS).optional(),
  search: z.string().trim().max(100).optional()
});

export const RIGHTS = ['patient', 'drug', 'dose', 'route', 'time'] as const;

const vitalsSchema = z
  .object({
    temperature: z.coerce.number().min(30).max(45).optional(),
    bloodPressureSystolic: z.coerce.number().positive().max(300).optional(),
    bloodPressureDiastolic: z.coerce.number().positive().max(200).optional(),
    heartRate: z.coerce.number().positive().max(300).optional(),
    spo2: z.coerce.number().min(0).max(100).optional(),
    respiratoryRate: z.coerce.number().positive().max(100).optional()
  })
  .optional();

export const performSchema = z.object({
  rightsChecked: z.array(z.enum(RIGHTS)).max(5).optional().default([]),
  vitals: vitalsSchema,
  notes: z.string().trim().max(1000).optional()
});

export const notDoneSchema = z.object({
  reason: z.string().trim().min(3, 'Ghi lý do không thực hiện được').max(500)
});

export const assignmentQuerySchema = z.object({
  date: dateStr.optional(),
  shift: z.enum(SHIFTS).optional(),
  departmentId: z.string().uuid().optional()
});

export const saveAssignmentsSchema = z.object({
  date: dateStr,
  shift: z.enum(SHIFTS),
  departmentId: z.string().uuid().optional(),
  assignments: z
    .array(
      z.object({
        roomId: z.string().uuid(),
        nurseIds: z.array(z.string().uuid()).max(10)
      })
    )
    .max(200)
});

export const copyAssignmentsSchema = z.object({
  date: dateStr,
  shift: z.enum(SHIFTS),
  departmentId: z.string().uuid().optional()
});

// ---------------------------------------------------------------------------
// DTO
// ---------------------------------------------------------------------------

const ORDER_INCLUDE = {
  orderedByDoctor: { select: { id: true, user: { select: { fullName: true } } } },
  department: { select: { id: true, name: true } },
  executionRoom: { select: { id: true, code: true, name: true } },
  administrations: { orderBy: { scheduledAt: 'asc' as const } }
} satisfies Prisma.MedicalOrderInclude;

type OrderRow = Prisma.MedicalOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;
type AdministrationRow = OrderRow['administrations'][number];

function toAdministrationDto(a: AdministrationRow) {
  return {
    id: a.id,
    orderId: a.orderId,
    scheduledAt: a.scheduledAt.toISOString(),
    status: a.status,
    performedAt: a.performedAt?.toISOString() ?? null,
    performedByName: a.performedByName,
    rightsCheck: (a.rightsCheck as Record<string, boolean> | null) ?? null,
    vitals: (a.vitals as VitalsData | null) ?? null,
    notes: a.notes,
    notDoneReason: a.notDoneReason,
    roomName: a.roomName,
    bedNumber: a.bedNumber
  };
}

export function toOrderDto(o: OrderRow) {
  const adms = o.administrations;
  return {
    id: o.id,
    orderCode: o.orderCode,
    patientId: o.patientId,
    stayId: o.stayId,
    medicalRecordId: o.medicalRecordId,
    treatmentSheetId: o.treatmentSheetId,
    departmentId: o.departmentId,
    departmentName: o.department.name,
    executionRoom: o.executionRoom,
    orderType: o.orderType,
    title: o.title,
    medicineId: o.medicineId,
    medicationName: o.medicationName,
    strength: o.strength,
    dose: o.dose,
    route: o.route,
    timesPerDay: o.timesPerDay,
    scheduleTimes: (o.scheduleTimes as string[]) ?? [],
    startDate: formatDateOnly(o.startDate),
    durationDays: o.durationDays,
    isStat: o.isStat,
    monitoringMinutes: o.monitoringMinutes,
    instructions: o.instructions,
    status: o.status,
    orderedByDoctorId: o.orderedByDoctorId,
    orderedByDoctorName: o.orderedByDoctor.user.fullName,
    signedAt: o.signedAt?.toISOString() ?? null,
    stoppedAt: o.stoppedAt?.toISOString() ?? null,
    stopReason: o.stopReason,
    createdAt: o.createdAt.toISOString(),
    progress: {
      total: adms.filter((a) => a.status !== 'CANCELLED').length,
      done: adms.filter((a) => a.status === 'DONE').length,
      notDone: adms.filter((a) => a.status === 'NOT_DONE').length,
      due: adms.filter((a) => a.status === 'DUE').length
    },
    administrations: adms.map(toAdministrationDto)
  };
}
export type MedicalOrderDto = ReturnType<typeof toOrderDto>;

// ---------------------------------------------------------------------------
// Vị trí người bệnh & điều dưỡng phụ trách
// ---------------------------------------------------------------------------

export interface PatientLocation {
  roomId: string;
  roomName: string;
  roomCode: string;
  bedNumber: string | null;
  departmentId: string;
}

/** Giường đang nằm → buồng, cho nhiều người bệnh cùng lúc. */
export async function currentBedLocations(db: Db, patientIds: string[]): Promise<Map<string, PatientLocation>> {
  const ids = [...new Set(patientIds)];
  if (ids.length === 0) return new Map();
  const beds = await db.bed.findMany({
    where: { currentPatientId: { in: ids } },
    select: {
      currentPatientId: true,
      bedNumber: true,
      departmentId: true,
      room: { select: { id: true, name: true, code: true } }
    }
  });
  return new Map(
    beds.map((b) => [
      b.currentPatientId!,
      {
        roomId: b.room.id,
        roomName: b.room.name,
        roomCode: b.room.code,
        bedNumber: b.bedNumber,
        departmentId: b.departmentId
      }
    ])
  );
}

/** Nơi thực hiện một y lệnh: phòng thực hiện (ngoại trú) hoặc buồng của giường đang nằm (nội trú). */
function orderLocation(
  order: { patientId: string; executionRoom: { id: string; code: string; name: string } | null; departmentId: string },
  beds: Map<string, PatientLocation>
): PatientLocation | null {
  if (order.executionRoom) {
    return {
      roomId: order.executionRoom.id,
      roomName: order.executionRoom.name,
      roomCode: order.executionRoom.code,
      bedNumber: null,
      departmentId: order.departmentId
    };
  }
  return beds.get(order.patientId) ?? null;
}

export interface ResponsibleNurses {
  location: PatientLocation | null;
  shiftDate: string;
  shift: ShiftCode;
  /** true = có điều dưỡng được phân công buồng; false = buồng chưa phân công, báo cả khoa */
  assigned: boolean;
  nurses: Array<{ nurseId: string; userId: string; fullName: string }>;
}

/**
 * Dò điều dưỡng phụ trách người bệnh tại thời điểm `at`:
 * người bệnh → giường → buồng (hoặc phòng thực hiện) → phân công ca.
 * Buồng chưa có ai được phân công thì trả về toàn bộ điều dưỡng của khoa thực hiện.
 */
export async function resolveResponsibleNurses(
  db: Db,
  order: { patientId: string; departmentId: string; executionRoom: { id: string; code: string; name: string } | null },
  at: Date = new Date()
): Promise<ResponsibleNurses> {
  const beds = order.executionRoom ? new Map<string, PatientLocation>() : await currentBedLocations(db, [order.patientId]);
  const location = orderLocation(order, beds);
  const { shiftDate, shift } = shiftOf(at);
  if (location) {
    const rows = await db.nurseShiftAssignment.findMany({
      where: { roomId: location.roomId, shiftDate: toDateOnly(shiftDate), shift },
      select: { nurse: { select: { id: true, userId: true, user: { select: { fullName: true, isActive: true } } } } }
    });
    const nurses = rows
      .filter((r) => r.nurse.user.isActive)
      .map((r) => ({ nurseId: r.nurse.id, userId: r.nurse.userId, fullName: r.nurse.user.fullName }));
    if (nurses.length > 0) return { location, shiftDate, shift, assigned: true, nurses };
  }
  const deptNurses = await db.nurse.findMany({
    where: { departmentId: location?.departmentId ?? order.departmentId, user: { isActive: true } },
    select: { id: true, userId: true, user: { select: { fullName: true } } }
  });
  return {
    location,
    shiftDate,
    shift,
    assigned: false,
    nurses: deptNurses.map((n) => ({ nurseId: n.id, userId: n.userId, fullName: n.user.fullName }))
  };
}

// ---------------------------------------------------------------------------
// Bác sĩ: ra, ký, ngưng y lệnh
// ---------------------------------------------------------------------------

export interface DoctorRef {
  id: string;
  userId: string;
  departmentId: string;
  fullName: string;
}

export async function getDoctor(db: Db, doctorUserId: string): Promise<DoctorRef> {
  const doctor = await db.doctor.findUnique({
    where: { userId: doctorUserId },
    select: { id: true, userId: true, departmentId: true, user: { select: { fullName: true } } }
  });
  if (!doctor) throw notFound('Không tìm thấy hồ sơ bác sĩ');
  return { id: doctor.id, userId: doctor.userId, departmentId: doctor.departmentId, fullName: doctor.user.fullName };
}

export interface OrderContext {
  patientId: string;
  stayId: string | null;
  medicalRecordId: string | null;
  treatmentSheetId: string | null;
  executionRoomId: string | null;
  departmentId: string;
}

/** Xác định bối cảnh y lệnh: nội trú (đợt điều trị) hay ngoại trú (hồ sơ khám + phòng thực hiện). */
async function resolveContext(
  db: Db,
  doctor: DoctorRef,
  input: { patientId: string; stayId?: string; medicalRecordId?: string; executionRoomId?: string }
): Promise<OrderContext> {
  let stayId = input.stayId ?? null;
  if (!stayId && !input.medicalRecordId) {
    const active = await db.inpatientStay.findFirst({
      where: { patientId: input.patientId, status: 'ACTIVE' },
      select: { id: true }
    });
    if (!active) throw badRequest('Người bệnh không nằm nội trú: cần gắn y lệnh với hồ sơ khám (medicalRecordId)');
    stayId = active.id;
  }

  if (stayId) {
    const stay = await db.inpatientStay.findUnique({
      where: { id: stayId },
      select: { id: true, patientId: true, status: true, departmentId: true }
    });
    if (!stay) throw notFound('Không tìm thấy đợt điều trị nội trú');
    if (stay.patientId !== input.patientId) throw badRequest('Đợt điều trị không thuộc người bệnh này');
    if (stay.status !== 'ACTIVE') throw conflict('Đợt nội trú đã kết thúc, không ra thêm y lệnh');
    return {
      patientId: stay.patientId,
      stayId: stay.id,
      medicalRecordId: null,
      treatmentSheetId: null,
      executionRoomId: null,
      departmentId: stay.departmentId
    };
  }

  const record = await db.medicalRecord.findUnique({
    where: { id: input.medicalRecordId! },
    select: { id: true, patientId: true, doctorId: true, appointment: { select: { status: true } } }
  });
  if (!record) throw notFound('Không tìm thấy hồ sơ khám');
  if (record.patientId !== input.patientId) throw badRequest('Hồ sơ khám không thuộc người bệnh này');
  if (record.doctorId !== doctor.id) throw forbidden('Chỉ bác sĩ khám lượt này mới ra y lệnh ngoại trú');
  if (['CANCELLED', 'NO_SHOW'].includes(record.appointment.status)) {
    throw conflict(`Không thể ra y lệnh cho lượt khám ở trạng thái ${record.appointment.status}`);
  }
  let departmentId = doctor.departmentId;
  let executionRoomId: string | null = null;
  if (input.executionRoomId) {
    const room = await db.room.findUnique({
      where: { id: input.executionRoomId },
      select: { id: true, departmentId: true, isActive: true, roomType: true }
    });
    if (!room || !room.isActive) throw notFound('Không tìm thấy phòng thực hiện');
    if (room.roomType !== 'PROCEDURE') throw badRequest('Phòng thực hiện phải là phòng thủ thuật / lưu theo dõi');
    departmentId = room.departmentId;
    executionRoomId = room.id;
  }
  return {
    patientId: record.patientId,
    stayId: null,
    medicalRecordId: record.id,
    treatmentSheetId: null,
    executionRoomId,
    departmentId
  };
}

function orderTitle(item: OrderItemInput, medicineName: string | null): string {
  if (item.title) return item.title;
  const name = item.medicationName || medicineName || 'Thuốc';
  return [name, item.strength, item.dose, item.route].filter(Boolean).join(' · ');
}

/** Tạo y lệnh trong giao dịch; `sign` = ký luôn (chuyển hiệu lực, sinh lần thực hiện, báo điều dưỡng). */
export async function createOrdersInTx(
  tx: Tx,
  doctor: DoctorRef,
  ctx: OrderContext,
  items: OrderItemInput[],
  sign: boolean
): Promise<string[]> {
  const medicineIds = [...new Set(items.map((i) => i.medicineId).filter((v): v is string => Boolean(v)))];
  const medicines = medicineIds.length
    ? await tx.medicine.findMany({
        where: { id: { in: medicineIds } },
        select: { id: true, name: true, genericName: true, contraindications: true }
      })
    : [];
  const medById = new Map(medicines.map((m) => [m.id, m]));
  const missing = medicineIds.filter((id) => !medById.has(id));
  if (missing.length) throw badRequest('Có thuốc không tồn tại trong danh mục', { missingMedicineIds: missing });

  if (medicines.length) {
    const patient = await tx.patient.findUnique({
      where: { id: ctx.patientId },
      select: { allergies: true, chronicConditions: true }
    });
    const blocked = checkPrescriptionAllergies(patient ?? { allergies: [], chronicConditions: [] }, medicines).filter(
      (w) => w.severity === 'HIGH'
    );
    if (blocked.length) {
      throw conflict(
        `Người bệnh dị ứng với thuốc trong y lệnh: ${blocked.map((w) => w.medicineName).join(', ')}`,
        { warnings: blocked },
        'ALLERGY_BLOCKED'
      );
    }
  }

  const today = getTodayDateString();
  const ids: string[] = [];
  for (const item of items) {
    const med = item.medicineId ? medById.get(item.medicineId) : undefined;
    const startDate = item.startDate ?? today;
    if (startDate < today) throw badRequest('Ngày bắt đầu y lệnh không được ở quá khứ');
    const times = [...new Set(item.scheduleTimes ?? [])].sort();
    const scheduleTimes = times.length > 0 ? times : item.timesPerDay && !item.isStat ? defaultScheduleTimes(item.timesPerDay) : [];
    const created = await tx.medicalOrder.create({
      data: {
        orderCode: generateHospitalCode('YL'),
        patientId: ctx.patientId,
        stayId: ctx.stayId,
        medicalRecordId: ctx.medicalRecordId,
        treatmentSheetId: ctx.treatmentSheetId,
        departmentId: ctx.departmentId,
        executionRoomId: ctx.executionRoomId,
        orderType: item.orderType,
        title: orderTitle(item, med?.name ?? null),
        medicineId: med?.id ?? null,
        medicationName: item.medicationName ?? med?.name ?? null,
        strength: item.strength,
        dose: item.dose,
        route: item.route,
        timesPerDay: item.timesPerDay ?? (scheduleTimes.length || null),
        scheduleTimes,
        startDate: toDateOnly(startDate),
        durationDays: item.durationDays,
        isStat: item.isStat,
        monitoringMinutes: item.monitoringMinutes ?? null,
        instructions: item.instructions,
        orderedByDoctorId: doctor.id
      },
      select: { id: true }
    });
    ids.push(created.id);
  }
  if (sign) await signOrdersInTx(tx, doctor, ids);
  return ids;
}

/** Sinh các lần thực hiện từ giờ dùng; y lệnh không có giờ (dùng ngay / khẩn) sinh một lần tại thời điểm ký. */
function buildAdministrationTimes(
  order: { startDate: Date; durationDays: number; scheduleTimes: unknown; isStat: boolean },
  signedAt: Date
): Date[] {
  const times = Array.isArray(order.scheduleTimes) ? (order.scheduleTimes as string[]) : [];
  const start = formatDateOnly(order.startDate);
  if (order.isStat || times.length === 0) {
    const at = vnDateTime(start, '00:00') > signedAt ? vnDateTime(start, '08:00') : signedAt;
    return [at];
  }
  // Liều đã quá giờ hơn 1 tiếng lúc ký thì không sinh (bác sĩ ra y lệnh muộn trong ngày)
  const graceStart = signedAt.getTime() - 3600_000;
  const out: Date[] = [];
  for (let d = 0; d < order.durationDays; d++) {
    const day = new Date(`${start}T00:00:00.000Z`);
    day.setUTCDate(day.getUTCDate() + d);
    const dayStr = day.toISOString().slice(0, 10);
    for (const t of times) {
      const at = vnDateTime(dayStr, t);
      if (at.getTime() >= graceStart) out.push(at);
    }
  }
  if (out.length === 0) out.push(signedAt);
  return out;
}

export async function signOrdersInTx(tx: Tx, doctor: DoctorRef, orderIds: string[]): Promise<void> {
  const orders = await tx.medicalOrder.findMany({
    where: { id: { in: orderIds } },
    include: {
      executionRoom: { select: { id: true, code: true, name: true } },
      patient: { select: { patientCode: true, user: { select: { fullName: true } } } }
    }
  });
  if (orders.length !== orderIds.length) throw notFound('Có y lệnh không tồn tại');
  for (const o of orders) {
    if (o.orderedByDoctorId !== doctor.id) throw forbidden('Chỉ bác sĩ ra y lệnh mới được ký y lệnh đó');
    if (o.status !== 'DRAFT') throw conflict(`Y lệnh ${o.orderCode} đã ký hoặc đã ngưng`);
  }

  const signedAt = new Date();
  const notifyByUser = new Map<string, { patient: string; titles: string[]; orderIds: string[]; assigned: boolean }>();
  for (const o of orders) {
    const signatureHash = crypto
      .createHash('sha256')
      .update(`${o.id}:${doctor.id}:${o.title}:${o.dose ?? ''}:${o.route ?? ''}:${signedAt.toISOString()}`)
      .digest('hex')
      .toUpperCase();
    await tx.medicalOrder.update({
      where: { id: o.id },
      data: { status: 'ACTIVE', signedAt, signatureHash }
    });
    const times = buildAdministrationTimes(o, signedAt);
    await tx.orderAdministration.createMany({
      data: times.map((scheduledAt) => ({ orderId: o.id, patientId: o.patientId, scheduledAt }))
    });

    // Báo điều dưỡng phụ trách buồng ở ca của lần thực hiện đầu tiên
    const responsible = await resolveResponsibleNurses(tx, o, times[0] < signedAt ? signedAt : times[0]);
    const patientLabel = `${o.patient.user.fullName} (${o.patient.patientCode})`;
    for (const n of responsible.nurses) {
      const entry = notifyByUser.get(n.userId) ?? {
        patient: patientLabel,
        titles: [],
        orderIds: [],
        assigned: responsible.assigned
      };
      entry.titles.push(o.title);
      entry.orderIds.push(o.id);
      notifyByUser.set(n.userId, entry);
    }
  }

  if (notifyByUser.size > 0) {
    await tx.notification.createMany({
      data: [...notifyByUser.entries()].map(([userId, e]) => ({
        userId,
        type: 'SYSTEM' as const,
        title: `Y lệnh mới • ${e.patient}`,
        message: `${doctor.fullName} ra ${e.titles.length} y lệnh: ${e.titles.slice(0, 3).join('; ')}${
          e.titles.length > 3 ? '…' : ''
        }${e.assigned ? '' : ' (buồng chưa được phân công, gửi cả khoa)'}`,
        payload: { kind: 'NURSING_ORDER', orderIds: e.orderIds }
      }))
    });
  }
}

export async function createOrders(doctorUserId: string, input: z.infer<typeof createOrdersSchema>) {
  return prisma.$transaction(async (tx) => {
    const doctor = await getDoctor(tx, doctorUserId);
    const ctx = await resolveContext(tx, doctor, input);
    const ids = await createOrdersInTx(tx, doctor, ctx, input.items, input.sign);
    const rows = await tx.medicalOrder.findMany({ where: { id: { in: ids } }, include: ORDER_INCLUDE, orderBy: { createdAt: 'asc' } });
    return rows.map(toOrderDto);
  });
}

export async function signOrders(doctorUserId: string, input: z.infer<typeof signOrdersSchema>) {
  return prisma.$transaction(async (tx) => {
    const doctor = await getDoctor(tx, doctorUserId);
    await signOrdersInTx(tx, doctor, input.orderIds);
    const rows = await tx.medicalOrder.findMany({ where: { id: { in: input.orderIds } }, include: ORDER_INCLUDE });
    return rows.map(toOrderDto);
  });
}

/** Ngưng y lệnh (hoặc hủy y lệnh nháp). Các lần chưa làm chuyển sang đã hủy. Sửa y lệnh = ngưng rồi ra y lệnh mới. */
export async function stopOrder(doctorUserId: string, orderId: string, input: z.infer<typeof stopOrderSchema>) {
  return prisma.$transaction(async (tx) => {
    const doctor = await getDoctor(tx, doctorUserId);
    await tx.$queryRaw`SELECT id FROM y_lenh WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.medicalOrder.findUnique({ where: { id: orderId } });
    if (!order) throw notFound('Không tìm thấy y lệnh');
    const sameTeam = order.stayId !== null || order.orderedByDoctorId === doctor.id;
    if (!sameTeam) throw forbidden('Chỉ bác sĩ ra y lệnh mới được ngưng y lệnh ngoại trú');
    if (!['DRAFT', 'ACTIVE'].includes(order.status)) throw conflict('Y lệnh đã kết thúc, không thể ngưng');
    const now = new Date();
    await tx.medicalOrder.update({
      where: { id: orderId },
      data: {
        status: order.status === 'DRAFT' ? 'CANCELLED' : 'STOPPED',
        stoppedAt: now,
        stoppedByUserId: doctor.userId,
        stopReason: input.reason
      }
    });
    await tx.orderAdministration.updateMany({
      where: { orderId, status: 'DUE' },
      data: { status: 'CANCELLED', notes: `Bác sĩ ngưng y lệnh: ${input.reason}` }
    });
    if (order.medicalRecordId) await completeVisitIfOrdersFinished(tx, order.medicalRecordId);
    const row = await tx.medicalOrder.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
    return toOrderDto(row);
  });
}

/** Y lệnh của người bệnh (mới nhất trước), kèm vị trí và điều dưỡng đang phụ trách. */
export async function listPatientOrders(patientId: string, query: z.infer<typeof patientOrdersQuerySchema>) {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: { id: true, patientCode: true, user: { select: { fullName: true } } }
  });
  if (!patient) throw notFound('Không tìm thấy người bệnh');
  const where: Prisma.MedicalOrderWhereInput = { patientId };
  if (query.date) {
    const d = toDateOnly(query.date);
    where.startDate = { lte: d };
  }
  const rows = await prisma.medicalOrder.findMany({
    where,
    include: ORDER_INCLUDE,
    orderBy: [{ createdAt: 'desc' }],
    take: 200
  });
  const orders = rows
    .map(toOrderDto)
    .filter((o) => {
      if (!query.date) return true;
      const end = new Date(`${o.startDate}T00:00:00.000Z`);
      end.setUTCDate(end.getUTCDate() + o.durationDays - 1);
      return end.toISOString().slice(0, 10) >= query.date;
    });
  const active = rows.find((r) => r.status === 'ACTIVE') ?? rows[0];
  const responsible = active ? await resolveResponsibleNurses(prisma, active) : null;
  return {
    patient: { id: patient.id, patientCode: patient.patientCode, fullName: patient.user.fullName },
    responsible: responsible
      ? {
          location: responsible.location,
          shift: responsible.shift,
          shiftLabel: SHIFT_LABELS[responsible.shift],
          assigned: responsible.assigned,
          nurses: responsible.assigned ? responsible.nurses.map((n) => n.fullName) : []
        }
      : null,
    orders
  };
}

export async function listProcedureRooms() {
  const rows = await prisma.room.findMany({
    where: { roomType: 'PROCEDURE', isActive: true },
    select: { id: true, code: true, name: true, floor: true, department: { select: { id: true, name: true } } },
    orderBy: { code: 'asc' }
  });
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    floor: r.floor,
    departmentId: r.department.id,
    departmentName: r.department.name
  }));
}

// ---------------------------------------------------------------------------
// Hồ sơ khám ngoại trú: y lệnh nhập kèm bệnh án
// ---------------------------------------------------------------------------

/** Y lệnh điều dưỡng gửi kèm bệnh án (dạng cũ) → tạo y lệnh nháp; ký khi công bố bệnh án. */
export async function addRecordOrdersInTx(
  tx: Tx,
  doctorId: string,
  record: { id: string; patientId: string },
  legacyItems: Array<{
    id?: string;
    title: string;
    medicationName?: string | null;
    dosage?: string | null;
    monitoringMinutes?: number | null;
    instructions?: string | null;
  }>
): Promise<void> {
  const existing = await tx.medicalOrder.findMany({
    where: { medicalRecordId: record.id },
    select: { id: true, status: true }
  });
  const keepIds = new Set(legacyItems.map((i) => i.id).filter(Boolean));
  // Y lệnh nháp bị bỏ khỏi danh sách thì hủy
  const dropped = existing.filter((o) => o.status === 'DRAFT' && !keepIds.has(o.id)).map((o) => o.id);
  if (dropped.length) await tx.medicalOrder.deleteMany({ where: { id: { in: dropped } } });
  if (legacyItems.length === 0) return;
  const existingIds = new Set(existing.map((o) => o.id));
  const fresh = legacyItems.filter((i) => !i.id || !existingIds.has(i.id));
  if (fresh.length === 0) return;
  const doctor = await tx.doctor.findUniqueOrThrow({
    where: { id: doctorId },
    select: { id: true, userId: true, departmentId: true, user: { select: { fullName: true } } }
  });
  const procedureRoom = await tx.room.findFirst({
    where: { roomType: 'PROCEDURE', isActive: true, departmentId: doctor.departmentId },
    select: { id: true, departmentId: true }
  });
  await createOrdersInTx(
    tx,
    { id: doctor.id, userId: doctor.userId, departmentId: doctor.departmentId, fullName: doctor.user.fullName },
    {
      patientId: record.patientId,
      stayId: null,
      medicalRecordId: record.id,
      treatmentSheetId: null,
      executionRoomId: procedureRoom?.id ?? null,
      departmentId: procedureRoom?.departmentId ?? doctor.departmentId
    },
    fresh.map((i) => ({
      orderType: i.medicationName ? 'MEDICATION' : 'MONITORING',
      title: i.title,
      medicineId: null,
      medicationName: i.medicationName ?? null,
      strength: null,
      dose: i.dosage ?? (i.medicationName ? 'Theo hướng dẫn' : null),
      route: i.medicationName ? 'Uống' : null,
      timesPerDay: null,
      scheduleTimes: [],
      durationDays: 1,
      isStat: true,
      monitoringMinutes: i.monitoringMinutes ?? null,
      instructions: i.instructions ?? null
    })),
    false
  );
}

/** Khi công bố bệnh án: ký các y lệnh nháp của hồ sơ. Trả về số lần thực hiện còn chờ. */
export async function signRecordOrdersInTx(tx: Tx, doctorId: string, recordId: string): Promise<number> {
  const drafts = await tx.medicalOrder.findMany({
    where: { medicalRecordId: recordId, status: 'DRAFT', orderedByDoctorId: doctorId },
    select: { id: true }
  });
  if (drafts.length) {
    const doctor = await tx.doctor.findUniqueOrThrow({
      where: { id: doctorId },
      select: { id: true, userId: true, departmentId: true, user: { select: { fullName: true } } }
    });
    await signOrdersInTx(
      tx,
      { id: doctor.id, userId: doctor.userId, departmentId: doctor.departmentId, fullName: doctor.user.fullName },
      drafts.map((d) => d.id)
    );
  }
  return tx.orderAdministration.count({
    where: { status: 'DUE', order: { medicalRecordId: recordId, status: 'ACTIVE' } }
  });
}

/** Đếm y lệnh theo hồ sơ khám (cho danh sách người bệnh của bác sĩ). */
export async function countOrdersByRecord(recordIds: string[]) {
  const map = new Map<string, { total: number; pending: number }>();
  if (recordIds.length === 0) return map;
  const rows = await prisma.medicalOrder.findMany({
    where: { medicalRecordId: { in: recordIds }, status: { notIn: ['CANCELLED'] } },
    select: { medicalRecordId: true, status: true }
  });
  for (const r of rows) {
    const e = map.get(r.medicalRecordId!) ?? { total: 0, pending: 0 };
    e.total += 1;
    if (r.status === 'ACTIVE' || r.status === 'DRAFT') e.pending += 1;
    map.set(r.medicalRecordId!, e);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Điều dưỡng: bảng thực hiện y lệnh
// ---------------------------------------------------------------------------

async function getNurse(db: Db, nurseUserId: string) {
  const nurse = await db.nurse.findUnique({
    where: { userId: nurseUserId },
    select: {
      id: true,
      userId: true,
      departmentId: true,
      position: true,
      user: { select: { fullName: true } },
      department: { select: { name: true } }
    }
  });
  if (!nurse) throw forbidden('Tài khoản không có hồ sơ điều dưỡng');
  return nurse;
}

/**
 * Bảng thực hiện y lệnh của một ca. `mine` = các buồng điều dưỡng được phân công trong ca;
 * `department` = cả khoa (hỗ trợ đồng nghiệp). Gồm cả lần chưa làm của các ca trước (quá giờ) trong 24 giờ.
 */
export async function getWorklist(nurseUserId: string, query: z.infer<typeof worklistQuerySchema>) {
  const nurse = await getNurse(prisma, nurseUserId);
  const current = shiftOf(new Date());
  const shiftDate = query.date ?? current.shiftDate;
  const shift = (query.shift ?? (query.date ? 'MORNING' : current.shift)) as ShiftCode;
  const { start, end } = shiftWindow(shiftDate, shift);
  const overdueFrom = new Date(start.getTime() - 24 * 3600_000);

  const myAssignments = await prisma.nurseShiftAssignment.findMany({
    where: { nurseId: nurse.id, shiftDate: toDateOnly(shiftDate), shift },
    select: { room: { select: { id: true, code: true, name: true } } }
  });
  const myRoomIds = new Set(myAssignments.map((a) => a.room.id));
  const assignedRoomIds = new Set(
    (
      await prisma.nurseShiftAssignment.findMany({
        where: { departmentId: nurse.departmentId, shiftDate: toDateOnly(shiftDate), shift },
        select: { roomId: true }
      })
    ).map((a) => a.roomId)
  );

  const adms = await prisma.orderAdministration.findMany({
    where: {
      order: { departmentId: nurse.departmentId, status: { in: ['ACTIVE', 'STOPPED', 'COMPLETED'] } },
      OR: [
        { scheduledAt: { gte: start, lt: end } },
        { status: 'DUE', scheduledAt: { gte: overdueFrom, lt: start } }
      ]
    },
    include: {
      order: {
        include: {
          orderedByDoctor: { select: { user: { select: { fullName: true } } } },
          executionRoom: { select: { id: true, code: true, name: true } },
          patient: {
            select: {
              id: true,
              patientCode: true,
              dateOfBirth: true,
              gender: true,
              allergies: true,
              user: { select: { fullName: true } }
            }
          },
          stay: { select: { careLevel: true, stayCode: true } }
        }
      }
    },
    orderBy: { scheduledAt: 'asc' },
    take: 1000
  });

  const beds = await currentBedLocations(
    prisma,
    adms.filter((a) => !a.order.executionRoom).map((a) => a.order.patientId)
  );
  const q = query.search?.trim().toLowerCase();
  const now = Date.now();

  type Group = {
    roomId: string | null;
    roomCode: string | null;
    roomName: string;
    mine: boolean;
    assigned: boolean;
    patients: Map<string, {
      patientId: string;
      patientCode: string;
      patientName: string;
      gender: string | null;
      dateOfBirth: string | null;
      bedNumber: string | null;
      careLevel: number | null;
      allergies: unknown;
      items: unknown[];
    }>;
  };
  const groups = new Map<string, Group>();
  for (const a of adms) {
    const loc = orderLocation(a.order, beds);
    const roomKey = loc?.roomId ?? 'none';
    const mine = loc ? myRoomIds.has(loc.roomId) : false;
    if (query.scope === 'mine' && !mine) continue;
    if (q) {
      const hay = `${a.order.patient.user.fullName} ${a.order.patient.patientCode} ${a.order.title} ${
        a.order.medicationName ?? ''
      } ${loc?.roomName ?? ''} ${
        loc?.bedNumber ?? ''
      }`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const g =
      groups.get(roomKey) ??
      ({
        roomId: loc?.roomId ?? null,
        roomCode: loc?.roomCode ?? null,
        roomName: loc?.roomName ?? 'Chưa xếp giường',
        mine,
        assigned: loc ? assignedRoomIds.has(loc.roomId) : false,
        patients: new Map()
      } as Group);
    groups.set(roomKey, g);
    const p = a.order.patient;
    const entry = g.patients.get(p.id) ?? {
      patientId: p.id,
      patientCode: p.patientCode,
      patientName: p.user.fullName,
      gender: p.gender,
      dateOfBirth: p.dateOfBirth ? formatDateOnly(p.dateOfBirth) : null,
      bedNumber: loc?.bedNumber ?? null,
      careLevel: a.order.stay?.careLevel ?? null,
      allergies: p.allergies,
      items: []
    };
    entry.items.push({
      ...toAdministrationDto(a),
      overdue: a.status === 'DUE' && a.scheduledAt.getTime() < now,
      order: {
        id: a.order.id,
        orderCode: a.order.orderCode,
        orderType: a.order.orderType,
        title: a.order.title,
        medicationName: a.order.medicationName,
        strength: a.order.strength,
        dose: a.order.dose,
        route: a.order.route,
        instructions: a.order.instructions,
        monitoringMinutes: a.order.monitoringMinutes,
        isStat: a.order.isStat,
        status: a.order.status,
        stopReason: a.order.stopReason,
        orderedByDoctorName: a.order.orderedByDoctor.user.fullName,
        medicalRecordId: a.order.medicalRecordId,
        stayCode: a.order.stay?.stayCode ?? null
      }
    });
    g.patients.set(p.id, entry);
  }

  const rooms = [...groups.values()]
    .map((g) => ({ ...g, patients: [...g.patients.values()].sort((x, y) => (x.bedNumber ?? '').localeCompare(y.bedNumber ?? '')) }))
    .sort((x, y) => Number(y.mine) - Number(x.mine) || (x.roomCode ?? 'zz').localeCompare(y.roomCode ?? 'zz'));
  const all = rooms.flatMap((r) => r.patients.flatMap((p) => p.items as Array<{ status: string; overdue: boolean }>));
  return {
    nurse: {
      id: nurse.id,
      fullName: nurse.user.fullName,
      departmentId: nurse.departmentId,
      departmentName: nurse.department.name,
      isHeadNurse: nurse.position === 'HEAD'
    },
    shiftDate,
    shift,
    shiftLabel: SHIFT_LABELS[shift],
    isCurrentShift: shiftDate === current.shiftDate && shift === current.shift,
    scope: query.scope,
    myRooms: myAssignments.map((a) => a.room),
    counts: {
      due: all.filter((i) => i.status === 'DUE').length,
      overdue: all.filter((i) => i.overdue).length,
      done: all.filter((i) => i.status === 'DONE').length,
      notDone: all.filter((i) => i.status === 'NOT_DONE').length
    },
    rooms
  };
}

async function loadAdministrationForNurse(tx: Tx, nurseUserId: string, administrationId: string) {
  const nurse = await getNurse(tx, nurseUserId);
  await tx.$queryRaw`SELECT id FROM lan_thuc_hien_y_lenh WHERE id = ${administrationId} FOR UPDATE`;
  const adm = await tx.orderAdministration.findUnique({
    where: { id: administrationId },
    include: {
      order: {
        include: {
          executionRoom: { select: { id: true, code: true, name: true } },
          patient: { select: { userId: true, patientCode: true, user: { select: { fullName: true } } } }
        }
      }
    }
  });
  if (!adm) throw notFound('Không tìm thấy lần thực hiện y lệnh');
  if (adm.order.departmentId !== nurse.departmentId) {
    throw forbidden('Y lệnh thuộc khoa khác, điều dưỡng không thực hiện được');
  }
  if (adm.status !== 'DUE') throw conflict('Lần thực hiện này đã được ghi nhận trước đó');
  if (adm.order.status !== 'ACTIVE') throw conflict('Y lệnh đã ngưng hoặc chưa được ký, không thực hiện');
  const beds = await currentBedLocations(tx, [adm.order.patientId]);
  const loc = orderLocation(adm.order, beds);
  return { nurse, adm, loc };
}

/** Ghi nhận đã thực hiện một lần y lệnh (kèm kiểm tra 5 đúng). */
export async function performAdministration(
  nurseUserId: string,
  administrationId: string,
  input: z.infer<typeof performSchema>
) {
  return prisma.$transaction(async (tx) => {
    const { nurse, adm, loc } = await loadAdministrationForNurse(tx, nurseUserId, administrationId);
    const checked = new Set(input.rightsChecked);
    const required = adm.order.orderType === 'MEDICATION' ? RIGHTS : (['patient'] as const);
    const missing = required.filter((r) => !checked.has(r));
    if (missing.length) {
      throw badRequest('Chưa kiểm tra đủ trước khi thực hiện', { missingRights: missing }, 'RIGHTS_NOT_CHECKED');
    }
    const now = new Date();
    const vitals = input.vitals && Object.keys(input.vitals).length > 0 ? input.vitals : null;
    await tx.orderAdministration.update({
      where: { id: adm.id },
      data: {
        status: 'DONE',
        performedAt: now,
        performedByNurseId: nurse.id,
        performedByName: nurse.user.fullName,
        rightsCheck: Object.fromEntries(RIGHTS.map((r) => [r, checked.has(r)])),
        vitals: vitals ?? undefined,
        notes: input.notes || null,
        roomName: loc?.roomName ?? null,
        bedNumber: loc?.bedNumber ?? null
      }
    });

    if (adm.order.medicalRecordId && vitals) {
      await appendVisitVitals(tx, adm.order.medicalRecordId, nurse, vitals, input.notes);
    }
    await completeOrderIfFinished(tx, adm.orderId);
    let visitCompleted = false;
    if (adm.order.medicalRecordId) visitCompleted = await completeVisitIfOrdersFinished(tx, adm.order.medicalRecordId);
    const updated = await tx.orderAdministration.findUniqueOrThrow({ where: { id: adm.id } });
    return { administration: toAdministrationDto(updated), visitCompleted };
  });
}

/** Không thực hiện được (người bệnh từ chối, vắng, nôn…): ghi lý do và báo bác sĩ ra y lệnh. */
export async function markNotDone(nurseUserId: string, administrationId: string, input: z.infer<typeof notDoneSchema>) {
  return prisma.$transaction(async (tx) => {
    const { nurse, adm, loc } = await loadAdministrationForNurse(tx, nurseUserId, administrationId);
    await tx.orderAdministration.update({
      where: { id: adm.id },
      data: {
        status: 'NOT_DONE',
        performedAt: new Date(),
        performedByNurseId: nurse.id,
        performedByName: nurse.user.fullName,
        notDoneReason: input.reason,
        roomName: loc?.roomName ?? null,
        bedNumber: loc?.bedNumber ?? null
      }
    });
    const doctor = await tx.doctor.findUnique({ where: { id: adm.order.orderedByDoctorId }, select: { userId: true } });
    if (doctor) {
      await tx.notification.create({
        data: {
          userId: doctor.userId,
          type: 'SYSTEM',
          title: `Y lệnh chưa thực hiện được • ${adm.order.patient.user.fullName}`,
          message: `${nurse.user.fullName}: "${adm.order.title}" lúc ${vnParts(adm.scheduledAt).hour
            .toString()
            .padStart(2, '0')}:${vnParts(adm.scheduledAt).minute.toString().padStart(2, '0')} không thực hiện được. Lý do: ${input.reason}`,
          payload: { kind: 'NURSING_ORDER_NOT_DONE', orderId: adm.orderId, administrationId: adm.id }
        }
      });
    }
    await completeOrderIfFinished(tx, adm.orderId);
    let visitCompleted = false;
    if (adm.order.medicalRecordId) visitCompleted = await completeVisitIfOrdersFinished(tx, adm.order.medicalRecordId);
    const updated = await tx.orderAdministration.findUniqueOrThrow({ where: { id: adm.id } });
    return { administration: toAdministrationDto(updated), visitCompleted };
  });
}

async function completeOrderIfFinished(tx: Tx, orderId: string) {
  const remaining = await tx.orderAdministration.count({ where: { orderId, status: 'DUE' } });
  if (remaining === 0) {
    await tx.medicalOrder.updateMany({ where: { id: orderId, status: 'ACTIVE' }, data: { status: 'COMPLETED' } });
  }
}

/** Ngoại trú: xong mọi y lệnh của hồ sơ đã công bố thì hoàn tất lượt khám và báo người bệnh. */
async function completeVisitIfOrdersFinished(tx: Tx, medicalRecordId: string): Promise<boolean> {
  const record = await tx.medicalRecord.findUnique({
    where: { id: medicalRecordId },
    select: {
      id: true,
      status: true,
      appointmentId: true,
      patient: { select: { userId: true } },
      appointment: { select: { appointmentCode: true, status: true, startedAt: true } }
    }
  });
  if (!record || record.status !== 'PUBLISHED' || record.appointment.status === 'COMPLETED') return false;
  const pending = await tx.orderAdministration.count({
    where: { status: 'DUE', order: { medicalRecordId, status: 'ACTIVE' } }
  });
  const drafts = await tx.medicalOrder.count({ where: { medicalRecordId, status: 'DRAFT' } });
  if (pending > 0 || drafts > 0) return false;
  const now = new Date();
  await tx.appointment.update({
    where: { id: record.appointmentId },
    data: { status: 'COMPLETED', completedAt: now, startedAt: record.appointment.startedAt ?? now, clinicalStage: 'COMPLETED' }
  });
  await tx.notification.create({
    data: {
      userId: record.patient.userId,
      type: 'SYSTEM',
      title: `Hoàn tất quy trình khám • ${record.appointment.appointmentCode}`,
      message: 'Điều dưỡng đã thực hiện xong y lệnh tại chỗ. Lượt khám của bạn đã chuyển sang trạng thái Hoàn tất.',
      payload: { appointmentId: record.appointmentId, medicalRecordId, status: 'COMPLETED' }
    }
  });
  return true;
}

/** Ngoại trú: sinh hiệu đo lại sau y lệnh được nối vào lịch sử sinh hiệu của lượt khám. */
async function appendVisitVitals(
  tx: Tx,
  medicalRecordId: string,
  nurse: { id: string; user: { fullName: string } },
  vitals: VitalsData,
  note?: string
) {
  const record = await tx.medicalRecord.findUnique({
    where: { id: medicalRecordId },
    select: { appointmentId: true, appointment: { select: { triageData: true } } }
  });
  if (!record) return;
  const prev = parseTriageData(record.appointment.triageData);
  const nowIso = new Date().toISOString();
  const history: VitalsHistoryEntry[] = [
    ...(prev?.vitalsHistory || []),
    { recordedAt: nowIso, recordedByName: nurse.user.fullName, note: note || 'Đo lại sinh hiệu sau thực hiện y lệnh', vitals }
  ];
  const triage: TriageDataJson = {
    id: prev?.id || record.appointmentId,
    nurseId: prev?.nurseId || nurse.id,
    nurseName: prev?.nurseName || nurse.user.fullName,
    vitals: { ...(prev?.vitals || {}), ...vitals },
    vitalsHistory: history,
    checklistData: prev?.checklistData || {
      bhytVerified: true,
      identityVerified: true,
      allergyScreened: true,
      consentSigned: true
    },
    triageNotes: prev?.triageNotes ?? null,
    recordedAt: prev?.recordedAt || nowIso
  };
  await tx.appointment.update({
    where: { id: record.appointmentId },
    data: { triageData: triage as unknown as Prisma.InputJsonValue }
  });
}

// ---------------------------------------------------------------------------
// Điều dưỡng trưởng: phân công buồng theo ca
// ---------------------------------------------------------------------------

async function resolveAssignmentDepartment(nurseUserId: string, departmentId?: string) {
  const nurse = await getNurse(prisma, nurseUserId);
  const dept = departmentId ?? nurse.departmentId;
  return { nurse, dept, canEdit: nurse.position === 'HEAD' && dept === nurse.departmentId };
}

/** Bảng phân công của một ca: các buồng nội trú + phòng thủ thuật của khoa, ai đang phụ trách. */
export async function getShiftAssignments(nurseUserId: string, query: z.infer<typeof assignmentQuerySchema>) {
  const { dept, canEdit } = await resolveAssignmentDepartment(nurseUserId, query.departmentId);
  const current = shiftOf(new Date());
  const shiftDate = query.date ?? current.shiftDate;
  const shift = (query.shift ?? (query.date ? 'MORNING' : current.shift)) as ShiftCode;

  const [department, rooms, nurses, rows] = await Promise.all([
    prisma.department.findUnique({ where: { id: dept }, select: { id: true, name: true } }),
    prisma.room.findMany({
      where: { departmentId: dept, isActive: true, roomType: { in: ['INPATIENT_WARD', 'PROCEDURE'] } },
      select: {
        id: true,
        code: true,
        name: true,
        roomType: true,
        floor: true,
        beds: { where: { status: 'OCCUPIED' }, select: { currentPatientId: true } }
      },
      orderBy: { code: 'asc' }
    }),
    prisma.nurse.findMany({
      where: { departmentId: dept, user: { isActive: true } },
      select: { id: true, nurseCode: true, position: true, user: { select: { fullName: true } } },
      orderBy: { nurseCode: 'asc' }
    }),
    prisma.nurseShiftAssignment.findMany({
      where: { departmentId: dept, shiftDate: toDateOnly(shiftDate), shift },
      select: { roomId: true, nurseId: true }
    })
  ]);
  if (!department) throw notFound('Không tìm thấy khoa');

  const occupiedIds = rooms.flatMap((r) => r.beds.map((b) => b.currentPatientId!)).filter(Boolean);
  const stays = occupiedIds.length
    ? await prisma.inpatientStay.findMany({
        where: { patientId: { in: occupiedIds }, status: 'ACTIVE' },
        select: { patientId: true, careLevel: true }
      })
    : [];
  const careByPatient = new Map(stays.map((s) => [s.patientId, s.careLevel]));
  const nursesByRoom = new Map<string, string[]>();
  for (const r of rows) nursesByRoom.set(r.roomId, [...(nursesByRoom.get(r.roomId) ?? []), r.nurseId]);

  const roomDtos = rooms.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    roomType: r.roomType,
    floor: r.floor,
    occupiedBeds: r.beds.length,
    careLevel1: r.beds.filter((b) => careByPatient.get(b.currentPatientId!) === 1).length,
    nurseIds: nursesByRoom.get(r.id) ?? []
  }));
  return {
    departmentId: department.id,
    departmentName: department.name,
    shiftDate,
    shift,
    shiftLabel: SHIFT_LABELS[shift],
    canEdit,
    rooms: roomDtos,
    nurses: nurses.map((n) => {
      const mine = roomDtos.filter((r) => r.nurseIds.includes(n.id));
      return {
        id: n.id,
        nurseCode: n.nurseCode,
        fullName: n.user.fullName,
        position: n.position,
        roomCount: mine.length,
        patientCount: mine.reduce((s, r) => s + r.occupiedBeds, 0),
        careLevel1Count: mine.reduce((s, r) => s + r.careLevel1, 0)
      };
    }),
    unassignedRooms: roomDtos.filter((r) => r.nurseIds.length === 0 && (r.occupiedBeds > 0 || r.roomType === 'PROCEDURE')).length
  };
}

async function assertHeadNurse(nurseUserId: string, departmentId?: string) {
  const { nurse, dept, canEdit } = await resolveAssignmentDepartment(nurseUserId, departmentId);
  if (!canEdit) throw forbidden('Chỉ điều dưỡng trưởng của khoa mới được phân công ca');
  return { nurse, dept };
}

/** Lưu toàn bộ phân công của một ca (thay thế phân công cũ của ca đó). */
export async function saveShiftAssignments(nurseUserId: string, input: z.infer<typeof saveAssignmentsSchema>) {
  const { dept } = await assertHeadNurse(nurseUserId, input.departmentId);
  const roomIds = input.assignments.map((a) => a.roomId);
  const nurseIds = [...new Set(input.assignments.flatMap((a) => a.nurseIds))];
  const [rooms, nurses] = await Promise.all([
    prisma.room.findMany({ where: { id: { in: roomIds } }, select: { id: true, departmentId: true } }),
    prisma.nurse.findMany({ where: { id: { in: nurseIds } }, select: { id: true, departmentId: true } })
  ]);
  if (rooms.length !== new Set(roomIds).size || rooms.some((r) => r.departmentId !== dept)) {
    throw badRequest('Chỉ phân công được buồng thuộc khoa của mình');
  }
  if (nurses.length !== nurseIds.length || nurses.some((n) => n.departmentId !== dept)) {
    throw badRequest('Chỉ phân công được điều dưỡng thuộc khoa của mình');
  }
  const shiftDate = toDateOnly(input.date);
  await prisma.$transaction(async (tx) => {
    await tx.nurseShiftAssignment.deleteMany({ where: { departmentId: dept, shiftDate, shift: input.shift } });
    const data = input.assignments.flatMap((a) =>
      [...new Set(a.nurseIds)].map((nurseId) => ({
        departmentId: dept,
        shiftDate,
        shift: input.shift,
        roomId: a.roomId,
        nurseId,
        assignedByUserId: nurseUserId
      }))
    );
    if (data.length) await tx.nurseShiftAssignment.createMany({ data });
  });
  return getShiftAssignments(nurseUserId, { date: input.date, shift: input.shift, departmentId: dept });
}

/** Chép phân công của ca liền trước sang ca này. */
export async function copyPreviousShift(nurseUserId: string, input: z.infer<typeof copyAssignmentsSchema>) {
  const { dept } = await assertHeadNurse(nurseUserId, input.departmentId);
  const prev = previousShift(input.date, input.shift);
  const rows = await prisma.nurseShiftAssignment.findMany({
    where: { departmentId: dept, shiftDate: toDateOnly(prev.shiftDate), shift: prev.shift },
    select: { roomId: true, nurseId: true }
  });
  if (rows.length === 0) throw badRequest(`Ca trước (${SHIFT_LABELS[prev.shift]} ngày ${prev.shiftDate}) chưa có phân công`);
  const byRoom = new Map<string, string[]>();
  for (const r of rows) byRoom.set(r.roomId, [...(byRoom.get(r.roomId) ?? []), r.nurseId]);
  return saveShiftAssignments(nurseUserId, {
    date: input.date,
    shift: input.shift,
    departmentId: dept,
    assignments: [...byRoom.entries()].map(([roomId, nurseIds]) => ({ roomId, nurseIds }))
  });
}

/** Y lệnh của một đợt nội trú (7 ngày gần nhất) kèm điều dưỡng đang phụ trách người bệnh. */
export async function listStayOrders(stay: { id: string; patientId: string; departmentId: string }) {
  const since = new Date(Date.now() - 7 * 86400_000);
  const rows = await prisma.medicalOrder.findMany({
    where: { stayId: stay.id, OR: [{ status: { in: ['DRAFT', 'ACTIVE'] } }, { updatedAt: { gte: since } }] },
    include: ORDER_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 200
  });
  const responsible = await resolveResponsibleNurses(prisma, {
    patientId: stay.patientId,
    departmentId: stay.departmentId,
    executionRoom: null
  });
  return {
    orders: rows.map(toOrderDto),
    responsible: {
      location: responsible.location,
      shift: responsible.shift,
      shiftLabel: SHIFT_LABELS[responsible.shift],
      assigned: responsible.assigned,
      nurses: responsible.assigned ? responsible.nurses.map((n) => n.fullName) : []
    }
  };
}

/** "2 lần/ngày", "x3", "3 lan" → 2, 3, 3 */
export function parseTimesPerDay(text?: string | null): number | null {
  if (!text) return null;
  const m = text.match(/(\d+)\s*(lần|lan|l\/|x)/i) ?? text.match(/x\s*(\d+)/i);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 24 ? n : null;
}
