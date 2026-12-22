import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { recordAuditEvent } from '../authz/audit';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import * as orderService from './medical-order.service';
import { generateHospitalCode } from '../utils/codes';
import { getTodayDateString } from '../utils/date';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { parseBedSegments } from './billing.service';

/**
 * Nghiệp vụ nội trú hằng ngày:
 *  - Điều dưỡng: cấp chăm sóc, phiếu chăm sóc theo ca, bàn giao ca.
 *  - Bác sĩ: tờ điều trị hằng ngày, giấy ra viện (tóm tắt hồ sơ bệnh án).
 *  - Bệnh nhân: xem giấy ra viện đã ký.
 * Căn cứ: Thông tư 31/2021/TT-BYT (hoạt động điều dưỡng), Thông tư 32/2023/TT-BYT (hồ sơ bệnh án).
 */

export const SHIFTS = ['MORNING', 'AFTERNOON', 'NIGHT'] as const;
export type Shift = (typeof SHIFTS)[number];
export const SHIFT_LABELS: Record<Shift, string> = {
  MORNING: 'Ca sáng (7h–14h)',
  AFTERNOON: 'Ca chiều (14h–21h)',
  NIGHT: 'Ca đêm (21h–7h)'
};
export const CARE_LEVEL_LABELS: Record<number, string> = {
  1: 'Cấp I — phụ thuộc hoàn toàn, điều dưỡng thực hiện toàn bộ chăm sóc',
  2: 'Cấp II — phụ thuộc một phần, cần hỗ trợ',
  3: 'Cấp III — tự thực hiện được, điều dưỡng hướng dẫn và theo dõi'
};
export const DISCHARGE_OUTCOMES = ['KHOI', 'DO', 'KHONG_DOI', 'NANG_HON', 'CHUYEN_VIEN', 'TU_VONG'] as const;
export const OUTCOME_LABELS: Record<(typeof DISCHARGE_OUTCOMES)[number], string> = {
  KHOI: 'Khỏi',
  DO: 'Đỡ, giảm',
  KHONG_DOI: 'Không thay đổi',
  NANG_HON: 'Nặng hơn',
  CHUYEN_VIEN: 'Chuyển viện',
  TU_VONG: 'Tử vong'
};

/** Ca trực hiện tại theo giờ Việt Nam. Ca đêm sau 0h vẫn tính cho ngày hôm trước. */
export function currentShift(at: Date = new Date()): { shift: Shift; shiftDate: string } {
  const vn = new Date(at.getTime() + 7 * 3600_000);
  const hour = vn.getUTCHours();
  const day = vn.toISOString().slice(0, 10);
  if (hour >= 7 && hour < 14) return { shift: 'MORNING', shiftDate: day };
  if (hour >= 14 && hour < 21) return { shift: 'AFTERNOON', shiftDate: day };
  if (hour >= 21) return { shift: 'NIGHT', shiftDate: day };
  const prev = new Date(vn.getTime() - 24 * 3600_000).toISOString().slice(0, 10);
  return { shift: 'NIGHT', shiftDate: prev };
}

const dateOnly = (v: string) => new Date(`${v}T00:00:00Z`);
const d10 = (v: Date) => v.toISOString().slice(0, 10);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
const dateStr = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD');
const careLevelSchema = z.coerce.number().int().min(1).max(3);

const vitalsSchema = z
  .object({
    temperature: z.coerce.number().min(30).max(45).optional(),
    heartRate: z.coerce.number().int().min(20).max(250).optional(),
    bloodPressureSystolic: z.coerce.number().int().min(40).max(300).optional(),
    bloodPressureDiastolic: z.coerce.number().int().min(20).max(200).optional(),
    respiratoryRate: z.coerce.number().int().min(4).max(80).optional(),
    spo2: z.coerce.number().int().min(50).max(100).optional()
  })
  .partial();

export const listStaysQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  status: z.enum(['ACTIVE', 'DISCHARGED', 'SETTLED', 'ALL']).optional().default('ACTIVE'),
  search: z.string().trim().max(80).optional()
});
export const careLevelBodySchema = z.object({ careLevel: careLevelSchema, reason: optText(300) });
export const careNoteBodySchema = z.object({
  shift: z.enum(SHIFTS).optional(),
  careLevel: careLevelSchema.optional(),
  vitals: vitalsSchema.optional().default({}),
  observations: z.string().trim().min(2, 'Ghi diễn biến người bệnh').max(4000),
  nursingProblem: optText(1000),
  interventions: optText(4000),
  evaluation: optText(2000)
});
export const handoverQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  date: dateStr.optional()
});
export const handoverBodySchema = z.object({
  departmentId: z.string().uuid().optional(),
  shiftDate: dateStr.optional(),
  shift: z.enum(SHIFTS).optional(),
  toUserId: z.string().uuid().optional().nullable(),
  generalNotes: optText(4000),
  /** Ghi chú riêng cho từng người bệnh: { [stayId]: note } */
  notes: z.record(z.string(), z.string().trim().max(1000)).optional().default({})
});
export const treatmentSheetBodySchema = z.object({
  sheetDate: dateStr.optional(),
  progress: z.string().trim().min(2, 'Ghi diễn biến bệnh').max(4000),
  /** Y lệnh khác ghi dạng chữ (không tạo việc cho điều dưỡng) */
  orders: z.string().trim().max(4000).optional().default(''),
  /** Y lệnh có cấu trúc: tạo y lệnh đã ký cho người bệnh, điều dưỡng phụ trách buồng sẽ thực hiện */
  orderItems: z.array(orderService.orderItemSchema).max(30).optional().default([]),
  medications: z
    .array(
      z.object({
        medicineName: z.string().trim().min(1).max(200),
        dosage: z.string().trim().max(100).optional(),
        route: z.string().trim().max(50).optional(),
        frequency: z.string().trim().max(100).optional()
      })
    )
    .max(30)
    .optional()
    .default([]),
  careLevel: careLevelSchema.optional(),
  diet: optText(200)
}).refine((b) => b.orders.length >= 2 || b.orderItems.length > 0 || b.medications.length > 0, {
  message: 'Ghi y lệnh',
  path: ['orders']
});
export const dischargeSummaryBodySchema = z.object({
  admissionDiagnosis: optText(500),
  dischargeDiagnosis: z.string().trim().min(2, 'Nhập chẩn đoán ra viện').max(500),
  icdCode: optText(20),
  treatmentSummary: z.string().trim().min(2, 'Nhập tóm tắt quá trình điều trị').max(6000),
  procedures: optText(2000),
  conditionAtDischarge: z.string().trim().min(2, 'Nhập tình trạng khi ra viện').max(2000),
  outcome: z.enum(DISCHARGE_OUTCOMES).optional().default('DO'),
  followUpInstructions: optText(3000),
  followUpDate: dateStr.optional().nullable(),
  dischargeAt: z.string().datetime({ offset: true }).optional(),
  sign: z.boolean().optional().default(false)
});

// ---------------------------------------------------------------------------
// Danh sách & chi tiết đợt nội trú
// ---------------------------------------------------------------------------
const STAY_LIST_INCLUDE = {
  patient: {
    select: {
      id: true,
      patientCode: true,
      gender: true,
      dateOfBirth: true,
      allergies: true,
      user: { select: { fullName: true, phone: true } }
    }
  },
  careNotes: { orderBy: { recordedAt: 'desc' }, take: 1, select: { recordedAt: true, shift: true } },
  treatmentSheets: { orderBy: { sheetDate: 'desc' }, take: 1, select: { sheetDate: true } },
  dischargeSummary: { select: { id: true, signedAt: true } }
} satisfies Prisma.InpatientStayInclude;
type StayListRow = Prisma.InpatientStayGetPayload<{ include: typeof STAY_LIST_INCLUDE }>;

async function departmentNames(ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await prisma.department.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  return new Map(rows.map((r) => [r.id, r.name]));
}

function bedLabel(segments: unknown) {
  const segs = parseBedSegments(segments);
  const current = segs.find((s) => !s.to) ?? segs[segs.length - 1];
  return current ? `${current.roomName} • Giường ${current.bedNumber}` : null;
}

function toStaySummary(row: StayListRow, deptName: string) {
  const today = getTodayDateString();
  const lastSheet = row.treatmentSheets[0]?.sheetDate ? d10(row.treatmentSheets[0].sheetDate) : null;
  const admittedDay = d10(new Date(row.admittedAt.getTime() + 7 * 3600_000));
  const endDay = row.dischargedAt ? d10(new Date(row.dischargedAt.getTime() + 7 * 3600_000)) : today;
  const days = Math.max(1, Math.round((dateOnly(endDay).getTime() - dateOnly(admittedDay).getTime()) / 86_400_000) + 1);
  return {
    id: row.id,
    stayCode: row.stayCode,
    status: row.status,
    patientId: row.patientId,
    patientName: row.patient.user.fullName,
    patientCode: row.patient.patientCode,
    patientPhone: row.patient.user.phone,
    gender: row.patient.gender,
    dateOfBirth: row.patient.dateOfBirth ? d10(row.patient.dateOfBirth) : null,
    allergies: Array.isArray(row.patient.allergies) ? row.patient.allergies : [],
    departmentId: row.departmentId,
    departmentName: deptName,
    bedLabel: bedLabel(row.bedSegments),
    admittedAt: row.admittedAt.toISOString(),
    dischargedAt: row.dischargedAt?.toISOString() ?? null,
    daysInHospital: days,
    careLevel: row.careLevel,
    bhytCoverageRate: row.bhytCoverageRate,
    bhytRouting: row.bhytRouting,
    lastCareNoteAt: row.careNotes[0]?.recordedAt.toISOString() ?? null,
    lastTreatmentSheetDate: lastSheet,
    treatmentSheetToday: lastSheet === today,
    hasDischargeSummary: Boolean(row.dischargeSummary),
    dischargeSummarySigned: Boolean(row.dischargeSummary?.signedAt)
  };
}
export type StaySummaryDto = ReturnType<typeof toStaySummary>;

export async function listStays(query: z.infer<typeof listStaysQuerySchema>) {
  const where: Prisma.InpatientStayWhereInput = {};
  if (query.status !== 'ALL') where.status = query.status;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.search) {
    where.patient = {
      OR: [
        { patientCode: { contains: query.search, mode: 'insensitive' } },
        { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { user: { phone: { contains: query.search } } }
      ]
    };
  }
  const rows = await prisma.inpatientStay.findMany({
    where,
    include: STAY_LIST_INCLUDE,
    orderBy: [{ careLevel: 'asc' }, { admittedAt: 'asc' }],
    take: 300
  });
  const names = await departmentNames([...new Set(rows.map((r) => r.departmentId))]);
  return rows.map((r) => toStaySummary(r, names.get(r.departmentId) ?? ''));
}

async function loadStay(stayId: string) {
  const row = await prisma.inpatientStay.findUnique({ where: { id: stayId }, include: STAY_LIST_INCLUDE });
  if (!row) throw notFound('Không tìm thấy đợt điều trị nội trú');
  return row;
}

function authorName(u: { fullName: string; role: string }) {
  return u.fullName;
}

function toDischargeDto(
  row: Prisma.DischargeSummaryGetPayload<{ include: { author: { select: { fullName: true; role: true } } } }>,
  stay?: { stayCode: string; admittedAt: Date; patientName: string; patientCode: string; departmentName: string }
) {
  return {
    id: row.id,
    summaryCode: row.summaryCode,
    stayId: row.stayId,
    stayCode: stay?.stayCode ?? null,
    patientName: stay?.patientName ?? null,
    patientCode: stay?.patientCode ?? null,
    departmentName: stay?.departmentName ?? null,
    hospitalName: env.HOSPITAL_NAME,
    admittedAt: stay?.admittedAt.toISOString() ?? null,
    dischargeAt: row.dischargeAt.toISOString(),
    admissionDiagnosis: row.admissionDiagnosis,
    dischargeDiagnosis: row.dischargeDiagnosis,
    icdCode: row.icdCode,
    treatmentSummary: row.treatmentSummary,
    procedures: row.procedures,
    conditionAtDischarge: row.conditionAtDischarge,
    outcome: row.outcome,
    outcomeLabel: OUTCOME_LABELS[row.outcome as keyof typeof OUTCOME_LABELS] ?? row.outcome,
    followUpInstructions: row.followUpInstructions,
    followUpDate: row.followUpDate ? d10(row.followUpDate) : null,
    doctorName: authorName(row.author),
    signedAt: row.signedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString()
  };
}
export type DischargeSummaryDto = ReturnType<typeof toDischargeDto>;

export async function getStayDetail(stayId: string) {
  const row = await loadStay(stayId);
  const names = await departmentNames([row.departmentId]);
  const summary = toStaySummary(row, names.get(row.departmentId) ?? '');
  const [notes, sheets, discharge, admission, referrals] = await Promise.all([
    prisma.nursingCareNote.findMany({
      where: { stayId },
      orderBy: { recordedAt: 'desc' },
      take: 100,
      include: { author: { select: { fullName: true, role: true } } }
    }),
    prisma.treatmentSheet.findMany({
      where: { stayId },
      orderBy: [{ sheetDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
      include: { author: { select: { fullName: true, role: true } } }
    }),
    prisma.dischargeSummary.findUnique({
      where: { stayId },
      include: { author: { select: { fullName: true, role: true } } }
    }),
    row.admissionRecordId
      ? prisma.medicalRecord.findUnique({
          where: { id: row.admissionRecordId },
          select: { diagnosis: true, icdCode: true, symptoms: true, clinicalNotes: true, treatmentPlan: true }
        })
      : Promise.resolve(null),
    prisma.referralLetter.findMany({
      where: { inpatientStayId: stayId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, referralCode: true, toFacilityName: true, issuedAt: true }
    })
  ]);
  const orderInfo = await orderService.listStayOrders({
    id: row.id,
    patientId: row.patientId,
    departmentId: row.departmentId
  });
  return {
    ...summary,
    orders: orderInfo.orders,
    responsibleNurses: orderInfo.responsible,
    admission: admission
      ? {
          diagnosis: admission.diagnosis,
          icdCode: admission.icdCode,
          symptoms: admission.symptoms,
          clinicalNotes: admission.clinicalNotes,
          treatmentPlan: admission.treatmentPlan
        }
      : null,
    careNotes: notes.map((n) => ({
      id: n.id,
      shift: n.shift,
      shiftLabel: SHIFT_LABELS[n.shift as Shift] ?? n.shift,
      recordedAt: n.recordedAt.toISOString(),
      careLevel: n.careLevel,
      vitals: n.vitals as Record<string, number>,
      observations: n.observations,
      nursingProblem: n.nursingProblem,
      interventions: n.interventions,
      evaluation: n.evaluation,
      authorName: n.author.fullName
    })),
    treatmentSheets: sheets.map((s) => ({
      id: s.id,
      sheetDate: d10(s.sheetDate),
      progress: s.progress,
      orders: s.orders,
      medications: Array.isArray(s.medications) ? s.medications : [],
      careLevel: s.careLevel,
      diet: s.diet,
      authorName: s.author.fullName,
      createdAt: s.createdAt.toISOString()
    })),
    dischargeSummary: discharge
      ? toDischargeDto(discharge, {
          stayCode: row.stayCode,
          admittedAt: row.admittedAt,
          patientName: row.patient.user.fullName,
          patientCode: row.patient.patientCode,
          departmentName: summary.departmentName
        })
      : null,
    referrals: referrals.map((r) => ({ ...r, issuedAt: d10(r.issuedAt) })),
    careLevelLabels: CARE_LEVEL_LABELS,
    shiftLabels: SHIFT_LABELS
  };
}

// ---------------------------------------------------------------------------
// Điều dưỡng
// ---------------------------------------------------------------------------
export async function setCareLevel(actorUserId: string, stayId: string, input: z.infer<typeof careLevelBodySchema>) {
  const stay = await loadStay(stayId);
  if (stay.status !== 'ACTIVE') throw badRequest('Đợt nội trú đã kết thúc');
  await prisma.inpatientStay.update({ where: { id: stayId }, data: { careLevel: input.careLevel } });
  await recordAuditEvent({
    userId: actorUserId,
    action: 'CARE_LEVEL_SET',
    entityType: 'InpatientStay',
    entityId: stayId,
    details: { from: stay.careLevel, to: input.careLevel, reason: input.reason }
  });
  return getStayDetail(stayId);
}

export async function addCareNote(actorUserId: string, stayId: string, input: z.infer<typeof careNoteBodySchema>) {
  const stay = await loadStay(stayId);
  if (stay.status !== 'ACTIVE') throw badRequest('Đợt nội trú đã kết thúc, không ghi thêm phiếu chăm sóc');
  const now = new Date();
  const shift = input.shift ?? currentShift(now).shift;
  await prisma.$transaction(async (tx) => {
    await tx.nursingCareNote.create({
      data: {
        stayId,
        authorUserId: actorUserId,
        shift,
        recordedAt: now,
        careLevel: input.careLevel ?? stay.careLevel,
        vitals: input.vitals as Prisma.InputJsonValue,
        observations: input.observations,
        nursingProblem: input.nursingProblem,
        interventions: input.interventions,
        evaluation: input.evaluation
      }
    });
    if (input.careLevel && input.careLevel !== stay.careLevel) {
      await tx.inpatientStay.update({ where: { id: stayId }, data: { careLevel: input.careLevel } });
    }
  });
  return getStayDetail(stayId);
}

async function nurseDepartmentId(userId: string, requested?: string) {
  if (requested) return requested;
  const nurse = await prisma.nurse.findUnique({ where: { userId }, select: { departmentId: true } });
  if (!nurse) throw badRequest('Chọn khoa để bàn giao ca');
  return nurse.departmentId;
}

function toHandoverDto(
  row: Prisma.ShiftHandoverGetPayload<{
    include: { fromUser: { select: { fullName: true } }; toUser: { select: { fullName: true } } };
  }>,
  deptName: string
) {
  return {
    id: row.id,
    departmentId: row.departmentId,
    departmentName: deptName,
    shiftDate: d10(row.shiftDate),
    shift: row.shift,
    shiftLabel: SHIFT_LABELS[row.shift as Shift] ?? row.shift,
    fromUserId: row.fromUserId,
    fromName: row.fromUser.fullName,
    toUserId: row.toUserId,
    toName: row.toUser?.fullName ?? null,
    items: (Array.isArray(row.items) ? row.items : []) as Array<Record<string, unknown>>,
    generalNotes: row.generalNotes,
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString()
  };
}
const HANDOVER_INCLUDE = {
  fromUser: { select: { fullName: true } },
  toUser: { select: { fullName: true } }
} satisfies Prisma.ShiftHandoverInclude;

export async function listHandovers(userId: string, query: z.infer<typeof handoverQuerySchema>) {
  const departmentId = await nurseDepartmentId(userId, query.departmentId);
  const where: Prisma.ShiftHandoverWhereInput = { departmentId };
  if (query.date) where.shiftDate = dateOnly(query.date);
  const rows = await prisma.shiftHandover.findMany({
    where,
    include: HANDOVER_INCLUDE,
    orderBy: [{ shiftDate: 'desc' }, { createdAt: 'desc' }],
    take: 30
  });
  const names = await departmentNames([departmentId]);
  const current = currentShift();
  return {
    departmentId,
    departmentName: names.get(departmentId) ?? '',
    currentShift: { ...current, label: SHIFT_LABELS[current.shift] },
    handovers: rows.map((r) => toHandoverDto(r, names.get(departmentId) ?? ''))
  };
}

export async function createHandover(userId: string, input: z.infer<typeof handoverBodySchema>) {
  const departmentId = await nurseDepartmentId(userId, input.departmentId);
  const current = currentShift();
  const shift = input.shift ?? current.shift;
  const shiftDate = input.shiftDate ?? current.shiftDate;
  if (input.toUserId) {
    const to = await prisma.user.findUnique({ where: { id: input.toUserId }, select: { role: true, isActive: true } });
    if (!to || to.role !== 'NURSE' || !to.isActive) throw badRequest('Người nhận ca phải là điều dưỡng đang làm việc');
    if (input.toUserId === userId) throw badRequest('Không tự bàn giao cho chính mình');
  }

  const stays = await prisma.inpatientStay.findMany({
    where: { departmentId, status: 'ACTIVE' },
    include: STAY_LIST_INCLUDE,
    orderBy: [{ careLevel: 'asc' }, { admittedAt: 'asc' }]
  });
  const items = stays.map((s) => ({
    stayId: s.id,
    stayCode: s.stayCode,
    patientName: s.patient.user.fullName,
    patientCode: s.patient.patientCode,
    bedLabel: bedLabel(s.bedSegments),
    careLevel: s.careLevel,
    lastCareNoteAt: s.careNotes[0]?.recordedAt.toISOString() ?? null,
    note: input.notes[s.id] ?? ''
  }));

  try {
    const row = await prisma.shiftHandover.create({
      data: {
        departmentId,
        shiftDate: dateOnly(shiftDate),
        shift,
        fromUserId: userId,
        toUserId: input.toUserId ?? null,
        items: items as unknown as Prisma.InputJsonValue,
        generalNotes: input.generalNotes
      },
      include: HANDOVER_INCLUDE
    });
    if (row.toUserId) {
      await prisma.notification.create({
        data: {
          userId: row.toUserId,
          title: 'Có biên bản bàn giao ca mới',
          message: `${row.fromUser.fullName} bàn giao ${SHIFT_LABELS[shift].toLowerCase()} ngày ${shiftDate}: ${items.length} người bệnh.`,
          type: 'SYSTEM',
          payload: { handoverId: row.id }
        }
      });
    }
    const names = await departmentNames([departmentId]);
    return toHandoverDto(row, names.get(departmentId) ?? '');
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict(`Khoa đã có biên bản bàn giao ${SHIFT_LABELS[shift].toLowerCase()} ngày ${shiftDate}`, undefined, 'HANDOVER_EXISTS');
    }
    throw err;
  }
}

export async function acknowledgeHandover(userId: string, handoverId: string) {
  const row = await prisma.shiftHandover.findUnique({ where: { id: handoverId } });
  if (!row) throw notFound('Không tìm thấy biên bản bàn giao');
  if (row.fromUserId === userId) throw badRequest('Người giao ca không tự xác nhận nhận ca');
  if (row.toUserId && row.toUserId !== userId) throw forbidden('Biên bản này bàn giao cho điều dưỡng khác');
  if (row.acknowledgedAt) throw conflict('Biên bản đã được xác nhận nhận ca');
  const updated = await prisma.shiftHandover.update({
    where: { id: handoverId },
    data: { acknowledgedAt: new Date(), toUserId: row.toUserId ?? userId },
    include: HANDOVER_INCLUDE
  });
  const names = await departmentNames([row.departmentId]);
  return toHandoverDto(updated, names.get(row.departmentId) ?? '');
}

export async function listDepartmentNurses(userId: string, departmentId?: string) {
  const dept = await nurseDepartmentId(userId, departmentId);
  const rows = await prisma.nurse.findMany({
    where: { user: { isActive: true }, NOT: { userId } },
    select: { userId: true, nurseCode: true, departmentId: true, user: { select: { fullName: true } } },
    orderBy: { nurseCode: 'asc' }
  });
  return rows
    .map((r) => ({ userId: r.userId, nurseCode: r.nurseCode, fullName: r.user.fullName, sameDepartment: r.departmentId === dept }))
    .sort((a, b) => Number(b.sameDepartment) - Number(a.sameDepartment));
}

// ---------------------------------------------------------------------------
// Bác sĩ
// ---------------------------------------------------------------------------
export async function addTreatmentSheet(
  actorUserId: string,
  stayId: string,
  input: z.infer<typeof treatmentSheetBodySchema>
) {
  const stay = await loadStay(stayId);
  if (stay.status !== 'ACTIVE') throw badRequest('Đợt nội trú đã kết thúc, không thêm tờ điều trị');
  const sheetDate = input.sheetDate ?? getTodayDateString();
  if (sheetDate > getTodayDateString()) throw badRequest('Không ghi tờ điều trị cho ngày tương lai');
  const admittedDay = d10(new Date(stay.admittedAt.getTime() + 7 * 3600_000));
  if (sheetDate < admittedDay) throw badRequest('Ngày tờ điều trị trước ngày nhập viện');
  await prisma.$transaction(async (tx) => {
    const sheet = await tx.treatmentSheet.create({
      data: {
        stayId,
        authorUserId: actorUserId,
        sheetDate: dateOnly(sheetDate),
        progress: input.progress,
        orders: input.orders,
        medications: input.medications as Prisma.InputJsonValue,
        careLevel: input.careLevel ?? null,
        diet: input.diet
      }
    });
    // Y lệnh của tờ điều trị hôm nay → y lệnh đã ký gắn với người bệnh (tờ ghi bù ngày cũ chỉ lưu văn bản)
    const items: orderService.OrderItemInput[] = [
      ...input.orderItems,
      ...input.medications.map((m) => ({
        orderType: 'MEDICATION' as const,
        title: null,
        medicineId: null,
        medicationName: m.medicineName,
        strength: null,
        dose: m.dosage || null,
        route: m.route || null,
        timesPerDay: orderService.parseTimesPerDay(m.frequency),
        scheduleTimes: [],
        durationDays: 1,
        isStat: false,
        monitoringMinutes: null,
        instructions: m.frequency || null
      }))
    ];
    if (items.length > 0 && sheetDate === getTodayDateString()) {
      const doctor = await orderService.getDoctor(tx, actorUserId);
      await orderService.createOrdersInTx(
        tx,
        doctor,
        {
          patientId: stay.patientId,
          stayId,
          medicalRecordId: null,
          treatmentSheetId: sheet.id,
          executionRoomId: null,
          departmentId: stay.departmentId
        },
        items,
        true
      );
    }
    // Cấp chăm sóc do bác sĩ chỉ định trên tờ điều trị
    if (input.careLevel && input.careLevel !== stay.careLevel) {
      await tx.inpatientStay.update({ where: { id: stayId }, data: { careLevel: input.careLevel } });
    }
  });
  return getStayDetail(stayId);
}

export async function upsertDischargeSummary(
  actorUserId: string,
  stayId: string,
  input: z.infer<typeof dischargeSummaryBodySchema>
) {
  const stay = await loadStay(stayId);
  const existing = await prisma.dischargeSummary.findUnique({ where: { stayId } });
  if (existing?.signedAt) throw conflict('Giấy ra viện đã ký, không sửa được', undefined, 'DISCHARGE_SIGNED');
  const dischargeAt = input.dischargeAt ? new Date(input.dischargeAt) : stay.dischargedAt ?? new Date();
  if (dischargeAt < stay.admittedAt) throw badRequest('Ngày ra viện trước ngày vào viện');
  const data = {
    authorUserId: actorUserId,
    admissionDiagnosis: input.admissionDiagnosis,
    dischargeDiagnosis: input.dischargeDiagnosis,
    icdCode: input.icdCode,
    treatmentSummary: input.treatmentSummary,
    procedures: input.procedures,
    conditionAtDischarge: input.conditionAtDischarge,
    outcome: input.outcome,
    followUpInstructions: input.followUpInstructions,
    followUpDate: input.followUpDate ? dateOnly(input.followUpDate) : null,
    dischargeAt,
    signedAt: input.sign ? new Date() : null
  };
  if (existing) {
    await prisma.dischargeSummary.update({ where: { stayId }, data });
  } else {
    await prisma.dischargeSummary.create({ data: { ...data, stayId, summaryCode: generateHospitalCode('GRV') } });
  }
  if (input.sign) {
    const patient = await prisma.patient.findUnique({ where: { id: stay.patientId }, select: { userId: true } });
    if (patient) {
      await prisma.notification.create({
        data: {
          userId: patient.userId,
          title: 'Giấy ra viện đã sẵn sàng',
          message: `Giấy ra viện đợt ${stay.stayCode} đã được bác sĩ ký. Xem tại mục Giấy tờ của tôi.`,
          type: 'EXAM_RESULT',
          payload: { stayId }
        }
      });
    }
    await recordAuditEvent({
      userId: actorUserId,
      action: 'DISCHARGE_SUMMARY_SIGNED',
      entityType: 'InpatientStay',
      entityId: stayId
    });
  }
  return getStayDetail(stayId);
}

// ---------------------------------------------------------------------------
// Bệnh nhân
// ---------------------------------------------------------------------------
export async function listMyDischargeSummaries(patientUserId: string) {
  const patient = await prisma.patient.findUnique({
    where: { userId: patientUserId },
    select: { id: true, patientCode: true, user: { select: { fullName: true } } }
  });
  if (!patient) throw notFound('Không tìm thấy hồ sơ bệnh nhân');
  const rows = await prisma.dischargeSummary.findMany({
    where: { signedAt: { not: null }, stay: { patientId: patient.id } },
    include: {
      author: { select: { fullName: true, role: true } },
      stay: { select: { stayCode: true, admittedAt: true, departmentId: true } }
    },
    orderBy: { dischargeAt: 'desc' }
  });
  const names = await departmentNames([...new Set(rows.map((r) => r.stay.departmentId))]);
  return rows.map((r) =>
    toDischargeDto(r, {
      stayCode: r.stay.stayCode,
      admittedAt: r.stay.admittedAt,
      patientName: patient.user.fullName,
      patientCode: patient.patientCode,
      departmentName: names.get(r.stay.departmentId) ?? ''
    })
  );
}
