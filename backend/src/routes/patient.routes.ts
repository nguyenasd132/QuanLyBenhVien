import { AppointmentStatus, Gender, NotificationType, Prisma } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import * as appointmentService from '../services/appointment.service';
import * as patientResultService from '../services/patient-result.service';
import * as paymentService from '../services/payment.service';
import {
  AllergyItem,
  ChronicConditionItem,
  EmergencyContact,
  PrescriptionItemJson
} from '../types';
import { verifyBhytCard } from '../utils/bhyt';
import { formatDateOnly, toDateOnly } from '../utils/date';
import { badRequest, conflict, notFound } from '../utils/errors';
import { buildMedicationSchedule, buildMedicationScheduleIcs } from '../utils/medication-schedule';
import { sendError, sendSuccess } from '../utils/response';

const router = Router();

router.use(authenticate, requireRole('PATIENT'));

const VALID_APPOINTMENT_STATUSES = new Set<string>(Object.values(AppointmentStatus));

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

const nullableTrimmedString = (maxLength: number) =>
  z
    .union([z.string().trim().max(maxLength, `Tối đa ${maxLength} ký tự`), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    });

const allergyItemSchema = z.object({
  name: z
    .string({ required_error: 'Vui lòng nhập tên tác nhân dị ứng' })
    .trim()
    .min(1, 'Tên tác nhân dị ứng không được để trống')
    .max(120, 'Tên dị ứng tối đa 120 ký tự'),
  severity: z.enum(['MILD', 'MODERATE', 'SEVERE']).optional(),
  reaction: z
    .string()
    .trim()
    .max(255, 'Mô tả phản ứng tối đa 255 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val ? val : undefined))
});

const chronicConditionItemSchema = z.object({
  name: z
    .string({ required_error: 'Vui lòng nhập tên bệnh nền' })
    .trim()
    .min(1, 'Tên bệnh nền không được để trống')
    .max(120, 'Tên bệnh nền tối đa 120 ký tự'),
  diagnosedYear: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : Number(val)),
    z
      .number({ invalid_type_error: 'Năm chẩn đoán phải là số nguyên' })
      .int('Năm chẩn đoán phải là số nguyên')
      .min(1900, 'Năm chẩn đoán không hợp lệ')
      .max(2100, 'Năm chẩn đoán không hợp lệ')
      .optional()
  ),
  notes: z
    .string()
    .trim()
    .max(255, 'Ghi chú tối đa 255 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val ? val : undefined))
});

const emergencyContactSchema = z
  .union([
    z.null(),
    z.object({
      name: z.string().trim().max(120).optional().default(''),
      relationship: z.string().trim().max(80).optional().default(''),
      phone: z.string().trim().max(20).optional().default('')
    })
  ])
  .optional()
  .transform((val): EmergencyContact | null | undefined => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (!val.name && !val.relationship && !val.phone) return null;
    return {
      name: val.name,
      relationship: val.relationship,
      phone: val.phone
    };
  });

const updatePatientProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Họ và tên phải có ít nhất 2 ký tự')
    .max(120, 'Họ và tên tối đa 120 ký tự')
    .optional(),
  phone: nullableTrimmedString(20),
  dateOfBirth: nullableTrimmedString(30),
  gender: z
    .union([z.enum(['MALE', 'FEMALE', 'OTHER']), z.literal(''), z.null()])
    .optional()
    .transform((val): Gender | null | undefined => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    }),
  address: nullableTrimmedString(255),
  nationalId: nullableTrimmedString(30),
  insuranceNumber: nullableTrimmedString(40),
  bloodType: nullableTrimmedString(10),
  allergies: z.array(allergyItemSchema).optional(),
  chronicConditions: z.array(chronicConditionItemSchema).optional(),
  emergencyContact: emergencyContactSchema
});

type UpdatePatientProfileInput = z.infer<typeof updatePatientProfileSchema>;

function getQueryString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asJsonArray<T>(value: Prisma.JsonValue | null | undefined): T[] {
  return Array.isArray(value) ? (value as unknown as T[]) : [];
}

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

function mapPatientProfileToDto(patient: PatientWithUser) {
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
    bloodType: patient.bloodType,
    allergies: asJsonArray<AllergyItem>(patient.allergies),
    chronicConditions: asJsonArray<ChronicConditionItem>(patient.chronicConditions),
    emergencyContact: patient.emergencyContact
      ? (patient.emergencyContact as unknown as EmergencyContact)
      : null
  };
}

async function updatePatientProfileHandler(req: Request, res: Response) {
  const userId = req.user!.userId;
  const input = req.body as UpdatePatientProfileInput;
  const parsedDob = parseOptionalDateOfBirth(input.dateOfBirth);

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

  return sendSuccess(res, mapPatientProfileToDto(updated), 200);
}

function notImplemented(_req: Request, res: Response) {
  return sendError(
    res,
    501,
    'NOT_IMPLEMENTED',
    'Chức năng Cổng Bệnh nhân (TV3) chưa được cài đặt — xem backend/API_CONTRACT.md'
  );
}

// [TV2-05] Lấy hồ sơ sức khỏe JSONB (dị ứng, bệnh nền, BHYT, liên hệ khẩn cấp)
router.get(
  '/profile',
  asyncHandler(async (req: Request, res: Response) => {
    const patient = await prisma.patient.findUnique({
      where: { userId: req.user!.userId },
      include: PATIENT_PROFILE_INCLUDE
    });

    if (!patient) {
      throw notFound('Không tìm thấy hồ sơ bệnh nhân của tài khoản hiện tại');
    }

    return sendSuccess(res, mapPatientProfileToDto(patient), 200);
  })
);

// [TV2-05] Cập nhật hồ sơ sức khỏe & thẻ BHYT (hỗ trợ cả PUT và PATCH)
router.put(
  '/profile',
  validateBody(updatePatientProfileSchema),
  asyncHandler(updatePatientProfileHandler)
);

router.patch(
  '/profile',
  validateBody(updatePatientProfileSchema),
  asyncHandler(updatePatientProfileHandler)
);

// [TV2-04] Danh sách lịch hẹn của bệnh nhân + STT đang khám live tại phòng
router.get(
  '/appointments',
  asyncHandler(async (req: Request, res: Response) => {
    const statusRaw = getQueryString(req.query.status);
    const upcomingRaw = getQueryString(req.query.upcoming);

    let status: AppointmentStatus | undefined;
    if (statusRaw) {
      if (!VALID_APPOINTMENT_STATUSES.has(statusRaw)) {
        throw badRequest(
          'Trạng thái lịch hẹn phải là BOOKED, CHECKED_IN, IN_PROGRESS, COMPLETED, CANCELLED hoặc NO_SHOW'
        );
      }
      status = statusRaw as AppointmentStatus;
    }

    const upcoming = upcomingRaw === 'true';
    const appointments = await appointmentService.listPatientAppointments(
      req.user!.userId,
      { status, upcoming }
    );

    return sendSuccess(res, appointments, 200);
  })
);

// [TV2-04] Đặt lịch khám 3 luồng theo buổi + cấp STT chống trùng
router.post(
  '/appointments',
  validateBody(appointmentService.createAppointmentSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const appointment = await appointmentService.createAppointment(
      req.user!.userId,
      req.body
    );
    return sendSuccess(res, appointment, 201);
  })
);

// [TV2-04] Chi tiết lịch hẹn + STT live + sinh hiệu + liên kết bệnh án
router.get(
  '/appointments/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const appointment = await appointmentService.getPatientAppointmentById(
      req.user!.userId,
      String(req.params.id)
    );
    return sendSuccess(res, appointment, 200);
  })
);

// [TV2-04] Đổi lịch sang ngày/buổi/bác sĩ khác và cấp STT mới
router.patch(
  '/appointments/:id/reschedule',
  validateBody(appointmentService.rescheduleAppointmentSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const appointment = await appointmentService.rescheduleAppointment(
      req.user!.userId,
      String(req.params.id),
      req.body
    );
    return sendSuccess(res, appointment, 200);
  })
);

// [TV2-04] Hủy lịch hẹn (giữ nguyên STT, không đánh lại STT của người khác)
router.patch(
  '/appointments/:id/cancel',
  asyncHandler(async (req: Request, res: Response) => {
    const body = appointmentService.cancelAppointmentSchema.parse(req.body ?? {});
    const appointment = await appointmentService.cancelAppointment(
      req.user!.userId,
      String(req.params.id),
      body
    );
    return sendSuccess(res, appointment, 200);
  })
);

// --- [TV3-05] Kết quả khám & Đơn thuốc phía Bệnh nhân (chỉ bệnh án đã công bố) ---
router.get(
  '/records',
  asyncHandler(async (req: Request, res: Response) => {
    const records = await patientResultService.listPatientRecords(req.user!.userId);
    return sendSuccess(res, records, 200);
  })
);

router.get(
  '/records/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const record = await patientResultService.getPatientRecordDetail(
      req.user!.userId,
      String(req.params.id)
    );
    return sendSuccess(res, record, 200);
  })
);

router.get(
  '/prescriptions',
  asyncHandler(async (req: Request, res: Response) => {
    const prescriptions = await patientResultService.listPatientPrescriptions(req.user!.userId);
    return sendSuccess(res, prescriptions, 200);
  })
);

router.get(
  '/prescriptions/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const prescription = await patientResultService.getPatientPrescriptionDetail(
      req.user!.userId,
      String(req.params.id)
    );
    return sendSuccess(res, prescription, 200);
  })
);

// --- [TV4-04] Thanh toán QR / Tiền mặt phía Bệnh nhân ---
router.get(
  '/invoices',
  validateQuery(paymentService.listPatientInvoicesQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const invoices = await paymentService.listPatientInvoices(
      req.user!.userId,
      req.query as paymentService.ListPatientInvoicesQuery
    );
    return sendSuccess(res, invoices, 200);
  })
);

router.get(
  '/invoices/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const invoice = await paymentService.getPatientInvoiceDetail(
      req.user!.userId,
      req.params.id
    );
    return sendSuccess(res, invoice, 200);
  })
);

router.get(
  '/payments',
  asyncHandler(async (req: Request, res: Response) => {
    const payments = await paymentService.listPatientPayments(req.user!.userId);
    return sendSuccess(res, payments, 200);
  })
);

router.post(
  '/payments',
  validateBody(paymentService.createPatientPaymentSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await paymentService.createPatientPayment(req.user!.userId, req.body);
    return sendSuccess(res, result, 201);
  })
);

router.post(
  '/invoices/:id/confirm-vietqr',
  asyncHandler(async (req: Request, res: Response) => {
    const result = await paymentService.confirmPatientVietQrInstant(
      req.user!.userId,
      String(req.params.id)
    );
    return sendSuccess(res, result, 200);
  })
);

router.get(
  '/invoices/:id/e-invoice',
  asyncHandler(async (req: Request, res: Response) => {
    const eInvoice = await paymentService.getPatientEInvoice(
      req.user!.userId,
      String(req.params.id)
    );
    return sendSuccess(res, eInvoice, 200);
  })
);

const verifyBhytSchema = z.object({
  insuranceNumber: z
    .string({ required_error: 'Vui lòng nhập mã thẻ BHYT' })
    .trim()
    .min(6, 'Mã thẻ BHYT không hợp lệ')
    .max(40, 'Mã thẻ BHYT tối đa 40 ký tự')
});

router.post(
  '/bhyt/verify',
  validateBody(verifyBhytSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { insuranceNumber } = req.body as z.infer<typeof verifyBhytSchema>;
    const result = verifyBhytCard(insuranceNumber);
    return sendSuccess(res, result, 200);
  })
);

router.post(
  '/prescriptions/:id/reminders',
  asyncHandler(async (req: Request, res: Response) => {
    const patient = await prisma.patient.findUnique({
      where: { userId: req.user!.userId },
      select: { id: true, userId: true }
    });
    if (!patient) {
      throw notFound('Không tìm thấy hồ sơ bệnh nhân của tài khoản hiện tại');
    }

    const prescription = await prisma.prescription.findFirst({
      where: {
        id: String(req.params.id),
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

    return sendSuccess(
      res,
      {
        prescriptionId: prescription.id,
        prescriptionCode: prescription.prescriptionCode,
        slots: schedule,
        icsContent
      },
      200
    );
  })
);

const createReviewSchema = z.object({
  receptionRating: z.coerce.number().int().min(1).max(5),
  doctorRating: z.coerce.number().int().min(1).max(5),
  overallRating: z.coerce.number().int().min(1).max(5).optional(),
  comment: z
    .string()
    .trim()
    .max(1000, 'Nội dung đánh giá tối đa 1000 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined))
});

router.get(
  '/reviews',
  asyncHandler(async (req: Request, res: Response) => {
    const patient = await prisma.patient.findUnique({
      where: { userId: req.user!.userId },
      select: { id: true }
    });
    if (!patient) {
      throw notFound('Không tìm thấy hồ sơ bệnh nhân');
    }

    const reviews = await prisma.appointmentReview.findMany({
      where: { patientId: patient.id },
      orderBy: { createdAt: 'desc' }
    });

    return sendSuccess(
      res,
      reviews.map((r) => ({
        id: r.id,
        appointmentId: r.appointmentId,
        patientId: r.patientId,
        doctorId: r.doctorId,
        receptionRating: r.receptionRating,
        doctorRating: r.doctorRating,
        overallRating: r.overallRating,
        comment: r.comment,
        createdAt: r.createdAt.toISOString()
      })),
      200
    );
  })
);

router.post(
  '/appointments/:id/review',
  validateBody(createReviewSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const patient = await prisma.patient.findUnique({
      where: { userId: req.user!.userId },
      select: { id: true, userId: true }
    });
    if (!patient) {
      throw notFound('Không tìm thấy hồ sơ bệnh nhân');
    }

    const appointment = await prisma.appointment.findFirst({
      where: { id: String(req.params.id), patientId: patient.id },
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

    const body = req.body as z.infer<typeof createReviewSchema>;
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

    return sendSuccess(
      res,
      {
        id: saved.id,
        appointmentId: saved.appointmentId,
        patientId: saved.patientId,
        doctorId: saved.doctorId,
        receptionRating: saved.receptionRating,
        doctorRating: saved.doctorRating,
        overallRating: saved.overallRating,
        comment: saved.comment,
        createdAt: saved.createdAt.toISOString()
      },
      201
    );
  })
);

// Các route của TV2 & TV3 chưa cài đặt sẽ trả về cảnh báo đỏ 501 NOT_IMPLEMENTED
router.all('*', notImplemented);

export default router;