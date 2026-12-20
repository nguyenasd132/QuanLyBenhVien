import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import * as referralService from '../services/bhyt-referral.service';
import { sendSuccess } from '../utils/response';

/**
 * Tuyến BHYT & giấy chuyển tuyến — `/api/bhyt`.
 *  - GET  /policy                          mọi tài khoản đã đăng nhập
 *  - GET  /appointments/:id/routing        NURSE, CASHIER, DOCTOR
 *  - PUT  /appointments/:id/routing        NURSE, CASHIER (quầy tiếp đón)
 *  - POST /referrals/outgoing              DOCTOR
 *  - GET  /referrals?patientId=&direction= NURSE, CASHIER, DOCTOR
 *  - GET  /referrals/mine                  PATIENT
 *  - GET  /referrals/:id                   nhân viên, hoặc chính bệnh nhân
 */
const router = Router();
router.use(authenticate);

const idParam = z.object({ id: z.string().uuid('Mã không hợp lệ') });
const paramId = (req: Request) => idParam.parse(req.params).id;
const STAFF = ['NURSE', 'CASHIER', 'DOCTOR'] as const;

router.get('/policy', (_req: Request, res: Response) => sendSuccess(res, referralService.getBhytPolicy()));

router.get(
  '/appointments/:id/routing',
  requireRole(...STAFF),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await referralService.getAppointmentRouting(paramId(req)))
  )
);

router.put(
  '/appointments/:id/routing',
  requireRole('NURSE', 'CASHIER'),
  validateBody(referralService.setRoutingSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await referralService.setAppointmentRouting(req.user!.userId, paramId(req), req.body))
  )
);

router.post(
  '/referrals/outgoing',
  requireRole('DOCTOR'),
  validateBody(referralService.outgoingReferralSchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await referralService.createOutgoingReferral(req.user!.userId, req.body), 201)
  )
);

router.get(
  '/referrals/mine',
  requireRole('PATIENT'),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await referralService.listReferralsForPatientUser(req.user!.userId))
  )
);

router.get(
  '/referrals',
  requireRole(...STAFF),
  validateQuery(referralService.listReferralsQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await referralService.listReferrals(referralService.listReferralsQuerySchema.parse(req.query)))
  )
);

router.get(
  '/referrals/:id',
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await referralService.getReferral(paramId(req), { userId: req.user!.userId, role: req.user!.role }))
  )
);

export default router;
