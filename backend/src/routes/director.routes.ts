import { Request, Response, Router } from 'express';
import { z } from 'zod';
import {
  auditFromRequest,
  describeSnapshot,
  diffForAudit,
  loadAuditSnapshot,
  redactAuditInput
} from '../authz/audit-trail';
import { authenticate, requirePermission, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  createSchedulesSchema,
  dashboardQuerySchema,
  exportReportQuerySchema,
  idParamSchema,
  listSchedulesQuerySchema,
  listStaffQuerySchema,
  updateDoctorShiftLimitsSchema,
  updateScheduleSchema
} from '../schemas/admin.schemas';
import * as adminService from '../services/admin.service';
import { sendSuccess } from '../utils/response';

/**
 * Cổng Giám đốc bệnh viện (DIRECTOR).
 * Chỉ gồm: bảng điều khiển, báo cáo số liệu tổng hợp, nhật ký hệ thống và xem/chỉnh lịch bác sĩ.
 * Không có route xem chi tiết bệnh án, hồ sơ bệnh nhân hay thao tác nghiệp vụ hằng ngày.
 */
const router = Router();

router.use(authenticate, requireRole('DIRECTOR'));

const getId = (req: Request) => idParamSchema.parse(req.params).id;

/* Bảng điều khiển */
router.get(
  '/dashboard',
  requirePermission('report:read'),
  validateQuery(dashboardQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.getDashboard((req.query as { date?: string }).date))
  )
);

/* Báo cáo CSV (đã ẩn thông tin định danh người bệnh) */
router.get(
  '/reports/export',
  requirePermission('report:read'),
  validateQuery(exportReportQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { filename, content } = await adminService.exportReportCsv(req.query as never);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(content);
  })
);

/* Nhật ký hệ thống */
const listAuditLogsQuerySchema = z.object({
  action: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  userId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

router.get(
  '/audit-logs',
  requirePermission('audit_log:read'),
  validateQuery(listAuditLogsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { data, meta } = await adminService.listAuditLogs(req.query as never);
    return sendSuccess(res, data, 200, meta);
  })
);

/* Danh sách tra cứu phục vụ xếp lịch (chỉ đọc) */
router.get(
  '/departments',
  asyncHandler(async (_req: Request, res: Response) => sendSuccess(res, await adminService.listDepartments()))
);

router.get(
  '/doctors',
  validateQuery(listStaffQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listDoctors(req.query as never))
  )
);

/* Giới hạn số bệnh nhân mỗi buổi khám của từng bác sĩ */
router.patch(
  '/doctors/:id/shift-limits',
  requirePermission('doctor_schedule:manage'),
  validateBody(updateDoctorShiftLimitsSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const id = getId(req);
    const result = await adminService.updateDoctorShiftLimits(id, req.body);
    await auditFromRequest(req, {
      action: 'DOCTOR_SHIFT_LIMITS_UPDATED',
      entityType: 'DOCTOR',
      entityId: id,
      details: {
        input: redactAuditInput(req.body),
        adjustedCount: result.adjustedCount,
        skippedCount: result.skipped.length
      }
    });
    return sendSuccess(res, result);
  })
);

/* Lịch làm việc bác sĩ: xem và điều chỉnh khi cần */
router.get(
  '/schedules',
  requirePermission('doctor_schedule:manage'),
  validateQuery(listSchedulesQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listSchedules(req.query as never))
  )
);

router.post(
  '/schedules',
  requirePermission('doctor_schedule:manage'),
  validateBody(createSchedulesSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const schedules = await adminService.createSchedules(req.body);
    await auditFromRequest(req, {
      action: 'SCHEDULE_CREATED',
      entityType: 'DOCTOR_SCHEDULE',
      entityId: (req.body as { doctorId: string }).doctorId,
      details: {
        input: redactAuditInput(req.body),
        createdCount: schedules.length,
        scheduleIds: schedules.map((s) => s.id)
      }
    });
    return sendSuccess(res, schedules, 201);
  })
);

router.patch(
  '/schedules/:id',
  requirePermission('doctor_schedule:manage'),
  validateBody(updateScheduleSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const id = getId(req);
    const before = await loadAuditSnapshot('DOCTOR_SCHEDULE', id);
    const schedule = await adminService.updateSchedule(id, req.body);
    await auditFromRequest(req, {
      action: 'SCHEDULE_UPDATED',
      entityType: 'DOCTOR_SCHEDULE',
      entityId: id,
      details: { ...describeSnapshot(before), changes: diffForAudit(before, req.body) }
    });
    return sendSuccess(res, schedule);
  })
);

export default router;
