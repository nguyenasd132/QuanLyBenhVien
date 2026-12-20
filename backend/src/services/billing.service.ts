/**
 * Nghiệp vụ tính tiền dùng chung cho Thu ngân:
 *  1. Thu tiền cận lâm sàng (CLS) TRƯỚC khi thực hiện: hóa đơn CLS_SERVICE tạo lúc bác sĩ gửi phiếu,
 *     khoa CLS chỉ nhập được kết quả khi hóa đơn đã thanh toán (người bệnh nội trú được ghi nợ vào đợt điều trị).
 *  2. Đợt điều trị nội trú: mở khi xếp giường, tạm ứng, tiền giường theo ngày, quyết toán khi ra viện, hoàn ứng.
 *
 * Quy tắc tính ngày giường (Thông tư 39/2018/TT-BYT, hướng dẫn tại Công văn 3385/BYT-KH-TC):
 *   số ngày = ngày ra viện − ngày vào viện; vào và ra trong cùng một ngày mà điều trị trên 4 giờ thì tính 1 ngày.
 *   Chuyển giường trong ngày: ngày đó tính theo giường nằm cuối ngày (đơn giản hóa quy tắc ½ ngày mỗi khoa).
 */
import crypto from 'crypto';
import { InvoiceStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { BedSegmentJson, InvoiceItemJson, LabOrderItem } from '../types';
import { verifyBhytCard } from '../utils/bhyt';
import { BhytRoutingCode, computeBhytBenefit, defaultRouting } from '../utils/bhyt-routing';
import { generateHospitalCode } from '../utils/codes';
import { badRequest, conflict, notFound } from '../utils/errors';
import {
  buildInvoiceTotalsWithBhyt,
  buildServiceItem,
  parseInvoiceItems
} from './invoice.formatter';
import { scheduleSimulatedClsCompletion } from './pacs-storage.service';

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

// ---------------------------------------------------------------------------
// 1. CLS thu tiền trước
// ---------------------------------------------------------------------------

export type ClsPaymentState = 'PAID' | 'UNPAID' | 'INPATIENT_ACCOUNT' | 'NOT_BILLED' | 'CANCELLED';

export interface ClsBillingEntry {
  invoiceId: string;
  invoiceCode: string;
  status: InvoiceStatus;
  inpatientStayId: string | null;
}

const billingKey = (appointmentId: string, labOrderId: string) => `${appointmentId}:${labOrderId}`;

/**
 * Bản đồ `appointmentId:labOrderId` → hóa đơn CLS của chỉ định.
 * Hóa đơn còn hiệu lực được ưu tiên; nếu chỉ còn hóa đơn đã hủy (thu ngân hủy / hoàn phí) thì chỉ định
 * được coi là đã hủy: không thực hiện, không tính lại vào viện phí, không lập lại hóa đơn.
 */
export async function getClsBillingMap(
  db: Db,
  appointmentIds: string[]
): Promise<Map<string, ClsBillingEntry>> {
  const map = new Map<string, ClsBillingEntry>();
  if (appointmentIds.length === 0) return map;
  const invoices = await db.invoice.findMany({
    where: {
      appointmentId: { in: [...new Set(appointmentIds)] },
      invoiceType: 'CLS_SERVICE'
    },
    select: {
      id: true,
      invoiceCode: true,
      status: true,
      inpatientStayId: true,
      appointmentId: true,
      items: true
    }
  });
  for (const inv of invoices) {
    for (const item of parseInvoiceItems(inv.items)) {
      if (!item.labOrderId || !inv.appointmentId) continue;
      const key = billingKey(inv.appointmentId, item.labOrderId);
      const existing = map.get(key);
      if (existing && existing.status !== 'CANCELLED') continue;
      map.set(key, {
        invoiceId: inv.id,
        invoiceCode: inv.invoiceCode,
        status: inv.status,
        inpatientStayId: inv.inpatientStayId
      });
    }
  }
  return map;
}

export function lookupClsBilling(
  map: Map<string, ClsBillingEntry>,
  appointmentId: string,
  labOrderId: string | undefined
): ClsBillingEntry | undefined {
  return labOrderId ? map.get(billingKey(appointmentId, labOrderId)) : undefined;
}

export function clsPaymentState(entry: ClsBillingEntry | undefined): ClsPaymentState {
  if (!entry) return 'NOT_BILLED';
  if (entry.status === 'CANCELLED') return 'CANCELLED';
  if (entry.status === 'PAID') return 'PAID';
  if (entry.inpatientStayId) return 'INPATIENT_ACCOUNT';
  return 'UNPAID';
}

/** Chỉ định được phép thực hiện khi đã thu tiền, ghi nợ nội trú, hoặc chưa lập hóa đơn trước (luồng cũ). */
export function isClsPayable(entry: ClsBillingEntry | undefined): boolean {
  const state = clsPaymentState(entry);
  return state !== 'UNPAID' && state !== 'CANCELLED';
}

/**
 * Lập hóa đơn CLS cho các chỉ định chưa thực hiện và chưa có hóa đơn.
 * - Người bệnh đang nằm viện: gắn vào đợt điều trị, không chặn thực hiện, quyết toán khi ra viện.
 * - BHYT trả 100% các dòng (tổng = 0đ): hóa đơn được ghi nhận đã thanh toán ngay.
 */
export async function billPendingClsOrders(
  tx: Tx,
  params: {
    appointmentId: string;
    patientId: string;
    labOrders: LabOrderItem[];
    bhytCoverageRate: number;
  }
) {
  const billed = await getClsBillingMap(tx, [params.appointmentId]);
  const pending = params.labOrders.filter(
    (o) =>
      o.status !== 'COMPLETED' &&
      o.id &&
      o.serviceId &&
      !billed.has(billingKey(params.appointmentId, o.id))
  );
  if (pending.length === 0) return null;

  const services = await tx.service.findMany({
    where: { id: { in: pending.map((o) => o.serviceId!) } },
    select: { id: true, name: true, unitPrice: true, bhytCovered: true, bhytPrice: true }
  });
  const byId = new Map(services.map((s) => [s.id, s]));
  const rawItems: InvoiceItemJson[] = pending
    .filter((o) => byId.has(o.serviceId!))
    .map((o) => buildServiceItem({ ...byId.get(o.serviceId!)!, labOrderId: o.id }));
  if (rawItems.length === 0) return null;

  const activeStay = await tx.inpatientStay.findFirst({
    where: { patientId: params.patientId, status: 'ACTIVE' },
    select: { id: true, bhytCoverageRate: true }
  });
  const rate = activeStay ? activeStay.bhytCoverageRate : params.bhytCoverageRate;
  const totals = buildInvoiceTotalsWithBhyt(rawItems, rate);
  const fullyCovered = totals.totalAmount === 0;

  return tx.invoice.create({
    data: {
      invoiceCode: generateHospitalCode('HD'),
      patientId: params.patientId,
      appointmentId: params.appointmentId,
      invoiceType: 'CLS_SERVICE',
      inpatientStayId: activeStay?.id ?? null,
      items: totals.items as unknown as Prisma.InputJsonValue,
      subtotal: totals.subtotal,
      insuranceDiscount: totals.insuranceDiscount,
      totalAmount: totals.totalAmount,
      status: fullyCovered ? 'PAID' : 'UNPAID',
      paidAt: fullyCovered ? new Date() : null
    }
  });
}

/** Chặn nhập kết quả CLS khi hóa đơn của chỉ định chưa được thanh toán. */
export async function assertClsOrdersPaid(
  db: Db,
  appointmentId: string,
  orders: LabOrderItem[]
): Promise<void> {
  const map = await getClsBillingMap(db, [appointmentId]);
  const unpaid = orders
    .map((o) => ({ order: o, entry: lookupClsBilling(map, appointmentId, o.id) }))
    .filter(({ entry }) => !isClsPayable(entry));
  if (unpaid.length === 0) return;
  const cancelled = unpaid.filter((u) => u.entry?.status === 'CANCELLED');
  if (cancelled.length > 0) {
    throw conflict(
      `Chỉ định cận lâm sàng đã bị hủy tại quầy thu ngân (${cancelled
        .map((u) => u.order.testName)
        .join(', ')}). Bác sĩ cần chỉ định lại nếu vẫn cần thực hiện.`,
      {
        cancelledOrders: cancelled.map((u) => ({
          orderId: u.order.id,
          testName: u.order.testName,
          invoiceId: u.entry!.invoiceId,
          invoiceCode: u.entry!.invoiceCode
        }))
      },
      'CLS_CANCELLED'
    );
  }
  const codes = [...new Set(unpaid.map((u) => u.entry!.invoiceCode))];
  throw conflict(
    `Chưa thu tiền chỉ định cận lâm sàng (${unpaid
      .map((u) => u.order.testName)
      .join(', ')}). Người bệnh cần thanh toán hóa đơn ${codes.join(', ')} tại quầy thu ngân trước khi thực hiện.`,
    {
      unpaidOrders: unpaid.map((u) => ({
        orderId: u.order.id,
        testName: u.order.testName,
        invoiceId: u.entry!.invoiceId,
        invoiceCode: u.entry!.invoiceCode
      }))
    },
    'CLS_UNPAID'
  );
}

// ---------------------------------------------------------------------------
// 2. Sau khi một hóa đơn được thanh toán
// ---------------------------------------------------------------------------

export interface PaidFollowUp {
  /** Bệnh án có chỉ định CLS vừa được thu tiền → mô phỏng khoa CLS trả kết quả */
  clsRecordId?: string;
}

export async function onInvoicePaid(tx: Tx, invoiceId: string): Promise<PaidFollowUp> {
  const inv = await tx.invoice.findUnique({
    where: { id: invoiceId },
    select: { invoiceType: true, appointmentId: true, inpatientStayId: true }
  });
  if (!inv) return {};

  if (inv.invoiceType === 'CLS_SERVICE' && inv.appointmentId) {
    const rec = await tx.medicalRecord.findUnique({
      where: { appointmentId: inv.appointmentId },
      select: { id: true }
    });
    return rec ? { clsRecordId: rec.id } : {};
  }

  if (inv.invoiceType === 'INPATIENT_SETTLEMENT' && inv.inpatientStayId) {
    await tx.inpatientStay.updateMany({
      where: { id: inv.inpatientStayId, status: 'DISCHARGED', refundStatus: { not: 'PENDING' } },
      data: { status: 'SETTLED' }
    });
  }
  return {};
}

export function runPaidFollowUp(followUp: PaidFollowUp | undefined): void {
  if (followUp?.clsRecordId && process.env.NODE_ENV !== 'test') {
    scheduleSimulatedClsCompletion(followUp.clsRecordId, 5000);
  }
}

// ---------------------------------------------------------------------------
// 3. Đợt điều trị nội trú: tạm ứng, tiền giường, quyết toán
// ---------------------------------------------------------------------------

/** Tạm ứng tối thiểu khi nhập viện và số ngày giường dùng để ước tính tạm ứng. */
export const MIN_INPATIENT_DEPOSIT = 1_000_000;
export const DEPOSIT_ESTIMATE_DAYS = 3;
const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

function vnDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

function dateDiffDays(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
  );
}

export function parseBedSegments(value: unknown): BedSegmentJson[] {
  return Array.isArray(value) ? (value as BedSegmentJson[]) : [];
}

/**
 * Số ngày giường của từng đoạn nằm giường. Tổng = ngày ra − ngày vào;
 * vào/ra cùng ngày và nằm trên 4 giờ thì tính 1 ngày cho giường cuối.
 */
export function computeBedDays(
  segments: BedSegmentJson[],
  endAt: Date
): Array<BedSegmentJson & { days: number }> {
  const result = segments.map((seg) => {
    const from = vnDate(new Date(seg.from));
    const to = vnDate(seg.to ? new Date(seg.to) : endAt);
    return { ...seg, days: Math.max(0, dateDiffDays(from, to)) };
  });
  const total = result.reduce((s, r) => s + r.days, 0);
  if (total === 0 && result.length > 0) {
    const start = new Date(result[0].from).getTime();
    if (endAt.getTime() - start > FOUR_HOURS_MS) result[result.length - 1].days = 1;
  }
  return result;
}

export function estimateDeposit(dailyRate: number, coverageRate: number, bhytDailyRate: number | null) {
  const bhytPerDay =
    bhytDailyRate != null ? Math.round((Math.min(dailyRate, bhytDailyRate) * coverageRate) / 100) : 0;
  const patientPerDay = Math.max(0, dailyRate - bhytPerDay);
  const raw = patientPerDay * DEPOSIT_ESTIMATE_DAYS;
  return Math.max(MIN_INPATIENT_DEPOSIT, Math.ceil(raw / 100_000) * 100_000);
}

/**
 * Mức hưởng BHYT cho đợt nội trú = mức theo thẻ × tỷ lệ tuyến (nội trú).
 * Lấy tuyến từ lượt khám nhập viện (nếu có); không có thì theo nơi đăng ký KCB ban đầu.
 */
async function resolveStayCoverageRate(
  tx: Tx,
  patientId: string,
  admissionRecordId?: string | null
): Promise<{ rate: number; routing: BhytRoutingCode | null }> {
  if (admissionRecordId) {
    const rec = await tx.medicalRecord.findUnique({
      where: { id: admissionRecordId },
      select: {
        appointment: {
          select: { bhytApplied: true, bhytCoverageRate: true, bhytCardRate: true, bhytRouting: true }
        }
      }
    });
    const apt = rec?.appointment;
    if (apt?.bhytApplied) {
      const routing = (apt.bhytRouting ?? 'DANG_KY_BAN_DAU') as BhytRoutingCode;
      const cardRate = apt.bhytCardRate || apt.bhytCoverageRate;
      return { rate: computeBhytBenefit({ cardRate, routing, inpatient: true }).effectiveRate, routing };
    }
  }
  const patient = await tx.patient.findUnique({
    where: { id: patientId },
    select: { insuranceNumber: true, insuranceValidFrom: true, insuranceValidTo: true, registeredFacilityCode: true }
  });
  if (!patient?.insuranceNumber) return { rate: 0, routing: null };
  const check = verifyBhytCard(patient.insuranceNumber, {
    validFrom: patient.insuranceValidFrom,
    validTo: patient.insuranceValidTo
  });
  if (!check.valid) return { rate: 0, routing: null };
  const routing = defaultRouting(patient.registeredFacilityCode);
  return {
    rate: computeBhytBenefit({ cardRate: check.coverageRate, routing, inpatient: true }).effectiveRate,
    routing
  };
}

async function loadBedForSegment(tx: Tx, bedId: string, at: Date): Promise<BedSegmentJson> {
  const bed = await tx.bed.findUniqueOrThrow({
    where: { id: bedId },
    include: { room: { select: { name: true, bedDailyRate: true, bhytBedDailyRate: true } } }
  });
  return {
    bedId: bed.id,
    bedNumber: bed.bedNumber,
    roomName: bed.room.name,
    dailyRate: bed.room.bedDailyRate,
    bhytDailyRate: bed.room.bhytBedDailyRate,
    from: at.toISOString(),
    to: null
  };
}

/** Lập hóa đơn tạm ứng (chưa thanh toán) cho đợt nội trú. */
export async function createDepositInvoiceInTx(
  tx: Tx,
  stay: { id: string; stayCode: string; patientId: string },
  amount: number,
  note?: string | null
) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw badRequest('Số tiền tạm ứng phải là số nguyên dương');
  }
  const items: InvoiceItemJson[] = [
    {
      id: crypto.randomUUID(),
      serviceId: null,
      medicineId: null,
      description: note?.trim() || `Tạm ứng viện phí nội trú • ${stay.stayCode}`,
      quantity: 1,
      unitPrice: amount,
      lineTotal: amount,
      bhytCovered: false,
      bhytUnitPrice: null,
      bhytPayAmount: 0
    }
  ];
  return tx.invoice.create({
    data: {
      invoiceCode: generateHospitalCode('TU'),
      patientId: stay.patientId,
      invoiceType: 'INPATIENT_DEPOSIT',
      inpatientStayId: stay.id,
      items: items as unknown as Prisma.InputJsonValue,
      subtotal: amount,
      insuranceDiscount: 0,
      totalAmount: amount
    }
  });
}

/**
 * Mở đợt điều trị nội trú khi xếp giường lần đầu và lập phiếu tạm ứng dự kiến.
 * Nếu bệnh nhân đã có đợt đang mở thì chỉ ghi thêm đoạn giường mới.
 */
export async function openInpatientStayInTx(
  tx: Tx,
  params: { patientId: string; bedId: string; departmentId: string; admissionRecordId?: string | null; at: Date }
) {
  const segment = await loadBedForSegment(tx, params.bedId, params.at);
  const existing = await tx.inpatientStay.findFirst({
    where: { patientId: params.patientId, status: 'ACTIVE' }
  });
  if (existing) {
    const segments = parseBedSegments(existing.bedSegments).map((s) =>
      s.to ? s : { ...s, to: params.at.toISOString() }
    );
    segments.push(segment);
    return tx.inpatientStay.update({
      where: { id: existing.id },
      data: { bedSegments: segments as unknown as Prisma.InputJsonValue }
    });
  }

  const { rate: coverageRate, routing } = await resolveStayCoverageRate(
    tx,
    params.patientId,
    params.admissionRecordId
  );
  const stay = await tx.inpatientStay.create({
    data: {
      stayCode: generateHospitalCode('NT'),
      patientId: params.patientId,
      departmentId: params.departmentId,
      admissionRecordId: params.admissionRecordId ?? null,
      bhytCoverageRate: coverageRate,
      bhytRouting: routing,
      bedSegments: [segment] as unknown as Prisma.InputJsonValue,
      admittedAt: params.at
    }
  });
  const deposit = estimateDeposit(segment.dailyRate, coverageRate, segment.bhytDailyRate);
  await createDepositInvoiceInTx(
    tx,
    stay,
    deposit,
    `Tạm ứng nhập viện • ${stay.stayCode} (dự kiến ${DEPOSIT_ESTIMATE_DAYS} ngày giường)`
  );
  return stay;
}

/** Chuyển giường: đóng đoạn giường cũ, mở đoạn giường mới (đơn giá theo phòng mới). */
export async function moveInpatientBedInTx(
  tx: Tx,
  params: { patientId: string; toBedId: string; at: Date }
) {
  const stay = await tx.inpatientStay.findFirst({
    where: { patientId: params.patientId, status: 'ACTIVE' }
  });
  if (!stay) return null;
  const segments = parseBedSegments(stay.bedSegments).map((s) =>
    s.to ? s : { ...s, to: params.at.toISOString() }
  );
  segments.push(await loadBedForSegment(tx, params.toBedId, params.at));
  return tx.inpatientStay.update({
    where: { id: stay.id },
    data: { bedSegments: segments as unknown as Prisma.InputJsonValue }
  });
}

export interface StayBill {
  items: InvoiceItemJson[];
  subtotal: number;
  insuranceDiscount: number;
  patientShare: number;
  depositPaid: number;
  depositPending: number;
  /** > 0: bệnh nhân cần nộp thêm; < 0: bệnh viện hoàn lại */
  balance: number;
  bedDays: number;
}

/** Bảng kê chi phí đợt nội trú tính đến `endAt`: tiền giường + CLS ghi nợ chưa thanh toán − BHYT − tạm ứng. */
async function computeStayBill(
  db: Db,
  stay: { id: string; bedSegments: Prisma.JsonValue; bhytCoverageRate: number },
  endAt: Date
): Promise<StayBill & { mergeInvoiceIds: string[]; unpaidDepositIds: string[] }> {
  const segments = computeBedDays(parseBedSegments(stay.bedSegments), endAt);
  const items: InvoiceItemJson[] = segments
    .filter((s) => s.days > 0)
    .map((s) => ({
      id: crypto.randomUUID(),
      serviceId: null,
      medicineId: null,
      description: `Ngày giường ${s.roomName} • Giường ${s.bedNumber}`,
      quantity: s.days,
      unitPrice: s.dailyRate,
      lineTotal: s.dailyRate * s.days,
      bhytCovered: s.bhytDailyRate != null,
      bhytUnitPrice: s.bhytDailyRate != null ? Math.min(s.dailyRate, s.bhytDailyRate) : null
    }));

  const linked = await db.invoice.findMany({
    where: { inpatientStayId: stay.id, status: { not: 'CANCELLED' } },
    select: { id: true, invoiceType: true, status: true, items: true, totalAmount: true }
  });
  const mergeInvoiceIds: string[] = [];
  const unpaidDepositIds: string[] = [];
  let depositPaid = 0;
  let depositPending = 0;
  for (const inv of linked) {
    if (inv.invoiceType === 'INPATIENT_DEPOSIT') {
      if (inv.status === 'PAID') depositPaid += inv.totalAmount;
      else {
        depositPending += inv.totalAmount;
        if (inv.status === 'UNPAID') unpaidDepositIds.push(inv.id);
      }
    } else if (inv.invoiceType === 'CLS_SERVICE' && inv.status === 'UNPAID') {
      mergeInvoiceIds.push(inv.id);
      for (const it of parseInvoiceItems(inv.items)) {
        items.push({ ...it, id: crypto.randomUUID() });
      }
    }
  }

  const totals = buildInvoiceTotalsWithBhyt(items, stay.bhytCoverageRate);
  return {
    items: totals.items,
    subtotal: totals.subtotal,
    insuranceDiscount: totals.insuranceDiscount,
    patientShare: totals.totalAmount,
    depositPaid,
    depositPending,
    balance: totals.totalAmount - depositPaid,
    bedDays: segments.reduce((s, r) => s + r.days, 0),
    mergeInvoiceIds,
    unpaidDepositIds
  };
}

/**
 * Xuất viện: đóng đợt điều trị, lập hóa đơn quyết toán.
 * - Tạm ứng đã nộp được cấn trừ vào số bệnh nhân phải trả.
 * - Tạm ứng dư → ghi nhận khoản hoàn ứng chờ thu ngân chi trả.
 * - Hóa đơn CLS ghi nợ nội trú gộp vào quyết toán; phiếu tạm ứng chưa nộp bị hủy.
 */
export async function closeInpatientStayInTx(
  tx: Tx,
  params: { patientId: string; at: Date }
) {
  const stay = await tx.inpatientStay.findFirst({
    where: { patientId: params.patientId, status: 'ACTIVE' }
  });
  if (!stay) return null;

  const segments = parseBedSegments(stay.bedSegments).map((s) =>
    s.to ? s : { ...s, to: params.at.toISOString() }
  );
  const closed = { ...stay, bedSegments: segments as unknown as Prisma.JsonValue };
  const bill = await computeStayBill(tx, closed, params.at);

  if (bill.mergeInvoiceIds.length > 0 || bill.unpaidDepositIds.length > 0) {
    await tx.invoice.updateMany({
      where: { id: { in: [...bill.mergeInvoiceIds, ...bill.unpaidDepositIds] } },
      data: { status: 'CANCELLED' }
    });
  }

  const depositApplied = Math.min(bill.depositPaid, bill.patientShare);
  const amountDue = bill.patientShare - depositApplied;
  const refund = bill.depositPaid - depositApplied;

  const settlement = await tx.invoice.create({
    data: {
      invoiceCode: generateHospitalCode('QT'),
      patientId: stay.patientId,
      invoiceType: 'INPATIENT_SETTLEMENT',
      inpatientStayId: stay.id,
      items: bill.items as unknown as Prisma.InputJsonValue,
      subtotal: bill.subtotal,
      insuranceDiscount: bill.insuranceDiscount,
      depositApplied,
      totalAmount: amountDue,
      status: amountDue === 0 ? 'PAID' : 'UNPAID',
      paidAt: amountDue === 0 ? params.at : null
    }
  });

  const updatedStay = await tx.inpatientStay.update({
    where: { id: stay.id },
    data: {
      bedSegments: segments as unknown as Prisma.InputJsonValue,
      dischargedAt: params.at,
      status: amountDue === 0 && refund === 0 ? 'SETTLED' : 'DISCHARGED',
      refundAmount: refund,
      refundStatus: refund > 0 ? 'PENDING' : 'NONE'
    }
  });

  return { stay: updatedStay, settlement, bill: { ...bill, depositApplied, amountDue, refund } };
}

// ---------------------------------------------------------------------------
// 4. API Thu ngân cho đợt nội trú
// ---------------------------------------------------------------------------

export const listStaysQuerySchema = z.object({
  status: z.enum(['ACTIVE', 'DISCHARGED', 'SETTLED', 'ALL']).optional(),
  search: z.string().trim().max(100).optional()
});
export const createDepositSchema = z.object({
  amount: z
    .number({ error: (iss) => (iss.input === undefined ? 'Vui lòng nhập số tiền tạm ứng' : 'Số tiền không hợp lệ') })
    .int('Số tiền phải là số nguyên')
    .min(100_000, 'Tạm ứng tối thiểu 100.000đ')
    .max(1_000_000_000, 'Số tiền tạm ứng quá lớn'),
  notes: z.string().trim().max(300).optional()
});
export const refundStaySchema = z.object({
  method: z.enum(['COUNTER_CASH', 'QR_TRANSFER', 'CARD']).default('COUNTER_CASH'),
  notes: z.string().trim().max(300).optional()
});
export type ListStaysQuery = z.infer<typeof listStaysQuerySchema>;
export type CreateDepositInput = z.infer<typeof createDepositSchema>;
export type RefundStayInput = z.infer<typeof refundStaySchema>;

const STAY_INCLUDE = {
  patient: {
    select: {
      id: true,
      patientCode: true,
      insuranceNumber: true,
      currentBed: { select: { bedNumber: true, room: { select: { name: true } } } },
      user: { select: { fullName: true, phone: true } }
    }
  },
  invoices: {
    orderBy: { createdAt: 'asc' as const },
    select: {
      id: true,
      invoiceCode: true,
      invoiceType: true,
      status: true,
      subtotal: true,
      insuranceDiscount: true,
      depositApplied: true,
      totalAmount: true,
      paidAt: true,
      createdAt: true
    }
  }
} satisfies Prisma.InpatientStayInclude;
type StayRow = Prisma.InpatientStayGetPayload<{ include: typeof STAY_INCLUDE }>;

export interface InpatientStayDto {
  id: string;
  stayCode: string;
  status: StayRow['status'];
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  insuranceNumber: string | null;
  bhytCoverageRate: number;
  bhytRouting: string | null;
  departmentId: string;
  departmentName: string;
  currentBed: string | null;
  admittedAt: string;
  dischargedAt: string | null;
  bedSegments: Array<BedSegmentJson & { days: number }>;
  bill: StayBill;
  refundAmount: number;
  refundStatus: StayRow['refundStatus'];
  refundedAt: string | null;
  invoices: Array<{
    id: string;
    invoiceCode: string;
    invoiceType: string;
    status: string;
    subtotal: number;
    insuranceDiscount: number;
    depositApplied: number;
    totalAmount: number;
    paidAt: string | null;
    createdAt: string;
  }>;
}

async function toStayDto(row: StayRow, departmentName: string): Promise<InpatientStayDto> {
  const endAt = row.dischargedAt ?? new Date();
  const bill = await computeStayBill(prisma, row, endAt);
  const settlement = row.invoices.find((i) => i.invoiceType === 'INPATIENT_SETTLEMENT');
  // Đợt đã quyết toán: lấy số liệu từ hóa đơn quyết toán (tránh tính lại sau khi gộp hóa đơn CLS)
  const finalBill: StayBill = settlement
    ? {
        items: [],
        subtotal: settlement.subtotal,
        insuranceDiscount: settlement.insuranceDiscount,
        patientShare: settlement.subtotal - settlement.insuranceDiscount,
        depositPaid: bill.depositPaid,
        depositPending: bill.depositPending,
        balance: settlement.subtotal - settlement.insuranceDiscount - bill.depositPaid,
        bedDays: bill.bedDays
      }
    : {
        items: bill.items,
        subtotal: bill.subtotal,
        insuranceDiscount: bill.insuranceDiscount,
        patientShare: bill.patientShare,
        depositPaid: bill.depositPaid,
        depositPending: bill.depositPending,
        balance: bill.balance,
        bedDays: bill.bedDays
      };
  return {
    id: row.id,
    stayCode: row.stayCode,
    status: row.status,
    patientId: row.patientId,
    patientCode: row.patient.patientCode,
    patientName: row.patient.user.fullName,
    patientPhone: row.patient.user.phone,
    insuranceNumber: row.patient.insuranceNumber,
    bhytCoverageRate: row.bhytCoverageRate,
    bhytRouting: row.bhytRouting ?? null,
    departmentId: row.departmentId,
    departmentName,
    currentBed:
      row.status === 'ACTIVE' && row.patient.currentBed
        ? `${row.patient.currentBed.bedNumber} • ${row.patient.currentBed.room.name}`
        : null,
    admittedAt: row.admittedAt.toISOString(),
    dischargedAt: row.dischargedAt ? row.dischargedAt.toISOString() : null,
    bedSegments: computeBedDays(parseBedSegments(row.bedSegments), endAt),
    bill: finalBill,
    refundAmount: row.refundAmount,
    refundStatus: row.refundStatus,
    refundedAt: row.refundedAt ? row.refundedAt.toISOString() : null,
    invoices: row.invoices.map((i) => ({
      ...i,
      paidAt: i.paidAt ? i.paidAt.toISOString() : null,
      createdAt: i.createdAt.toISOString()
    }))
  };
}

async function departmentNames(ids: string[]) {
  const rows = await prisma.department.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true }
  });
  return new Map(rows.map((r) => [r.id, r.name]));
}

export async function listInpatientStays(query: ListStaysQuery): Promise<InpatientStayDto[]> {
  const where: Prisma.InpatientStayWhereInput = {};
  if (query.status && query.status !== 'ALL') where.status = query.status;
  const q = query.search?.trim();
  if (q) {
    where.OR = [
      { stayCode: { contains: q, mode: 'insensitive' } },
      { patient: { patientCode: { contains: q, mode: 'insensitive' } } },
      { patient: { user: { fullName: { contains: q, mode: 'insensitive' } } } },
      { patient: { user: { phone: { contains: q } } } }
    ];
  }
  const rows = await prisma.inpatientStay.findMany({
    where,
    include: STAY_INCLUDE,
    orderBy: [{ status: 'asc' }, { admittedAt: 'desc' }],
    take: 200
  });
  const names = await departmentNames(rows.map((r) => r.departmentId));
  return Promise.all(rows.map((r) => toStayDto(r, names.get(r.departmentId) ?? '')));
}

export async function getInpatientStay(stayId: string): Promise<InpatientStayDto> {
  const row = await prisma.inpatientStay.findUnique({ where: { id: stayId }, include: STAY_INCLUDE });
  if (!row) throw notFound('Không tìm thấy đợt điều trị nội trú');
  const names = await departmentNames([row.departmentId]);
  return toStayDto(row, names.get(row.departmentId) ?? '');
}

/** Thu ngân lập phiếu tạm ứng bổ sung cho đợt nội trú đang mở. */
export async function addDeposit(actorUserId: string, stayId: string, input: CreateDepositInput) {
  await prisma.$transaction(async (tx) => {
    const stay = await tx.inpatientStay.findUnique({
      where: { id: stayId },
      include: { patient: { select: { userId: true } } }
    });
    if (!stay) throw notFound('Không tìm thấy đợt điều trị nội trú');
    if (stay.status !== 'ACTIVE') {
      throw conflict('Đợt điều trị đã kết thúc, không thể tạm ứng thêm');
    }
    const invoice = await createDepositInvoiceInTx(
      tx,
      stay,
      input.amount,
      input.notes || `Tạm ứng bổ sung • ${stay.stayCode}`
    );
    await tx.notification.create({
      data: {
        userId: stay.patient.userId,
        type: 'PAYMENT',
        title: `Phiếu tạm ứng nội trú • ${invoice.invoiceCode}`,
        message: `Vui lòng nộp tạm ứng ${input.amount.toLocaleString('vi-VN')}đ cho đợt điều trị ${stay.stayCode}.`,
        payload: { invoiceId: invoice.id, inpatientStayId: stay.id, amount: input.amount }
      }
    });
    await tx.auditLog.create({
      data: {
        actorUserId,
        action: 'CREATE_DEPOSIT',
        entityType: 'InpatientStay',
        entityId: stay.id,
        metadata: { invoiceId: invoice.id, amount: input.amount }
      }
    });
  });
  return getInpatientStay(stayId);
}

/** Thu ngân chi hoàn ứng phần tạm ứng dư sau quyết toán. */
export async function refundStay(actorUserId: string, stayId: string, input: RefundStayInput) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM dot_dieu_tri_noi_tru WHERE id = ${stayId} FOR UPDATE`;
    const stay = await tx.inpatientStay.findUnique({
      where: { id: stayId },
      include: {
        patient: { select: { userId: true } },
        invoices: { where: { invoiceType: 'INPATIENT_SETTLEMENT' }, select: { status: true } }
      }
    });
    if (!stay) throw notFound('Không tìm thấy đợt điều trị nội trú');
    if (stay.refundStatus !== 'PENDING' || stay.refundAmount <= 0) {
      throw conflict('Đợt điều trị không có khoản hoàn ứng đang chờ chi trả');
    }
    const settlementPaid = stay.invoices.every((i) => i.status === 'PAID');
    await tx.inpatientStay.update({
      where: { id: stay.id },
      data: {
        refundStatus: 'REFUNDED',
        refundedAt: new Date(),
        refundedByUserId: actorUserId,
        ...(settlementPaid ? { status: 'SETTLED' } : {})
      }
    });
    await tx.notification.create({
      data: {
        userId: stay.patient.userId,
        type: 'PAYMENT',
        title: `Đã hoàn tạm ứng • ${stay.stayCode}`,
        message: `Bệnh viện đã hoàn ${stay.refundAmount.toLocaleString('vi-VN')}đ tạm ứng dư cho đợt điều trị ${stay.stayCode}.`,
        payload: { inpatientStayId: stay.id, amount: stay.refundAmount, method: input.method }
      }
    });
    await tx.auditLog.create({
      data: {
        actorUserId,
        action: 'REFUND_DEPOSIT',
        entityType: 'InpatientStay',
        entityId: stay.id,
        metadata: { amount: stay.refundAmount, method: input.method, notes: input.notes ?? null }
      }
    });
  });
  return getInpatientStay(stayId);
}
