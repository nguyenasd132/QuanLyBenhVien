/**
 * TV3 — Chuẩn hóa dữ liệu hóa đơn trả về cho Front-end (InvoiceDto / PaymentDto)
 * và các hàm dựng dòng hóa đơn cho 2 loại hóa đơn tách biệt:
 *   - HOSPITAL_FEE : phí khám (+ dịch vụ CLS chưa thu trước)
 *   - PRESCRIPTION : tiền thuốc theo đơn
 *   - CLS_SERVICE  : dịch vụ CLS thu trước khi thực hiện
 *   - INPATIENT_DEPOSIT / INPATIENT_SETTLEMENT : tạm ứng & quyết toán nội trú
 * Đối chiếu: backend/API_CONTRACT.md (InvoiceDto, InvoiceItemDto, PaymentDto).
 */
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { InvoiceItemJson, PrescriptionItemJson } from '../types';

/** Include chuẩn khi truy vấn hóa đơn để format đầy đủ. */
export const INVOICE_INCLUDE = {
  patient: { include: { user: { select: { fullName: true } } } },
  appointment: { select: { appointmentCode: true } },
  prescription: { select: { prescriptionCode: true } },
  payments: {
    orderBy: { createdAt: 'desc' },
    include: {
      confirmedByNurse: { include: { user: { select: { fullName: true } } } },
      confirmedByUser: { select: { fullName: true } }
    }
  }
} satisfies Prisma.InvoiceInclude;

export type InvoiceWithRelations = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;
type PaymentWithNurse = InvoiceWithRelations['payments'][number];

export interface InvoiceItemDto extends InvoiceItemJson {}

export interface PaymentDto {
  id: string;
  paymentCode: string;
  invoiceId: string;
  invoiceCode?: string;
  patientId: string;
  patientCode?: string;
  patientName?: string;
  amount: number;
  method: PaymentWithNurse['method'];
  status: PaymentWithNurse['status'];
  qrReference: string | null;
  confirmedByNurseName: string | null;
  confirmedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface InvoiceDto {
  id: string;
  invoiceCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  appointmentId: string | null;
  appointmentCode: string | null;
  prescriptionId: string | null;
  prescriptionCode: string | null;
  invoiceType: InvoiceWithRelations['invoiceType'];
  subtotal: number;
  insuranceDiscount: number;
  depositApplied: number;
  inpatientStayId: string | null;
  totalAmount: number;
  status: InvoiceWithRelations['status'];
  paidAt: string | null;
  createdAt: string;
  items: InvoiceItemDto[];
  payments: PaymentDto[];
}

const toIso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Đọc an toàn cột JSONB `invoices.items`. */
export function parseInvoiceItems(value: unknown): InvoiceItemDto[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
    .map((x) => {
      const quantity = Number(x.quantity) || 0;
      const unitPrice = Number(x.unitPrice) || 0;
      return {
        id: typeof x.id === 'string' ? x.id : crypto.randomUUID(),
        serviceId: typeof x.serviceId === 'string' ? x.serviceId : null,
        medicineId: typeof x.medicineId === 'string' ? x.medicineId : null,
        description: typeof x.description === 'string' ? x.description : '',
        quantity,
        unitPrice,
        lineTotal: typeof x.lineTotal === 'number' ? x.lineTotal : quantity * unitPrice,
        bhytCovered: x.bhytCovered === true,
        bhytUnitPrice: typeof x.bhytUnitPrice === 'number' ? x.bhytUnitPrice : null,
        bhytPayAmount: typeof x.bhytPayAmount === 'number' ? x.bhytPayAmount : 0,
        labOrderId: typeof x.labOrderId === 'string' ? x.labOrderId : null
      };
    });
}

export function formatPayment(
  payment: PaymentWithNurse,
  extra?: { invoiceCode?: string; patientCode?: string; patientName?: string }
): PaymentDto {
  return {
    id: payment.id,
    paymentCode: payment.paymentCode,
    invoiceId: payment.invoiceId,
    invoiceCode: extra?.invoiceCode,
    patientId: payment.patientId,
    patientCode: extra?.patientCode,
    patientName: extra?.patientName,
    amount: payment.amount,
    method: payment.method,
    status: payment.status,
    qrReference: payment.qrReference,
    confirmedByNurseName:
      payment.confirmedByNurse?.user.fullName ?? payment.confirmedByUser?.fullName ?? null,
    confirmedAt: toIso(payment.confirmedAt),
    notes: payment.notes,
    createdAt: payment.createdAt.toISOString()
  };
}

export function formatInvoice(invoice: InvoiceWithRelations): InvoiceDto {
  const patientCode = invoice.patient.patientCode;
  const patientName = invoice.patient.user.fullName;
  return {
    id: invoice.id,
    invoiceCode: invoice.invoiceCode,
    patientId: invoice.patientId,
    patientCode,
    patientName,
    appointmentId: invoice.appointmentId,
    appointmentCode: invoice.appointment?.appointmentCode ?? null,
    prescriptionId: invoice.prescriptionId,
    prescriptionCode: invoice.prescription?.prescriptionCode ?? null,
    invoiceType: invoice.invoiceType,
    subtotal: invoice.subtotal,
    insuranceDiscount: invoice.insuranceDiscount,
    depositApplied: invoice.depositApplied,
    inpatientStayId: invoice.inpatientStayId,
    totalAmount: invoice.totalAmount,
    status: invoice.status,
    paidAt: toIso(invoice.paidAt),
    createdAt: invoice.createdAt.toISOString(),
    items: parseInvoiceItems(invoice.items),
    payments: invoice.payments.map((p) =>
      formatPayment(p, { invoiceCode: invoice.invoiceCode, patientCode, patientName })
    )
  };
}

// ---------------------------------------------------------------------------
// Dựng dòng hóa đơn
// ---------------------------------------------------------------------------

export interface BillableService {
  id: string;
  name: string;
  unitPrice: number;
  bhytCovered?: boolean;
  bhytPrice?: number | null;
  /** labOrders[].id mà dòng thu tiền (hóa đơn CLS) */
  labOrderId?: string | null;
}

/**
 * Giá khám bệnh BHYT thanh toán — bệnh viện hạng I (Phụ lục I, Thông tư 22/2023/TT-BYT: 42.100đ).
 * Phần phí khám vượt giá này bệnh nhân tự trả.
 */
export const BHYT_CONSULTATION_PRICE = 42_100;

function bhytUnit(unitPrice: number, covered: boolean | undefined, bhytPrice?: number | null) {
  if (!covered) return { bhytCovered: false, bhytUnitPrice: null };
  const cap = bhytPrice != null && bhytPrice > 0 ? bhytPrice : unitPrice;
  return { bhytCovered: true, bhytUnitPrice: Math.min(unitPrice, cap) };
}

/** Một dòng dịch vụ (CLS, thủ thuật…) có thông tin danh mục BHYT. */
export function buildServiceItem(s: BillableService, quantity = 1): InvoiceItemJson {
  return {
    id: crypto.randomUUID(),
    serviceId: s.id,
    medicineId: null,
    description: s.name,
    quantity,
    unitPrice: s.unitPrice,
    lineTotal: s.unitPrice * quantity,
    ...bhytUnit(s.unitPrice, s.bhytCovered, s.bhytPrice),
    ...(s.labOrderId ? { labOrderId: s.labOrderId } : {})
  };
}

/** Hóa đơn viện phí: 1 dòng phí khám (BHYT trả theo giá khám BHYT) + các dịch vụ CLS chưa thu trước. */
export function buildHospitalFeeItems(
  consultation: { description: string; fee: number },
  services: BillableService[]
): InvoiceItemJson[] {
  const items: InvoiceItemJson[] = [
    {
      id: crypto.randomUUID(),
      serviceId: null,
      medicineId: null,
      description: consultation.description,
      quantity: 1,
      unitPrice: consultation.fee,
      lineTotal: consultation.fee,
      ...bhytUnit(consultation.fee, true, BHYT_CONSULTATION_PRICE)
    }
  ];
  for (const s of services) items.push(buildServiceItem(s));
  return items;
}

export interface MedicineBhytInfo {
  bhytCovered: boolean;
  bhytPrice: number | null;
}

/** Hóa đơn tiền thuốc: mỗi dòng thuốc trong đơn thành 1 dòng hóa đơn (kèm cờ danh mục BHYT của thuốc). */
export function buildPrescriptionInvoiceItems(
  items: PrescriptionItemJson[],
  medicineBhyt: Map<string, MedicineBhytInfo> = new Map()
): InvoiceItemJson[] {
  return items.map((it) => {
    const info = medicineBhyt.get(it.medicineId);
    return {
      id: crypto.randomUUID(),
      serviceId: null,
      medicineId: it.medicineId,
      description: `${it.medicineName} (${it.unit})`,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      lineTotal: it.lineTotal,
      ...bhytUnit(it.unitPrice, info?.bhytCovered, info?.bhytPrice)
    };
  });
}

/**
 * BHYT theo từng dòng: chỉ dòng thuộc danh mục mới được quỹ chi trả,
 * tính trên min(đơn giá, giá BHYT) × số lượng × mức hưởng. Dòng ngoài danh mục bệnh nhân trả đủ.
 * Trả về các dòng đã gắn `bhytPayAmount` và tổng giảm trừ.
 */
export function applyBhytCoverage(
  items: InvoiceItemJson[],
  coverageRate: number
): { items: InvoiceItemJson[]; insuranceDiscount: number } {
  const rate = Math.min(100, Math.max(0, coverageRate || 0));
  let insuranceDiscount = 0;
  const out = items.map((it) => {
    if (!it.bhytCovered || rate === 0) return { ...it, bhytPayAmount: 0 };
    const base = Math.min(it.unitPrice, it.bhytUnitPrice ?? it.unitPrice) * it.quantity;
    const pay = Math.min(it.lineTotal, Math.round((base * rate) / 100));
    insuranceDiscount += pay;
    return { ...it, bhytPayAmount: pay };
  });
  return { items: out, insuranceDiscount };
}

/** Dựng dòng + tổng hóa đơn có BHYT từng dòng (dùng cho mọi loại hóa đơn). */
export function buildInvoiceTotalsWithBhyt(items: InvoiceItemJson[], coverageRate: number) {
  const applied = applyBhytCoverage(items, coverageRate);
  return { items: applied.items, ...computeInvoiceTotals(applied.items, applied.insuranceDiscount) };
}

/** Tính tổng hóa đơn; giảm trừ BHYT không vượt quá tạm tính. */
export function computeInvoiceTotals(items: InvoiceItemJson[], insuranceDiscount = 0) {
  const subtotal = items.reduce((sum, it) => sum + it.lineTotal, 0);
  const discount = Math.min(Math.max(0, Math.round(insuranceDiscount)), subtotal);
  return { subtotal, insuranceDiscount: discount, totalAmount: subtotal - discount };
}
