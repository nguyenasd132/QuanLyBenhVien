import { Request, Response, Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  createBedSchema,
  createDepartmentSchema,
  createMedicineSchema,
  createRoomSchema,
  createServiceSchema,
  idParamSchema,
  listBedsQuerySchema,
  listMedicinesQuerySchema,
  listRoomsQuerySchema,
  listSchedulesQuerySchema,
  listServicesQuerySchema,
  listStaffQuerySchema,
  updateBedSchema,
  updateDepartmentSchema,
  updateMedicineSchema,
  updateRoomSchema,
  updateServiceSchema
} from '../schemas/admin.schemas';
import * as adminService from '../services/admin.service';
import { sendError, sendSuccess } from '../utils/response';

const router = Router();

router.use(authenticate, requireRole('ADMIN'));

/** Lấy và kiểm tra :id (UUID); ZodError sẽ được errorHandler trả về 400. */
const getId = (req: Request) => idParamSchema.parse(req.params).id;

router.get(
  '/departments',
  asyncHandler(async (_req: Request, res: Response) =>
    sendSuccess(res, await adminService.listDepartments())
  )
);

router.post(
  '/departments',
  validateBody(createDepartmentSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.createDepartment(req.body), 201)
  )
);

router.patch(
  '/departments/:id',
  validateBody(updateDepartmentSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.updateDepartment(getId(req), req.body))
  )
);

router.delete(
  '/departments/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.deleteDepartment(getId(req)))
  )
);

router.get(
  '/rooms',
  validateQuery(listRoomsQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listRooms(req.query as never))
  )
);

router.post(
  '/rooms',
  validateBody(createRoomSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.createRoom(req.body), 201)
  )
);

router.patch(
  '/rooms/:id',
  validateBody(updateRoomSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.updateRoom(getId(req), req.body))
  )
);

router.delete(
  '/rooms/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.deleteRoom(getId(req)))
  )
);

router.get(
  '/beds',
  validateQuery(listBedsQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listBeds(req.query as never))
  )
);

router.post(
  '/beds',
  validateBody(createBedSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.createBed(req.body), 201)
  )
);

router.patch(
  '/beds/:id',
  validateBody(updateBedSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.updateBed(getId(req), req.body))
  )
);

router.delete(
  '/beds/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.deleteBed(getId(req)))
  )
);

router.get(
  '/medicines',
  validateQuery(listMedicinesQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listMedicines(req.query as never))
  )
);

router.post(
  '/medicines',
  validateBody(createMedicineSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.createMedicine(req.body), 201)
  )
);

router.patch(
  '/medicines/:id',
  validateBody(updateMedicineSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.updateMedicine(getId(req), req.body))
  )
);

router.delete(
  '/medicines/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.deleteMedicine(getId(req)))
  )
);

router.get(
  '/services',
  validateQuery(listServicesQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listServices(req.query as never))
  )
);

router.post(
  '/services',
  validateBody(createServiceSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.createService(req.body), 201)
  )
);

router.patch(
  '/services/:id',
  validateBody(updateServiceSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.updateService(getId(req), req.body))
  )
);

router.delete(
  '/services/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.deleteService(getId(req)))
  )
);

router.get(
  '/doctors',
  validateQuery(listStaffQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listDoctors(req.query as never))
  )
);

router.get(
  '/nurses',
  validateQuery(listStaffQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listNurses(req.query as never))
  )
);

router.get(
  '/schedules',
  validateQuery(listSchedulesQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.listSchedules(req.query as never))
  )
);

function staffWritePending(_req: Request, res: Response) {
  return sendError(
    res,
    501,
    'NOT_IMPLEMENTED',
    'Tạo/sửa/xóa bác sĩ, điều dưỡng và lịch trực đang chờ TV3/TV4 hoàn thiện — hiện admin chỉ xem được'
  );
}

router.post(['/doctors', '/nurses', '/schedules'], staffWritePending);
router.patch(['/doctors/:id', '/nurses/:id', '/schedules/:id'], staffWritePending);
router.delete(['/doctors/:id', '/nurses/:id'], staffWritePending);

function notImplemented(_req: Request, res: Response) {
  return sendError(
    res,
    501,
    'NOT_IMPLEMENTED',
    'Chức năng Cổng Trưởng bệnh viện / Quản lý (TV5) chưa được cài đặt — xem backend/API_CONTRACT.md'
  );
}

/**
 * TODO (TV5 - phần còn lại):
 * - GET /api/admin/dashboard
 * - GET /api/admin/appointments
 * - GET /api/admin/patients, /api/admin/patients/:id
 * - GET /api/admin/medical-records
 * - GET /api/admin/reports/export (CSV)
 */
router.all('*', notImplemented);

export default router;
