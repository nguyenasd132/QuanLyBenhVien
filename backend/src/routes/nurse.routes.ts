import { Request, Response, Router } from 'express';
import { auditFromRequest } from '../authz/audit-trail';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  checkInLookupSchema,
  createWalkInSchema,
  listProceduresQuerySchema,
  listReceptionAppointmentsQuerySchema,
  saveProcedureSchema,
  searchPatientsQuerySchema,
  type CheckInLookupInput,
  type CreateWalkInInput,
  type ListProceduresQuery,
  type ListReceptionAppointmentsQuery,
  type SaveProcedureInput,
  type SearchPatientsQuery
} from '../schemas/nurse.schema';
import * as bedService from '../services/bed.service';
import * as clinicalWorkflowService from '../services/clinical-workflow.service';
import * as orderService from '../services/medical-order.service';
import * as paymentService from '../services/payment.service';
import * as receptionService from '../services/reception.service';
import { badRequest } from '../utils/errors';
import { sendSuccess } from '../utils/response';

/**
 * Cổng Điều dưỡng (TV4) — `/api/nurse`, Role: NURSE.
 * Bao gồm: Tiếp đón & Walk-in (TV4-02), Đo sinh hiệu Triage & BHYT (TV4-03),
 * Cấp phát thuốc & Giường nội trú (TV4-05). Thu ngân chuyển sang /api/cashier.
 */
const router = Router();

router.use(authenticate, requireRole('NURSE'));

// ---------------------------------------------------------------------------
// Handler Tiếp đón, Walk-in (TV4-02) & Sinh hiệu (TV4-03) — nghiệp vụ nằm trong services/reception.service.ts
// ---------------------------------------------------------------------------

async function handleSearchPatients(req: Request, res: Response) {
  const { search, excludeAdmitted } = req.query as SearchPatientsQuery;
  const data = await bedService.searchPatientsFuzzy(search, excludeAdmitted === 'true');
  return sendSuccess(res, data, 200);
}

async function handleListReceptionAppointments(req: Request, res: Response) {
  const data = await receptionService.listReceptionAppointments(
    req.query as ListReceptionAppointmentsQuery
  );
  return sendSuccess(res, data, 200);
}

async function handleCheckInLookup(req: Request, res: Response) {
  const dto = await receptionService.checkInByLookup(req.body as CheckInLookupInput);
  return sendSuccess(res, dto, 200);
}

async function handleCheckInById(req: Request, res: Response) {
  const { id } = req.params;
  if (!id) {
    throw badRequest('Thiếu ID lịch hẹn cần check-in');
  }
  const dto = await receptionService.checkInAppointment(id);
  return sendSuccess(res, dto, 200);
}

async function handleCreateWalkIn(req: Request, res: Response) {
  const dto = await receptionService.createWalkIn(req.body as CreateWalkInInput);
  return sendSuccess(res, dto, 201);
}

async function handleListProcedures(req: Request, res: Response) {
  const data = await receptionService.listProcedures(req.query as ListProceduresQuery);
  return sendSuccess(res, data, 200);
}

/**
 * Ghi nhận hoặc cập nhật chỉ số sinh hiệu Triage (tự tính BMI) & checklist BHYT JSONB.
 * Nếu bệnh nhân còn ở trạng thái BOOKED thì tự động chuyển sang CHECKED_IN để vào hàng đợi bác sĩ.
 */
async function handleSaveProcedure(req: Request, res: Response) {
  const dto = await receptionService.saveProcedure(
    req.user!.userId,
    req.params.id,
    req.body as SaveProcedureInput
  );
  return sendSuccess(res, dto, 200);
}

// ---------------------------------------------------------------------------
// 5. Đăng ký Routes Cổng Điều dưỡng (/api/nurse)
// ---------------------------------------------------------------------------

// --- [TV4-02] Tiếp đón, Tìm kiếm BN, Check-in & Đăng ký vãng lai Walk-in ---
router.get(
  '/patients',
  validateQuery(searchPatientsQuerySchema),
  asyncHandler(handleSearchPatients)
);
router.get(
  '/reception/patients/search',
  validateQuery(searchPatientsQuerySchema),
  asyncHandler(handleSearchPatients)
);

router.get(
  '/appointments',
  validateQuery(listReceptionAppointmentsQuerySchema),
  asyncHandler(handleListReceptionAppointments)
);
router.get(
  '/reception/appointments',
  validateQuery(listReceptionAppointmentsQuerySchema),
  asyncHandler(handleListReceptionAppointments)
);

router.post(
  '/appointments/check-in',
  validateBody(checkInLookupSchema),
  asyncHandler(handleCheckInLookup)
);
router.post(
  '/reception/check-in',
  validateBody(checkInLookupSchema),
  asyncHandler(handleCheckInLookup)
);

router.patch('/appointments/:id/check-in', asyncHandler(handleCheckInById));
router.post('/appointments/:id/check-in', asyncHandler(handleCheckInById));

router.post(
  '/appointments/walk-in',
  validateBody(createWalkInSchema),
  asyncHandler(handleCreateWalkIn)
);
router.post(
  '/reception/walk-in',
  validateBody(createWalkInSchema),
  asyncHandler(handleCreateWalkIn)
);

// --- [TV4-03] Đo sinh hiệu Triage & Thủ thuật BHYT ---
router.get(
  '/procedures',
  validateQuery(listProceduresQuerySchema),
  asyncHandler(handleListProcedures)
);
router.post(
  '/procedures',
  validateBody(saveProcedureSchema),
  asyncHandler(handleSaveProcedure)
);
router.post(
  '/appointments/:id/triage',
  validateBody(saveProcedureSchema),
  asyncHandler(handleSaveProcedure)
);
router.patch(
  '/appointments/:id/triage',
  validateBody(saveProcedureSchema),
  asyncHandler(handleSaveProcedure)
);

// Thu ngân đã tách sang cổng riêng: /api/cashier (vai trò CASHIER)

// --- [TV4-05] Cấp phát thuốc trừ kho & Điều phối giường bệnh nội trú ---
router.get(
  '/prescriptions',
  validateQuery(paymentService.listNursePrescriptionsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const prescriptions = await paymentService.listNursePrescriptions(
      req.query as paymentService.ListNursePrescriptionsQuery
    );
    return sendSuccess(res, prescriptions, 200);
  })
);
router.post(
  '/prescriptions/:id/dispense',
  asyncHandler(async (req: Request, res: Response) => {
    const result = await paymentService.dispenseNursePrescription(
      req.user!.userId,
      req.params.id
    );
    return sendSuccess(res, result, 200);
  })
);

router.get(
  '/beds',
  validateQuery(bedService.listBedsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const bedsData = await bedService.listBedsWithStats(
      req.query as bedService.ListBedsQuery
    );
    return sendSuccess(res, bedsData, 200);
  })
);
router.post(
  '/beds/auto-admit',
  validateBody(bedService.autoAdmitBedSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const bed = await bedService.autoAdmitPatient(req.user!.userId, req.body);
    return sendSuccess(res, bed, 200);
  })
);
router.post(
  '/beds/:id/admit',
  validateBody(bedService.admitBedSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const bed = await bedService.admitPatientToBed(
      req.user!.userId,
      req.params.id,
      req.body
    );
    return sendSuccess(res, bed, 200);
  })
);
router.post(
  '/beds/:id/assign',
  validateBody(bedService.admitBedSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const bed = await bedService.admitPatientToBed(
      req.user!.userId,
      req.params.id,
      req.body
    );
    return sendSuccess(res, bed, 200);
  })
);
router.post(
  '/beds/:id/transfer',
  validateBody(bedService.transferBedSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const bed = await bedService.transferPatientBed(
      req.user!.userId,
      req.params.id,
      req.body
    );
    return sendSuccess(res, bed, 200);
  })
);
router.post(
  '/beds/:id/discharge',
  validateBody(bedService.dischargeBedSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const bed = await bedService.dischargePatientFromBed(
      req.user!.userId,
      req.params.id,
      req.body
    );
    return sendSuccess(res, bed, 200);
  })
);
router.patch(
  '/beds/:id/status',
  validateBody(bedService.updateBedStatusSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const bed = await bedService.updateBedStatus(req.params.id, req.body);
    await auditFromRequest(req, {
      action: 'BED_STATUS_CHANGED',
      entityType: 'BED',
      entityId: req.params.id,
      details: { status: req.body.status, notes: req.body.notes ?? null }
    });
    return sendSuccess(res, bed, 200);
  })
);

router.get(
  '/admission-requests',
  validateQuery(bedService.listAdmissionRequestsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await bedService.listAdmissionRequests(
      req.query as bedService.ListAdmissionRequestsQuery
    );
    return sendSuccess(res, data, 200);
  })
);
router.post(
  '/admission-requests/:id/assign',
  validateBody(bedService.assignAdmissionRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await bedService.assignAdmissionRequest(
      req.user!.userId,
      req.params.id,
      req.body
    );
    return sendSuccess(res, data, 200);
  })
);
router.post(
  '/admission-requests/:id/cancel',
  validateBody(bedService.cancelAdmissionRequestSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await bedService.cancelAdmissionRequest(
      req.user!.userId,
      req.params.id,
      req.body
    );
    await auditFromRequest(req, {
      action: 'ADMISSION_REQUEST_CANCELLED',
      entityType: 'MEDICAL_RECORD',
      entityId: req.params.id,
      details: { reason: (req.body as { reason?: string }).reason ?? null }
    });
    return sendSuccess(res, data, 200);
  })
);

// --- Bảng tải phòng khám, phân luồng, CLS & Y lệnh ngoại trú ---
router.get(
  '/clinics/load',
  validateQuery(clinicalWorkflowService.clinicsLoadQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await clinicalWorkflowService.getClinicsLoad(
      req.query as z.infer<typeof clinicalWorkflowService.clinicsLoadQuerySchema>
    );
    return sendSuccess(res, data, 200);
  })
);
router.post(
  '/appointments/:id/route',
  validateBody(clinicalWorkflowService.routeAppointmentSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { doctorId } = req.body as z.infer<typeof clinicalWorkflowService.routeAppointmentSchema>;
    const routed = await receptionService.routeAppointment(req.params.id, doctorId);
    return sendSuccess(res, routed, 200);
  })
);
router.get(
  '/cls/orders',
  validateQuery(clinicalWorkflowService.listClsOrdersQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await clinicalWorkflowService.listClsOrders(
      req.query as z.infer<typeof clinicalWorkflowService.listClsOrdersQuerySchema>
    );
    return sendSuccess(res, data, 200);
  })
);
router.patch(
  '/cls/orders/:recordId/:orderKey/result',
  validateBody(clinicalWorkflowService.submitClsResultSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await clinicalWorkflowService.submitClsResult(
      req.user!.userId,
      req.params.recordId,
      req.params.orderKey,
      req.body
    );
    return sendSuccess(res, data, 200);
  })
);
// ---------------------------------------------------------------------------
// Bảng thực hiện y lệnh & phân công ca — services/medical-order.service.ts
// Y lệnh gắn với người bệnh; "của tôi" = các buồng điều dưỡng trưởng phân công cho mình trong ca.
// ---------------------------------------------------------------------------
router.get(
  '/worklist',
  validateQuery(orderService.worklistQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await orderService.getWorklist(req.user!.userId, orderService.worklistQuerySchema.parse(req.query)))
  )
);
router.post(
  '/administrations/:id/perform',
  validateBody(orderService.performSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const id = z.string().uuid('Mã không hợp lệ').parse(req.params.id);
    return sendSuccess(res, await orderService.performAdministration(req.user!.userId, id, req.body));
  })
);
router.post(
  '/administrations/:id/not-done',
  validateBody(orderService.notDoneSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const id = z.string().uuid('Mã không hợp lệ').parse(req.params.id);
    return sendSuccess(res, await orderService.markNotDone(req.user!.userId, id, req.body));
  })
);
router.get(
  '/patients/:id/orders',
  validateQuery(orderService.patientOrdersQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const id = z.string().uuid('Mã không hợp lệ').parse(req.params.id);
    return sendSuccess(res, await orderService.listPatientOrders(id, orderService.patientOrdersQuerySchema.parse(req.query)));
  })
);
router.get(
  '/shift-assignments',
  validateQuery(orderService.assignmentQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(
      res,
      await orderService.getShiftAssignments(req.user!.userId, orderService.assignmentQuerySchema.parse(req.query))
    )
  )
);
router.put(
  '/shift-assignments',
  validateBody(orderService.saveAssignmentsSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await orderService.saveShiftAssignments(req.user!.userId, req.body);
    await auditFromRequest(req, {
      action: 'NURSE_SHIFT_ASSIGNED',
      entityType: 'DEPARTMENT',
      entityId: data.departmentId,
      details: { date: data.shiftDate, shift: data.shift, rooms: req.body.assignments.length }
    });
    return sendSuccess(res, data);
  })
);
router.post(
  '/shift-assignments/copy',
  validateBody(orderService.copyAssignmentsSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await orderService.copyPreviousShift(req.user!.userId, req.body);
    await auditFromRequest(req, {
      action: 'NURSE_SHIFT_ASSIGNED',
      entityType: 'DEPARTMENT',
      entityId: data.departmentId,
      details: { date: data.shiftDate, shift: data.shift, copiedFromPreviousShift: true }
    });
    return sendSuccess(res, data);
  })
);

export default router;
