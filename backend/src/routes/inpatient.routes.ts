import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import * as care from '../services/inpatient-care.service';
import { sendSuccess } from '../utils/response';

/**
 * Nội trú hằng ngày — `/api/inpatient`.
 *  Điều dưỡng: cấp chăm sóc, phiếu chăm sóc, bàn giao ca.
 *  Bác sĩ: tờ điều trị, giấy ra viện. Bệnh nhân: giấy ra viện đã ký.
 */
const router = Router();
router.use(authenticate);

const idParam = z.object({ id: z.string().uuid('Mã không hợp lệ') });
const paramId = (req: Request) => idParam.parse(req.params).id;
const uid = (req: Request) => req.user!.userId;

router.get(
  '/stays',
  requireRole('NURSE', 'DOCTOR'),
  validateQuery(care.listStaysQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.listStays(care.listStaysQuerySchema.parse(req.query)))
  )
);

router.get(
  '/stays/:id',
  requireRole('NURSE', 'DOCTOR'),
  asyncHandler(async (req: Request, res: Response) => sendSuccess(res, await care.getStayDetail(paramId(req))))
);

router.put(
  '/stays/:id/care-level',
  requireRole('NURSE', 'DOCTOR'),
  validateBody(care.careLevelBodySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.setCareLevel(uid(req), paramId(req), req.body))
  )
);

router.post(
  '/stays/:id/care-notes',
  requireRole('NURSE'),
  validateBody(care.careNoteBodySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.addCareNote(uid(req), paramId(req), req.body), 201)
  )
);

router.get(
  '/handovers',
  requireRole('NURSE'),
  validateQuery(care.handoverQuerySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.listHandovers(uid(req), care.handoverQuerySchema.parse(req.query)))
  )
);

router.get(
  '/handovers/nurses',
  requireRole('NURSE'),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.listDepartmentNurses(uid(req), typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined))
  )
);

router.post(
  '/handovers',
  requireRole('NURSE'),
  validateBody(care.handoverBodySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.createHandover(uid(req), req.body), 201)
  )
);

router.post(
  '/handovers/:id/acknowledge',
  requireRole('NURSE'),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.acknowledgeHandover(uid(req), paramId(req)))
  )
);

router.post(
  '/stays/:id/treatment-sheets',
  requireRole('DOCTOR'),
  validateBody(care.treatmentSheetBodySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.addTreatmentSheet(uid(req), paramId(req), req.body), 201)
  )
);

router.put(
  '/stays/:id/discharge-summary',
  requireRole('DOCTOR'),
  validateBody(care.dischargeSummaryBodySchema),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.upsertDischargeSummary(uid(req), paramId(req), req.body))
  )
);

router.get(
  '/my/discharge-summaries',
  requireRole('PATIENT'),
  asyncHandler(async (req: Request, res: Response) =>
    sendSuccess(res, await care.listMyDischargeSummaries(uid(req)))
  )
);

export default router;
