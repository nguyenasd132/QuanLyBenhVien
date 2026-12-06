import {
  AppointmentStatus,
  BookingType,
  NotificationType,
  Prisma,
  SessionType
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import {
  AllergyItem,
  AppointmentReviewDto,
  BookingFlow,
  ChecklistData,
  Gender,
  TriageDataJson,
  VitalsData
} from '../types';
import { parseAllergies } from '../utils/allergy';
import { verifyBhytCard } from '../utils/bhyt';
import { generateHospitalCode } from '../utils/codes';
import {
  computeEstimatedTime,
  formatDateOnly,
  getSessionLabel,
  getTodayDateString,
  toDateOnly
} from '../utils/date';
import { badRequest, conflict, notFound } from '../utils/errors';

const APPOINTMENT_INCLUDE = {
  patient: {
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          phone: true
        }
      }
    }
  },
  doctor: {
    include: {
      user: {
        select: {
          fullName: true
        }
      },
      room: {
        select: {
          name: true
        }
      }
    }
  },
  department: {
    select: {
      id: true,
      name: true
    }
  },
  medicalRecord: {
    select: {
      id: true
    }
  },
  review: true
} satisfies Prisma.AppointmentInclude;

type AppointmentWithRelations = Prisma.AppointmentGetPayload<{
  include: typeof APPOINTMENT_INCLUDE;
}>;

interface LockedScheduleRow {
  id: string;
  doctor_id: string;
  schedule_date: Date;
  session: SessionType;
  start_time: string;
  end_time: string;
  max_patients: number;
  avg_minutes_per_patient: number;
  last_queue_number: number;
  is_available: boolean;
}

export interface NursingProcedureDto {
  id: string;
  appointmentId: string;
  nurseId: string;
  nurseName: string;
  vitals: VitalsData;
  checklistData: ChecklistData;
  triageNotes: string | null;
  recordedAt: string;
}

export interface AppointmentDto {
  id: string;
  appointmentCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  patientGender: Gender | null;
  patientDateOfBirth: string | null;
  patientInsuranceNumber: string | null;
  patientAllergies: AllergyItem[];
  doctorId: string;
  doctorCode: string;
  doctorName: string;
  doctorTitle: string | null;
  specialty: string;
  departmentId: string;
  departmentName: string;
  roomName: string | null;
  scheduleId: string | null;
  appointmentDate: string;
  session: SessionType;
  queueNumber: number;
  estimatedTime: string;
  timeSlot: string | null;
  bhytApplied: boolean;
  bhytCoverageRate: number;
  clinicalStage: string | null;
  liveCurrentStt: number | null;
  waitingPosition: number | null;
  bookingType: BookingType;
  bookingFlow: string | null;
  status: AppointmentStatus;
  isPriority: boolean;
  chiefComplaint: string | null;
  cancelReason: string | null;
  checkedInAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  hasNursingProcedure: boolean;
  hasMedicalRecord: boolean;
  nursingProcedure?: NursingProcedureDto | null;
  medicalRecordId?: string | null;
  review?: AppointmentReviewDto | null;
}

export const createAppointmentSchema = z.object({
  doctorId: z
    .string({ required_error: 'Vui lòng chọn bác sĩ' })
    .trim()
    .min(1, 'Vui lòng chọn bác sĩ'),
  departmentId: z.string().trim().min(1).optional(),
  date: z
    .string({ required_error: 'Vui lòng chọn ngày khám' })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày khám phải theo định dạng YYYY-MM-DD'),
  session: z.enum(['MORNING', 'AFTERNOON'], {
    errorMap: () => ({ message: 'Buổi khám phải là MORNING hoặc AFTERNOON' })
  }),
  bookingFlow: z
    .enum(['BY_DEPARTMENT', 'BY_DOCTOR', 'BY_DATE', 'WALK_IN', 'FOLLOW_UP'])
    .optional(),
  timeSlot: z
    .string()
    .trim()
    .max(40, 'Khung giờ tối đa 40 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
  useBhyt: z.boolean().optional(),
  insuranceNumber: z
    .string()
    .trim()
    .max(40, 'Số thẻ BHYT tối đa 40 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined)),
  chiefComplaint: z
    .string()
    .trim()
    .max(500, 'Lý do khám tối đa 500 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val ? val : undefined))
});

export const rescheduleAppointmentSchema = z.object({
  date: z
    .string({ required_error: 'Vui lòng chọn ngày khám mới' })
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày khám phải theo định dạng YYYY-MM-DD'),
  session: z.enum(['MORNING', 'AFTERNOON'], {
    errorMap: () => ({ message: 'Buổi khám phải là MORNING hoặc AFTERNOON' })
  }),
  doctorId: z.string().trim().min(1).optional()
});

export const cancelAppointmentSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(500, 'Lý do hủy tối đa 500 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val ? val : undefined))
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;

export interface BookAppointmentOptions {
  bookingType?: BookingType;
  bookingFlow?: BookingFlow;
  isPriority?: boolean;
  allowPastDate?: boolean;
}

export interface ListPatientAppointmentsFilter {
  status?: AppointmentStatus;
  upcoming?: boolean;
}

function parseStrictDate(raw: string, label: string): Date {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw badRequest(`${label} phải theo định dạng YYYY-MM-DD`);
  }
  const parsed = toDateOnly(trimmed);
  if (parsed.toISOString().slice(0, 10) !== trimmed) {
    throw badRequest(`${label} không hợp lệ`);
  }
  return parsed;
}

function parseTriageData(value: Prisma.JsonValue | null | undefined): TriageDataJson | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as unknown as TriageDataJson;
}

function sessionKey(doctorId: string, dateStr: string, session: SessionType): string {
  return `${doctorId}|${dateStr}|${session}`;
}

export function mapAppointmentToDto(
  appt: AppointmentWithRelations,
  liveCurrentStt: number | null = null,
  waitingPosition: number | null = null
): AppointmentDto {
  const triage = parseTriageData(appt.triageData);
  const nursingProcedure: NursingProcedureDto | null = triage
    ? {
        id: triage.id,
        appointmentId: appt.id,
        nurseId: triage.nurseId,
        nurseName: triage.nurseName,
        vitals: triage.vitals ?? {},
        ...(Array.isArray(triage.vitalsHistory) ? { vitalsHistory: triage.vitalsHistory } : {}),
        checklistData: triage.checklistData ?? {},
        triageNotes: triage.triageNotes ?? null,
        recordedAt: triage.recordedAt
      }
    : null;

  return {
    id: appt.id,
    appointmentCode: appt.appointmentCode,
    patientId: appt.patientId,
    patientCode: appt.patient.patientCode,
    patientName: appt.patient.user.fullName,
    patientPhone: appt.patient.user.phone,
    patientGender: appt.patient.gender,
    patientDateOfBirth: appt.patient.dateOfBirth
      ? formatDateOnly(appt.patient.dateOfBirth)
      : null,
    patientInsuranceNumber: appt.patient.insuranceNumber ?? null,
    patientAllergies: parseAllergies(appt.patient.allergies),
    doctorId: appt.doctorId,
    doctorCode: appt.doctor.doctorCode,
    doctorName: appt.doctor.user.fullName,
    doctorTitle: appt.doctor.title,
    specialty: appt.doctor.specialty,
    departmentId: appt.departmentId,
    departmentName: appt.department.name,
    roomName: appt.doctor.room?.name ?? null,
    scheduleId: appt.scheduleId,
    appointmentDate: formatDateOnly(appt.appointmentDate),
    session: appt.session,
    queueNumber: appt.queueNumber,
    estimatedTime: appt.estimatedTime,
    timeSlot: appt.timeSlot ?? null,
    bhytApplied: appt.bhytApplied,
    bhytCoverageRate: appt.bhytCoverageRate,
    clinicalStage: appt.clinicalStage ?? null,
    liveCurrentStt,
    waitingPosition,
    bookingType: appt.bookingType,
    bookingFlow: appt.bookingFlow,
    status: appt.status,
    isPriority: appt.isPriority,
    chiefComplaint: appt.chiefComplaint,
    cancelReason: appt.cancelReason,
    checkedInAt: appt.checkedInAt ? appt.checkedInAt.toISOString() : null,
    startedAt: appt.startedAt ? appt.startedAt.toISOString() : null,
    completedAt: appt.completedAt ? appt.completedAt.toISOString() : null,
    createdAt: appt.createdAt.toISOString(),
    hasNursingProcedure: Boolean(nursingProcedure),
    hasMedicalRecord: Boolean(appt.medicalRecord),
    nursingProcedure,
    medicalRecordId: appt.medicalRecord?.id ?? null,
    review: appt.review
      ? {
          id: appt.review.id,
          appointmentId: appt.review.appointmentId,
          patientId: appt.review.patientId,
          doctorId: appt.review.doctorId,
          receptionRating: appt.review.receptionRating,
          doctorRating: appt.review.doctorRating,
          overallRating: appt.review.overallRating,
          comment: appt.review.comment,
          createdAt: appt.review.createdAt.toISOString()
        }
      : null
  };
}

async function resolvePatientByUserId(userId: string) {
  const patient = await prisma.patient.findUnique({
    where: { userId },
    select: { id: true, userId: true }
  });
  if (!patient) {
    throw notFound('Không tìm thấy hồ sơ bệnh nhân của tài khoản hiện tại');
  }
  return patient;
}

async function getLiveCurrentSttMap(
  appointments: Pick<AppointmentWithRelations, 'doctorId' | 'appointmentDate' | 'session'>[]
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (appointments.length === 0) return result;

  const uniqueConditions = new Map<
    string,
    { doctorId: string; appointmentDate: Date; session: SessionType }
  >();
  for (const appt of appointments) {
    const key = sessionKey(appt.doctorId, formatDateOnly(appt.appointmentDate), appt.session);
    if (!uniqueConditions.has(key)) { 
      uniqueConditions.set(key, {
        doctorId: appt.doctorId,
        appointmentDate: appt.appointmentDate,
        session: appt.session
      });
    }
  }

  const inProgress = await prisma.appointment.findMany({
    where: {
      status: AppointmentStatus.IN_PROGRESS,
      OR: Array.from(uniqueConditions.values())
    },
    select: {
      doctorId: true,
      appointmentDate: true,
      session: true,
      queueNumber: true
    },
    orderBy: [{ startedAt: 'desc' }, { queueNumber: 'asc' }]
  });

  for (const row of inProgress) {
    const key = sessionKey(row.doctorId, formatDateOnly(row.appointmentDate), row.session);
    if (!result.has(key)) {
      result.set(key, row.queueNumber);
    }
  }

  return result;
}

async function getWaitingPositionMap(
  appointments: Pick<AppointmentWithRelations, 'id' | 'doctorId' | 'appointmentDate' | 'session' | 'status'>[]
): Promise<Map<string, number>> {
  const posMap = new Map<string, number>();
  const active = appointments.filter(
    (a) => a.status === AppointmentStatus.BOOKED || a.status === AppointmentStatus.CHECKED_IN
  );
  if (active.length === 0) return posMap;

  const uniqueConditions = new Map<
    string,
    { doctorId: string; appointmentDate: Date; session: SessionType }
  >();
  for (const appt of active) {
    const key = sessionKey(appt.doctorId, formatDateOnly(appt.appointmentDate), appt.session);
    if (!uniqueConditions.has(key)) {
      uniqueConditions.set(key, {
        doctorId: appt.doctorId,
        appointmentDate: appt.appointmentDate,
        session: appt.session
      });
    }
  }

  const queued = await prisma.appointment.findMany({
    where: {
      status: { in: [AppointmentStatus.BOOKED, AppointmentStatus.CHECKED_IN] },
      OR: Array.from(uniqueConditions.values())
    },
    select: {
      id: true,
      doctorId: true,
      appointmentDate: true,
      session: true
    },
    orderBy: [{ isPriority: 'desc' }, { queueNumber: 'asc' }]
  });

  const sessionCounters = new Map<string, number>();
  for (const row of queued) {
    const key = sessionKey(row.doctorId, formatDateOnly(row.appointmentDate), row.session);
    const nextPos = (sessionCounters.get(key) ?? 0) + 1;
    sessionCounters.set(key, nextPos);
    posMap.set(row.id, nextPos);
  }

  return posMap;
}

async function lockDoctorScheduleForUpdate(
  tx: Prisma.TransactionClient,
  doctorId: string,
  dateStr: string,
  session: SessionType
): Promise<LockedScheduleRow> {
  const rows = await tx.$queryRaw<LockedScheduleRow[]>`
    SELECT
      id,
      doctor_id,
      schedule_date,
      session,
      start_time,
      end_time,
      max_patients,
      avg_minutes_per_patient,
      last_queue_number,
      is_available
    FROM "doctor_schedules"
    WHERE "doctor_id" = ${doctorId}
      AND "schedule_date" = ${dateStr}::date
      AND "session" = ${session}::"SessionType"
    FOR UPDATE
  `;

  if (rows.length === 0) {
    throw notFound('Bác sĩ không có lịch làm việc cho ngày và buổi khám đã chọn');
  }

  return rows[0];
}

export async function createAppointmentForPatient(
  patientId: string,
  input: CreateAppointmentInput,
  options: BookAppointmentOptions = {}
): Promise<AppointmentDto> {
  const dateStr = input.date.trim();
  const appointmentDate = parseStrictDate(dateStr, 'Ngày khám');

  if (!options.allowPastDate && dateStr < getTodayDateString()) {
    throw badRequest('Không thể đặt lịch khám cho ngày trong quá khứ');
  }

  const created = await prisma.$transaction(async (tx) => {
    const patient = await tx.patient.findUnique({
      where: { id: patientId },
      select: { id: true, userId: true, insuranceNumber: true }
    });
    if (!patient) {
      throw notFound('Không tìm thấy hồ sơ bệnh nhân');
    }

    let bhytApplied = false;
    let bhytCoverageRate = 0;
    if (input.useBhyt) {
      const cardToVerify = (input.insuranceNumber || patient.insuranceNumber || '').trim();
      if (!cardToVerify) {
        throw badRequest('Vui lòng nhập mã thẻ BHYT để kiểm tra quyền lợi');
      }
      const bhytResult = verifyBhytCard(cardToVerify);
      if (!bhytResult.valid) {
        throw badRequest(bhytResult.message);
      }
      bhytApplied = true;
      bhytCoverageRate = bhytResult.coverageRate;
      if (bhytResult.cardNumber !== patient.insuranceNumber) {
        await tx.patient.update({
          where: { id: patient.id },
          data: { insuranceNumber: bhytResult.cardNumber }
        });
      }
    }

    const doctor = await tx.doctor.findUnique({
      where: { id: input.doctorId },
      include: {
        user: { select: { fullName: true, isActive: true } },
        department: { select: { id: true, name: true, isActive: true } }
      }
    });
    if (!doctor || !doctor.user.isActive) {
      throw notFound('Không tìm thấy bác sĩ hoặc bác sĩ hiện không hoạt động');
    }
    if (!doctor.department.isActive) {
      throw badRequest('Chuyên khoa của bác sĩ hiện đang tạm ngưng tiếp nhận');
    }
    if (input.departmentId && input.departmentId !== doctor.departmentId) {
      throw badRequest('Bác sĩ được chọn không thuộc chuyên khoa tương ứng');
    }

    const schedule = await lockDoctorScheduleForUpdate(tx, doctor.id, dateStr, input.session);

    if (!schedule.is_available) {
      throw conflict(
        'Buổi khám này hiện đã tạm ngưng nhận đặt lịch',
        undefined,
        'SESSION_UNAVAILABLE'
      );
    }

    const duplicate = await tx.appointment.findFirst({
      where: {
        patientId: patient.id,
        doctorId: doctor.id,
        appointmentDate,
        session: input.session,
        status: { not: AppointmentStatus.CANCELLED }
      },
      select: { id: true, appointmentCode: true, queueNumber: true }
    });
    if (duplicate) {
      throw conflict(
        'Bạn đã có lịch hẹn với bác sĩ này trong buổi khám đã chọn',
        { existingAppointmentId: duplicate.id, appointmentCode: duplicate.appointmentCode },
        'DUPLICATE_BOOKING'
      );
    }

    const activeStats = await tx.appointment.aggregate({
      where: {
        doctorId: doctor.id,
        appointmentDate,
        session: input.session,
        status: { not: AppointmentStatus.CANCELLED }
      },
      _count: { _all: true },
      _max: { queueNumber: true }
    });

    const activeBookedCount = activeStats._count._all;
    if (activeBookedCount >= schedule.max_patients) {
      throw conflict(
        'Buổi khám này đã hết chỗ, vui lòng chọn buổi khám hoặc bác sĩ khác',
        { maxPatients: schedule.max_patients, bookedCount: activeBookedCount },
        'SESSION_FULL'
      );
    }

    const nextQueueNumber =
      Math.max(schedule.last_queue_number, activeStats._max.queueNumber ?? 0) + 1;
    const slotStartMatch = input.timeSlot?.match(/^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/);
    const estimatedTime = slotStartMatch
      ? slotStartMatch[1]
      : computeEstimatedTime(input.session, nextQueueNumber, schedule.avg_minutes_per_patient);

    await tx.doctorSchedule.update({
      where: { id: schedule.id },
      data: { lastQueueNumber: nextQueueNumber }
    });

    const appointmentCode = generateHospitalCode('LH');
    const appointment = await tx.appointment.create({
      data: {
        appointmentCode,
        patientId: patient.id,
        doctorId: doctor.id,
        departmentId: doctor.departmentId,
        scheduleId: schedule.id,
        appointmentDate,
        session: input.session,
        queueNumber: nextQueueNumber,
        estimatedTime,
        timeSlot: input.timeSlot ?? null,
        bhytApplied,
        bhytCoverageRate,
        clinicalStage: 'PENDING_RECEPTION',
        bookingType: options.bookingType ?? BookingType.ONLINE,
        bookingFlow: options.bookingFlow ?? input.bookingFlow ?? 'BY_DEPARTMENT',
        status: AppointmentStatus.BOOKED,
        isPriority: options.isPriority ?? false,
        chiefComplaint: input.chiefComplaint ?? null
      },
      include: APPOINTMENT_INCLUDE
    });

    await tx.notification.create({
      data: {
        userId: patient.userId,
        title: `Đặt lịch khám thành công • STT #${String(nextQueueNumber).padStart(2, '0')}`,
        message: `Bạn đã đặt lịch khám với ${doctor.user.fullName} (${doctor.department.name}) vào ${getSessionLabel(input.session)}${input.timeSlot ? ` (${input.timeSlot})` : ''} ngày ${dateStr}. Mã hồ sơ: ${appointmentCode}.${bhytApplied ? ` BHYT chi trả ${bhytCoverageRate}%.` : ''}`,
        type: NotificationType.APPOINTMENT,
        payload: {
          appointmentId: appointment.id,
          appointmentCode: appointment.appointmentCode,
          queueNumber: nextQueueNumber,
          appointmentDate: dateStr,
          session: input.session,
          timeSlot: input.timeSlot ?? null,
          bhytApplied,
          bhytCoverageRate,
          smsSent: true,
          smsPreview: `[An Tam Hospital] Xac nhan dat lich ${appointmentCode}, STT ${String(nextQueueNumber).padStart(2, '0')}, ngay ${dateStr} (${input.timeSlot || getSessionLabel(input.session)}).`
        }
      }
    });

    return appointment;
  });

  const [liveMap, waitMap] = await Promise.all([
    getLiveCurrentSttMap([created]),
    getWaitingPositionMap([created])
  ]);
  const liveCurrentStt =
    liveMap.get(
      sessionKey(created.doctorId, formatDateOnly(created.appointmentDate), created.session)
    ) ?? null;

  return mapAppointmentToDto(created, liveCurrentStt, waitMap.get(created.id) ?? null);
}

export async function createAppointment(
  userId: string,
  input: CreateAppointmentInput
): Promise<AppointmentDto> {
  const patient = await resolvePatientByUserId(userId);
  return createAppointmentForPatient(patient.id, input, {
    bookingType: BookingType.ONLINE,
    bookingFlow: input.bookingFlow ?? 'BY_DEPARTMENT'
  });
}

export async function listPatientAppointments(
  userId: string,
  filter: ListPatientAppointmentsFilter = {}
): Promise<AppointmentDto[]> {
  const patient = await resolvePatientByUserId(userId);

  const where: Prisma.AppointmentWhereInput = {
    patientId: patient.id
  };

  if (filter.status) {
    where.status = filter.status;
  }

  if (filter.upcoming) {
    const todayDate = toDateOnly(getTodayDateString());
    where.appointmentDate = { gte: todayDate };
    if (!filter.status) {
      where.status = {
        in: [
          AppointmentStatus.BOOKED,
          AppointmentStatus.CHECKED_IN,
          AppointmentStatus.IN_PROGRESS
        ]
      };
    }
  }

  const appointments = await prisma.appointment.findMany({
    where,
    include: APPOINTMENT_INCLUDE,
    orderBy: [{ appointmentDate: 'desc' }, { session: 'asc' }, { queueNumber: 'asc' }]
  });

  const [liveMap, waitMap] = await Promise.all([
    getLiveCurrentSttMap(appointments),
    getWaitingPositionMap(appointments)
  ]);

  return appointments.map((appt) => {
    const key = sessionKey(appt.doctorId, formatDateOnly(appt.appointmentDate), appt.session);
    return mapAppointmentToDto(appt, liveMap.get(key) ?? null, waitMap.get(appt.id) ?? null);
  });
}

export async function getPatientAppointmentById(
  userId: string,
  appointmentId: string
): Promise<AppointmentDto> {
  const patient = await resolvePatientByUserId(userId);

  const appointment = await prisma.appointment.findFirst({
    where: {
      id: appointmentId,
      patientId: patient.id
    },
    include: APPOINTMENT_INCLUDE
  });

  if (!appointment) {
    throw notFound('Không tìm thấy lịch hẹn yêu cầu');
  }

  const [liveMap, waitMap] = await Promise.all([
    getLiveCurrentSttMap([appointment]),
    getWaitingPositionMap([appointment])
  ]);
  const liveCurrentStt =
    liveMap.get(
      sessionKey(
        appointment.doctorId,
        formatDateOnly(appointment.appointmentDate),
        appointment.session
      )
    ) ?? null;

  return mapAppointmentToDto(appointment, liveCurrentStt, waitMap.get(appointment.id) ?? null);
}

export async function cancelAppointment(
  userId: string,
  appointmentId: string,
  input: CancelAppointmentInput = {}
): Promise<AppointmentDto> {
  const patient = await resolvePatientByUserId(userId);

  const cancelled = await prisma.$transaction(async (tx) => {
    const existing = await tx.appointment.findFirst({
      where: {
        id: appointmentId,
        patientId: patient.id
      },
      include: {
        doctor: {
          include: {
            user: { select: { fullName: true } }
          }
        }
      }
    });

    if (!existing) {
      throw notFound('Không tìm thấy lịch hẹn cần hủy');
    }

    if (existing.status === AppointmentStatus.CANCELLED) {
      throw conflict('Lịch hẹn này đã được hủy trước đó');
    }

    if (
      existing.status !== AppointmentStatus.BOOKED &&
      existing.status !== AppointmentStatus.CHECKED_IN
    ) {
      throw conflict('Chỉ có thể hủy lịch hẹn ở trạng thái đã đặt hoặc đã check-in');
    }

    const updated = await tx.appointment.update({
      where: { id: existing.id },
      data: {
        status: AppointmentStatus.CANCELLED,
        cancelReason: input.reason ?? null
      },
      include: APPOINTMENT_INCLUDE
    });

    await tx.notification.create({
      data: {
        userId: patient.userId,
        title: `Đã hủy lịch khám • ${updated.appointmentCode}`,
        message: `Lịch khám với ${existing.doctor.user.fullName} vào ${getSessionLabel(existing.session)} ngày ${formatDateOnly(existing.appointmentDate)} đã được hủy.`,
        type: NotificationType.APPOINTMENT,
        payload: {
          appointmentId: updated.id,
          appointmentCode: updated.appointmentCode,
          status: AppointmentStatus.CANCELLED
        }
      }
    });

    return updated;
  });

  const liveMap = await getLiveCurrentSttMap([cancelled]);
  const liveCurrentStt =
    liveMap.get(
      sessionKey(
        cancelled.doctorId,
        formatDateOnly(cancelled.appointmentDate),
        cancelled.session
      )
    ) ?? null;

  return mapAppointmentToDto(cancelled, liveCurrentStt);
}

export async function rescheduleAppointment(
  userId: string,
  appointmentId: string,
  input: RescheduleAppointmentInput
): Promise<AppointmentDto> {
  const patient = await resolvePatientByUserId(userId);
  const targetDateStr = input.date.trim();
  const targetDate = parseStrictDate(targetDateStr, 'Ngày khám mới');

  if (targetDateStr < getTodayDateString()) {
    throw badRequest('Không thể đổi lịch khám sang ngày trong quá khứ');
  }

  const rescheduled = await prisma.$transaction(async (tx) => {
    const existing = await tx.appointment.findFirst({
      where: {
        id: appointmentId,
        patientId: patient.id
      }
    });

    if (!existing) {
      throw notFound('Không tìm thấy lịch hẹn cần đổi');
    }

    if (
      existing.status !== AppointmentStatus.BOOKED &&
      existing.status !== AppointmentStatus.CHECKED_IN
    ) {
      throw conflict('Chỉ có thể đổi lịch hẹn ở trạng thái đã đặt hoặc đã check-in');
    }

    const targetDoctorId = input.doctorId ?? existing.doctorId;
    const currentDateStr = formatDateOnly(existing.appointmentDate);

    if (
      targetDoctorId === existing.doctorId &&
      targetDateStr === currentDateStr &&
      input.session === existing.session
    ) {
      throw badRequest('Vui lòng chọn ngày, buổi khám hoặc bác sĩ khác với lịch hẹn hiện tại');
    }

    const doctor = await tx.doctor.findUnique({
      where: { id: targetDoctorId },
      include: {
        user: { select: { fullName: true, isActive: true } },
        department: { select: { id: true, name: true, isActive: true } }
      }
    });
    if (!doctor || !doctor.user.isActive) {
      throw notFound('Không tìm thấy bác sĩ hoặc bác sĩ hiện không hoạt động');
    }
    if (!doctor.department.isActive) {
      throw badRequest('Chuyên khoa của bác sĩ hiện đang tạm ngưng tiếp nhận');
    }

    const targetSchedule = await lockDoctorScheduleForUpdate(
      tx,
      doctor.id,
      targetDateStr,
      input.session
    );

    if (!targetSchedule.is_available) {
      throw conflict(
        'Buổi khám mới hiện đã tạm ngưng nhận đặt lịch',
        undefined,
        'SESSION_UNAVAILABLE'
      );
    }

    const duplicate = await tx.appointment.findFirst({
      where: {
        id: { not: existing.id },
        patientId: patient.id,
        doctorId: doctor.id,
        appointmentDate: targetDate,
        session: input.session,
        status: { not: AppointmentStatus.CANCELLED }
      },
      select: { id: true, appointmentCode: true }
    });
    if (duplicate) {
      throw conflict(
        'Bạn đã có lịch hẹn với bác sĩ này trong buổi khám đã chọn',
        { existingAppointmentId: duplicate.id, appointmentCode: duplicate.appointmentCode },
        'DUPLICATE_BOOKING'
      );
    }

    const activeStats = await tx.appointment.aggregate({
      where: {
        doctorId: doctor.id,
        appointmentDate: targetDate,
        session: input.session,
        status: { not: AppointmentStatus.CANCELLED }
      },
      _count: { _all: true },
      _max: { queueNumber: true }
    });

    if (activeStats._count._all >= targetSchedule.max_patients) {
      throw conflict(
        'Buổi khám mới đã hết chỗ, vui lòng chọn buổi khám hoặc bác sĩ khác',
        { maxPatients: targetSchedule.max_patients, bookedCount: activeStats._count._all },
        'SESSION_FULL'
      );
    }

    const nextQueueNumber =
      Math.max(targetSchedule.last_queue_number, activeStats._max.queueNumber ?? 0) + 1;
    const estimatedTime = computeEstimatedTime(
      input.session,
      nextQueueNumber,
      targetSchedule.avg_minutes_per_patient
    );

    await tx.doctorSchedule.update({
      where: { id: targetSchedule.id },
      data: { lastQueueNumber: nextQueueNumber }
    });

    const updated = await tx.appointment.update({
      where: { id: existing.id },
      data: {
        doctorId: doctor.id,
        departmentId: doctor.departmentId,
        scheduleId: targetSchedule.id,
        appointmentDate: targetDate,
        session: input.session,
        queueNumber: nextQueueNumber,
        estimatedTime,
        status: AppointmentStatus.BOOKED,
        checkedInAt: null
      },
      include: APPOINTMENT_INCLUDE
    });

    await tx.notification.create({
      data: {
        userId: patient.userId,
        title: `Đổi lịch khám thành công • STT mới #${String(nextQueueNumber).padStart(2, '0')}`,
        message: `Lịch khám ${updated.appointmentCode} đã được chuyển sang ${doctor.user.fullName} (${doctor.department.name}) vào ${getSessionLabel(input.session)} ngày ${targetDateStr}. Giờ dự kiến: ${estimatedTime}.`,
        type: NotificationType.APPOINTMENT,
        payload: {
          appointmentId: updated.id,
          appointmentCode: updated.appointmentCode,
          queueNumber: nextQueueNumber,
          appointmentDate: targetDateStr,
          session: input.session
        }
      }
    });

    return updated;
  });

  const liveMap = await getLiveCurrentSttMap([rescheduled]);
  const liveCurrentStt =
    liveMap.get(
      sessionKey(
        rescheduled.doctorId,
        formatDateOnly(rescheduled.appointmentDate),
        rescheduled.session
      )
    ) ?? null;

  return mapAppointmentToDto(rescheduled, liveCurrentStt);
}