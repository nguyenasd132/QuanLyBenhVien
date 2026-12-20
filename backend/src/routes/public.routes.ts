import { Request, Response, Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import * as publicCatalogService from '../services/public-catalog.service';
import { sendSuccess } from '../utils/response';

/** Danh mục công khai — nghiệp vụ nằm trong services/public-catalog.service.ts */
const router = Router();

router.get(
  '/departments',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await publicCatalogService.listDepartments(req.query);
    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/doctors',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await publicCatalogService.listDoctors(req.query);
    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/schedules/availability',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await publicCatalogService.getScheduleAvailability(req.query);
    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/services',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await publicCatalogService.listServices(req.query);
    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/medicines',
  authenticate,
  requireRole('DOCTOR', 'NURSE', 'ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await publicCatalogService.listMedicines(req.query);
    return sendSuccess(res, data, 200);
  })
);

export default router;