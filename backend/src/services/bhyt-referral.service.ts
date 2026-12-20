import { Prisma, ReferralLetter } from '@prisma/client';
import { z } from 'zod';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { recordAuditEvent } from '../authz/audit';
import { verifyBhytCard } from '../utils/bhyt';
import {
  BHYT_ROUTING_LABELS,
  BhytRoutingCode,
  FACILITY_LEVEL_LABELS,
  computeBhytBenefit,
  defaultReferralValidUntil,
  hospitalLevel,
  isRegisteredHere,
  routingLevelRate
} from '../utils/bhyt-routing';
import { generateHospitalCode } from '../utils/codes';
import { getTodayDateString } from '../utils/date';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';

/**
 * Tuyến BHYT & giấy chuyển tuyến.
 *  - Quầy tiếp đón (điều dưỡng/thu ngân) chọn đối tượng khám BHYT/dịch vụ và tuyến, nhập giấy chuyển đến.
 *  - Bác sĩ lập giấy chuyển tuyến đi.
 *  - Bệnh nhân xem giấy chuyển tuyến của mình.
 */

const ROUTING_VALUES = ['DANG_KY_BAN_DAU', 'CHUYEN_TUYEN', 'CAP_CUU', 'TU_DEN', 'BENH_HIEM'] as const;
const dateStr = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD');
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const incomingReferralSchema = z.object({
  documentNumber: optText(60),
  fromFacilityCode: optText(10),
  fromFacilityName: z.string().trim().min(2, 'Nhập tên cơ sở chuyển đến').max(255),
  issuedAt: dateStr,
  validUntil: dateStr.optional(),
  diagnosis: z.string().trim().min(2, 'Nhập chẩn đoán trên giấy chuyển').max(500),
  icdCode: optText(20),
  isChronic: z.boolean().optional().default(false)
});

export const setRoutingSchema = z
  .object({
    visitType: z.enum(['BHYT', 'SERVICE']),
    routing: z.enum(ROUTING_VALUES).optional(),
    /** Giấy chuyển tuyến đến — bắt buộc khi routing = CHUYEN_TUYEN và không chọn referralId */
    referral: incomingReferralSchema.optional(),
    /** Dùng lại giấy chuyển tuyến đến đã lưu (bệnh mạn tính, còn hạn) */
    referralId: z.string().uuid().optional(),
    registeredFacilityCode: optText(10),
    registeredFacilityName: optText(255),
    note: optText(500)
  })
  .superRefine((v, ctx) => {
    if (v.visitType === 'BHYT' && !v.routing) {
      ctx.addIssue({ code: 'custom', path: ['routing'], message: 'Chọn tuyến khám BHYT' });
    }
    if (v.visitType === 'BHYT' && v.routing === 'CHUYEN_TUYEN' && !v.referral && !v.referralId) {
      ctx.addIssue({ code: 'custom', path: ['referral'], message: 'Nhập thông tin giấy chuyển tuyến' });
    }
  });
export type SetRoutingInput = z.infer<typeof setRoutingSchema>;

export const outgoingReferralSchema = z
  .object({
    medicalRecordId: z.string().uuid().optional(),
    inpatientStayId: z.string().uuid().optional(),
    toFacilityCode: optText(10),
    toFacilityName: z.string().trim().min(2, 'Nhập nơi chuyển đến').max(255),
    reason: z.string().trim().min(2, 'Nhập lý do chuyển tuyến').max(500),
    treatmentSummary: z.string().trim().max(4000).optional().nullable(),
    diagnosis: z.string().trim().max(500).optional().nullable(),
    icdCode: optText(20),
    transportMode: optText(120),
    isChronic: z.boolean().optional().default(false),
    issuedAt: dateStr.optional(),
    validUntil: dateStr.optional()
  })
  .refine((v) => v.medicalRecordId || v.inpatientStayId, {
    message: 'Cần chọn hồ sơ khám hoặc đợt nội trú',
    path: ['medicalRecordId']
  });
export type OutgoingReferralInput = z.infer<typeof outgoingReferralSchema>;

export const listReferralsQuerySchema = z.object({
  patientId: z.string().uuid().optional(),
  direction: z.enum(['IN', 'OUT']).optional()
});

export interface ReferralDto {
  id: string;
  referralCode: string;
  direction: 'IN' | 'OUT';
  patientId: string;
  patientName: string | null;
  patientCode: string | null;
  documentNumber: string | null;
  fromFacilityCode: string | null;
  fromFacilityName: string;
  toFacilityCode: string | null;
  toFacilityName: string;
  issuedAt: string;
  validUntil: string;
  isValidToday: boolean;
  diagnosis: string;
  icdCode: string | null;
  reason: string | null;
  treatmentSummary: string | null;
  transportMode: string | null;
  isChronic: boolean;
  medicalRecordId: string | null;
  inpatientStayId: string | null;
  doctorName: string | null;
  createdAt: string;
}

const d = (v: Date) => v.toISOString().slice(0, 10);

async function toReferralDto(
  row: ReferralLetter & { patient?: { patientCode: string; user: { fullName: string } } | null }
): Promise<ReferralDto> {
  let doctorName: string | null = null;
  if (row.doctorId) {
    const doc = await prisma.doctor.findUnique({
      where: { id: row.doctorId },
      select: { title: true, user: { select: { fullName: true } } }
    });
    doctorName = doc ? `${doc.title ? `${doc.title} ` : ''}${doc.user.fullName}` : null;
  }
  const today = getTodayDateString();
  return {
    id: row.id,
    referralCode: row.referralCode,
    direction: row.direction,
    patientId: row.patientId,
    patientName: row.patient?.user.fullName ?? null,
    patientCode: row.patient?.patientCode ?? null,
    documentNumber: row.documentNumber,
    fromFacilityCode: row.fromFacilityCode,
    fromFacilityName: row.fromFacilityName,
    toFacilityCode: row.toFacilityCode,
    toFacilityName: row.toFacilityName,
    issuedAt: d(row.issuedAt),
    validUntil: d(row.validUntil),
    isValidToday: d(row.issuedAt) <= today && today <= d(row.validUntil),
    diagnosis: row.diagnosis,
    icdCode: row.icdCode,
    reason: row.reason,
    treatmentSummary: row.treatmentSummary,
    transportMode: row.transportMode,
    isChronic: row.isChronic,
    medicalRecordId: row.medicalRecordId,
    inpatientStayId: row.inpatientStayId,
    doctorName,
    createdAt: row.createdAt.toISOString()
  };
}

const REFERRAL_INCLUDE = {
  patient: { select: { patientCode: true, user: { select: { fullName: true } } } }
} satisfies Prisma.ReferralLetterInclude;

// ---------------------------------------------------------------------------
// Chính sách
// ---------------------------------------------------------------------------
export function getBhytPolicy() {
  const level = hospitalLevel();
  return {
    hospitalName: env.HOSPITAL_NAME,
    hospitalBhytCode: env.HOSPITAL_BHYT_CODE,
    level,
    levelLabel: FACILITY_LEVEL_LABELS[level],
    legalBasis: 'Luật BHYT sửa đổi 2024 (Luật 51/2024/QH15), hiệu lực 01/7/2025 — Điều 22',
    routings: ROUTING_VALUES.map((code) => ({
      code,
      label: BHYT_ROUTING_LABELS[code],
      outpatientRate: routingLevelRate(code, level, false),
      inpatientRate: routingLevelRate(code, level, true)
    }))
  };
}

// ---------------------------------------------------------------------------
// Tuyến của một lượt khám
// ---------------------------------------------------------------------------
async function loadAppointmentForRouting(appointmentId: string) {
  const apt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      patient: { include: { user: { select: { fullName: true } } } },
      referral: { include: REFERRAL_INCLUDE },
      invoices: { where: { status: { not: 'CANCELLED' } }, select: { id: true, invoiceCode: true, status: true } }
    }
  });
  if (!apt) throw notFound('Không tìm thấy lượt khám');
  return apt;
}

function cardCheck(p: {
  insuranceNumber: string | null;
  insuranceValidFrom: Date | null;
  insuranceValidTo: Date | null;
}, at: string) {
  if (!p.insuranceNumber) return null;
  return verifyBhytCard(p.insuranceNumber, { validFrom: p.insuranceValidFrom, validTo: p.insuranceValidTo, at });
}

export async function getAppointmentRouting(appointmentId: string) {
  const apt = await loadAppointmentForRouting(appointmentId);
  const at = d(apt.appointmentDate);
  const card = cardCheck(apt.patient, at);
  const cardRate = card?.valid ? card.coverageRate : 0;
  const level = hospitalLevel();
  const previews = ROUTING_VALUES.map((code) => computeBhytBenefit({ cardRate, routing: code, level }));
  const savedIncoming = await prisma.referralLetter.findMany({
    where: { patientId: apt.patientId, direction: 'IN', validUntil: { gte: apt.appointmentDate } },
    include: REFERRAL_INCLUDE,
    orderBy: { issuedAt: 'desc' },
    take: 5
  });
  return {
    appointmentId: apt.id,
    appointmentCode: apt.appointmentCode,
    appointmentDate: at,
    status: apt.status,
    patientId: apt.patientId,
    patientName: apt.patient.user.fullName,
    visitType: apt.visitType,
    bhytApplied: apt.bhytApplied,
    bhytRouting: apt.bhytRouting,
    bhytRoutingLabel: apt.bhytRouting ? BHYT_ROUTING_LABELS[apt.bhytRouting] : null,
    bhytCardRate: apt.bhytCardRate,
    bhytCoverageRate: apt.bhytCoverageRate,
    card: card
      ? {
          cardNumber: card.cardNumber,
          valid: card.valid,
          coverageRate: card.coverageRate,
          message: card.message,
          validFrom: card.validFrom,
          validTo: card.validTo
        }
      : null,
    registeredFacilityCode: apt.patient.registeredFacilityCode,
    registeredFacilityName: apt.patient.registeredFacilityName,
    registeredHere: isRegisteredHere(apt.patient.registeredFacilityCode),
    referral: apt.referral ? await toReferralDto(apt.referral) : null,
    savedIncomingReferrals: await Promise.all(savedIncoming.map(toReferralDto)),
    lockedByInvoices: apt.invoices.map((i) => i.invoiceCode),
    previews,
    policy: getBhytPolicy()
  };
}

export async function setAppointmentRouting(actorUserId: string, appointmentId: string, input: SetRoutingInput) {
  const apt = await loadAppointmentForRouting(appointmentId);
  if (apt.status === 'CANCELLED' || apt.status === 'COMPLETED' || apt.status === 'NO_SHOW') {
    throw badRequest('Lượt khám đã kết thúc hoặc bị hủy, không đổi được đối tượng khám');
  }
  if (apt.invoices.length > 0) {
    throw conflict(
      `Lượt khám đã có hóa đơn (${apt.invoices.map((i) => i.invoiceCode).join(', ')}). ` +
        'Thu ngân cần hủy hóa đơn chưa thu trước khi đổi đối tượng hoặc tuyến BHYT.',
      undefined,
      'ROUTING_LOCKED_BY_INVOICE'
    );
  }
  const at = d(apt.appointmentDate);

  await prisma.$transaction(async (tx) => {
    const patientUpdate: Prisma.PatientUpdateInput = {};
    if (input.registeredFacilityCode !== undefined) patientUpdate.registeredFacilityCode = input.registeredFacilityCode;
    if (input.registeredFacilityName !== undefined) patientUpdate.registeredFacilityName = input.registeredFacilityName;
    if (Object.keys(patientUpdate).length) {
      await tx.patient.update({ where: { id: apt.patientId }, data: patientUpdate });
    }

    if (input.visitType === 'SERVICE') {
      await tx.appointment.update({
        where: { id: apt.id },
        data: {
          visitType: 'SERVICE',
          bhytApplied: false,
          bhytRouting: null,
          bhytCardRate: 0,
          bhytCoverageRate: 0,
          referralId: null
        }
      });
      await recordAuditEvent(
        {
          userId: actorUserId,
          action: 'BHYT_ROUTING_SET',
          entityType: 'Appointment',
          entityId: apt.id,
          details: { visitType: 'SERVICE', note: input.note ?? null }
        },
        tx
      );
      return;
    }

    const card = cardCheck(apt.patient, at);
    if (!card) throw badRequest('Bệnh nhân chưa khai báo số thẻ BHYT. Cập nhật thẻ hoặc chọn khám dịch vụ.');
    if (!card.valid) throw badRequest(card.message);

    const routing = input.routing as BhytRoutingCode;
    let referralId: string | null = null;
    if (routing === 'CHUYEN_TUYEN') {
      if (input.referralId) {
        const existing = await tx.referralLetter.findFirst({
          where: { id: input.referralId, patientId: apt.patientId, direction: 'IN' }
        });
        if (!existing) throw notFound('Không tìm thấy giấy chuyển tuyến đã lưu của bệnh nhân');
        if (!(d(existing.issuedAt) <= at && at <= d(existing.validUntil))) {
          throw badRequest(
            `Giấy chuyển tuyến ${existing.referralCode} hết hạn ngày ${d(existing.validUntil)} — không áp được 100% tuyến`
          );
        }
        referralId = existing.id;
      } else if (input.referral) {
        const r = input.referral;
        const validUntil = r.validUntil ?? defaultReferralValidUntil(r.issuedAt, r.isChronic);
        if (validUntil < r.issuedAt) throw badRequest('Hạn giấy chuyển tuyến phải sau ngày cấp');
        if (!(r.issuedAt <= at && at <= validUntil)) {
          throw badRequest(`Giấy chuyển tuyến không còn hiệu lực vào ngày khám ${at} (hạn đến ${validUntil})`);
        }
        const created = await tx.referralLetter.create({
          data: {
            referralCode: generateHospitalCode('CTD'),
            direction: 'IN',
            patientId: apt.patientId,
            documentNumber: r.documentNumber,
            fromFacilityCode: r.fromFacilityCode,
            fromFacilityName: r.fromFacilityName,
            toFacilityCode: env.HOSPITAL_BHYT_CODE,
            toFacilityName: env.HOSPITAL_NAME,
            issuedAt: new Date(`${r.issuedAt}T00:00:00Z`),
            validUntil: new Date(`${validUntil}T00:00:00Z`),
            diagnosis: r.diagnosis,
            icdCode: r.icdCode,
            isChronic: r.isChronic,
            createdByUserId: actorUserId
          }
        });
        referralId = created.id;
      }
    }

    const benefit = computeBhytBenefit({ cardRate: card.coverageRate, routing });
    await tx.appointment.update({
      where: { id: apt.id },
      data: {
        visitType: 'BHYT',
        bhytApplied: true,
        bhytRouting: routing,
        bhytCardRate: card.coverageRate,
        bhytCoverageRate: benefit.effectiveRate,
        referralId
      }
    });
    await recordAuditEvent(
      {
        userId: actorUserId,
        action: 'BHYT_ROUTING_SET',
        entityType: 'Appointment',
        entityId: apt.id,
        details: {
          visitType: 'BHYT',
          routing,
          cardRate: card.coverageRate,
          effectiveRate: benefit.effectiveRate,
          referralId,
          note: input.note ?? null
        }
      },
      tx
    );
  });

  return getAppointmentRouting(appointmentId);
}

// ---------------------------------------------------------------------------
// Giấy chuyển tuyến đi (bác sĩ lập)
// ---------------------------------------------------------------------------
export async function createOutgoingReferral(doctorUserId: string, input: OutgoingReferralInput) {
  const doctor = await prisma.doctor.findUnique({ where: { userId: doctorUserId }, select: { id: true } });
  if (!doctor) throw forbidden('Tài khoản không phải bác sĩ');

  let patientId: string;
  let diagnosis = input.diagnosis?.trim() || '';
  let icdCode = input.icdCode ?? null;
  let summary = input.treatmentSummary?.trim() || '';

  if (input.medicalRecordId) {
    const rec = await prisma.medicalRecord.findUnique({
      where: { id: input.medicalRecordId },
      select: { patientId: true, diagnosis: true, icdCode: true, treatmentPlan: true, clinicalNotes: true }
    });
    if (!rec) throw notFound('Không tìm thấy hồ sơ khám');
    patientId = rec.patientId;
    diagnosis = diagnosis || rec.diagnosis;
    icdCode = icdCode ?? rec.icdCode;
    summary = summary || [rec.clinicalNotes, rec.treatmentPlan].filter(Boolean).join('\n');
  } else {
    const stay = await prisma.inpatientStay.findUnique({
      where: { id: input.inpatientStayId! },
      select: { patientId: true, admissionRecordId: true }
    });
    if (!stay) throw notFound('Không tìm thấy đợt điều trị nội trú');
    patientId = stay.patientId;
    if (!diagnosis && stay.admissionRecordId) {
      const rec = await prisma.medicalRecord.findUnique({
        where: { id: stay.admissionRecordId },
        select: { diagnosis: true, icdCode: true }
      });
      diagnosis = rec?.diagnosis ?? '';
      icdCode = icdCode ?? rec?.icdCode ?? null;
    }
  }
  if (!diagnosis) throw badRequest('Nhập chẩn đoán cho giấy chuyển tuyến');

  const issuedAt = input.issuedAt ?? getTodayDateString();
  const validUntil = input.validUntil ?? defaultReferralValidUntil(issuedAt, input.isChronic);
  if (validUntil < issuedAt) throw badRequest('Hạn giấy chuyển tuyến phải sau ngày cấp');

  const row = await prisma.referralLetter.create({
    data: {
      referralCode: generateHospitalCode('CTI'),
      direction: 'OUT',
      patientId,
      fromFacilityCode: env.HOSPITAL_BHYT_CODE,
      fromFacilityName: env.HOSPITAL_NAME,
      toFacilityCode: input.toFacilityCode,
      toFacilityName: input.toFacilityName,
      issuedAt: new Date(`${issuedAt}T00:00:00Z`),
      validUntil: new Date(`${validUntil}T00:00:00Z`),
      diagnosis,
      icdCode,
      reason: input.reason,
      treatmentSummary: summary || null,
      transportMode: input.transportMode,
      isChronic: input.isChronic,
      medicalRecordId: input.medicalRecordId ?? null,
      inpatientStayId: input.inpatientStayId ?? null,
      doctorId: doctor.id,
      createdByUserId: doctorUserId
    },
    include: REFERRAL_INCLUDE
  });

  const patient = await prisma.patient.findUnique({ where: { id: patientId }, select: { userId: true } });
  if (patient) {
    await prisma.notification.create({
      data: {
        userId: patient.userId,
        title: 'Giấy chuyển tuyến đã được cấp',
        message: `Bạn được chuyển đến ${row.toFacilityName}. Giấy ${row.referralCode} có hiệu lực đến ${validUntil}.`,
        type: 'SYSTEM',
        payload: { referralId: row.id, referralCode: row.referralCode }
      }
    });
  }
  await recordAuditEvent({
    userId: doctorUserId,
    action: 'REFERRAL_OUT_CREATED',
    entityType: 'ReferralLetter',
    entityId: row.id,
    details: { patientId, toFacilityName: row.toFacilityName }
  });
  return toReferralDto(row);
}

export async function listReferrals(query: z.infer<typeof listReferralsQuerySchema>) {
  const rows = await prisma.referralLetter.findMany({
    where: { patientId: query.patientId, direction: query.direction },
    include: REFERRAL_INCLUDE,
    orderBy: { createdAt: 'desc' },
    take: 100
  });
  return Promise.all(rows.map(toReferralDto));
}

export async function listReferralsForPatientUser(userId: string) {
  const patient = await prisma.patient.findUnique({ where: { userId }, select: { id: true } });
  if (!patient) throw notFound('Không tìm thấy hồ sơ bệnh nhân');
  return listReferrals({ patientId: patient.id });
}

export async function getReferral(id: string, viewer: { userId: string; role: string }) {
  const row = await prisma.referralLetter.findUnique({ where: { id }, include: REFERRAL_INCLUDE });
  if (!row) throw notFound('Không tìm thấy giấy chuyển tuyến');
  if (viewer.role === 'PATIENT') {
    const patient = await prisma.patient.findUnique({ where: { userId: viewer.userId }, select: { id: true } });
    if (!patient || patient.id !== row.patientId) throw forbidden('Bạn không có quyền xem giấy này');
  }
  return toReferralDto(row);
}
