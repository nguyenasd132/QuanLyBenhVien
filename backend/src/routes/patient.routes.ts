import { AppointmentStatus } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import * as appointmentService from '../services/appointment.service';
import { badRequest } from '../utils/errors';
import { sendError, sendSuccess } from '../utils/response';

const router = Router();

router.use(authenticate, requireRole('PATIENT'));

const VALID_APPOINTMENT_STATUSES = new Set<string>(Object.values(AppointmentStatus));

function getQueryString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function notImplemented(_req: Request, res: Response) {
  return sendError(
    res,
    501,
    'NOT_IMPLEMENTED',
    'Chức năng Cổng Bệnh nhân (TV2 / TV3 / TV4) chưa được cài đặt — xem backend/API_CONTRACT.md'
  );
}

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

/**
 * TODO - Các endpoint Cổng Bệnh nhân (`/api/patient`) còn lại:
 *
 * [TV2-05 - Hồ sơ sức khỏe JSONB]:
 * - GET /api/patient/profile
 * - PUT / PATCH /api/patient/profile
 *
 * [TV3 - Kết quả khám & Đơn thuốc phía Bệnh nhân]:
 * - GET /api/patient/records
 * - GET /api/patient/records/:id
 * - GET /api/patient/prescriptions
 * - GET /api/patient/prescriptions/:id
 *
 * [TV4 - Thanh toán QR / Tiền mặt phía Bệnh nhân]:
 * - GET /api/patient/invoices
 * - GET /api/patient/invoices/:id
 * - GET /api/patient/payments
 * - POST /api/patient/payments
 */
router.all('*', notImplemented);

export default router;