/**
 * Nghiệp vụ Cổng Bệnh nhân (TV2-05): hồ sơ sức khỏe & thẻ BHYT, nhắc uống thuốc, đánh giá lượt khám.
 * Route tương ứng: `routes/patient.routes.ts` (/api/patient).
 */
import { NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type {
  CreateReviewInput,
  UpdatePatientProfileInput,
  VerifyBhytInput
} from '../schemas/patient.schema';
import {
  AllergyItem,
  ChronicConditionItem,
  EmergencyContact,
  PrescriptionItemJson
} from '../types';
import { verifyBhytCard } from '../utils/bhyt';
import { formatDateOnly, toDateOnly } from '../utils/date';
import { badRequest, conflict, notFound } from '../utils/errors';
import { asJsonArray } from '../utils/json';
import { buildMedicationSchedule, buildMedicationScheduleIcs } from '../utils/medication-schedule';
import { assertPhoneAvailable } from '../utils/phone';

const PATIENT_PROFILE_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true
    }
  }
} satisfies Prisma.PatientInclude;

type PatientWithUser = Prisma.PatientGetPayload<{
  include: typeof PATIENT_PROFILE_INCLUDE;
}>;


function parseOptionalDateOfBirth(raw: string | null | undefined): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw badRequest('Ngày sinh phải theo định dạng YYYY-MM-DD');
  }
  const parsed = toDateOnly(trimmed);
  if (parsed.toISOString().slice(0, 10) !== trimmed || parsed > new Date()) {
    throw badRequest('Ngày sinh không hợp lệ');
  }
  return parsed;
}

function parseOptionalCardDate(raw: string | null | undefined, label: string): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw badRequest(`${label} phải theo định dạng YYYY-MM-DD`);
  }
  const parsed = toDateOnly(trimmed);
  if (parsed.toISOString().slice(0, 10) !== trimmed) throw badRequest(`${label} không hợp lệ`);
  return parsed;
}

export function mapPatientProfileToDto(patient: PatientWithUser) {
  return {
    id: patient.id,
    userId: patient.userId,
    patientCode: patient.patientCode,
    fullName: patient.user.fullName,
    email: patient.user.email,
    phone: patient.user.phone,
    dateOfBirth: patient.dateOfBirth ? formatDateOnly(patient.dateOfBirth) : null,
    gender: patient.gender,
    address: patient.address,
    nationalId: patient.nationalId,
    insuranceNumber: patient.insuranceNumber,
    insuranceValidFrom: patient.insuranceValidFrom ? formatDateOnly(patient.insuranceValidFrom) : null,
    insuranceValidTo: patient.insuranceValidTo ? formatDateOnly(patient.insuranceValidTo) : null,
    registeredFacilityCode: patient.registeredFacilityCode ?? null,
    registeredFacilityName: patient.registeredFacilityName ?? null,
    bloodType: patient.bloodType,
    allergies: asJsonArray<AllergyItem>(patient.allergies),
    chronicConditions: asJsonArray<ChronicConditionItem>(patient.chronicConditions),
    emergencyContact: patient.emergencyContact
      ? (patient.emergencyContact as unknown as EmergencyContact)
      : null
  };
}

export async function getPatientProfile(userId: string) {
  const patient = await prisma.patient.findUnique({
    where: { userId },
    include: PATIENT_PROFILE_INCLUDE
  });

  if (!patient) {
    throw notFound('Không tìm thấy hồ sơ bệnh nhân của tài khoản hiện tại');
  }

  return mapPatientProfileToDto(patient);
}

export async function updatePatientProfile(userId: string, input: UpdatePatientProfileInput) {
  const parsedDob = parseOptionalDateOfBirth(input.dateOfBirth);
  const cardFrom = parseOptionalCardDate(input.insuranceValidFrom, 'Ngày bắt đầu hạn thẻ BHYT');
  const cardTo = parseOptionalCardDate(input.insuranceValidTo, 'Ngày hết hạn thẻ BHYT');
  if (cardFrom && cardTo && cardFrom > cardTo) {
    throw badRequest('Hạn thẻ BHYT không hợp lệ: ngày bắt đầu sau ngày hết hạn');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.patient.findUnique({
      where: { userId },
      select: { id: true }
    });
    if (!existing) {
      throw notFound('Không tìm thấy hồ sơ bệnh nhân của tài khoản hiện tại');
    }

    const userUpdateData: Prisma.UserUpdateInput = {};
    if (input.fullName !== undefined) {
      userUpdateData.fullName = input.fullName;
    }
    if (input.phone !== undefined) {
      await assertPhoneAvailable(input.phone, userId, tx);
      userUpdateData.phone = input.phone;
    }

    if (Object.keys(userUpdateData).length > 0) {
      await tx.user.update({
        where: { id: userId },
        data: userUpdateData
      });
    }

    const patientUpdateData: Prisma.PatientUpdateInput = {};
    if (parsedDob !== undefined) {
      patientUpdateData.dateOfBirth = parsedDob;
    }
    if (input.gender !== undefined) {
      patientUpdateData.gender = input.gender;
    }
    if (input.address !== undefined) {
      patientUpdateData.address = input.address;
    }
    if (input.nationalId !== undefined) {
      patientUpdateData.nationalId = input.nationalId;
    }
    if (input.insuranceNumber !== undefined) {
      patientUpdateData.insuranceNumber = input.insuranceNumber;
    }
    if (cardFrom !== undefined) {
      patientUpdateData.insuranceValidFrom = cardFrom;
    }
    if (cardTo !== undefined) {
      patientUpdateData.insuranceValidTo = cardTo;
    }
    if (input.registeredFacilityCode !== undefined) {
      patientUpdateData.registeredFacilityCode = input.registeredFacilityCode;
    }
    if (input.registeredFacilityName !== undefined) {
      patientUpdateData.registeredFacilityName = input.registeredFacilityName;
    }
    if (input.bloodType !== undefined) {
      patientUpdateData.bloodType = input.bloodType;
    }
    if (input.allergies !== undefined) {
      patientUpdateData.allergies = input.allergies as unknown as Prisma.InputJsonValue;
    }
    if (input.chronicConditions !== undefined) {
      patientUpdateData.chronicConditions =
        input.chronicConditions as unknown as Prisma.InputJsonValue;
    }
    if (input.emergencyContact !== undefined) {
      patientUpdateData.emergencyContact =
        input.emergencyContact === null
          ? Prisma.DbNull
          : (input.emergencyContact as unknown as Prisma.InputJsonValue);
    }

    if (Object.keys(patientUpdateData).length > 0) {
      await tx.patient.update({
        where: { id: existing.id },
        data: patientUpdateData
      });
    }

    return tx.patient.findUniqueOrThrow({
      where: { id: existing.id },
      include: PATIENT_PROFILE_INCLUDE
    });
  });

  return mapPatientProfileToDto(updated);
}

export async function verifyPatientBhyt(userId: string, input: VerifyBhytInput) {
  const { insuranceNumber, validFrom, validTo } = input;
  // Hạn thẻ: ưu tiên giá trị gửi lên, nếu không có thì lấy từ hồ sơ bệnh nhân
  const profile = await prisma.patient.findUnique({
    where: { userId },
    select: { insuranceValidFrom: true, insuranceValidTo: true }
  });
  return verifyBhytCard(insuranceNumber, {
    validFrom: validFrom || profile?.insuranceValidFrom || null,
    validTo: validTo || profile?.insuranceValidTo || null
  });
}

export async function enablePrescriptionReminders(userId: string, prescriptionId: string) {
  const patient = await prisma.patient.findUnique({
    where: { userId },
    select: { id: true, userId: true }
  });
  if (!patient) {
    throw notFound('Không tìm thấy hồ sơ bệnh nhân của tài khoản hiện tại');
  }

  const prescription = await prisma.prescription.findFirst({
    where: {
      id: prescriptionId,
      patientId: patient.id,
      medicalRecord: { status: 'PUBLISHED' }
    }
  });
  if (!prescription) {
    throw notFound('Không tìm thấy đơn thuốc');
  }

  const items = Array.isArray(prescription.items)
    ? (prescription.items as unknown as PrescriptionItemJson[])
    : [];
  const schedule = buildMedicationSchedule(items);
  const icsContent = buildMedicationScheduleIcs(prescription.prescriptionCode, schedule);

  await prisma.notification.create({
    data: {
      userId: patient.userId,
      type: NotificationType.PRESCRIPTION,
      title: `Đã bật lịch nhắc uống thuốc tự động • ${prescription.prescriptionCode}`,
      message: `Hệ thống đã thiết lập ${schedule.length} khung giờ nhắc uống thuốc mỗi ngày (Sáng/Trưa/Tối) cho đơn thuốc ${prescription.prescriptionCode}.`,
      payload: {
        prescriptionId: prescription.id,
        prescriptionCode: prescription.prescriptionCode,
        slotsCount: schedule.length
      }
    }
  });

  return {
    prescriptionId: prescription.id,
    prescriptionCode: prescription.prescriptionCode,
    slots: schedule,
    icsContent
  };
}

export async function listPatientReviews(userId: string) {
  const patient = await prisma.patient.findUnique({
    where: { userId },
    select: { id: true }
  });
  if (!patient) {
    throw notFound('Không tìm thấy hồ sơ bệnh nhân');
  }

  const reviews = await prisma.appointmentReview.findMany({
    where: { patientId: patient.id },
    orderBy: { createdAt: 'desc' }
  });

  return reviews.map((r) => ({
    id: r.id,
    appointmentId: r.appointmentId,
    patientId: r.patientId,
    doctorId: r.doctorId,
    receptionRating: r.receptionRating,
    doctorRating: r.doctorRating,
    overallRating: r.overallRating,
    comment: r.comment,
    createdAt: r.createdAt.toISOString()
  }));
}

export async function submitAppointmentReview(
  userId: string,
  appointmentId: string,
  body: CreateReviewInput
) {
  const patient = await prisma.patient.findUnique({
    where: { userId },
    select: { id: true, userId: true }
  });
  if (!patient) {
    throw notFound('Không tìm thấy hồ sơ bệnh nhân');
  }

  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, patientId: patient.id },
    include: {
      doctor: { include: { user: { select: { fullName: true } } } }
    }
  });
  if (!appointment) {
    throw notFound('Không tìm thấy lịch khám cần đánh giá');
  }
  if (appointment.status !== 'COMPLETED') {
    throw conflict('Chỉ có thể gửi đánh giá sau khi hoàn tất quy trình khám');
  }

  const overall =
    body.overallRating ?? Math.round((body.receptionRating + body.doctorRating) / 2);

  const saved = await prisma.appointmentReview.upsert({
    where: { appointmentId: appointment.id },
    create: {
      appointmentId: appointment.id,
      patientId: patient.id,
      doctorId: appointment.doctorId,
      receptionRating: body.receptionRating,
      doctorRating: body.doctorRating,
      overallRating: overall,
      comment: body.comment ?? null
    },
    update: {
      receptionRating: body.receptionRating,
      doctorRating: body.doctorRating,
      overallRating: overall,
      comment: body.comment ?? null
    }
  });

  await prisma.notification.create({
    data: {
      userId: patient.userId,
      type: NotificationType.SYSTEM,
      title: `Cảm ơn bạn đã đánh giá (${overall}/5 sao)`,
      message: `Bệnh viện An Tâm đã tiếp nhận đánh giá của bạn cho lượt khám ${appointment.appointmentCode} (${appointment.doctor.user.fullName}).`,
      payload: {
        appointmentId: appointment.id,
        reviewId: saved.id,
        receptionRating: saved.receptionRating,
        doctorRating: saved.doctorRating,
        overallRating: saved.overallRating
      }
    }
  });

  return {
    id: saved.id,
    appointmentId: saved.appointmentId,
    patientId: saved.patientId,
    doctorId: saved.doctorId,
    receptionRating: saved.receptionRating,
    doctorRating: saved.doctorRating,
    overallRating: saved.overallRating,
    comment: saved.comment,
    createdAt: saved.createdAt.toISOString()
  };
}
