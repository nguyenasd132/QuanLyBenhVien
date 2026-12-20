import { Request, Response, Router } from 'express';
import {
  accountAction,
  AuditChanges,
  AuditEntityType,
  AuditSnapshot,
  auditFromRequest,
  describeSnapshot,
  diffForAudit,
  hasPasswordReset,
  hasPriceChange,
  loadAuditSnapshot,
  priceChanges,
  redactAuditInput
} from '../authz/audit-trail';
import { authenticate, requirePermission, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  createBedSchema,
  createDepartmentSchema,
  createDoctorSchema,
  createMedicineSchema,
  createNurseSchema,
  createRoomSchema,
  createServiceSchema,
  idParamSchema,
  listBedsQuerySchema,
  listMedicinesQuerySchema,
  listRoomsQuerySchema,
  listServicesQuerySchema,
  listStaffQuerySchema,
  updateBedSchema,
  updateDepartmentSchema,
  updateDoctorSchema,
  updateMedicineSchema,
  updateNurseSchema,
  updateRoomSchema,
  updateServiceSchema,
  createCashierSchema,
  updateCashierSchema,
  listCashiersQuerySchema
} from '../schemas/admin.schemas';
import * as adminService from '../services/admin.service';
import * as cashierAdminService from '../services/admin-cashier.service';
import * as bedService from '../services/bed.service';
import { sendSuccess } from '../utils/response';

const router = Router();

/**
 * Cổng Quản trị hệ thống (ADMIN): tài khoản nhân viên, khoa, phòng, giường (hạ tầng),
 * danh mục thuốc và dịch vụ. Thao tác nhập/chuyển/xuất giường thuộc cổng Điều dưỡng;
 * bảng điều khiển, báo cáo, nhật ký và lịch bác sĩ thuộc cổng Giám đốc (/api/director).
 */
router.use(authenticate, requireRole('ADMIN'), requirePermission('admin:manage'));

/** Lấy và kiểm tra :id (UUID); ZodError sẽ được errorHandler trả về 400. */
const getId = (req: Request) => idParamSchema.parse(req.params).id;

/* ---------- Ghi nhật ký thao tác quản trị ---------- */

type ActionPicker = (before: AuditSnapshot | null, changes: AuditChanges, body: unknown) => string;

/** POST tạo mới: ghi log sau khi tạo thành công, kèm dữ liệu đã bỏ mật khẩu. */
function auditedCreate<T extends { id: string }>(
  entityType: AuditEntityType,
  action: string,
  run: (req: Request) => Promise<T>
) {
  return asyncHandler(async (req: Request, res: Response) => {
    const result = await run(req);
    await auditFromRequest(req, {
      action,
      entityType,
      entityId: result.id,
      details: { ...describeSnapshot(result as unknown as AuditSnapshot), input: redactAuditInput(req.body) }
    });
    return sendSuccess(res, result, 201);
  });
}

/** PATCH sửa: chụp bản ghi trước khi sửa để lưu giá trị cũ → mới của từng trường. */
function auditedUpdate<T>(
  entityType: AuditEntityType,
  pickAction: ActionPicker,
  run: (req: Request, id: string) => Promise<T>,
  present: (result: T) => unknown = (result) => result
) {
  return asyncHandler(async (req: Request, res: Response) => {
    const id = getId(req);
    const before = await loadAuditSnapshot(entityType, id);
    const result = await run(req, id);
    const changes = diffForAudit(before, req.body);
    const details: Record<string, unknown> = { ...describeSnapshot(before), changes };
    if (hasPasswordReset(req.body)) details.passwordReset = true;
    if (hasPriceChange(changes)) details.priceChanges = priceChanges(changes);
    await auditFromRequest(req, {
      action: pickAction(before, changes, req.body),
      entityType,
      entityId: id,
      details
    });
    return sendSuccess(res, present(result));
  });
}

/** DELETE (xóa mềm/ngưng hoặc xóa cứng): chỉ ghi khi bản ghi thật sự đổi trạng thái. */
function auditedDelete<T>(
  entityType: AuditEntityType,
  action: string,
  run: (id: string) => Promise<T>
) {
  return asyncHandler(async (req: Request, res: Response) => {
    const id = getId(req);
    const before = await loadAuditSnapshot(entityType, id);
    const result = await run(id);
    if (before && before.isActive !== false) {
      await auditFromRequest(req, { action, entityType, entityId: id, details: describeSnapshot(before) });
    }
    return sendSuccess(res, result);
  });
}

const fixed =
  (action: string): ActionPicker =>
  () =>
    action;

/** Sửa danh mục: tách riêng mã thao tác khi có đổi giá để Giám đốc lọc nhanh. */
const catalogAction =
  (prefix: string): ActionPicker =>
  (before, changes, body) => {
    if ((body as { isActive?: unknown })?.isActive === false && before?.isActive !== false) {
      return `${prefix}_DEACTIVATED`;
    }
    return hasPriceChange(changes) ? `${prefix}_PRICE_CHANGED` : `${prefix}_UPDATED`;
  };

const staffAction: ActionPicker = (before, _changes, body) => accountAction(before, body);


/* Khoa */
router.get(
  '/departments',
  asyncHandler(async (_req: Request, res: Response) =>
    sendSuccess(res, await adminService.listDepartments())
  )
);

router.post(
  '/departments',
  validateBody(createDepartmentSchema),
  auditedCreate('DEPARTMENT', 'DEPARTMENT_CREATED', (req) => adminService.createDepartment(req.body))
);

router.patch(
  '/departments/:id',
  validateBody(updateDepartmentSchema),
  auditedUpdate('DEPARTMENT', catalogAction('DEPARTMENT'), (req, id) => adminService.updateDepartment(id, req.body))
);

router.delete(
  '/departments/:id',
  auditedDelete('DEPARTMENT', 'DEPARTMENT_DEACTIVATED', (id) => adminService.deleteDepartment(id))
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
  auditedCreate('ROOM', 'ROOM_CREATED', (req) => adminService.createRoom(req.body))
);

router.patch(
  '/rooms/:id',
  validateBody(updateRoomSchema),
  auditedUpdate('ROOM', catalogAction('ROOM'), (req, id) => adminService.updateRoom(id, req.body))
);

router.delete(
  '/rooms/:id',
  auditedDelete('ROOM', 'ROOM_DEACTIVATED', (id) => adminService.deleteRoom(id))
);

/* Giường bệnh (hạ tầng): thêm, sửa, xóa, bảo trì. Không hiện thông tin người bệnh. */
router.get(
  '/beds',
  validateQuery(listBedsQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(
      res,
      (await adminService.listBeds(req.query as never)).map((bed) => ({ ...bed, currentPatient: null }))
    )
  )
);

router.get(
  '/beds/overview',
  validateQuery(bedService.listBedsQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(
      res,
      await bedService.listBedsWithStats(req.query as bedService.ListBedsQuery, { hidePatients: true })
    )
  )
);

router.post(
  '/beds',
  validateBody(createBedSchema),
  auditedCreate('BED', 'BED_CREATED', (req) => adminService.createBed(req.body))
);

router.patch(
  '/beds/:id',
  validateBody(updateBedSchema),
  auditedUpdate(
    'BED',
    fixed('BED_UPDATED'),
    (req, id) => adminService.updateBed(id, req.body),
    (bed) => ({ ...bed, currentPatient: null })
  )
);

router.delete(
  '/beds/:id',
  auditedDelete('BED', 'BED_DELETED', (id) => adminService.deleteBed(id))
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
  auditedCreate('MEDICINE', 'MEDICINE_CREATED', (req) => adminService.createMedicine(req.body))
);

router.patch(
  '/medicines/:id',
  validateBody(updateMedicineSchema),
  auditedUpdate('MEDICINE', catalogAction('MEDICINE'), (req, id) => adminService.updateMedicine(id, req.body))
);

router.delete(
  '/medicines/:id',
  auditedDelete('MEDICINE', 'MEDICINE_DEACTIVATED', (id) => adminService.deleteMedicine(id))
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
  auditedCreate('SERVICE', 'SERVICE_CREATED', (req) => adminService.createService(req.body))
);

router.patch(
  '/services/:id',
  validateBody(updateServiceSchema),
  auditedUpdate('SERVICE', catalogAction('SERVICE'), (req, id) => adminService.updateService(id, req.body))
);

router.delete(
  '/services/:id',
  auditedDelete('SERVICE', 'SERVICE_DEACTIVATED', (id) => adminService.deleteService(id))
);

/* Nhân sự */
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

/* Nhân viên thu ngân */
router.get(
  '/cashiers',
  validateQuery(listCashiersQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await cashierAdminService.listCashiers(req.query as never))
  )
);
router.post(
  '/cashiers',
  validateBody(createCashierSchema),
  auditedCreate('CASHIER', 'ACCOUNT_CREATED', (req) => cashierAdminService.createCashier(req.body))
);
router.patch(
  '/cashiers/:id',
  validateBody(updateCashierSchema),
  auditedUpdate('CASHIER', staffAction, (req, id) => cashierAdminService.updateCashier(id, req.body))
);
router.delete(
  '/cashiers/:id',
  auditedDelete('CASHIER', 'ACCOUNT_LOCKED', (id) => cashierAdminService.deactivateCashier(id))
);

router.post(
  '/doctors',
  validateBody(createDoctorSchema),
  auditedCreate('DOCTOR', 'ACCOUNT_CREATED', (req) => adminService.createDoctor(req.body))
);

router.patch(
  '/doctors/:id',
  validateBody(updateDoctorSchema),
  auditedUpdate('DOCTOR', staffAction, (req, id) => adminService.updateDoctor(id, req.body))
);

router.delete(
  '/doctors/:id',
  auditedDelete('DOCTOR', 'ACCOUNT_LOCKED', (id) => adminService.deleteDoctor(id))
);

router.post(
  '/nurses',
  validateBody(createNurseSchema),
  auditedCreate('NURSE', 'ACCOUNT_CREATED', (req) => adminService.createNurse(req.body))
);

router.patch(
  '/nurses/:id',
  validateBody(updateNurseSchema),
  auditedUpdate('NURSE', staffAction, (req, id) => adminService.updateNurse(id, req.body))
);

router.delete(
  '/nurses/:id',
  auditedDelete('NURSE', 'ACCOUNT_LOCKED', (id) => adminService.deleteNurse(id))
);

export default router;
