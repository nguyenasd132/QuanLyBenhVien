import { Request, Response, Router } from 'express';
import { auditFromRequest } from '../authz/audit-trail';
import { authenticate, requirePermission, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody, validateQuery } from '../middleware/validate';
import * as billingService from '../services/billing.service';
import * as cashierService from '../services/cashier.service';
import * as paymentService from '../services/payment.service';
import { sendSuccess } from '../utils/response';

/**
 * Cổng Thu ngân — `/api/cashier`, Role: CASHIER (Phòng Tài chính Kế toán).
 * Tách khỏi cổng Điều dưỡng: thu viện phí, thu trước dịch vụ CLS, xác nhận/từ chối QR,
 * tạm ứng – quyết toán – hoàn ứng nội trú.
 */
const router = Router();

router.use(authenticate, requireRole('CASHIER'));

// --- Hóa đơn & xác nhận thanh toán ---
const listInvoices = asyncHandler(async (req: Request, res: Response) => {
  const invoices = await paymentService.listNursePayments(
    req.query as paymentService.ListNursePaymentsQuery
  );
  return sendSuccess(res, invoices, 200);
});
router.get('/invoices', validateQuery(paymentService.listNursePaymentsQuerySchema), listInvoices);
router.get('/payments', validateQuery(paymentService.listNursePaymentsQuerySchema), listInvoices);

router.post(
  '/payments/:id/confirm',
  requirePermission('payment:confirm'),
  validateBody(paymentService.confirmPaymentSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await paymentService.confirmCashierPayment(
      req.user!.userId,
      String(req.params.id),
      req.body
    );
    return sendSuccess(res, result, 200);
  })
);
router.post(
  '/payments/:id/reject',
  requirePermission('payment:confirm'),
  validateBody(paymentService.rejectPaymentSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await paymentService.rejectCashierPayment(
      req.user!.userId,
      String(req.params.id),
      req.body
    );
    await auditFromRequest(req, {
      action: 'PAYMENT_REJECTED',
      entityType: 'Payment',
      entityId: String(req.params.id),
      details: { reason: (req.body as { reason?: string }).reason ?? null }
    });
    return sendSuccess(res, result, 200);
  })
);

// --- Lập phiếu thu tại quầy & hủy/hoàn phí ---
router.get(
  '/patients',
  validateQuery(cashierService.searchPatientsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const patients = await cashierService.searchPatients(req.query as unknown as cashierService.SearchPatientsQuery);
    return sendSuccess(res, patients, 200);
  })
);
router.get(
  '/services',
  validateQuery(cashierService.listServicesQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const services = await cashierService.listCounterServices(req.query as unknown as cashierService.ListServicesQuery);
    return sendSuccess(res, services, 200);
  })
);
router.post(
  '/invoices',
  requirePermission('payment:confirm'),
  validateBody(cashierService.createCounterInvoiceSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const invoice = await cashierService.createCounterInvoice(req.user!.userId, req.body);
    return sendSuccess(res, invoice, 201);
  })
);
router.post(
  '/invoices/:id/cancel',
  requirePermission('payment:confirm'),
  validateBody(cashierService.cancelInvoiceSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const invoice = await cashierService.cancelInvoice(req.user!.userId, String(req.params.id), req.body);
    return sendSuccess(res, invoice, 200);
  })
);

// --- Nội trú: tạm ứng, quyết toán, hoàn ứng ---
router.get(
  '/inpatient-stays',
  validateQuery(billingService.listStaysQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const stays = await billingService.listInpatientStays(req.query as billingService.ListStaysQuery);
    return sendSuccess(res, stays, 200);
  })
);
router.get(
  '/inpatient-stays/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const stay = await billingService.getInpatientStay(String(req.params.id));
    return sendSuccess(res, stay, 200);
  })
);
router.post(
  '/inpatient-stays/:id/deposits',
  requirePermission('inpatient_billing:manage'),
  validateBody(billingService.createDepositSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const stay = await billingService.addDeposit(req.user!.userId, String(req.params.id), req.body);
    return sendSuccess(res, stay, 201);
  })
);
router.post(
  '/inpatient-stays/:id/refund',
  requirePermission('inpatient_billing:manage'),
  validateBody(billingService.refundStaySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const stay = await billingService.refundStay(req.user!.userId, String(req.params.id), req.body);
    return sendSuccess(res, stay, 200);
  })
);

export default router;
