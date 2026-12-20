import { AppointmentStatus } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  createReviewSchema,
  updatePatientProfileSchema,
  verifyBhytSchema,
  type CreateReviewInput,
  type UpdatePatientProfileInput,
  type VerifyBhytInput
} from '../schemas/patient.schema';
import * as appointmentService from '../services/appointment.service';
import * as patientProfileService from '../services/patient-profile.service';
import * as patientResultService from '../services/patient-result.service';
import * as paymentService from '../services/payment.service';
import { badRequest } from '../utils/errors';
import { sendSuccess } from '../utils/response';
import { getQueryString } from '../utils/query';

const router = Router();

router.use(authenticate, requireRole('PATIENT'));

const VALID_APPOINTMENT_STATUSES = new Set<string>(Object.values(AppointmentStatus));



async function updatePatientProfileHandler(req: Request, res: Response) {
  const data = await patientProfileService.updatePatientProfile(
    req.user!.userId,
    req.body as UpdatePatientProfileInput
  );
  return sendSuccess(res, data, 200);
}

// [TV2-05] Lấy hồ sơ sức khỏe JSONB (dị ứng, bệnh nền, BHYT, liên hệ khẩn cấp)
router.get(
  '/profile',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await patientProfileService.getPatientProfile(req.user!.userId);
    return sendSuccess(res, data, 200);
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

router.post(
  '/bhyt/verify',
  validateBody(verifyBhytSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await patientProfileService.verifyPatientBhyt(
      req.user!.userId,
      req.body as VerifyBhytInput
    );
    return sendSuccess(res, result, 200);
  })
);

router.post(
  '/prescriptions/:id/reminders',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await patientProfileService.enablePrescriptionReminders(
      req.user!.userId,
      String(req.params.id)
    );
    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/reviews',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await patientProfileService.listPatientReviews(req.user!.userId);
    return sendSuccess(res, data, 200);
  })
);

router.post(
  '/appointments/:id/review',
  validateBody(createReviewSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await patientProfileService.submitAppointmentReview(
      req.user!.userId,
      String(req.params.id),
      req.body as CreateReviewInput
    );
    return sendSuccess(res, data, 201);
  })
);

export default router;