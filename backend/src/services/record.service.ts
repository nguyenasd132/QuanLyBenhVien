/**
 * TV3 — Nghiệp vụ Cổng Bác sĩ: hàng đợi theo buổi/STT, gọi số, tiền sử & sinh hiệu bệnh nhân,
 * bệnh án (specialty_results JSONB), kê đơn có cảnh báo dị ứng, tái khám, lịch trực.
 * Đối chiếu: backend/API_CONTRACT.md mục 3.5.
 *
 * Đã cài đặt đầy đủ 13 endpoint: hàng đợi, gọi số (+ thông báo), trạng thái lượt khám,
 * tiền sử bệnh nhân, đối chiếu dị ứng, bệnh án + đơn thuốc, công bố nguyên tử sinh 2 hóa đơn,
 * tái khám/chuyển khoa cấp STT, lịch trực theo buổi.
 */
import crypto from 'crypto';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { authorizeOrThrow, AuthzContext, SubjectAttributes } from '../authz';
import { prisma } from '../config/prisma';
import { scheduleSimulatedClsCompletion } from './pacs-storage.service';
import { billPendingClsOrders, getClsBillingMap, lookupClsBilling } from './billing.service';
import {
  AdmissionOrderInput,
  AppointmentStatusInput,
  CallNextInput,
  CheckAllergiesInput,
  CreateRecordInput,
  DispatchClsInput,
  FollowUpInput,
  LeaveRequestInput,
  NursingOrderInput,
  PrescriptionInput,
  QueueQuery,
  ScheduleQuery,
  UpdateRecordAdmissionInput,
  UpdateRecordInput,
  UpdateScheduleInput,
  UpsertScheduleInput
} from '../schemas/doctor.schema';
import {
  AdmissionOrderJson,
  AllergyWarningDto,
  DigitalSignatureJson,
  LabOrderItem,
  NursingOrderItem,
  PrescriptionItemJson,
  SessionType,
  SpecialtyResultsData
} from '../types';
import { checkPrescriptionAllergies } from '../utils/allergy';
import { defaultShiftCapacity, describeShiftLimits } from '../utils/shift-limits';
import { generateHospitalCode } from '../utils/codes';
import {
  addDays,
  formatDateOnly,
  getSessionBounds,
  getTodayDateString,
  toDateOnly
} from '../utils/date';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { createAppointmentForPatient } from './appointment.service';
import {
  buildHospitalFeeItems,
  buildInvoiceTotalsWithBhyt,
  buildPrescriptionInvoiceItems,
  formatInvoice,
  INVOICE_INCLUDE,
  InvoiceDto
} from './invoice.formatter';
import {
  APPOINTMENT_INCLUDE,
  AppointmentWithRelations,
  formatAppointment,
  formatMedicalRecord,
  formatPatientSummary,
  formatSchedule,
  parseAdmissionOrder,
  parseAllergyWarnings,
  parsePrescriptionItems,
  parseSpecialtyResults,
  RECORD_INCLUDE
} from './record.formatter';

type Tx = Prisma.TransactionClient;

const WAITING_STATUSES: AppointmentStatus[] = ['BOOKED', 'CHECKED_IN'];
const SESSIONS: SessionType[] = ['MORNING', 'AFTERNOON'];
const formatStt = (n: number) => String(n).padStart(3, '0');

/** '' / chuỗi trắng → null; undefined giữ nguyên (không cập nhật). */
function emptyToNull(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  return value && value.trim() ? value.trim() : null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Tạo SubjectAttributes (ABAC) từ hồ sơ bác sĩ đã xác thực. */
function buildDoctorSubject(
  userId: string,
  doctor: { id: string; departmentId: string }
): SubjectAttributes {
  return {
    userId,
    role: 'DOCTOR',
    isActive: true,
    doctorId: doctor.id,
    departmentId: doctor.departmentId
  };
}

/** Lấy hồ sơ bác sĩ từ userId trong JWT. */
export async function getDoctorByUserId(userId: string) {
  const doctor = await prisma.doctor.findUnique({
    where: { userId },
    include: {
      user: { select: { fullName: true } },
      department: { select: { id: true, name: true } },
      room: { select: { id: true, name: true } }
    }
  });
  if (!doctor) throw forbidden('Tài khoản không có hồ sơ bác sĩ');
  return doctor;
}

/** Khóa dòng bác sĩ để các thao tác gọi số/đổi trạng thái không chạy chồng nhau. */
async function lockDoctorQueue(tx: Tx, doctorId: string) {
  await tx.$queryRaw`SELECT id FROM bac_si WHERE id = ${doctorId} FOR UPDATE`;
}

/**
 * Chọn bệnh nhân kế tiếp: ưu tiên người đã tiếp đón (CHECKED_IN); nếu chưa ai tiếp đón thì
 * lấy BOOKED. Trong cùng nhóm: bệnh nhân ưu tiên trước, sau đó STT tăng dần.
 */
function pickNextWaiting<T extends { status: AppointmentStatus; isPriority: boolean; queueNumber: number }>(
  appointments: T[]
): T | null {
  const checkedIn = appointments.filter((a) => a.status === 'CHECKED_IN');
  const pool = checkedIn.length > 0 ? checkedIn : appointments.filter((a) => a.status === 'BOOKED');
  const sorted = [...pool].sort(
    (a, b) => Number(b.isPriority) - Number(a.isPriority) || a.queueNumber - b.queueNumber
  );
  return sorted[0] ?? null;
}

/**
 * Lượt khám vẫn IN_PROGRESS nhưng bệnh nhân KHÔNG ở trong phòng khám: đang đi làm cận lâm sàng,
 * đã có kết quả CLS chờ quay lại, hoặc đã công bố và đang chờ thanh toán/thực hiện y lệnh.
 * Các lượt này không chặn bác sĩ gọi số tiếp theo và không bị "Hoàn tất & gọi tiếp" đóng theo.
 */
const OUT_OF_ROOM_STAGES = ['WAITING_CLS', 'CLS_READY', 'WAITING_PAYMENT_ORDERS'];

function isInRoom(apt: { status: AppointmentStatus; clinicalStage: string | null }) {
  return apt.status === 'IN_PROGRESS' && !OUT_OF_ROOM_STAGES.includes(apt.clinicalStage ?? '');
}

/** Điều kiện Prisma tương ứng isInRoom (clinicalStage NULL cũng tính là đang trong phòng). */
const IN_ROOM_WHERE = {
  status: 'IN_PROGRESS',
  OR: [{ clinicalStage: null }, { clinicalStage: { notIn: OUT_OF_ROOM_STAGES } }]
} satisfies Prisma.AppointmentWhereInput;

/** Thông báo QUEUE_CALL "đến lượt khám" cho bệnh nhân. */
async function notifyQueueCall(tx: Tx, apt: AppointmentWithRelations) {
  const room = apt.doctor.room?.name;
  await tx.notification.create({
    data: {
      userId: apt.patient.userId,
      type: 'QUEUE_CALL',
      title: `Đến lượt khám — STT ${formatStt(apt.queueNumber)}`,
      message:
        `Mời bệnh nhân ${apt.patient.user.fullName} (STT ${formatStt(apt.queueNumber)}) ` +
        `vào ${room ?? 'phòng khám'} gặp ${apt.doctor.user.fullName}.`,
      payload: {
        appointmentId: apt.id,
        appointmentCode: apt.appointmentCode,
        queueNumber: apt.queueNumber,
        session: apt.session,
        roomName: room ?? null,
        doctorName: apt.doctor.user.fullName
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Hàng đợi & lượt khám
// ---------------------------------------------------------------------------

/** GET /api/doctor/queue — hàng đợi theo buổi Sáng/Chiều, sắp theo STT tăng dần. */
export async function getQueue(doctorUserId: string, query: QueueQuery) {
  const doctor = await getDoctorByUserId(doctorUserId);
  const dateStr = query.date ?? getTodayDateString();
  const date = toDateOnly(dateStr);
  const sessions = query.session ? [query.session] : SESSIONS;

  const [schedules, appointments] = await Promise.all([
    prisma.doctorSchedule.findMany({ where: { doctorId: doctor.id, scheduleDate: date } }),
    prisma.appointment.findMany({
      where: {
        doctorId: doctor.id,
        appointmentDate: date,
        session: { in: sessions },
        status: { not: 'CANCELLED' }
      },
      include: APPOINTMENT_INCLUDE,
      orderBy: [{ queueNumber: 'asc' }]
    })
  ]);

  const buildSession = (session: SessionType) => {
    const schedule = schedules.find((s) => s.session === session) ?? null;
    const list = sessions.includes(session) ? appointments.filter((a) => a.session === session) : [];
    const current = list.find(isInRoom) ?? null;
    const next = pickNextWaiting(list);
    const live = current?.queueNumber ?? null;
    const fmt = (a: AppointmentWithRelations) => formatAppointment(a, { liveCurrentStt: live });

    return {
      schedule: schedule ? formatSchedule(schedule, list.length) : null,
      currentServing: current ? fmt(current) : null,
      nextWaiting: next ? fmt(next) : null,
      stats: {
        total: list.length,
        waiting: list.filter((a) => WAITING_STATUSES.includes(a.status)).length,
        inProgress: list.filter((a) => a.status === 'IN_PROGRESS').length,
        completed: list.filter((a) => a.status === 'COMPLETED').length
      },
      appointments: list.map(fmt)
    };
  };

  return { date: dateStr, morning: buildSession('MORNING'), afternoon: buildSession('AFTERNOON') };
}

/**
 * Lượt khám chỉ được "hoàn tất" khi hồ sơ đã kết thúc ca khám (PUBLISHED).
 * Tránh trường hợp bấm Hoàn tất / Gọi số tiếp theo làm đóng lượt khám mà bệnh án còn trống hoặc nháp.
 */
async function assertRecordPublished(
  tx: Prisma.TransactionClient,
  apt: { id: string; queueNumber: number }
) {
  const rec = await tx.medicalRecord.findUnique({
    where: { appointmentId: apt.id },
    select: { status: true }
  });
  if (rec?.status !== 'PUBLISHED') {
    throw conflict(
      `STT ${formatStt(apt.queueNumber)} chưa kết thúc ca khám. Mở hồ sơ, nhập chẩn đoán và bấm "Kết thúc ca khám" để hoàn tất.`,
      { appointmentId: apt.id, recordStatus: rec?.status ?? null },
      'RECORD_NOT_PUBLISHED'
    );
  }
}

/**
 * POST /api/doctor/queue/call-next — gọi số tiếp theo trong buổi & gửi thông báo cho bệnh nhân.
 * Nếu đang có người khám TRONG PHÒNG: cần `completeCurrent: true` để hoàn tất lượt đó trước, nếu không → 409.
 * `completeCurrent` chỉ hoàn tất được khi hồ sơ của lượt đó đã kết thúc ca khám (PUBLISHED), nếu không → 409 RECORD_NOT_PUBLISHED.
 * Bệnh nhân đang đi làm CLS / chờ y lệnh (OUT_OF_ROOM_STAGES) không chặn và không bị hoàn tất theo.
 * Trả `null` khi không còn ai chờ.
 */
export async function callNext(doctorUserId: string, input: CallNextInput) {
  const doctor = await getDoctorByUserId(doctorUserId);
  const date = toDateOnly(input.date ?? getTodayDateString());

  return prisma.$transaction(async (tx) => {
    await lockDoctorQueue(tx, doctor.id);

    const active = await tx.appointment.findMany({
      where: {
        doctorId: doctor.id,
        appointmentDate: date,
        session: input.session,
        status: { in: [...WAITING_STATUSES, 'IN_PROGRESS'] }
      },
      orderBy: { queueNumber: 'asc' }
    });

    const inProgress = active.filter(isInRoom);
    if (inProgress.length > 0) {
      if (!input.completeCurrent) {
        throw conflict(
          `Đang khám STT ${formatStt(inProgress[0].queueNumber)}. Hãy hoàn tất lượt hiện tại trước khi gọi số tiếp theo.`,
          { currentAppointmentId: inProgress[0].id }
        );
      }
      for (const a of inProgress) await assertRecordPublished(tx, a);
      await tx.appointment.updateMany({
        where: { id: { in: inProgress.map((a) => a.id) } },
        data: { status: 'COMPLETED', completedAt: new Date() }
      });
    }

    const next = pickNextWaiting(active);
    if (!next) return null;

    const called = await tx.appointment.update({
      where: { id: next.id },
      data: { status: 'IN_PROGRESS', startedAt: new Date() },
      include: APPOINTMENT_INCLUDE
    });
    await notifyQueueCall(tx, called);
    return formatAppointment(called, { liveCurrentStt: called.queueNumber });
  });
}

const STATUS_TO_ACTION = {
  IN_PROGRESS: 'START',
  COMPLETED: 'COMPLETE',
  NO_SHOW: 'NO_SHOW'
} as const;

const TRANSITIONS: Record<
  'START' | 'COMPLETE' | 'NO_SHOW' | 'CALL_NEXT',
  { from: AppointmentStatus[]; to: AppointmentStatus }
> = {
  START: { from: WAITING_STATUSES, to: 'IN_PROGRESS' },
  CALL_NEXT: { from: WAITING_STATUSES, to: 'IN_PROGRESS' },
  COMPLETE: { from: ['IN_PROGRESS'], to: 'COMPLETED' },
  NO_SHOW: { from: WAITING_STATUSES, to: 'NO_SHOW' }
};

/** PATCH /api/doctor/appointments/:id/status */
export async function updateAppointmentStatus(
  doctorUserId: string,
  appointmentId: string,
  input: AppointmentStatusInput
) {
  const doctor = await getDoctorByUserId(doctorUserId);
  const action = input.action ?? STATUS_TO_ACTION[input.status!];
  const transition = TRANSITIONS[action];

  return prisma.$transaction(async (tx) => {
    await lockDoctorQueue(tx, doctor.id);

    const apt = await tx.appointment.findUnique({ where: { id: appointmentId } });
    if (!apt) throw notFound('Không tìm thấy lượt khám');
    await authorizeOrThrow(buildDoctorSubject(doctorUserId, doctor), 'appointment:update_status', {
      type: 'APPOINTMENT',
      id: apt.id,
      patientId: apt.patientId,
      doctorId: apt.doctorId,
      departmentId: apt.departmentId,
      status: apt.status
    });
    if (!transition.from.includes(apt.status)) {
      throw conflict(`Không thể chuyển lượt khám từ trạng thái ${apt.status} sang ${transition.to}`);
    }
    if (transition.to === 'COMPLETED' && apt.clinicalStage === 'WAITING_CLS') {
      throw conflict(
        `STT ${formatStt(apt.queueNumber)} đang chờ kết quả cận lâm sàng, chưa thể hoàn tất lượt khám.`,
        { clinicalStage: apt.clinicalStage }
      );
    }
    if (transition.to === 'COMPLETED') {
      await assertRecordPublished(tx, apt);
    }

    if (transition.to === 'IN_PROGRESS') {
      const busy = await tx.appointment.findFirst({
        where: {
          ...IN_ROOM_WHERE,
          doctorId: doctor.id,
          appointmentDate: apt.appointmentDate,
          session: apt.session,
          id: { not: apt.id }
        }
      });
      if (busy) {
        throw conflict(
          `Đang khám STT ${formatStt(busy.queueNumber)}. Hãy hoàn tất lượt hiện tại trước.`,
          { currentAppointmentId: busy.id }
        );
      }
    }

    const now = new Date();
    const updated = await tx.appointment.update({
      where: { id: apt.id },
      data: {
        status: transition.to,
        ...(transition.to === 'IN_PROGRESS' ? { startedAt: now } : {}),
        ...(transition.to === 'COMPLETED' ? { completedAt: now } : {})
      },
      include: APPOINTMENT_INCLUDE
    });

    if (transition.to === 'IN_PROGRESS') {
      await notifyQueueCall(tx, updated);
    }
    const live = transition.to === 'IN_PROGRESS' ? updated.queueNumber : null;
    return formatAppointment(updated, { liveCurrentStt: live });
  });
}

/**
 * GET /api/doctor/my-patients — danh sách "Bệnh nhân của tôi":
 * gộp toàn bộ hồ sơ đã khám, bệnh nhân đang điều trị (chờ CLS / y lệnh / nội trú) và đã điều trị xong.
 */
export async function listMyPatients(doctorUserId: string) {
  const doctor = await getDoctorByUserId(doctorUserId);

  const [records, activeAppointments, occupiedBeds] = await Promise.all([
    prisma.medicalRecord.findMany({
      where: { doctorId: doctor.id },
      include: {
        patient: { include: { user: true } },
        appointment: {
          select: {
            id: true,
            appointmentCode: true,
            appointmentDate: true,
            session: true,
            status: true,
            chiefComplaint: true
          }
        },
        prescription: { select: { id: true, status: true, items: true } },
        imagingStudies: { select: { id: true, modality: true, title: true } }
      },
      orderBy: { updatedAt: 'desc' },
      take: 200
    }),
    prisma.appointment.findMany({
      where: {
        doctorId: doctor.id,
        status: { in: ['CHECKED_IN', 'IN_PROGRESS'] }
      },
      include: {
        patient: { include: { user: true } },
        medicalRecord: { select: { id: true } }
      },
      orderBy: [{ appointmentDate: 'desc' }, { queueNumber: 'asc' }],
      take: 100
    }),
    prisma.bed.findMany({
      where: { currentPatientId: { not: null } },
      select: {
        id: true,
        bedNumber: true,
        room: { select: { code: true, name: true, department: { select: { name: true } } } },
        currentPatientId: true
      }
    })
  ]);

  const bedByPatientId = new Map<
    string,
    { bedNumber: string; roomName: string; departmentName: string }
  >();
  for (const b of occupiedBeds) {
    if (b.currentPatientId) {
      bedByPatientId.set(b.currentPatientId, {
        bedNumber: b.bedNumber,
        roomName: b.room?.name || b.room?.code || '',
        departmentName: b.room?.department?.name || ''
      });
    }
  }

  const items: Array<{
    id: string;
    recordId: string | null;
    recordCode: string | null;
    recordStatus: 'DRAFT' | 'PUBLISHED' | null;
    appointmentId: string | null;
    appointmentCode: string | null;
    appointmentDate: string;
    appointmentStatus: string | null;
    patientId: string;
    patientCode: string;
    patientName: string;
    patientPhone: string | null;
    patientGender: string | null;
    patientDob: string | null;
    diagnosis: string | null;
    icdCode: string | null;
    symptoms: string | null;
    treatmentPlan: string | null;
    followUpDate: string | null;
    clsTotal: number;
    clsCompleted: number;
    nursingTotal: number;
    nursingPending: number;
    imagingCount: number;
    prescriptionItemsCount: number;
    inpatientBed: { bedNumber: string; roomName: string; departmentName: string } | null;
    careStage: 'IN_TREATMENT' | 'COMPLETED';
    updatedAt: string;
  }> = [];

  for (const rec of records) {
    const spec = parseSpecialtyResults(rec.specialtyResults);
    const labOrders = Array.isArray(spec.labOrders) ? spec.labOrders : [];
    const nursingOrders = Array.isArray(spec.nursingOrders) ? spec.nursingOrders : [];
    const clsTotal = labOrders.length;
    const clsCompleted = labOrders.filter((l) => l.status === 'COMPLETED').length;
    const nursingTotal = nursingOrders.length;
    const nursingPending = nursingOrders.filter((o) => o.status !== 'COMPLETED').length;
    const inpatientBed = bedByPatientId.get(rec.patientId) || null;
    const isPendingAdmission = Boolean(
      spec.admission?.required &&
        spec.admission.status === 'PENDING'
    );
    const aptStatus = rec.appointment?.status || null;

    const isInTreatment =
      rec.status !== 'PUBLISHED' ||
      clsTotal > clsCompleted ||
      nursingPending > 0 ||
      Boolean(inpatientBed) ||
      isPendingAdmission ||
      (aptStatus !== null && ['CHECKED_IN', 'IN_PROGRESS'].includes(aptStatus));

    items.push({
      id: rec.id,
      recordId: rec.id,
      recordCode: rec.recordCode,
      recordStatus: rec.status as 'DRAFT' | 'PUBLISHED',
      appointmentId: rec.appointment?.id || null,
      appointmentCode: rec.appointment?.appointmentCode || null,
      appointmentDate: rec.appointment?.appointmentDate
        ? rec.appointment.appointmentDate.toISOString().slice(0, 10)
        : rec.createdAt.toISOString().slice(0, 10),
      appointmentStatus: aptStatus,
      patientId: rec.patientId,
      patientCode: rec.patient.patientCode,
      patientName: rec.patient.user.fullName,
      patientPhone: rec.patient.user.phone,
      patientGender: rec.patient.gender,
      patientDob: rec.patient.dateOfBirth ? rec.patient.dateOfBirth.toISOString().slice(0, 10) : null,
      diagnosis: rec.diagnosis,
      icdCode: rec.icdCode,
      symptoms: rec.symptoms,
      treatmentPlan: rec.treatmentPlan,
      followUpDate: spec.followUpDate || null,
      clsTotal,
      clsCompleted,
      nursingTotal,
      nursingPending,
      imagingCount: rec.imagingStudies.length,
      prescriptionItemsCount: Array.isArray(rec.prescription?.items)
        ? rec.prescription.items.length
        : 0,
      inpatientBed,
      careStage: isInTreatment ? 'IN_TREATMENT' : 'COMPLETED',
      updatedAt: rec.updatedAt.toISOString()
    });
  }

  // Bổ sung các lượt khám đang chờ/đang khám chưa tạo hồ sơ bệnh án
  for (const apt of activeAppointments) {
    if (apt.medicalRecord?.id) continue;
    const inpatientBed = bedByPatientId.get(apt.patientId) || null;
    items.push({
      id: `apt-${apt.id}`,
      recordId: null,
      recordCode: null,
      recordStatus: null,
      appointmentId: apt.id,
      appointmentCode: apt.appointmentCode,
      appointmentDate: apt.appointmentDate.toISOString().slice(0, 10),
      appointmentStatus: apt.status,
      patientId: apt.patientId,
      patientCode: apt.patient.patientCode,
      patientName: apt.patient.user.fullName,
      patientPhone: apt.patient.user.phone,
      patientGender: apt.patient.gender,
      patientDob: apt.patient.dateOfBirth ? apt.patient.dateOfBirth.toISOString().slice(0, 10) : null,
      diagnosis: apt.chiefComplaint || null,
      icdCode: null,
      symptoms: apt.chiefComplaint || null,
      treatmentPlan: null,
      followUpDate: null,
      clsTotal: 0,
      clsCompleted: 0,
      nursingTotal: 0,
      nursingPending: 0,
      imagingCount: 0,
      prescriptionItemsCount: 0,
      inpatientBed,
      careStage: 'IN_TREATMENT',
      updatedAt: apt.updatedAt.toISOString()
    });
  }

  items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const inTreatment = items.filter((i) => i.careStage === 'IN_TREATMENT').length;
  const completed = items.filter((i) => i.careStage === 'COMPLETED').length;

  return {
    items,
    counts: {
      total: items.length,
      inTreatment,
      completed
    }
  };
}

/**
 * GET /api/doctor/patients/:id — hồ sơ, dị ứng, bệnh nền, lịch sử lượt khám (kèm sinh hiệu
 * điều dưỡng đo) và bệnh án cũ. Bác sĩ chỉ xem được bệnh nhân đã/đang khám với mình;
 * bệnh án nháp của bác sĩ khác bị ẩn.
 */
export async function getPatientHistory(
  doctorUserId: string,
  patientId: string,
  authzContext?: AuthzContext
) {
  const doctor = await getDoctorByUserId(doctorUserId);

  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    include: { user: true }
  });
  if (!patient) throw notFound('Không tìm thấy bệnh nhân');

  const linked = await prisma.appointment.count({ where: { patientId, doctorId: doctor.id } });
  await authorizeOrThrow(
    buildDoctorSubject(doctorUserId, doctor),
    'patient_history:read',
    {
      type: 'PATIENT_HISTORY',
      id: patientId,
      patientId,
      hasCareRelationship: linked > 0
    },
    { context: authzContext }
  );

  const [appointments, records] = await Promise.all([
    prisma.appointment.findMany({
      where: { patientId },
      include: APPOINTMENT_INCLUDE,
      orderBy: [{ appointmentDate: 'desc' }, { queueNumber: 'desc' }]
    }),
    prisma.medicalRecord.findMany({
      where: { patientId, OR: [{ status: 'PUBLISHED' }, { doctorId: doctor.id }] },
      include: RECORD_INCLUDE,
      orderBy: { createdAt: 'desc' }
    })
  ]);

  const medicalRecords = records.map(formatMedicalRecord);
  return {
    patient: formatPatientSummary(patient),
    appointments: appointments.map((a) => formatAppointment(a)),
    records: medicalRecords,
    medicalRecords
  };
}

// ---------------------------------------------------------------------------
// Đối chiếu dị ứng
// ---------------------------------------------------------------------------

/** POST /api/doctor/prescriptions/check-allergies — gọi ngay khi bác sĩ thêm/bớt thuốc. */
export async function checkAllergies(
  input: CheckAllergiesInput
): Promise<{ warnings: AllergyWarningDto[]; hasWarnings: boolean }> {
  const patient = await prisma.patient.findUnique({
    where: { id: input.patientId },
    select: { allergies: true, chronicConditions: true }
  });
  if (!patient) throw notFound('Không tìm thấy bệnh nhân');

  const uniqueIds = [...new Set(input.medicineIds)];
  const medicines = await prisma.medicine.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, name: true, genericName: true, contraindications: true }
  });
  if (medicines.length !== uniqueIds.length) {
    const found = new Set(medicines.map((m) => m.id));
    throw badRequest('Có thuốc không tồn tại trong danh mục', {
      missingMedicineIds: uniqueIds.filter((id) => !found.has(id))
    });
  }

  const warnings = checkPrescriptionAllergies(patient, medicines);
  return { warnings, hasWarnings: warnings.length > 0 };
}

// ---------------------------------------------------------------------------
// Bệnh án & đơn thuốc
// ---------------------------------------------------------------------------

async function resolveAdmissionOrder(
  tx: Tx,
  doctor: DoctorProfile,
  existingAdmission: AdmissionOrderJson | null | undefined,
  inputAdmission: AdmissionOrderInput | null | undefined
): Promise<AdmissionOrderJson | undefined> {
  if (inputAdmission === undefined) {
    return existingAdmission ?? undefined;
  }
  if (inputAdmission === null || inputAdmission.required === false) {
    if (existingAdmission?.status === 'ASSIGNED') {
      throw conflict('Bệnh nhân đã được xếp giường nội trú từ chỉ định này, không thể hủy');
    }
    return undefined;
  }
  if (existingAdmission?.status === 'ASSIGNED') {
    return existingAdmission;
  }

  const targetDeptId = inputAdmission.departmentId || doctor.department.id;
  const dept = await tx.department.findUnique({
    where: { id: targetDeptId },
    select: { id: true, name: true, isActive: true }
  });
  if (!dept || !dept.isActive) {
    throw notFound('Không tìm thấy khoa nội trú được chỉ định');
  }

  return {
    required: true,
    status: 'PENDING',
    departmentId: dept.id,
    departmentName: dept.name,
    priority: inputAdmission.priority ?? 'NORMAL',
    reason: emptyToNull(inputAdmission.reason) ?? null,
    requestedAt:
      existingAdmission?.status === 'PENDING'
        ? existingAdmission.requestedAt
        : new Date().toISOString(),
    requestedByDoctorId: doctor.id,
    requestedByDoctorName: doctor.user.fullName
  };
}

async function notifyNursesOfAdmissionOrder(
  tx: Tx,
  record: { id: string; recordCode: string; patientId: string },
  patient: { patientCode: string; user: { fullName: string } },
  admission: AdmissionOrderJson
) {
  let nurses = await tx.nurse.findMany({
    where: { departmentId: admission.departmentId, user: { isActive: true } },
    select: { userId: true },
    take: 10
  });
  if (nurses.length === 0) {
    nurses = await tx.nurse.findMany({
      where: { user: { isActive: true } },
      select: { userId: true },
      take: 10
    });
  }
  if (nurses.length === 0) return;

  const prefix = admission.priority === 'URGENT' ? '[KHẨN CẤP] ' : '';
  await tx.notification.createMany({
    data: nurses.map((n) => ({
      userId: n.userId,
      type: 'SYSTEM',
      title: `${prefix}Chỉ định nhập viện mới • ${patient.user.fullName}`,
      message: `${admission.requestedByDoctorName ?? 'Bác sĩ'} chỉ định bệnh nhân ${patient.user.fullName} (${patient.patientCode}) nhập viện vào khoa ${admission.departmentName ?? ''}.${admission.reason ? ` Lý do: ${admission.reason}` : ''}`,
      payload: {
        medicalRecordId: record.id,
        recordCode: record.recordCode,
        patientId: record.patientId,
        departmentId: admission.departmentId,
        priority: admission.priority
      }
    }))
  });
}

function resolveNursingOrders(
  doctorName: string,
  inputOrders?: NursingOrderInput[],
  existingOrders?: NursingOrderItem[]
): NursingOrderItem[] | undefined {
  if (inputOrders === undefined) {
    return existingOrders && existingOrders.length > 0 ? existingOrders : undefined;
  }
  if (inputOrders.length === 0) return undefined;
  const nowIso = new Date().toISOString();
  const existingById = new Map((existingOrders ?? []).map((o) => [o.id, o]));
  return inputOrders.map((o, idx) => {
    const prev = o.id ? existingById.get(o.id) : undefined;
    return {
      id: prev?.id || o.id || `no-${Date.now()}-${idx + 1}`,
      title: o.title,
      medicationName: o.medicationName ?? prev?.medicationName ?? null,
      dosage: o.dosage ?? prev?.dosage ?? null,
      monitoringMinutes: o.monitoringMinutes ?? prev?.monitoringMinutes ?? null,
      instructions: o.instructions ?? prev?.instructions ?? null,
      status: prev?.status ?? o.status ?? 'PENDING',
      orderedAt: prev?.orderedAt ?? nowIso,
      orderedByDoctorName: prev?.orderedByDoctorName ?? doctorName,
      completedAt: prev?.completedAt ?? null,
      completedByNurseName: prev?.completedByNurseName ?? null,
      executionNotes: prev?.executionNotes ?? null,
      followUpTemperature: prev?.followUpTemperature ?? null
    };
  });
}

/**
 * Dựng specialty_results JSONB: kiểm tra dịch vụ CLS tồn tại, và bổ sung các dịch vụ trong
 * `orderedServiceIds` chưa có trong `labOrders` thành chỉ định mới (ORDERED).
 */
async function buildSpecialtyResults(
  tx: Tx,
  doctorName: string,
  base: {
    examFindings?: string;
    imagingNotes?: string;
    labOrders?: LabOrderItem[];
    nursingOrders?: NursingOrderInput[];
    followUpDate?: string | null;
  },
  orderedServiceIds: string[],
  resolvedAdmission?: AdmissionOrderJson,
  existingSpecialty?: SpecialtyResultsData
): Promise<SpecialtyResultsData> {
  const nowIso = new Date().toISOString();
  const labOrders: LabOrderItem[] = (base.labOrders ?? []).map((o, idx) => ({
    ...o,
    id: o.id || `cls-${Date.now()}-${idx + 1}`,
    orderedAt: o.orderedAt || nowIso
  }));
  const ids = [
    ...new Set([
      ...orderedServiceIds,
      ...labOrders.map((o) => o.serviceId).filter((id): id is string => Boolean(id))
    ])
  ];

  if (ids.length > 0) {
    const services = await tx.service.findMany({
      where: { id: { in: ids }, isActive: true },
      select: { id: true, name: true, category: true }
    });
    const byId = new Map(services.map((s) => [s.id, s]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw badRequest('Có dịch vụ cận lâm sàng không tồn tại hoặc đã ngưng', {
        missingServiceIds: missing
      });
    }
    const inLabOrders = new Set(labOrders.map((o) => o.serviceId));
    for (const id of orderedServiceIds) {
      if (inLabOrders.has(id)) continue;
      const s = byId.get(id)!;
      labOrders.push({
        id: `cls-${Date.now()}-${labOrders.length + 1}`,
        serviceId: s.id,
        testName: s.name,
        category: s.category,
        status: 'ORDERED',
        orderedAt: nowIso
      });
      inLabOrders.add(id);
    }
  }

  const nursingOrders = resolveNursingOrders(
    doctorName,
    base.nursingOrders,
    existingSpecialty?.nursingOrders
  );
  const followUpDate =
    base.followUpDate !== undefined
      ? emptyToNull(base.followUpDate) ?? undefined
      : existingSpecialty?.followUpDate ?? undefined;

  return {
    ...(base.examFindings ? { examFindings: base.examFindings } : {}),
    ...(base.imagingNotes ? { imagingNotes: base.imagingNotes } : {}),
    labOrders,
    ...(nursingOrders ? { nursingOrders } : {}),
    ...(existingSpecialty?.digitalSignature
      ? { digitalSignature: existingSpecialty.digitalSignature }
      : {}),
    ...(followUpDate ? { followUpDate } : {}),
    ...(resolvedAdmission ? { admission: resolvedAdmission } : {})
  };
}

/**
 * Tạo/thay thế đơn thuốc của bệnh án: lấy giá hiện hành, kiểm tra tồn kho,
 * đối chiếu dị ứng & bệnh nền và lưu cảnh báo vào `allergy_warnings` JSONB.
 */
async function savePrescription(
  tx: Tx,
  record: { id: string; patientId: string; doctorId: string },
  input: PrescriptionInput
): Promise<AllergyWarningDto[]> {
  const ids = input.items.map((i) => i.medicineId);
  const [patient, medicines] = await Promise.all([
    tx.patient.findUniqueOrThrow({
      where: { id: record.patientId },
      select: { allergies: true, chronicConditions: true }
    }),
    tx.medicine.findMany({ where: { id: { in: ids }, isActive: true } })
  ]);
  const byId = new Map(medicines.map((m) => [m.id, m]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw badRequest('Có thuốc không tồn tại hoặc đã ngưng kinh doanh', { missingMedicineIds: missing });
  }

  const shortages = input.items
    .filter((i) => i.quantity > byId.get(i.medicineId)!.stockQuantity)
    .map((i) => {
      const m = byId.get(i.medicineId)!;
      return { medicineId: m.id, medicineName: m.name, requested: i.quantity, inStock: m.stockQuantity };
    });
  if (shortages.length > 0) {
    throw conflict('Số lượng kê vượt tồn kho nhà thuốc', shortages, 'INSUFFICIENT_STOCK');
  }

  const items: PrescriptionItemJson[] = input.items.map((i, index) => {
    const m = byId.get(i.medicineId)!;
    return {
      id: `${record.id}-${index + 1}`,
      medicineId: m.id,
      medicineCode: m.code,
      medicineName: m.name,
      genericName: m.genericName,
      unit: m.unit,
      quantity: i.quantity,
      dosage: i.dosage,
      frequency: i.frequency ?? null,
      durationDays: i.durationDays ?? null,
      instructions: i.instructions ?? null,
      unitPrice: m.unitPrice,
      lineTotal: m.unitPrice * i.quantity
    };
  });
  const totalAmount = items.reduce((sum, it) => sum + it.lineTotal, 0);
  const warnings = checkPrescriptionAllergies(patient, medicines);

  const data = {
    notes: emptyToNull(input.notes) ?? null,
    items: items as unknown as Prisma.InputJsonValue,
    allergyWarnings: warnings as unknown as Prisma.InputJsonValue,
    totalAmount
  };
  await tx.prescription.upsert({
    where: { medicalRecordId: record.id },
    create: {
      ...data,
      prescriptionCode: generateHospitalCode('DT'),
      medicalRecordId: record.id,
      patientId: record.patientId,
      doctorId: record.doctorId
    },
    update: data
  });
  return warnings;
}

async function buildSaveResponse(
  tx: Tx,
  recordId: string,
  allergyWarnings: AllergyWarningDto[],
  invoices: InvoiceDto[] = []
) {
  const record = await tx.medicalRecord.findUniqueOrThrow({
    where: { id: recordId },
    include: RECORD_INCLUDE
  });
  const medicalRecord = formatMedicalRecord(record);
  return {
    medicalRecord,
    prescription: medicalRecord.prescription,
    invoices,
    allergyWarnings
  };
}

/** GET /api/doctor/records/:id — bác sĩ xem bệnh án của mình, hoặc bệnh án đã công bố. */
export async function getRecordById(doctorUserId: string, recordId: string) {
  const doctor = await getDoctorByUserId(doctorUserId);
  const record = await prisma.medicalRecord.findUnique({
    where: { id: recordId },
    include: RECORD_INCLUDE
  });
  if (!record) throw notFound('Không tìm thấy hồ sơ khám');
  await authorizeOrThrow(buildDoctorSubject(doctorUserId, doctor), 'medical_record:read', {
    type: 'MEDICAL_RECORD',
    id: record.id,
    patientId: record.patientId,
    doctorId: record.doctorId,
    status: record.status
  });
  return formatMedicalRecord(record);
}

/**
 * POST /api/doctor/records — lưu bệnh án (nháp, hoặc công bố luôn nếu `publish: true`) (triệu chứng, chẩn đoán ICD-10, kết quả chuyên khoa
 * & CLS JSONB) kèm đơn thuốc có cảnh báo dị ứng. Lượt khám đang chờ sẽ chuyển sang IN_PROGRESS.
 */
export async function createRecord(doctorUserId: string, input: CreateRecordInput) {
  const doctor = await getDoctorByUserId(doctorUserId);

  return prisma.$transaction(async (tx) => {
    const apt = await tx.appointment.findUnique({
      where: { id: input.appointmentId },
      include: {
        medicalRecord: { select: { id: true } },
        patient: { select: { id: true, patientCode: true, user: { select: { fullName: true } } } }
      }
    });
    if (!apt) throw notFound('Không tìm thấy lượt khám');
    await authorizeOrThrow(buildDoctorSubject(doctorUserId, doctor), 'medical_record:create', {
      type: 'MEDICAL_RECORD',
      id: apt.id,
      patientId: apt.patientId,
      doctorId: apt.doctorId,
      departmentId: apt.departmentId,
      status: apt.status
    });
    if (apt.status === 'CANCELLED' || apt.status === 'NO_SHOW') {
      throw conflict(`Không thể lập bệnh án cho lượt khám ở trạng thái ${apt.status}`);
    }
    if (apt.medicalRecord) {
      throw conflict('Lượt khám đã có bệnh án, hãy cập nhật bằng PUT /api/doctor/records/:id', {
        medicalRecordId: apt.medicalRecord.id
      });
    }

    const rawAdmission =
      input.admissionOrder !== undefined
        ? input.admissionOrder
        : input.specialtyResults?.admission;
    const resolvedAdmission = await resolveAdmissionOrder(tx, doctor, undefined, rawAdmission);

    const specialtyResults = await buildSpecialtyResults(
      tx,
      doctor.user.fullName,
      input.specialtyResults ?? {},
      input.orderedServiceIds ?? [],
      resolvedAdmission
    );

    const record = await tx.medicalRecord.create({
      data: {
        recordCode: generateHospitalCode('HS'),
        appointmentId: apt.id,
        patientId: apt.patientId,
        doctorId: doctor.id,
        symptoms: emptyToNull(input.symptoms) ?? null,
        diagnosis: input.diagnosis,
        icdCode: emptyToNull(input.icdCode) ?? null,
        clinicalNotes: emptyToNull(input.clinicalNotes) ?? null,
        treatmentPlan: emptyToNull(input.treatmentPlan) ?? null,
        specialtyResults: specialtyResults as unknown as Prisma.InputJsonValue
      }
    });

    if (resolvedAdmission?.status === 'PENDING') {
      await notifyNursesOfAdmissionOrder(tx, record, apt.patient, resolvedAdmission);
    }

    if (WAITING_STATUSES.includes(apt.status)) {
      await tx.appointment.update({
        where: { id: apt.id },
        data: { status: 'IN_PROGRESS', startedAt: apt.startedAt ?? new Date() }
      });
    }

    const warnings =
      input.prescription && input.prescription.items.length > 0
        ? await savePrescription(tx, record, input.prescription)
        : [];

    if (input.publish) {
      const invoices = await publishInTx(tx, doctor, record.id);
      return buildSaveResponse(tx, record.id, warnings, invoices);
    }
    return buildSaveResponse(tx, record.id, warnings);
  });
}

/**
 * PUT /api/doctor/records/:id — cập nhật bệnh án nháp (chỉ các trường được gửi).
 * `prescription`: bỏ qua = giữ nguyên; `null` hoặc `items: []` = xóa đơn; có items = thay thế đơn.
 */
export async function updateRecord(doctorUserId: string, recordId: string, input: UpdateRecordInput) {
  const doctor = await getDoctorByUserId(doctorUserId);

  return prisma.$transaction(async (tx) => {
    const record = await tx.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        prescription: { include: { invoice: { select: { id: true } } } },
        patient: { select: { id: true, patientCode: true, user: { select: { fullName: true } } } }
      }
    });
    if (!record) throw notFound('Không tìm thấy hồ sơ khám');
    await authorizeOrThrow(buildDoctorSubject(doctorUserId, doctor), 'medical_record:update', {
      type: 'MEDICAL_RECORD',
      id: record.id,
      patientId: record.patientId,
      doctorId: record.doctorId,
      status: record.status
    });
    if (record.status === 'PUBLISHED') throw conflict('Bệnh án đã công bố, không thể chỉnh sửa');
    if (input.appointmentId && input.appointmentId !== record.appointmentId) {
      throw badRequest('appointmentId không khớp với bệnh án');
    }

    const data: Prisma.MedicalRecordUpdateInput = {};
    if (input.symptoms !== undefined) data.symptoms = emptyToNull(input.symptoms);
    if (input.diagnosis !== undefined) data.diagnosis = input.diagnosis;
    if (input.icdCode !== undefined) data.icdCode = emptyToNull(input.icdCode);
    if (input.clinicalNotes !== undefined) data.clinicalNotes = emptyToNull(input.clinicalNotes);
    if (input.treatmentPlan !== undefined) data.treatmentPlan = emptyToNull(input.treatmentPlan);

    const existingSpecialty = parseSpecialtyResults(record.specialtyResults);
    const existingAdmission = existingSpecialty.admission ?? parseAdmissionOrder(undefined);
    const inputAdmission =
      input.admissionOrder !== undefined
        ? input.admissionOrder
        : input.specialtyResults?.admission;

    let newlyPendingAdmission: AdmissionOrderJson | undefined;
    if (
      input.specialtyResults !== undefined ||
      (input.orderedServiceIds?.length ?? 0) > 0 ||
      input.admissionOrder !== undefined
    ) {
      const base = input.specialtyResults ?? existingSpecialty;
      const resolvedAdmission = await resolveAdmissionOrder(
        tx,
        doctor,
        existingAdmission,
        inputAdmission
      );
      if (resolvedAdmission?.status === 'PENDING' && existingAdmission?.status !== 'PENDING') {
        newlyPendingAdmission = resolvedAdmission;
      }
      data.specialtyResults = (await buildSpecialtyResults(
        tx,
        doctor.user.fullName,
        base,
        input.orderedServiceIds ?? [],
        resolvedAdmission,
        existingSpecialty
      )) as unknown as Prisma.InputJsonValue;
    }

    if (Object.keys(data).length > 0) {
      await tx.medicalRecord.update({ where: { id: record.id }, data });
    }
    if (newlyPendingAdmission) {
      await notifyNursesOfAdmissionOrder(tx, record, record.patient, newlyPendingAdmission);
    }

    let warnings: AllergyWarningDto[];
    const existingRx = record.prescription;
    if (input.prescription === undefined) {
      warnings = parseAllergyWarnings(existingRx?.allergyWarnings);
    } else {
      if (existingRx && (existingRx.invoice || existingRx.status !== 'PENDING_PAYMENT')) {
        throw conflict('Đơn thuốc đã lập hóa đơn hoặc đã thanh toán, không thể sửa');
      }
      if (input.prescription === null || input.prescription.items.length === 0) {
        if (existingRx) await tx.prescription.delete({ where: { id: existingRx.id } });
        warnings = [];
      } else {
        warnings = await savePrescription(tx, record, input.prescription);
      }
    }

    if (input.publish) {
      const invoices = await publishInTx(tx, doctor, record.id);
      return buildSaveResponse(tx, record.id, warnings, invoices);
    }
    return buildSaveResponse(tx, record.id, warnings);
  });
}

/**
 * POST /api/doctor/appointments/:id/dispatch-cls — gửi phiếu chỉ định cận lâm sàng sang phòng XN / CĐHA
 * và chuyển trạng thái lượt khám sang WAITING_CLS.
 */
export async function dispatchClsOrders(
  doctorUserId: string,
  appointmentId: string,
  input: DispatchClsInput
) {
  const doctor = await getDoctorByUserId(doctorUserId);

  return prisma.$transaction(async (tx) => {
    const apt = await tx.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        medicalRecord: true,
        patient: {
          select: { id: true, userId: true, patientCode: true, user: { select: { fullName: true } } }
        }
      }
    });
    if (!apt) throw notFound('Không tìm thấy lượt khám');
    if (apt.doctorId !== doctor.id) throw forbidden('Lượt khám không thuộc bác sĩ này');
    if (apt.status === 'CANCELLED' || apt.status === 'NO_SHOW' || apt.status === 'COMPLETED') {
      throw conflict(`Không thể gửi chỉ định CLS cho lượt khám ở trạng thái ${apt.status}`);
    }

    const existingSpecialty = apt.medicalRecord
      ? parseSpecialtyResults(apt.medicalRecord.specialtyResults)
      : { labOrders: [] };

    const mergedSpecialty = await buildSpecialtyResults(
      tx,
      doctor.user.fullName,
      {
        examFindings: input.examFindings ?? existingSpecialty.examFindings,
        imagingNotes: existingSpecialty.imagingNotes,
        labOrders: input.labOrders,
        nursingOrders: existingSpecialty.nursingOrders,
        followUpDate: existingSpecialty.followUpDate
      },
      input.orderedServiceIds ?? [],
      existingSpecialty.admission ?? undefined,
      existingSpecialty
    );

    if (!mergedSpecialty.labOrders || mergedSpecialty.labOrders.length === 0) {
      throw badRequest('Vui lòng chọn ít nhất một dịch vụ Cận lâm sàng để gửi phiếu');
    }

    let recordId: string;
    let recordCode: string;
    if (apt.medicalRecord) {
      const updatedRec = await tx.medicalRecord.update({
        where: { id: apt.medicalRecord.id },
        data: {
          ...(input.symptoms !== undefined ? { symptoms: emptyToNull(input.symptoms) } : {}),
          ...(input.clinicalNotes !== undefined
            ? { clinicalNotes: emptyToNull(input.clinicalNotes) }
            : {}),
          specialtyResults: mergedSpecialty as unknown as Prisma.InputJsonValue
        }
      });
      recordId = updatedRec.id;
      recordCode = updatedRec.recordCode;
    } else {
      const createdRec = await tx.medicalRecord.create({
        data: {
          recordCode: generateHospitalCode('HS'),
          appointmentId: apt.id,
          patientId: apt.patientId,
          doctorId: doctor.id,
          symptoms: emptyToNull(input.symptoms) ?? apt.chiefComplaint ?? null,
          diagnosis: 'Đang chờ kết quả cận lâm sàng',
          clinicalNotes: emptyToNull(input.clinicalNotes) ?? null,
          specialtyResults: mergedSpecialty as unknown as Prisma.InputJsonValue
        }
      });
      recordId = createdRec.id;
      recordCode = createdRec.recordCode;
    }

    // Thu tiền CLS trước khi thực hiện: lập hóa đơn dịch vụ cho các chỉ định mới
    const clsInvoice = await billPendingClsOrders(tx, {
      appointmentId: apt.id,
      patientId: apt.patientId,
      labOrders: mergedSpecialty.labOrders,
      bhytCoverageRate: apt.bhytApplied ? apt.bhytCoverageRate : 0
    });
    if (clsInvoice && clsInvoice.status === 'UNPAID') {
      await tx.notification.create({
        data: {
          userId: apt.patient.userId,
          type: 'PAYMENT',
          title: `Thanh toán chỉ định cận lâm sàng • ${clsInvoice.invoiceCode}`,
          message: `Vui lòng thanh toán ${clsInvoice.totalAmount.toLocaleString('vi-VN')}đ tại quầy thu ngân hoặc qua VietQR trước khi làm xét nghiệm/chẩn đoán hình ảnh.`,
          payload: { invoiceId: clsInvoice.id, invoiceCode: clsInvoice.invoiceCode, appointmentId: apt.id }
        }
      });
    }

    const allClsCompleted = mergedSpecialty.labOrders.every((o) => o.status === 'COMPLETED');
    await tx.appointment.update({
      where: { id: apt.id },
      data: {
        status: WAITING_STATUSES.includes(apt.status) ? 'IN_PROGRESS' : apt.status,
        startedAt: apt.startedAt ?? new Date(),
        clinicalStage: allClsCompleted ? 'CLS_READY' : 'WAITING_CLS'
      }
    });

    const nurses = await tx.nurse.findMany({
      where: { user: { isActive: true } },
      select: { userId: true },
      take: 10
    });
    if (nurses.length > 0) {
      const pendingNames = mergedSpecialty.labOrders
        .filter((o) => o.status !== 'COMPLETED')
        .map((o) => o.testName)
        .join(', ');
      await tx.notification.createMany({
        data: nurses.map((n) => ({
          userId: n.userId,
          type: 'SYSTEM',
          title: `Phiếu chỉ định CLS mới • ${apt.patient.user.fullName}`,
          message: `${doctor.user.fullName} gửi phiếu cận lâm sàng (${pendingNames || mergedSpecialty.labOrders!.length + ' dịch vụ'}) cho BN ${apt.patient.user.fullName} (${apt.patient.patientCode}).`,
          payload: {
            kind: 'CLS_ORDERED',
            medicalRecordId: recordId,
            recordCode,
            appointmentId: apt.id,
            clsCount: mergedSpecialty.labOrders!.length
          }
        }))
      });
    }

    const refreshed = await tx.medicalRecord.findUniqueOrThrow({
      where: { id: recordId },
      include: RECORD_INCLUDE
    });
    return {
      formatted: formatMedicalRecord(refreshed),
      hasPendingCls: !allClsCompleted
    };
  }).then(({ formatted, hasPendingCls }) => {
    // Mô phỏng Kỹ thuật viên Hình ảnh y học & Xét nghiệm thực hiện và tự động trả kết quả sau 5 giây
    if (hasPendingCls && process.env.NODE_ENV !== 'test') {
      scheduleSimulatedClsCompletion(formatted.id, 5000);
    }
    return formatted;
  });
}

// ---------------------------------------------------------------------------
// Công bố kết quả (nguyên tử)
// ---------------------------------------------------------------------------

type DoctorProfile = Awaited<ReturnType<typeof getDoctorByUserId>>;

/**
 * Công bố bệnh án trong transaction đang mở (dùng chung cho /publish và `publish: true`):
 * 1. Khóa dòng bệnh án (FOR UPDATE), chặn kê đơn nếu có cảnh báo dị ứng HIGH
 * 2. Hóa đơn HOSPITAL_FEE: phí khám bác sĩ + dịch vụ CLS chưa thu trước (BHYT trừ theo từng dòng trong danh mục)
 * 3. Hóa đơn PRESCRIPTION (nếu có đơn thuốc) — tách biệt, BHYT chỉ trả thuốc thuộc danh mục
 * 4. Bệnh án → PUBLISHED kèm chữ ký số, lượt khám → COMPLETED hoặc WAITING_PAYMENT_ORDERS nếu có y lệnh điều dưỡng
 */
async function publishInTx(tx: Tx, doctor: DoctorProfile, recordId: string): Promise<InvoiceDto[]> {
  await tx.$queryRaw`SELECT id FROM ho_so_benh_an WHERE id = ${recordId} FOR UPDATE`;

  const record = await tx.medicalRecord.findUnique({
    where: { id: recordId },
    include: {
      prescription: true,
      appointment: {
        select: {
          id: true,
          status: true,
          startedAt: true,
          bhytApplied: true,
          bhytCoverageRate: true
        }
      },
      patient: {
        select: {
          userId: true,
          patientCode: true,
          allergies: true,
          chronicConditions: true,
          user: { select: { fullName: true } }
        }
      }
    }
  });
  if (!record) throw notFound('Không tìm thấy hồ sơ khám');
  await authorizeOrThrow(buildDoctorSubject(doctor.userId, doctor), 'medical_record:publish', {
    type: 'MEDICAL_RECORD',
    id: record.id,
    patientId: record.patientId,
    doctorId: record.doctorId,
    status: record.status
  });
  if (record.status === 'PUBLISHED') {
    throw conflict('Bệnh án đã được công bố trước đó', { medicalRecordId: record.id }, 'ALREADY_PUBLISHED');
  }
  if (!record.diagnosis.trim()) throw badRequest('Cần nhập chẩn đoán trước khi công bố');
  if (record.appointment.status === 'CANCELLED' || record.appointment.status === 'NO_SHOW') {
    throw conflict(`Không thể công bố kết quả cho lượt khám ở trạng thái ${record.appointment.status}`);
  }

  // (1b) Chặn cứng nếu đơn thuốc còn thuốc gây dị ứng mức NẶNG (HIGH)
  const rx = record.prescription;
  const rxItems = parsePrescriptionItems(rx?.items);
  if (rx && rxItems.length > 0) {
    const meds = await tx.medicine.findMany({
      where: { id: { in: rxItems.map((i) => i.medicineId) } },
      select: { id: true, name: true, genericName: true, contraindications: true }
    });
    const freshWarnings = checkPrescriptionAllergies(record.patient, meds);
    const highWarnings = freshWarnings.filter((w) => w.severity === 'HIGH');
    if (highWarnings.length > 0) {
      throw conflict(
        `Chặn ký số: Đơn thuốc chứa hoạt chất gây dị ứng nặng (${highWarnings.map((w) => w.medicineName).join(', ')}). Vui lòng đổi sang phác đồ thay thế.`,
        { allergyWarnings: highWarnings },
        'ALLERGY_BLOCKED'
      );
    }
  }

  const parsedSpecialty = parseSpecialtyResults(record.specialtyResults);
  const bhytRate =
    record.appointment.bhytApplied && record.appointment.bhytCoverageRate > 0
      ? Math.min(100, Math.max(0, record.appointment.bhytCoverageRate))
      : 0;
  const invoiceIds: string[] = [];

  // (2) Hóa đơn viện phí
  const existingFee = await tx.invoice.findFirst({
    where: { appointmentId: record.appointmentId, invoiceType: 'HOSPITAL_FEE', status: { not: 'CANCELLED' } },
    select: { id: true }
  });
  if (existingFee) {
    invoiceIds.push(existingFee.id);
  } else {
    // Chỉ định CLS đã lập hóa đơn thu trước (CLS_SERVICE) không tính lại vào viện phí
    const clsBilling = await getClsBillingMap(tx, [record.appointmentId]);
    const labOrders = (parsedSpecialty.labOrders ?? []).filter(
      (o) => !lookupClsBilling(clsBilling, record.appointmentId, o.id)
    );
    const serviceIds = [
      ...new Set(labOrders.map((o) => o.serviceId).filter((id): id is string => Boolean(id)))
    ];
    const services = serviceIds.length
      ? await tx.service.findMany({
          where: { id: { in: serviceIds } },
          select: { id: true, name: true, unitPrice: true, bhytCovered: true, bhytPrice: true }
        })
      : [];
    const byId = new Map(services.map((sv) => [sv.id, sv]));
    const items = buildHospitalFeeItems(
      {
        description: `Phí khám ${doctor.department.name} - ${doctor.doctorCode}`,
        fee: doctor.consultationFee
      },
      serviceIds.map((id) => byId.get(id)).filter((sv): sv is NonNullable<typeof sv> => Boolean(sv))
    );
    const feeTotals = buildInvoiceTotalsWithBhyt(items, bhytRate);
    const fee = await tx.invoice.create({
      data: {
        invoiceCode: generateHospitalCode('HD'),
        patientId: record.patientId,
        appointmentId: record.appointmentId,
        invoiceType: 'HOSPITAL_FEE',
        items: feeTotals.items as unknown as Prisma.InputJsonValue,
        subtotal: feeTotals.subtotal,
        insuranceDiscount: feeTotals.insuranceDiscount,
        totalAmount: feeTotals.totalAmount
      }
    });
    invoiceIds.push(fee.id);
  }

  // (3) Hóa đơn tiền thuốc
  if (rx && rxItems.length > 0) {
    const existingRxInvoice = await tx.invoice.findUnique({
      where: { prescriptionId: rx.id },
      select: { id: true }
    });
    if (existingRxInvoice) {
      invoiceIds.push(existingRxInvoice.id);
    } else {
      const medBhyt = await tx.medicine.findMany({
        where: { id: { in: rxItems.map((i) => i.medicineId) } },
        select: { id: true, bhytCovered: true, bhytPrice: true }
      });
      const items = buildPrescriptionInvoiceItems(
        rxItems,
        new Map(medBhyt.map((m) => [m.id, { bhytCovered: m.bhytCovered, bhytPrice: m.bhytPrice }]))
      );
      const rxTotals = buildInvoiceTotalsWithBhyt(items, bhytRate);
      const rxInvoice = await tx.invoice.create({
        data: {
          invoiceCode: generateHospitalCode('HD'),
          patientId: record.patientId,
          appointmentId: record.appointmentId,
          prescriptionId: rx.id,
          invoiceType: 'PRESCRIPTION',
          items: rxTotals.items as unknown as Prisma.InputJsonValue,
          subtotal: rxTotals.subtotal,
          insuranceDiscount: rxTotals.insuranceDiscount,
          totalAmount: rxTotals.totalAmount
        }
      });
      invoiceIds.push(rxInvoice.id);
    }
  }

  // (4) Chữ ký số, trạng thái & thông báo
  const now = new Date();
  const signedAt = now.toISOString();
  const digitalSignature: DigitalSignatureJson = {
    signedByDoctorId: doctor.id,
    signedByDoctorName: doctor.user.fullName,
    doctorCode: doctor.doctorCode,
    signedAt,
    certificateSerial: `ANTAM-CA-2026-${doctor.doctorCode}`,
    signatureHash: crypto
      .createHash('sha256')
      .update(`${record.id}:${doctor.doctorCode}:${record.diagnosis}:${signedAt}`)
      .digest('hex')
      .toUpperCase()
  };

  const finalSpecialty: SpecialtyResultsData = {
    ...parsedSpecialty,
    digitalSignature
  };

  await tx.medicalRecord.update({
    where: { id: record.id },
    data: {
      status: 'PUBLISHED',
      publishedAt: now,
      specialtyResults: finalSpecialty as unknown as Prisma.InputJsonValue
    }
  });

  const pendingNursingOrders = (parsedSpecialty.nursingOrders ?? []).filter(
    (o) => o.status === 'PENDING'
  );

  if (pendingNursingOrders.length > 0) {
    if (record.appointment.status !== 'COMPLETED') {
      await tx.appointment.update({
        where: { id: record.appointmentId },
        data: {
          status: 'IN_PROGRESS',
          startedAt: record.appointment.startedAt ?? now,
          clinicalStage: 'WAITING_PAYMENT_ORDERS'
        }
      });
    }

    const nurses = await tx.nurse.findMany({
      where: { user: { isActive: true } },
      select: { userId: true },
      take: 10
    });
    if (nurses.length > 0) {
      await tx.notification.createMany({
        data: nurses.map((n) => ({
          userId: n.userId,
          type: 'SYSTEM',
          title: `Y lệnh mới cần thực hiện • ${record.patient.user.fullName}`,
          message: `${doctor.user.fullName} chỉ định y lệnh "${pendingNursingOrders[0].title}" cho BN ${record.patient.user.fullName} (${record.patient.patientCode}).`,
          payload: {
            kind: 'NURSING_ORDER',
            medicalRecordId: record.id,
            recordCode: record.recordCode,
            appointmentId: record.appointmentId,
            ordersCount: pendingNursingOrders.length
          }
        }))
      });
    }
  } else if (record.appointment.status !== 'COMPLETED') {
    await tx.appointment.update({
      where: { id: record.appointmentId },
      data: {
        status: 'COMPLETED',
        completedAt: now,
        startedAt: record.appointment.startedAt ?? now,
        clinicalStage: 'COMPLETED'
      }
    });
  }

  const invoices = (
    await tx.invoice.findMany({ where: { id: { in: invoiceIds } }, include: INVOICE_INCLUDE })
  )
    .map(formatInvoice)
    .sort((a, b) => (a.invoiceType === b.invoiceType ? 0 : a.invoiceType === 'HOSPITAL_FEE' ? -1 : 1));
  const total = invoices.reduce((sum, inv) => sum + inv.totalAmount, 0);

  await tx.notification.create({
    data: {
      userId: record.patient.userId,
      type: 'EXAM_RESULT',
      title: `Đã có kết quả khám • ${record.recordCode}`,
      message:
        `${doctor.user.fullName} đã công bố kết quả khám: ${record.diagnosis}. ` +
        `Bạn có ${invoices.length} hóa đơn cần thanh toán (tổng ${total.toLocaleString('vi-VN')}đ).`,
      payload: {
        medicalRecordId: record.id,
        recordCode: record.recordCode,
        appointmentId: record.appointmentId,
        invoiceIds,
        totalAmount: total
      }
    }
  });

  return invoices;
}

/** POST /api/doctor/records/:id/publish — công bố kết quả, sinh 2 hóa đơn tách biệt, hoàn tất lượt khám. */
export async function publishRecord(doctorUserId: string, recordId: string) {
  const doctor = await getDoctorByUserId(doctorUserId);
  return prisma.$transaction(async (tx) => {
    const invoices = await publishInTx(tx, doctor, recordId);
    const res = await buildSaveResponse(tx, recordId, [], invoices);
    return { ...res, allergyWarnings: res.prescription?.allergyWarnings ?? [] };
  });
}

/**
 * PATCH /api/doctor/records/:id/admission — cập nhật chỉ định nhập viện (cho phép trên cả bệnh án nháp & đã công bố),
 * trừ khi đã xếp giường nội trú (`ASSIGNED`).
 */
export async function updateRecordAdmission(
  doctorUserId: string,
  recordId: string,
  input: UpdateRecordAdmissionInput
) {
  const doctor = await getDoctorByUserId(doctorUserId);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM ho_so_benh_an WHERE id = ${recordId} FOR UPDATE`;
    const record = await tx.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        patient: { select: { id: true, patientCode: true, user: { select: { fullName: true } } } }
      }
    });
    if (!record) throw notFound('Không tìm thấy hồ sơ khám');
    await authorizeOrThrow(buildDoctorSubject(doctorUserId, doctor), 'medical_record:update', {
      type: 'MEDICAL_RECORD',
      id: record.id,
      patientId: record.patientId,
      doctorId: record.doctorId,
      status: record.status
    });

    const currentSpecialty = parseSpecialtyResults(record.specialtyResults);
    const resolvedAdmission = await resolveAdmissionOrder(
      tx,
      doctor,
      currentSpecialty.admission,
      input
    );

    const nextSpecialty: SpecialtyResultsData = {
      ...(currentSpecialty.examFindings ? { examFindings: currentSpecialty.examFindings } : {}),
      ...(currentSpecialty.imagingNotes ? { imagingNotes: currentSpecialty.imagingNotes } : {}),
      labOrders: currentSpecialty.labOrders ?? [],
      ...(currentSpecialty.nursingOrders ? { nursingOrders: currentSpecialty.nursingOrders } : {}),
      ...(currentSpecialty.digitalSignature
        ? { digitalSignature: currentSpecialty.digitalSignature }
        : {}),
      ...(currentSpecialty.followUpDate ? { followUpDate: currentSpecialty.followUpDate } : {}),
      ...(resolvedAdmission ? { admission: resolvedAdmission } : {})
    };

    const updated = await tx.medicalRecord.update({
      where: { id: record.id },
      data: { specialtyResults: nextSpecialty as unknown as Prisma.InputJsonValue },
      include: RECORD_INCLUDE
    });

    if (
      resolvedAdmission?.status === 'PENDING' &&
      currentSpecialty.admission?.status !== 'PENDING'
    ) {
      await notifyNursesOfAdmissionOrder(tx, updated, record.patient, resolvedAdmission);
    }

    return formatMedicalRecord(updated);
  });
}

/** GET /api/doctor/inpatient-departments — danh sách chuyên khoa kèm số giường trống/tổng để bác sĩ chỉ định nhập viện. */
export async function listInpatientDepartments() {
  const [departments, beds] = await Promise.all([
    prisma.department.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' }
    }),
    prisma.bed.findMany({
      select: { departmentId: true, status: true }
    })
  ]);

  const counts = new Map<
    string,
    { total: number; occupied: number; available: number; maintenance: number }
  >();
  for (const b of beds) {
    let entry = counts.get(b.departmentId);
    if (!entry) {
      entry = { total: 0, occupied: 0, available: 0, maintenance: 0 };
      counts.set(b.departmentId, entry);
    }
    entry.total += 1;
    if (b.status === 'OCCUPIED') entry.occupied += 1;
    else if (b.status === 'AVAILABLE') entry.available += 1;
    else if (b.status === 'MAINTENANCE') entry.maintenance += 1;
  }

  return departments
    .map((d) => {
      const c = counts.get(d.id) ?? { total: 0, occupied: 0, available: 0, maintenance: 0 };
      return {
        departmentId: d.id,
        departmentCode: d.code,
        departmentName: d.name,
        ...c,
        occupancyRate: c.total > 0 ? Math.round((c.occupied / c.total) * 100) : 0
      };
    })
    .sort((a, b) => {
      const aHas = a.total > 0 ? 1 : 0;
      const bHas = b.total > 0 ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      return a.departmentName.localeCompare(b.departmentName, 'vi');
    });
}

// ---------------------------------------------------------------------------
// Tái khám / chuyển khoa
// ---------------------------------------------------------------------------

/**
 * Chặn đặt tái khám/chuyển khoa vượt định mức tối đa Giám đốc đặt cho bác sĩ đích
 * (maxPatientsPerShift). Buổi trực cũ có thể còn "số lượt tối đa" lớn hơn định mức mới,
 * nên kiểm tra thêm ở đây; giới hạn của buổi trực vẫn do createAppointmentForPatient (TV2) khóa & kiểm tra.
 */
async function assertDoctorShiftNotFull(doctorId: string, date: string, session: SessionType) {
  const target = await prisma.doctor.findUnique({
    where: { id: doctorId },
    select: {
      minPatientsPerShift: true,
      maxPatientsPerShift: true,
      user: { select: { fullName: true } }
    }
  });
  if (!target || target.maxPatientsPerShift == null) return;

  const booked = await prisma.appointment.count({
    where: {
      doctorId,
      appointmentDate: toDateOnly(date),
      session,
      status: { not: 'CANCELLED' }
    }
  });
  if (booked >= target.maxPatientsPerShift) {
    throw conflict(
      `${target.user.fullName} đã đủ ${booked} bệnh nhân trong buổi này ` +
        `(định mức ${describeShiftLimits(target)} mỗi buổi). Vui lòng chọn buổi hoặc bác sĩ khác.`,
      { maxPatientsPerShift: target.maxPatientsPerShift, bookedCount: booked },
      'SESSION_FULL'
    );
  }
}

/**
 * POST /api/doctor/follow-up — đặt lịch tái khám (hoặc chuyển khoa nếu chọn bác sĩ khác).
 * Dùng chung luồng cấp STT có khóa `SELECT ... FOR UPDATE` của TV2 (createAppointmentForPatient)
 * để không trùng STT với lịch đặt online/walk-in.
 */
export async function bookFollowUp(doctorUserId: string, input: FollowUpInput) {
  const doctor = await getDoctorByUserId(doctorUserId);
  const linked = await prisma.appointment.count({
    where: { patientId: input.patientId, doctorId: doctor.id }
  });
  if (linked === 0) throw forbidden('Bệnh nhân không có lượt khám với bác sĩ này');

  const targetDoctorId = input.doctorId ?? doctor.id;
  await assertDoctorShiftNotFull(targetDoctorId, input.date, input.session);
  const defaultComplaint =
    targetDoctorId === doctor.id
      ? `Tái khám theo chỉ định của ${doctor.user.fullName}`
      : `Chuyển khoa theo chỉ định của ${doctor.user.fullName}`;

  return createAppointmentForPatient(
    input.patientId,
    {
      doctorId: targetDoctorId,
      date: input.date,
      session: input.session,
      bookingFlow: 'FOLLOW_UP',
      timeSlot: undefined,
      insuranceNumber: undefined,
      chiefComplaint: emptyToNull(input.chiefComplaint) ?? defaultComplaint
    },
    { bookingType: 'FOLLOW_UP', bookingFlow: 'FOLLOW_UP' }
  );
}

// ---------------------------------------------------------------------------
// Lịch trực theo buổi
// ---------------------------------------------------------------------------

const MAX_SCHEDULE_RANGE_DAYS = 92;

async function countActiveAppointments(
  tx: Tx,
  doctorId: string,
  date: Date,
  session: SessionType
) {
  return tx.appointment.count({
    where: { doctorId, appointmentDate: date, session, status: { not: 'CANCELLED' } }
  });
}

/** Kèm tên bác sĩ/khoa và định mức BN mỗi buổi do Giám đốc đặt (bác sĩ chỉ xem, không sửa). */
function withDoctorInfo<T extends object>(dto: T, doctor: DoctorProfile) {
  return {
    ...dto,
    doctorName: doctor.user.fullName,
    departmentName: doctor.department.name,
    minPatientsPerShift: doctor.minPatientsPerShift,
    maxPatientsPerShift: doctor.maxPatientsPerShift
  };
}

/** Các trường bác sĩ được chỉnh: phút/lượt, mở/tạm ngưng, ghi chú. Số lượt tối đa thì không. */
function scheduleUpdateData(input: UpdateScheduleInput) {
  return {
    ...(input.avgMinutesPerPatient !== undefined
      ? { avgMinutesPerPatient: input.avgMinutesPerPatient }
      : {}),
    ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
    ...(input.notes !== undefined ? { notes: emptyToNull(input.notes) } : {})
  };
}

/** GET /api/doctor/schedules?from=&to= — mặc định 7 ngày kể từ hôm nay. */
export async function listSchedules(doctorUserId: string, query: ScheduleQuery) {
  const doctor = await getDoctorByUserId(doctorUserId);
  const from = query.from ?? getTodayDateString();
  const to = query.to ?? addDays(from, 6);
  if (to < from) throw badRequest('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu');
  if (to > addDays(from, MAX_SCHEDULE_RANGE_DAYS)) {
    throw badRequest(`Chỉ xem tối đa ${MAX_SCHEDULE_RANGE_DAYS} ngày mỗi lần`);
  }
  const range = { gte: toDateOnly(from), lte: toDateOnly(to) };

  const [schedules, counts] = await Promise.all([
    prisma.doctorSchedule.findMany({
      where: { doctorId: doctor.id, scheduleDate: range },
      orderBy: [{ scheduleDate: 'asc' }, { session: 'asc' }]
    }),
    prisma.appointment.groupBy({
      by: ['appointmentDate', 'session'],
      where: { doctorId: doctor.id, appointmentDate: range, status: { not: 'CANCELLED' } },
      _count: { _all: true }
    })
  ]);
  const countMap = new Map(
    counts.map((c) => [`${formatDateOnly(c.appointmentDate)}_${c.session}`, c._count._all])
  );

  const leaveMap = await findLeaveRequests(schedules.map((s) => s.id));

  return schedules.map((s) => {
    const leave = leaveMap.get(s.id);
    return {
      ...withDoctorInfo(
        formatSchedule(s, countMap.get(`${formatDateOnly(s.scheduleDate)}_${s.session}`) ?? 0),
        doctor
      ),
      // PENDING: đã gửi đơn, Giám đốc chưa tạm ngưng buổi; APPROVED: Giám đốc đã tạm ngưng buổi
      leaveRequest: leave
        ? { ...leave, status: s.isAvailable ? ('PENDING' as const) : ('APPROVED' as const) }
        : null
    };
  });
}

const LEAVE_REQUEST_KIND = 'LEAVE_REQUEST';

/** Đơn xin nghỉ mới nhất của từng buổi trực (lưu trong thông báo gửi Giám đốc). */
async function findLeaveRequests(scheduleIds: string[]) {
  const map = new Map<string, { reason: string; requestedAt: string }>();
  if (scheduleIds.length === 0) return map;
  const notifs = await prisma.notification.findMany({
    where: { payload: { path: ['kind'], equals: LEAVE_REQUEST_KIND } },
    orderBy: { createdAt: 'desc' },
    select: { payload: true, createdAt: true }
  });
  const wanted = new Set(scheduleIds);
  for (const n of notifs) {
    const payload = (n.payload ?? {}) as { scheduleId?: string; reason?: string };
    if (!payload.scheduleId || !wanted.has(payload.scheduleId) || map.has(payload.scheduleId)) continue;
    map.set(payload.scheduleId, { reason: payload.reason ?? '', requestedAt: n.createdAt.toISOString() });
  }
  return map;
}

/**
 * POST /api/doctor/schedules/:id/leave-request — bác sĩ xin nghỉ một buổi trực.
 * Không tự tắt buổi khám: gửi thông báo cho Giám đốc; Giám đốc tạm ngưng buổi đó (trang Lịch bác sĩ) là đã duyệt.
 */
export async function requestLeave(doctorUserId: string, scheduleId: string, input: LeaveRequestInput) {
  const doctor = await getDoctorByUserId(doctorUserId);
  const schedule = await prisma.doctorSchedule.findUnique({ where: { id: scheduleId } });
  if (!schedule) throw notFound('Không tìm thấy buổi trực');
  await authorizeOrThrow(buildDoctorSubject(doctorUserId, doctor), 'doctor_schedule:manage', {
    type: 'DOCTOR_SCHEDULE',
    id: schedule.id,
    doctorId: schedule.doctorId
  });
  const dateStr = formatDateOnly(schedule.scheduleDate);
  if (dateStr < getTodayDateString()) throw badRequest('Không thể xin nghỉ buổi trực đã qua');
  if (!schedule.isAvailable) throw conflict('Buổi trực này đã được tạm ngưng, không cần xin nghỉ');
  if ((await findLeaveRequests([schedule.id])).has(schedule.id)) {
    throw conflict('Đã gửi đơn xin nghỉ cho buổi này, vui lòng chờ Giám đốc duyệt', undefined, 'LEAVE_ALREADY_REQUESTED');
  }

  const directors = await prisma.user.findMany({
    where: { role: 'DIRECTOR', isActive: true },
    select: { id: true }
  });
  if (directors.length === 0) throw conflict('Chưa có tài khoản Giám đốc để nhận đơn xin nghỉ');

  const booked = await countActiveAppointments(prisma, doctor.id, schedule.scheduleDate, schedule.session);
  const sessionLabel = schedule.session === 'MORNING' ? 'Buổi sáng' : 'Buổi chiều';
  const dateVN = dateStr.split('-').reverse().join('/');
  const reason = input.reason.trim();
  await prisma.notification.createMany({
    data: directors.map((d) => ({
      userId: d.id,
      type: 'SYSTEM' as const,
      title: `Đơn xin nghỉ • ${doctor.user.fullName}`,
      message:
        `${doctor.user.fullName} (${doctor.department.name}) xin nghỉ ${sessionLabel.toLowerCase()} ${dateVN}` +
        ` (đã có ${booked} lượt đặt). Lý do: ${reason}. Duyệt bằng cách tạm ngưng buổi khám trong Lịch bác sĩ.`,
      payload: {
        kind: LEAVE_REQUEST_KIND,
        scheduleId: schedule.id,
        doctorId: doctor.id,
        date: dateStr,
        session: schedule.session,
        bookedCount: booked,
        reason
      }
    }))
  });

  return {
    scheduleId: schedule.id,
    status: 'PENDING' as const,
    reason,
    bookedCount: booked,
    notifiedDirectors: directors.length
  };
}

/**
 * POST /api/doctor/schedules — đăng ký buổi trực theo (bác sĩ, ngày, buổi).
 * Số lượt tối đa của buổi mới lấy theo định mức Giám đốc đặt cho bác sĩ (defaultShiftCapacity);
 * buổi đã có thì giữ nguyên số lượt hiện tại.
 */
export async function upsertSchedule(doctorUserId: string, input: UpsertScheduleInput) {
  const doctor = await getDoctorByUserId(doctorUserId);
  if (input.date < getTodayDateString()) throw badRequest('Không thể tạo lịch cho ngày đã qua');
  const scheduleDate = toDateOnly(input.date);
  const bounds = getSessionBounds(input.session);

  return prisma.$transaction(async (tx) => {
    const active = await countActiveAppointments(tx, doctor.id, scheduleDate, input.session);

    const schedule = await tx.doctorSchedule.upsert({
      where: {
        doctorId_scheduleDate_session: {
          doctorId: doctor.id,
          scheduleDate,
          session: input.session
        }
      },
      create: {
        doctorId: doctor.id,
        scheduleDate,
        session: input.session,
        startTime: bounds.startTime,
        endTime: bounds.endTime,
        maxPatients: defaultShiftCapacity(doctor),
        avgMinutesPerPatient: input.avgMinutesPerPatient ?? 12,
        isAvailable: input.isAvailable ?? true,
        notes: emptyToNull(input.notes) ?? null
      },
      update: scheduleUpdateData(input)
    });
    return withDoctorInfo(formatSchedule(schedule, active), doctor);
  });
}

/** PATCH /api/doctor/schedules/:id — bật/tắt nhận đặt lịch, chỉnh phút/lượt & ghi chú (không chỉnh số lượt). */
export async function updateSchedule(
  doctorUserId: string,
  scheduleId: string,
  input: UpdateScheduleInput
) {
  const doctor = await getDoctorByUserId(doctorUserId);

  return prisma.$transaction(async (tx) => {
    const schedule = await tx.doctorSchedule.findUnique({ where: { id: scheduleId } });
    if (!schedule) throw notFound('Không tìm thấy buổi trực');
    await authorizeOrThrow(buildDoctorSubject(doctorUserId, doctor), 'doctor_schedule:manage', {
      type: 'DOCTOR_SCHEDULE',
      id: schedule.id,
      doctorId: schedule.doctorId
    });
    if (formatDateOnly(schedule.scheduleDate) < getTodayDateString()) {
      throw badRequest('Không thể chỉnh sửa buổi trực đã qua');
    }

    const active = await countActiveAppointments(
      tx,
      doctor.id,
      schedule.scheduleDate,
      schedule.session
    );

    const updated = await tx.doctorSchedule.update({
      where: { id: schedule.id },
      data: scheduleUpdateData(input)
    });
    return withDoctorInfo(formatSchedule(updated, active), doctor);
  });
}
