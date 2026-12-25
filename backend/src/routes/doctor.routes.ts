import { Request, Response, Router } from 'express';
import {
  auditFromRequest,
  describeSnapshot,
  diffForAudit,
  loadAuditSnapshot,
  redactAuditInput
} from '../authz/audit-trail';
import { authenticate, extractAuthzContext, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  appointmentStatusSchema,
  callNextSchema,
  checkAllergiesSchema,
  createRecordSchema,
  dispatchClsSchema,
  followUpSchema,
  idParamSchema,
  leaveRequestSchema,
  queueQuerySchema,
  scheduleQuerySchema,
  updateRecordAdmissionSchema,
  updateRecordSchema,
  updateScheduleSchema,
  upsertScheduleSchema
} from '../schemas/doctor.schema';
import * as clinicalWorkflowService from '../services/clinical-workflow.service';
import * as orderService from '../services/medical-order.service';
import * as recordService from '../services/record.service';
import { sendSuccess } from '../utils/response';

/**
 * Cổng Bác sĩ (TV3) — `/api/doctor`, Role: DOCTOR.
 * Đối chiếu: backend/API_CONTRACT.md mục 3.5 & frontend/src/lib/api.ts (doctorApi).
 */
const router = Router();

router.use(authenticate, requireRole('DOCTOR'));

const userId = (req: Request) => req.user!.userId;
const paramId = (req: Request) => idParamSchema.parse(req.params).id;

// --- Hàng đợi & lượt khám --------------------------------------------------
router.get(
  '/inpatient-departments',
  asyncHandler(async (_req: Request, res: Response) => {
    const data = await recordService.listInpatientDepartments();
    return sendSuccess(res, data);
  })
);

router.get(
  '/queue',
  validateQuery(queueQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.getQueue(userId(req), req.query);
    return sendSuccess(res, data);
  })
);

router.post(
  '/queue/call-next',
  validateBody(callNextSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.callNext(userId(req), req.body);
    return sendSuccess(res, data);
  })
);

router.patch(
  '/appointments/:id/status',
  validateBody(appointmentStatusSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.updateAppointmentStatus(userId(req), paramId(req), req.body);
    return sendSuccess(res, data);
  })
);

router.post(
  '/appointments/:id/dispatch-cls',
  validateBody(dispatchClsSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.dispatchClsOrders(userId(req), paramId(req), req.body);
    return sendSuccess(res, data);
  })
);

router.get(
  '/my-patients',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.listMyPatients(userId(req));
    return sendSuccess(res, data);
  })
);

router.get(
  '/patients/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.getPatientHistory(
      userId(req),
      paramId(req),
      extractAuthzContext(req)
    );
    return sendSuccess(res, data);
  })
);

// --- Đối chiếu dị ứng ------------------------------------------------------
router.post(
  '/prescriptions/check-allergies',
  validateBody(checkAllergiesSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.checkAllergies(req.body);
    return sendSuccess(res, data);
  })
);

// --- Bệnh án & đơn thuốc ---------------------------------------------------
router.post(
  '/records',
  validateBody(createRecordSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.createRecord(userId(req), req.body);
    return sendSuccess(res, data, 201);
  })
);

router.get(
  '/records/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.getRecordById(userId(req), paramId(req));
    return sendSuccess(res, data);
  })
);

router.put(
  '/records/:id',
  validateBody(updateRecordSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.updateRecord(userId(req), paramId(req), req.body);
    return sendSuccess(res, data);
  })
);

router.patch(
  '/records/:id/admission',
  validateBody(updateRecordAdmissionSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.updateRecordAdmission(userId(req), paramId(req), req.body);
    return sendSuccess(res, data);
  })
);

router.post(
  '/records/:id/publish',
  asyncHandler(async (req: Request, res: Response) => {
    const recordId = paramId(req);
    const data = await recordService.publishRecord(userId(req), recordId);
    await auditFromRequest(req, {
      action: 'MEDICAL_RECORD_PUBLISHED',
      entityType: 'MEDICAL_RECORD',
      entityId: recordId,
      details: { invoiceIds: (data.invoices ?? []).map((inv: { id: string }) => inv.id) }
    });
    return sendSuccess(res, data);
  })
);

router.post(
  '/records/:id/simulate-cls-results',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await clinicalWorkflowService.receiveSimulatedClsResults(userId(req), paramId(req));
    return sendSuccess(res, data);
  })
);

// --- Tái khám & lịch trực --------------------------------------------------
router.post(
  '/follow-up',
  validateBody(followUpSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.bookFollowUp(userId(req), req.body);
    return sendSuccess(res, data, 201);
  })
);

router.get(
  '/schedules',
  validateQuery(scheduleQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.listSchedules(userId(req), req.query);
    return sendSuccess(res, data);
  })
);

router.post(
  '/schedules',
  validateBody(upsertScheduleSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await recordService.upsertSchedule(userId(req), req.body);
    await auditFromRequest(req, {
      action: 'SCHEDULE_UPSERTED',
      entityType: 'DOCTOR_SCHEDULE',
      entityId: (data as { id?: string }).id ?? null,
      details: { input: redactAuditInput(req.body) }
    });
    return sendSuccess(res, data);
  })
);

router.post(
  '/schedules/:id/leave-request',
  validateBody(leaveRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const scheduleId = paramId(req);
    const data = await recordService.requestLeave(userId(req), scheduleId, req.body);
    await auditFromRequest(req, {
      action: 'SCHEDULE_LEAVE_REQUESTED',
      entityType: 'DOCTOR_SCHEDULE',
      entityId: scheduleId,
      details: { reason: data.reason, bookedCount: data.bookedCount }
    });
    return sendSuccess(res, data, 201);
  })
);

router.patch(
  '/schedules/:id',
  validateBody(updateScheduleSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const scheduleId = paramId(req);
    const before = await loadAuditSnapshot('DOCTOR_SCHEDULE', scheduleId);
    const data = await recordService.updateSchedule(userId(req), scheduleId, req.body);
    await auditFromRequest(req, {
      action: 'SCHEDULE_UPDATED',
      entityType: 'DOCTOR_SCHEDULE',
      entityId: scheduleId,
      details: { ...describeSnapshot(before), changes: diffForAudit(before, req.body) }
    });
    return sendSuccess(res, data);
  })
);

// --- Y lệnh gắn với người bệnh ---------------------------------------------
// Bác sĩ ra y lệnh cho người bệnh, không chọn điều dưỡng: điều dưỡng phụ trách được dò theo
// người bệnh → giường → buồng (ngoại trú: phòng thực hiện) → phân công ca của khoa.
router.get(
  '/procedure-rooms',
  asyncHandler(async (_req: Request, res: Response) => sendSuccess(res, await orderService.listProcedureRooms()))
);

router.get(
  '/patients/:id/orders',
  validateQuery(orderService.patientOrdersQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(
      res,
      await orderService.listPatientOrders(paramId(req), orderService.patientOrdersQuerySchema.parse(req.query))
    )
  )
);

router.post(
  '/orders',
  validateBody(orderService.createOrdersSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await orderService.createOrders(userId(req), req.body);
    await auditFromRequest(req, {
      action: req.body.sign ? 'MEDICAL_ORDER_SIGNED' : 'MEDICAL_ORDER_CREATED',
      entityType: 'MEDICAL_ORDER',
      entityId: data[0]?.id ?? req.body.patientId,
      details: { patientId: req.body.patientId, orderCodes: data.map((o) => o.orderCode) }
    });
    return sendSuccess(res, data, 201);
  })
);

router.post(
  '/orders/sign',
  validateBody(orderService.signOrdersSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await orderService.signOrders(userId(req), req.body);
    await auditFromRequest(req, {
      action: 'MEDICAL_ORDER_SIGNED',
      entityType: 'MEDICAL_ORDER',
      entityId: data[0]?.id ?? '',
      details: { orderCodes: data.map((o) => o.orderCode) }
    });
    return sendSuccess(res, data);
  })
);

router.post(
  '/orders/:id/stop',
  validateBody(orderService.stopOrderSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await orderService.stopOrder(userId(req), paramId(req), req.body);
    await auditFromRequest(req, {
      action: 'MEDICAL_ORDER_STOPPED',
      entityType: 'MEDICAL_ORDER',
      entityId: data.id,
      details: { orderCode: data.orderCode, reason: req.body.reason }
    });
    return sendSuccess(res, data);
  })
);

export default router;
