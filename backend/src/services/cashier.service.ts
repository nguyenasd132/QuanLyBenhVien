/**
 * Nghiệp vụ quầy Thu ngân ngoài việc thu các hóa đơn hệ thống tự lập:
 *  1. Tra cứu người bệnh và danh mục dịch vụ để lập phiếu tại quầy.
 *  2. Lập phiếu thu tại quầy: dịch vụ lẻ trong danh mục (SERVICE_FEE, BHYT theo từng dòng nếu thẻ còn hạn)
 *     hoặc phiếu tạm ứng cho đợt nội trú đang mở (INPATIENT_DEPOSIT).
 *  3. Hủy hóa đơn chưa thu và hoàn phí hóa đơn đã thu, bắt buộc có lý do và người duyệt.
 */
import { parseSpecialtyResults } from './record.formatter';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { InvoiceItemJson } from '../types';
import { verifyBhytCard } from '../utils/bhyt';
import { generateHospitalCode } from '../utils/codes';
import { badRequest, conflict, notFound } from '../utils/errors';
import { createDepositInvoiceInTx } from './billing.service';
import { buildInvoiceTotalsWithBhyt, buildServiceItem } from './invoice.formatter';
import {
  INVOICE_DETAIL_INCLUDE,
  INVOICE_TYPE_LABELS,
  InvoiceDto,
  mapInvoiceToDto
} from './payment.service';

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const searchPatientsQuerySchema = z.object({
  search: z.string().trim().min(2, 'Nhập ít nhất 2 ký tự để tìm người bệnh').max(100)
});

export const listServicesQuerySchema = z.object({
  search: z.string().trim().max(100).optional()
});

export const createCounterInvoiceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('SERVICE'),
    patientId: z.string().uuid('Mã người bệnh không hợp lệ'),
    items: z
      .array(
        z.object({
          serviceId: z.string().uuid('Mã dịch vụ không hợp lệ'),
          quantity: z.number().int().min(1).max(50).default(1)
        })
      )
      .min(1, 'Chọn ít nhất 1 dịch vụ')
      .max(30),
    applyBhyt: z.boolean().default(true),
    notes: z.string().trim().max(300).optional()
  }),
  z.object({
    kind: z.literal('DEPOSIT'),
    patientId: z.string().uuid('Mã người bệnh không hợp lệ'),
    amount: z
      .number({ error: 'Số tiền không hợp lệ' })
      .int('Số tiền phải là số nguyên')
      .min(100_000, 'Tạm ứng tối thiểu 100.000đ')
      .max(1_000_000_000, 'Số tiền tạm ứng quá lớn'),
    notes: z.string().trim().max(300).optional()
  })
]);

export const cancelInvoiceSchema = z.object({
  reason: z
    .string({ error: 'Vui lòng nhập lý do' })
    .trim()
    .min(5, 'Lý do tối thiểu 5 ký tự')
    .max(500),
  approvedBy: z
    .string({ error: 'Vui lòng nhập người duyệt' })
    .trim()
    .min(2, 'Vui lòng nhập người duyệt')
    .max(120),
  /** Bắt buộc khi hoàn phí hóa đơn đã thu */
  refundMethod: z.enum(['COUNTER_CASH', 'QR_TRANSFER', 'CARD']).optional()
});

export type SearchPatientsQuery = z.infer<typeof searchPatientsQuerySchema>;
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;
export type CreateCounterInvoiceInput = z.infer<typeof createCounterInvoiceSchema>;
export type CancelInvoiceInput = z.infer<typeof cancelInvoiceSchema>;

// ---------------------------------------------------------------------------
// DTO
// ---------------------------------------------------------------------------

export interface CashierPatientDto {
  id: string;
  patientCode: string;
  fullName: string;
  phone: string | null;
  dateOfBirth: string | null;
  insuranceNumber: string | null;
  bhytValid: boolean;
  bhytCoverageRate: number;
  bhytMessage: string | null;
  activeStay: { id: string; stayCode: string; departmentName: string } | null;
  unpaidInvoiceCount: number;
}

export interface CashierServiceDto {
  id: string;
  code: string;
  name: string;
  category: string;
  departmentName: string | null;
  unitPrice: number;
  bhytCovered: boolean;
  bhytPrice: number | null;
}

// ---------------------------------------------------------------------------
// Tra cứu
// ---------------------------------------------------------------------------

export async function searchPatients(query: SearchPatientsQuery): Promise<CashierPatientDto[]> {
  const q = query.search.trim();
  const patients = await prisma.patient.findMany({
    where: {
      OR: [
        { patientCode: { contains: q, mode: 'insensitive' } },
        { nationalId: { contains: q } },
        { insuranceNumber: { contains: q, mode: 'insensitive' } },
        { user: { fullName: { contains: q, mode: 'insensitive' } } },
        { user: { phone: { contains: q } } }
      ]
    },
    take: 15,
    orderBy: { createdAt: 'desc' },
    include: {
      user: { select: { fullName: true, phone: true } },
      inpatientStays: {
        where: { status: 'ACTIVE' },
        take: 1,
        select: { id: true, stayCode: true, departmentId: true }
      },
      _count: { select: { invoices: { where: { status: { in: ['UNPAID', 'PENDING_VERIFICATION'] } } } } }
    }
  });

  const deptIds = [...new Set(patients.flatMap((p) => p.inpatientStays.map((s) => s.departmentId)))];
  const depts = deptIds.length
    ? await prisma.department.findMany({ where: { id: { in: deptIds } }, select: { id: true, name: true } })
    : [];
  const deptName = new Map(depts.map((d) => [d.id, d.name]));

  return patients.map((p) => {
    const card = p.insuranceNumber
      ? verifyBhytCard(p.insuranceNumber, { validFrom: p.insuranceValidFrom, validTo: p.insuranceValidTo })
      : null;
    const stay = p.inpatientStays[0];
    return {
      id: p.id,
      patientCode: p.patientCode,
      fullName: p.user.fullName,
      phone: p.user.phone,
      dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().slice(0, 10) : null,
      insuranceNumber: p.insuranceNumber,
      bhytValid: card?.valid ?? false,
      bhytCoverageRate: card?.valid ? card.coverageRate : 0,
      bhytMessage: card?.message ?? null,
      activeStay: stay
        ? { id: stay.id, stayCode: stay.stayCode, departmentName: deptName.get(stay.departmentId) ?? '' }
        : null,
      unpaidInvoiceCount: p._count.invoices
    };
  });
}

export async function listCounterServices(query: ListServicesQuery): Promise<CashierServiceDto[]> {
  const q = query.search?.trim();
  const services = await prisma.service.findMany({
    where: {
      isActive: true,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } }
            ]
          }
        : {})
    },
    include: { department: { select: { name: true } } },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
    take: 50
  });
  return services.map((s) => ({
    id: s.id,
    code: s.code,
    name: s.name,
    category: s.category,
    departmentName: s.department?.name ?? null,
    unitPrice: s.unitPrice,
    bhytCovered: s.bhytCovered,
    bhytPrice: s.bhytPrice
  }));
}

// ---------------------------------------------------------------------------
// Lập phiếu thu tại quầy
// ---------------------------------------------------------------------------

export async function createCounterInvoice(
  actorUserId: string,
  input: CreateCounterInvoiceInput
): Promise<InvoiceDto> {
  const invoiceId = await prisma.$transaction(async (tx) => {
    const patient = await tx.patient.findUnique({
      where: { id: input.patientId },
      select: {
        id: true,
        userId: true,
        insuranceNumber: true,
        insuranceValidFrom: true,
        insuranceValidTo: true
      }
    });
    if (!patient) throw notFound('Không tìm thấy người bệnh');

    let created: { id: string; invoiceCode: string; totalAmount: number };

    if (input.kind === 'DEPOSIT') {
      const stay = await tx.inpatientStay.findFirst({
        where: { patientId: patient.id, status: 'ACTIVE' },
        select: { id: true, stayCode: true, patientId: true }
      });
      if (!stay) {
        throw conflict(
          'Người bệnh chưa có đợt điều trị nội trú đang mở. Tạm ứng được lập khi điều dưỡng xếp giường nhập viện.',
          undefined,
          'NO_ACTIVE_STAY'
        );
      }
      const inv = await createDepositInvoiceInTx(
        tx,
        stay,
        input.amount,
        input.notes || `Tạm ứng tại quầy • ${stay.stayCode}`
      );
      await tx.invoice.update({
        where: { id: inv.id },
        data: { createdByUserId: actorUserId, notes: input.notes ?? null }
      });
      created = inv;
    } else {
      const ids = [...new Set(input.items.map((i) => i.serviceId))];
      const services = await tx.service.findMany({
        where: { id: { in: ids }, isActive: true },
        select: { id: true, name: true, unitPrice: true, bhytCovered: true, bhytPrice: true }
      });
      const byId = new Map(services.map((s) => [s.id, s]));
      const missing = ids.filter((id) => !byId.has(id));
      if (missing.length > 0) {
        throw badRequest('Có dịch vụ không tồn tại hoặc đã ngừng áp dụng', { missing });
      }
      const rawItems: InvoiceItemJson[] = input.items.map((i) =>
        buildServiceItem(byId.get(i.serviceId)!, i.quantity)
      );

      let rate = 0;
      if (input.applyBhyt && patient.insuranceNumber) {
        const card = verifyBhytCard(patient.insuranceNumber, {
          validFrom: patient.insuranceValidFrom,
          validTo: patient.insuranceValidTo
        });
        rate = card.valid ? card.coverageRate : 0;
      }
      const totals = buildInvoiceTotalsWithBhyt(rawItems, rate);
      const fullyCovered = totals.totalAmount === 0;

      created = await tx.invoice.create({
        data: {
          invoiceCode: generateHospitalCode('DV'),
          patientId: patient.id,
          invoiceType: 'SERVICE_FEE',
          items: totals.items as unknown as Prisma.InputJsonValue,
          subtotal: totals.subtotal,
          insuranceDiscount: totals.insuranceDiscount,
          totalAmount: totals.totalAmount,
          status: fullyCovered ? 'PAID' : 'UNPAID',
          paidAt: fullyCovered ? new Date() : null,
          notes: input.notes ?? null,
          createdByUserId: actorUserId
        },
        select: { id: true, invoiceCode: true, totalAmount: true }
      });
    }

    await tx.notification.create({
      data: {
        userId: patient.userId,
        type: 'PAYMENT',
        title: `Phiếu thu mới • ${created.invoiceCode}`,
        message: `Quầy thu ngân đã lập phiếu ${
          input.kind === 'DEPOSIT' ? 'tạm ứng nội trú' : 'dịch vụ'
        } ${created.totalAmount.toLocaleString('vi-VN')}đ.`,
        payload: { invoiceId: created.id, invoiceCode: created.invoiceCode, amount: created.totalAmount }
      }
    });
    await tx.auditLog.create({
      data: {
        actorUserId,
        action: 'CREATE_COUNTER_INVOICE',
        entityType: 'Invoice',
        entityId: created.id,
        metadata: { kind: input.kind, invoiceCode: created.invoiceCode, amount: created.totalAmount }
      }
    });
    return created.id;
  });

  const inv = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: INVOICE_DETAIL_INCLUDE
  });
  return mapInvoiceToDto(inv);
}

// ---------------------------------------------------------------------------
// Hủy / hoàn phí
// ---------------------------------------------------------------------------

/**
 * - Hóa đơn chưa thu (UNPAID, PENDING_VERIFICATION): chuyển CANCELLED, giao dịch đang chờ → REJECTED.
 * - Hóa đơn đã thu (PAID): hoàn toàn bộ số đã thu theo hình thức thu ngân chọn, rồi chuyển CANCELLED.
 * Không áp dụng cho hóa đơn quyết toán ra viện (điều chỉnh qua bệnh án), thuốc đã phát,
 * chỉ định CLS đã có kết quả, và tạm ứng của đợt nội trú đã kết thúc (đã cấn trừ khi quyết toán).
 * Chỉ định CLS có hóa đơn bị hủy sẽ không được thực hiện nữa (xem getClsBillingMap).
 */
export async function cancelInvoice(
  actorUserId: string,
  invoiceId: string,
  input: CancelInvoiceInput
): Promise<InvoiceDto> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM hoa_don WHERE id = ${invoiceId} FOR UPDATE`;
    const inv = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        patient: { select: { userId: true } },
        prescription: { select: { id: true, status: true } },
        inpatientStay: { select: { id: true, status: true } },
        payments: { select: { id: true, status: true } }
      }
    });
    if (!inv) throw notFound('Không tìm thấy hóa đơn');
    if (inv.status === 'CANCELLED') throw conflict('Hóa đơn đã được hủy trước đó');
    if (inv.invoiceType === 'INPATIENT_SETTLEMENT') {
      throw conflict(
        'Không hủy được hóa đơn quyết toán ra viện. Cần điều chỉnh chi phí trong bệnh án rồi quyết toán lại.',
        undefined,
        'SETTLEMENT_LOCKED'
      );
    }

    const isRefund = inv.status === 'PAID';
    if (isRefund) {
      if (!input.refundMethod) throw badRequest('Vui lòng chọn hình thức hoàn tiền');
      if (inv.prescription?.status === 'DISPENSED') {
        throw conflict('Thuốc đã được phát cho người bệnh, không hoàn phí được', undefined, 'ALREADY_DISPENSED');
      }
      if (inv.invoiceType === 'INPATIENT_DEPOSIT' && inv.inpatientStay && inv.inpatientStay.status !== 'ACTIVE') {
        throw conflict(
          'Đợt nội trú đã kết thúc, tạm ứng đã được cấn trừ khi quyết toán. Phần dư được hoàn ở màn hình Nội trú.',
          undefined,
          'DEPOSIT_SETTLED'
        );
      }
      if (inv.invoiceType === 'CLS_SERVICE' && inv.appointmentId) {
        const labOrderIds = new Set(
          (Array.isArray(inv.items) ? (inv.items as unknown as InvoiceItemJson[]) : [])
            .map((i) => i.labOrderId)
            .filter((id): id is string => Boolean(id))
        );
        const record = await tx.medicalRecord.findUnique({
          where: { appointmentId: inv.appointmentId },
          select: { specialtyResults: true }
        });
        const orders = parseSpecialtyResults(record?.specialtyResults).labOrders ?? [];
        const done = orders.filter((o) => o.id && labOrderIds.has(o.id) && o.status !== 'ORDERED');
        if (done.length > 0) {
          throw conflict(
            `Chỉ định đã được thực hiện (${done.map((o) => o.testName).join(', ')}), không hoàn phí được`,
            undefined,
            'CLS_PERFORMED'
          );
        }
      }
    }

    const now = new Date();
    await tx.invoice.update({
      where: { id: inv.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: now,
        cancelledByUserId: actorUserId,
        cancelReason: input.reason,
        approvedBy: input.approvedBy,
        ...(isRefund
          ? { refundAmount: inv.totalAmount, refundMethod: input.refundMethod, refundedAt: now }
          : {})
      }
    });
    if (!isRefund) {
      await tx.payment.updateMany({
        where: { invoiceId: inv.id, status: 'PENDING' },
        data: { status: 'REJECTED', notes: `Hủy hóa đơn: ${input.reason}` }
      });
    }
    if (inv.prescription && inv.prescription.status !== 'DISPENSED') {
      await tx.prescription.update({ where: { id: inv.prescription.id }, data: { status: 'CANCELLED' } });
    }

    const label = INVOICE_TYPE_LABELS[inv.invoiceType];
    await tx.notification.create({
      data: {
        userId: inv.patient.userId,
        type: 'PAYMENT',
        title: isRefund ? `Đã hoàn phí • ${inv.invoiceCode}` : `Hóa đơn đã hủy • ${inv.invoiceCode}`,
        message: isRefund
          ? `Bệnh viện đã hoàn ${inv.totalAmount.toLocaleString('vi-VN')}đ của hóa đơn ${label}. Lý do: ${input.reason}.`
          : `Hóa đơn ${label} ${inv.invoiceCode} đã được hủy. Lý do: ${input.reason}.`,
        payload: { invoiceId: inv.id, invoiceCode: inv.invoiceCode, refundAmount: isRefund ? inv.totalAmount : 0 }
      }
    });
    await tx.auditLog.create({
      data: {
        actorUserId,
        action: isRefund ? 'REFUND_INVOICE' : 'CANCEL_INVOICE',
        entityType: 'Invoice',
        entityId: inv.id,
        metadata: {
          invoiceCode: inv.invoiceCode,
          previousStatus: inv.status,
          amount: inv.totalAmount,
          refundMethod: input.refundMethod ?? null,
          reason: input.reason,
          approvedBy: input.approvedBy
        }
      }
    });
  });

  const refreshed = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: INVOICE_DETAIL_INCLUDE
  });
  return mapInvoiceToDto(refreshed);
}
