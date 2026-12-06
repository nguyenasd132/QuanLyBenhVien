/**
 * TV3 — Nghiệp vụ Cổng Bác sĩ: hàng đợi theo buổi/STT, gọi số, tiền sử & sinh hiệu bệnh nhân,
 * bệnh án (specialty_results JSONB), kê đơn có cảnh báo dị ứng, tái khám, lịch trực.
 * Đối chiếu: backend/API_CONTRACT.md mục 3.5.
 *
 * Đã cài đặt đầy đủ 13 endpoint: hàng đợi, gọi số (+ thông báo), trạng thái lượt khám,
 * tiền sử bệnh nhân, đối chiếu dị ứng, bệnh án + đơn thuốc, công bố nguyên tử sinh 2 hóa đơn,
 * tái khám/chuyển khoa cấp STT, lịch trực theo buổi.
 */
import { AppointmentStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import {
  AdmissionOrderInput,
  AppointmentStatusInput,
  CallNextInput,
  CheckAllergiesInput,
  CreateRecordInput,
  FollowUpInput,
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
  LabOrderItem,
  PrescriptionItemJson,
  SessionType,
  SpecialtyResultsData
} from '../types';
import { checkPrescriptionAllergies } from '../utils/allergy';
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
  buildPrescriptionInvoiceItems,
  computeInvoiceTotals,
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
  await tx.$queryRaw`SELECT id FROM doctors WHERE id = ${doctorId} FOR UPDATE`;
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
    const current = list.find((a) => a.status === 'IN_PROGRESS') ?? null;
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
 * POST /api/doctor/queue/call-next — gọi số tiếp theo trong buổi & gửi thông báo cho bệnh nhân.
 * Nếu đang có người khám: cần `completeCurrent: true` để hoàn tất lượt đó trước, nếu không → 409.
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

    const inProgress = active.filter((a) => a.status === 'IN_PROGRESS');
    if (inProgress.length > 0) {
      if (!input.completeCurrent) {
        throw conflict(
          `Đang khám STT ${formatStt(inProgress[0].queueNumber)}. Hãy hoàn tất lượt hiện tại trước khi gọi số tiếp theo.`,
          { currentAppointmentId: inProgress[0].id }
        );
      }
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
    if (apt.doctorId !== doctor.id) throw forbidden('Lượt khám không thuộc bác sĩ này');
    if (!transition.from.includes(apt.status)) {
      throw conflict(`Không thể chuyển lượt khám từ trạng thái ${apt.status} sang ${transition.to}`);
    }

    if (transition.to === 'IN_PROGRESS') {
      const busy = await tx.appointment.findFirst({
        where: {
          doctorId: doctor.id,
          appointmentDate: apt.appointmentDate,
          session: apt.session,
          status: 'IN_PROGRESS',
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
 * GET /api/doctor/patients/:id — hồ sơ, dị ứng, bệnh nền, lịch sử lượt khám (kèm sinh hiệu
 * điều dưỡng đo) và bệnh án cũ. Bác sĩ chỉ xem được bệnh nhân đã/đang khám với mình;
 * bệnh án nháp của bác sĩ khác bị ẩn.
 */
export async function getPatientHistory(doctorUserId: string, patientId: string) {
  const doctor = await getDoctorByUserId(doctorUserId);

  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    include: { user: true }
  });
  if (!patient) throw notFound('Không tìm thấy bệnh nhân');

  const linked = await prisma.appointment.count({ where: { patientId, doctorId: doctor.id } });
  if (linked === 0) throw forbidden('Bệnh nhân không có lượt khám với bác sĩ này');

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

/**
 * Dựng specialty_results JSONB: kiểm tra dịch vụ CLS tồn tại, và bổ sung các dịch vụ trong
 * `orderedServiceIds` chưa có trong `labOrders` thành chỉ định mới (ORDERED).
 */
async function buildSpecialtyResults(
  tx: Tx,
  base: { examFindings?: string; imagingNotes?: string; labOrders?: LabOrderItem[] },
  orderedServiceIds: string[],
  resolvedAdmission?: AdmissionOrderJson
): Promise<SpecialtyResultsData> {
  const labOrders: LabOrderItem[] = [...(base.labOrders ?? [])];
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
      labOrders.push({ serviceId: s.id, testName: s.name, category: s.category, status: 'ORDERED' });
      inLabOrders.add(id);
    }
  }

  return {
    ...(base.examFindings ? { examFindings: base.examFindings } : {}),
    ...(base.imagingNotes ? { imagingNotes: base.imagingNotes } : {}),
    labOrders,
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
  if (record.doctorId !== doctor.id && record.status !== 'PUBLISHED') {
    throw forbidden('Bạn không có quyền xem bệnh án nháp của bác sĩ khác');
  }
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
    if (apt.doctorId !== doctor.id) throw forbidden('Lượt khám không thuộc bác sĩ này');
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
    if (record.doctorId !== doctor.id) throw forbidden('Bệnh án không thuộc bác sĩ này');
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
        base,
        input.orderedServiceIds ?? [],
        resolvedAdmission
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

// ---------------------------------------------------------------------------
// Công bố kết quả (nguyên tử)
// ---------------------------------------------------------------------------

type DoctorProfile = Awaited<ReturnType<typeof getDoctorByUserId>>;

/**
 * Công bố bệnh án trong transaction đang mở (dùng chung cho /publish và `publish: true`):
 * 1. Khóa dòng bệnh án (FOR UPDATE) để chống công bố 2 lần đồng thời
 * 2. Hóa đơn HOSPITAL_FEE: phí khám bác sĩ + dịch vụ CLS trong specialtyResults.labOrders
 * 3. Hóa đơn PRESCRIPTION (nếu có đơn thuốc) — tách biệt, gắn prescriptionId để TV4 mở khóa đơn khi thu tiền
 * 4. Bệnh án → PUBLISHED, lượt khám → COMPLETED, gửi thông báo EXAM_RESULT cho bệnh nhân
 * Lỗi ở bất kỳ bước nào → rollback toàn bộ.
 */
async function publishInTx(tx: Tx, doctor: DoctorProfile, recordId: string): Promise<InvoiceDto[]> {
  await tx.$queryRaw`SELECT id FROM medical_records WHERE id = ${recordId} FOR UPDATE`;

  const record = await tx.medicalRecord.findUnique({
    where: { id: recordId },
    include: {
      prescription: true,
      appointment: { select: { id: true, status: true, startedAt: true } },
      patient: { select: { userId: true } }
    }
  });
  if (!record) throw notFound('Không tìm thấy hồ sơ khám');
  if (record.doctorId !== doctor.id) throw forbidden('Bệnh án không thuộc bác sĩ này');
  if (record.status === 'PUBLISHED') {
    throw conflict('Bệnh án đã được công bố trước đó', { medicalRecordId: record.id }, 'ALREADY_PUBLISHED');
  }
  if (!record.diagnosis.trim()) throw badRequest('Cần nhập chẩn đoán trước khi công bố');
  if (record.appointment.status === 'CANCELLED' || record.appointment.status === 'NO_SHOW') {
    throw conflict(`Không thể công bố kết quả cho lượt khám ở trạng thái ${record.appointment.status}`);
  }

  const invoiceIds: string[] = [];

  // (2) Hóa đơn viện phí
  const existingFee = await tx.invoice.findFirst({
    where: { appointmentId: record.appointmentId, invoiceType: 'HOSPITAL_FEE', status: { not: 'CANCELLED' } },
    select: { id: true }
  });
  if (existingFee) {
    invoiceIds.push(existingFee.id);
  } else {
    const labOrders = parseSpecialtyResults(record.specialtyResults).labOrders ?? [];
    const serviceIds = [
      ...new Set(labOrders.map((o) => o.serviceId).filter((id): id is string => Boolean(id)))
    ];
    const services = serviceIds.length
      ? await tx.service.findMany({
          where: { id: { in: serviceIds } },
          select: { id: true, name: true, unitPrice: true }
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
    const fee = await tx.invoice.create({
      data: {
        invoiceCode: generateHospitalCode('HD'),
        patientId: record.patientId,
        appointmentId: record.appointmentId,
        invoiceType: 'HOSPITAL_FEE',
        items: items as unknown as Prisma.InputJsonValue,
        ...computeInvoiceTotals(items)
      }
    });
    invoiceIds.push(fee.id);
  }

  // (3) Hóa đơn tiền thuốc
  const rx = record.prescription;
  const rxItems = parsePrescriptionItems(rx?.items);
  if (rx && rxItems.length > 0) {
    const existingRxInvoice = await tx.invoice.findUnique({
      where: { prescriptionId: rx.id },
      select: { id: true }
    });
    if (existingRxInvoice) {
      invoiceIds.push(existingRxInvoice.id);
    } else {
      const items = buildPrescriptionInvoiceItems(rxItems);
      const rxInvoice = await tx.invoice.create({
        data: {
          invoiceCode: generateHospitalCode('HD'),
          patientId: record.patientId,
          appointmentId: record.appointmentId,
          prescriptionId: rx.id,
          invoiceType: 'PRESCRIPTION',
          items: items as unknown as Prisma.InputJsonValue,
          ...computeInvoiceTotals(items)
        }
      });
      invoiceIds.push(rxInvoice.id);
    }
  }

  // (4) Trạng thái & thông báo
  const now = new Date();
  await tx.medicalRecord.update({
    where: { id: record.id },
    data: { status: 'PUBLISHED', publishedAt: now }
  });
  if (record.appointment.status !== 'COMPLETED') {
    await tx.appointment.update({
      where: { id: record.appointmentId },
      data: {
        status: 'COMPLETED',
        completedAt: now,
        startedAt: record.appointment.startedAt ?? now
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
    await tx.$queryRaw`SELECT id FROM medical_records WHERE id = ${recordId} FOR UPDATE`;
    const record = await tx.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        patient: { select: { id: true, patientCode: true, user: { select: { fullName: true } } } }
      }
    });
    if (!record) throw notFound('Không tìm thấy hồ sơ khám');
    if (record.doctorId !== doctor.id) throw forbidden('Bệnh án không thuộc bác sĩ này');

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

function withDoctorInfo<T extends object>(dto: T, doctor: DoctorProfile) {
  return { ...dto, doctorName: doctor.user.fullName, departmentName: doctor.department.name };
}

function scheduleUpdateData(input: UpdateScheduleInput) {
  return {
    ...(input.maxPatients !== undefined ? { maxPatients: input.maxPatients } : {}),
    ...(input.avgMinutesPerPatient !== undefined
      ? { avgMinutesPerPatient: input.avgMinutesPerPatient }
      : {}),
    ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
    ...(input.notes !== undefined ? { notes: emptyToNull(input.notes) } : {})
  };
}

function assertMaxPatients(maxPatients: number | undefined, active: number) {
  if (maxPatients !== undefined && maxPatients < active) {
    throw conflict(
      `Buổi này đã có ${active} lượt đặt, không thể giảm giới hạn xuống ${maxPatients}`,
      { bookedCount: active }
    );
  }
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

  return schedules.map((s) =>
    withDoctorInfo(
      formatSchedule(s, countMap.get(`${formatDateOnly(s.scheduleDate)}_${s.session}`) ?? 0),
      doctor
    )
  );
}

/** POST /api/doctor/schedules — tạo mới hoặc cập nhật buổi trực theo (bác sĩ, ngày, buổi). */
export async function upsertSchedule(doctorUserId: string, input: UpsertScheduleInput) {
  const doctor = await getDoctorByUserId(doctorUserId);
  if (input.date < getTodayDateString()) throw badRequest('Không thể tạo lịch cho ngày đã qua');
  const scheduleDate = toDateOnly(input.date);
  const bounds = getSessionBounds(input.session);

  return prisma.$transaction(async (tx) => {
    const active = await countActiveAppointments(tx, doctor.id, scheduleDate, input.session);
    assertMaxPatients(input.maxPatients, active);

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
        maxPatients: input.maxPatients ?? 20,
        avgMinutesPerPatient: input.avgMinutesPerPatient ?? 12,
        isAvailable: input.isAvailable ?? true,
        notes: emptyToNull(input.notes) ?? null
      },
      update: scheduleUpdateData(input)
    });
    return withDoctorInfo(formatSchedule(schedule, active), doctor);
  });
}

/** PATCH /api/doctor/schedules/:id — bật/tắt nhận đặt lịch, chỉnh giới hạn lượt & phút/lượt. */
export async function updateSchedule(
  doctorUserId: string,
  scheduleId: string,
  input: UpdateScheduleInput
) {
  const doctor = await getDoctorByUserId(doctorUserId);

  return prisma.$transaction(async (tx) => {
    const schedule = await tx.doctorSchedule.findUnique({ where: { id: scheduleId } });
    if (!schedule) throw notFound('Không tìm thấy buổi trực');
    if (schedule.doctorId !== doctor.id) throw forbidden('Buổi trực không thuộc bác sĩ này');
    if (formatDateOnly(schedule.scheduleDate) < getTodayDateString()) {
      throw badRequest('Không thể chỉnh sửa buổi trực đã qua');
    }

    const active = await countActiveAppointments(
      tx,
      doctor.id,
      schedule.scheduleDate,
      schedule.session
    );
    assertMaxPatients(input.maxPatients, active);

    const updated = await tx.doctorSchedule.update({
      where: { id: schedule.id },
      data: scheduleUpdateData(input)
    });
    return withDoctorInfo(formatSchedule(updated, active), doctor);
  });
}
