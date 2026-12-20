import { AppointmentStatus, BookingType, Gender, Prisma, SessionType, VisitType } from '@prisma/client';
import { AllergyItem, ChecklistData, VitalsData, VitalsHistoryEntry } from '../types';
import { parseAllergies } from '../utils/allergy';
import { formatDateOnly } from '../utils/date';

/**
 * Chuẩn hóa lịch hẹn trả về cho Front-end, dùng chung cho Cổng Bệnh nhân (appointment.service)
 * và Cổng Điều dưỡng (reception.service). Mỗi nơi tự quyết định cách đọc dữ liệu sinh hiệu
 * (`nursingProcedure`) và thêm trường riêng của mình.
 */

/** Các quan hệ tối thiểu cần include để dựng AppointmentCoreDto. */
export const APPOINTMENT_DTO_BASE_INCLUDE = {
  patient: { include: { user: { select: { fullName: true, phone: true } } } },
  doctor: {
    include: {
      user: { select: { fullName: true } },
      room: { select: { name: true } }
    }
  },
  department: { select: { id: true, name: true } },
  medicalRecord: { select: { id: true } }
} satisfies Prisma.AppointmentInclude;

export type AppointmentForDto = Prisma.AppointmentGetPayload<{
  include: typeof APPOINTMENT_DTO_BASE_INCLUDE;
}>;

export interface NursingProcedureDto {
  id: string;
  appointmentId: string;
  nurseId: string;
  nurseName: string;
  vitals: VitalsData;
  vitalsHistory?: VitalsHistoryEntry[];
  checklistData: ChecklistData;
  triageNotes: string | null;
  recordedAt: string;
  routedAppointment?: {
    appointmentId: string;
    doctorId: string;
    doctorName: string;
    departmentName: string;
    roomName: string | null;
    queueNumber: number;
    waitingPosition: number;
  };
}

export interface AppointmentCoreDto {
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
  visitType: VisitType;
  bhytRouting: string | null;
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
}

export function mapAppointmentCoreFields(
  appt: AppointmentForDto,
  nursingProcedure: NursingProcedureDto | null,
  liveCurrentStt: number | null = null,
  waitingPosition: number | null = null
): AppointmentCoreDto {
  return {
    id: appt.id,
    appointmentCode: appt.appointmentCode,
    patientId: appt.patientId,
    patientCode: appt.patient.patientCode,
    patientName: appt.patient.user.fullName,
    patientPhone: appt.patient.user.phone,
    patientGender: appt.patient.gender,
    patientDateOfBirth: appt.patient.dateOfBirth ? formatDateOnly(appt.patient.dateOfBirth) : null,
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
    visitType: appt.visitType,
    bhytRouting: appt.bhytRouting ?? null,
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
    medicalRecordId: appt.medicalRecord?.id ?? null
  };
}
