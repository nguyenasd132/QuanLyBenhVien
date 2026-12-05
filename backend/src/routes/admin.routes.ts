import { Request, Response, Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  createBedSchema,
  createDepartmentSchema,
  createDoctorSchema,
  createMedicineSchema,
  createNurseSchema,
  createRoomSchema,
  createSchedulesSchema,
  createServiceSchema,
  dashboardQuerySchema,
  exportReportQuerySchema,
  idParamSchema,
  listAppointmentsQuerySchema,
  listBedsQuerySchema,
  listMedicinesQuerySchema,
  listPatientsQuerySchema,
  listRecordsQuerySchema,
  listRoomsQuerySchema,
  listSchedulesQuerySchema,
  listServicesQuerySchema,
  listStaffQuerySchema,
  updateBedSchema,
  updateDepartmentSchema,
  updateDoctorSchema,
  updateMedicineSchema,
  updateNurseSchema,
  updateRoomSchema,
  updateScheduleSchema,
  updateServiceSchema
} from '../schemas/admin.schemas';
import * as adminService from '../services/admin.service';
import { sendError, sendSuccess } from '../utils/response';

const router = Router();

router.use(authenticate, requireRole('ADMIN'));

/** Lấy và kiểm tra :id (UUID); ZodError sẽ được errorHandler trả về 400. */
const getId = (req: Request) => idParamSchema.parse(req.params).id;

/* Dashboard*/
router.get(
  '/dashboard',
  validateQuery(dashboardQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.getDashboard((req.query as { date?: string }).date))
  )
);

/* Tra cứu toàn viện và xuất báo cáo CSV*/
router.get(
  '/appointments',
  validateQuery(listAppointmentsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { data, meta } = await adminService.listAppointments(req.query as never);
    return sendSuccess(res, data, 200, meta);
  })
);

router.get(
  '/patients',
  validateQuery(listPatientsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { data, meta } = await adminService.listPatients(req.query as never);
    return sendSuccess(res, data, 200, meta);
  })
);

router.get(
  '/patients/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.getPatientDetail(getId(req)))
  )
);

router.get(
  '/medical-records',
  validateQuery(listRecordsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { data, meta } = await adminService.listMedicalRecords(req.query as never);
    return sendSuccess(res, data, 200, meta);
  })
);

router.get(
  '/reports/export',
  validateQuery(exportReportQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { filename, content } = await adminService.exportReportCsv(req.query as never);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(content);
  })
);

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

/* Phòng khám / Phòng bệnh*/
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

/* Danh mục Thuốc & tồn kho*/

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

/* Danh mục Dịch vụ kỹ thuật*/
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

/* Nhân sự & Lịch trực*/
/* GET để xem; POST/PATCH/DELETE để tạo, sửa, ngưng hoạt động (xóa mềm).  */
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

router.post(
  '/doctors',
  validateBody(createDoctorSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.createDoctor(req.body), 201)
  )
);

router.patch(
  '/doctors/:id',
  validateBody(updateDoctorSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.updateDoctor(getId(req), req.body))
  )
);

router.delete(
  '/doctors/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.deleteDoctor(getId(req)))
  )
);

router.post(
  '/nurses',
  validateBody(createNurseSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.createNurse(req.body), 201)
  )
);

router.patch(
  '/nurses/:id',
  validateBody(updateNurseSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.updateNurse(getId(req), req.body))
  )
);

router.delete(
  '/nurses/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.deleteNurse(getId(req)))
  )
);

router.post(
  '/schedules',
  validateBody(createSchedulesSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.createSchedules(req.body), 201)
  )
);

router.patch(
  '/schedules/:id',
  validateBody(updateScheduleSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await adminService.updateSchedule(getId(req), req.body))
  )
);


/* Chưa cài đặt*/
function notImplemented(_req: Request, res: Response) {
  return sendError(
    res,
    501,
    'NOT_IMPLEMENTED',
    'Chức năng Cổng Trưởng bệnh viện / Quản lý (TV5) chưa được cài đặt — xem backend/API_CONTRACT.md'
  );
}
router.all('*', notImplemented);

export default router;
