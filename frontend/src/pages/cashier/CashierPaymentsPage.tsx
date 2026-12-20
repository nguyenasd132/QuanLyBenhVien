import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  Printer,
  Receipt,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Undo2,
  UserRound,
  XCircle,
} from 'lucide-react';
import { CancelInvoiceModal, canCancelInvoice } from './CancelInvoiceModal';
import { CounterReceiptModal } from './CounterReceiptModal';
import { useSearchParams } from 'react-router-dom';
import { cashierApi } from '@/lib/api';
import { matchesQuery } from '@/components/ui/SearchCombobox';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { formatCurrencyVND, formatDateTimeVN, INVOICE_TYPE_META, formatMoneyVN, parseMoneyInput } from '@/lib/format';
import type { InvoiceDto, InvoiceType, PaymentMethod } from '@/types';
import {
  Badge,
  Button,
  EmptyState,
  InvoiceStatusBadge,
  Modal,
  SearchCombobox,
  type SearchSuggestion,
  Spinner,
  Tabs,
  Textarea,
  useToast,
} from '@/components/ui';

/**
 * Quầy Thu ngân (Phòng Tài chính Kế toán), bố cục 3 cột:
 *  - Trái: hàng đợi gộp theo người bệnh (CLS thu trước và QR chờ đối soát được đánh dấu).
 *  - Giữa: các hóa đơn của người bệnh đang chọn, bảng kê BHYT theo từng dòng.
 *  - Phải: khung thu tiền (hình thức, tiền khách đưa, tiền thừa), phím tắt F2 / F5 / F9.
 */

const PAYABLE_STATUSES = new Set<string>(['UNPAID', 'PENDING_VERIFICATION']);

const TYPE_FILTERS: { id: InvoiceType | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'CLS_SERVICE', label: 'CLS thu trước' },
  { id: 'HOSPITAL_FEE', label: 'Viện phí' },
  { id: 'PRESCRIPTION', label: 'Đơn thuốc' },
  { id: 'INPATIENT_DEPOSIT', label: 'Tạm ứng' },
  { id: 'INPATIENT_SETTLEMENT', label: 'Quyết toán' },
  { id: 'SERVICE_FEE', label: 'Dịch vụ tại quầy' },
];

const METHOD_LABEL: Record<PaymentMethod, string> = {
  COUNTER_CASH: 'tiền mặt',
  QR_TRANSFER: 'chuyển khoản',
  CARD: 'thẻ',
};

const METHODS: { value: PaymentMethod; label: string; icon: React.ReactNode }[] = [
  { value: 'COUNTER_CASH', label: 'Tiền mặt', icon: <Banknote className="h-4 w-4" /> },
  { value: 'QR_TRANSFER', label: 'VietQR', icon: <QrCode className="h-4 w-4" /> },
  { value: 'CARD', label: 'Thẻ POS', icon: <CreditCard className="h-4 w-4" /> },
];

interface PatientGroup {
  patientId: string;
  patientName: string;
  patientCode: string;
  invoices: InvoiceDto[];
  payableTotal: number;
  oldestAt: string;
  hasCls: boolean;
  hasQrPending: boolean;
  hasBhyt: boolean;
}


const waitedLabel = (iso: string) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} phút`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)} giờ`;
  return `${Math.floor(mins / 1440)} ngày`;
};

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

export const CashierPaymentsPage: React.FC = () => {
  const toast = useToast();
  const searchRef = useRef<HTMLInputElement>(null);

  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string>('PENDING');
  const [typeFilter, setTypeFilter] = useState<InvoiceType | 'ALL'>('ALL');
  const [paymentSearch, setPaymentSearch] = useState<string>('');
  const debouncedSearch = useDebouncedValue(paymentSearch.trim(), 300);
  const [searchParams, setSearchParams] = useSearchParams();

  // Mở từ Tìm nhanh (Ctrl + K): ?search=<mã BN>&status=ALL
  useEffect(() => {
    const q = searchParams.get('search');
    if (q === null) return;
    setPaymentSearch(q);
    const st = searchParams.get('status');
    setInvoiceStatusFilter(st && ['PENDING', 'PENDING_VERIFICATION', 'PAID', 'CANCELLED', 'ALL'].includes(st) ? st : 'PENDING');
    setTypeFilter('ALL');
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [invoices, setInvoices] = useState<InvoiceDto[]>([]);
  const [loadingPayments, setLoadingPayments] = useState<boolean>(true);

  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [method, setMethod] = useState<PaymentMethod>('COUNTER_CASH');
  const [tendered, setTendered] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [rejectTarget, setRejectTarget] = useState<InvoiceDto | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('Chưa nhận được giao dịch chuyển khoản');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [receiptOpen, setReceiptOpen] = useState<boolean>(false);
  const [cancelTarget, setCancelTarget] = useState<InvoiceDto | null>(null);
  /** Người bệnh cần chọn sau khi tải lại (vừa lập phiếu) */
  const pendingSelectRef = useRef<string | null>(null);

  const loadPayments = useCallback(async () => {
    setLoadingPayments(true);
    try {
      const data = await cashierApi.getInvoices({
        status: invoiceStatusFilter === 'ALL' ? undefined : invoiceStatusFilter,
        search: debouncedSearch || undefined,
      });
      setInvoices(data);
    } catch (err) {
      toast.error(
        'Không thể tải danh sách hóa đơn',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoadingPayments(false);
    }
  }, [invoiceStatusFilter, debouncedSearch, toast]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  /** Số lượng theo loại (trước khi lọc loại) để hiện trên chip */
  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: invoices.length };
    invoices.forEach((inv) => {
      counts[inv.invoiceType] = (counts[inv.invoiceType] ?? 0) + 1;
    });
    return counts;
  }, [invoices]);

  /** Hàng đợi gộp theo người bệnh: CLS thu trước lên đầu, sau đó ai chờ lâu nhất */
  const groups = useMemo<PatientGroup[]>(() => {
    const visible =
      typeFilter === 'ALL' ? invoices : invoices.filter((i) => i.invoiceType === typeFilter);
    const map = new Map<string, PatientGroup>();
    visible.forEach((inv) => {
      let g = map.get(inv.patientId);
      if (!g) {
        g = {
          patientId: inv.patientId,
          patientName: inv.patientName,
          patientCode: inv.patientCode,
          invoices: [],
          payableTotal: 0,
          oldestAt: inv.createdAt,
          hasCls: false,
          hasQrPending: false,
          hasBhyt: false,
        };
        map.set(inv.patientId, g);
      }
      g.invoices.push(inv);
      if (PAYABLE_STATUSES.has(inv.status)) g.payableTotal += inv.totalAmount;
      if (inv.createdAt < g.oldestAt) g.oldestAt = inv.createdAt;
      if (inv.invoiceType === 'CLS_SERVICE' && PAYABLE_STATUSES.has(inv.status)) g.hasCls = true;
      if (inv.status === 'PENDING_VERIFICATION') g.hasQrPending = true;
      if (inv.insuranceDiscount > 0) g.hasBhyt = true;
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.hasCls !== b.hasCls) return a.hasCls ? -1 : 1;
      return a.oldestAt.localeCompare(b.oldestAt);
    });
  }, [invoices, typeFilter]);

  /** Gợi ý thả xuống: người bệnh trong hàng đợi và từng hóa đơn khớp từ khóa */
  const searchSuggestions = useMemo<SearchSuggestion[]>(() => {
    const q = paymentSearch.trim();
    if (!q) return [];
    const people = new Map<string, SearchSuggestion>();
    const bills: SearchSuggestion[] = [];
    invoices.forEach((inv) => {
      if (
        !people.has(inv.patientId) &&
        matchesQuery(q, inv.patientName, inv.patientCode)
      ) {
        const own = invoices.filter((x) => x.patientId === inv.patientId);
        const due = own.filter((x) => PAYABLE_STATUSES.has(x.status)).reduce((sum, x) => sum + x.totalAmount, 0);
        people.set(inv.patientId, {
          id: `pt:${inv.patientId}`,
          title: inv.patientName,
          subtitle: `${inv.patientCode} · ${own.length} hóa đơn`,
          meta: due > 0 ? formatCurrencyVND(due) : undefined,
          tags: own.some((x) => x.invoiceType === 'CLS_SERVICE' && PAYABLE_STATUSES.has(x.status))
            ? [{ label: 'CLS thu trước', tone: 'amber' }]
            : undefined,
          icon: <UserRound />,
          group: 'Người bệnh',
        });
      }
      if (matchesQuery(q, inv.invoiceCode, inv.appointmentCode, inv.prescriptionCode)) {
        bills.push({
          id: `inv:${inv.id}`,
          title: inv.invoiceCode,
          subtitle: `${inv.patientName} · ${INVOICE_TYPE_META[inv.invoiceType].label}`,
          meta: formatCurrencyVND(inv.totalAmount),
          icon: <Receipt />,
          group: 'Hóa đơn',
        });
      }
    });
    return [...people.values(), ...bills];
  }, [invoices, paymentSearch]);

  const selected = useMemo(
    () => groups.find((g) => g.patientId === selectedPatientId) ?? null,
    [groups, selectedPatientId]
  );

  // Tự chọn người bệnh đầu hàng đợi khi danh sách đổi
  useEffect(() => {
    if (!groups.length) {
      setSelectedPatientId(null);
      return;
    }
    const wanted = pendingSelectRef.current;
    if (wanted && groups.some((g) => g.patientId === wanted)) {
      pendingSelectRef.current = null;
      setSelectedPatientId(wanted);
      return;
    }
    if (!selectedPatientId || !groups.some((g) => g.patientId === selectedPatientId)) {
      setSelectedPatientId(groups[0].patientId);
    }
  }, [groups, selectedPatientId]);

  // Mặc định gộp mọi hóa đơn còn phải thu của người bệnh đang chọn
  useEffect(() => {
    if (!selected) {
      setCheckedIds(new Set());
      return;
    }
    const payable = selected.invoices.filter((i) => PAYABLE_STATUSES.has(i.status));
    setCheckedIds(new Set(payable.map((i) => i.id)));
    const qr = payable.find((i) => i.status === 'PENDING_VERIFICATION');
    const pendingMethod = qr?.payments?.find((p) => p.status === 'PENDING')?.method;
    setMethod(pendingMethod ?? 'COUNTER_CASH');
    setTendered('');
    setNotes('');
  }, [selected]);

  const checkedInvoices = useMemo(
    () => (selected ? selected.invoices.filter((i) => checkedIds.has(i.id)) : []),
    [selected, checkedIds]
  );
  const totals = useMemo(() => {
    const subtotal = checkedInvoices.reduce((s, i) => s + i.subtotal, 0);
    const bhyt = checkedInvoices.reduce((s, i) => s + i.insuranceDiscount, 0);
    const deposit = checkedInvoices.reduce((s, i) => s + (i.depositApplied ?? 0), 0);
    const due = checkedInvoices.reduce((s, i) => s + i.totalAmount, 0);
    return { subtotal, bhyt, deposit, due };
  }, [checkedInvoices]);

  const tenderedAmount = parseMoneyInput(tendered);
  const change = tenderedAmount - totals.due;
  const cashShort = method === 'COUNTER_CASH' && tendered !== '' && change < 0;
  const quickAmounts = useMemo(() => {
    const due = totals.due;
    if (due <= 0) return [] as number[];
    const set = new Set<number>();
    [10000, 50000, 100000, 200000, 500000].forEach((step) => set.add(Math.ceil(due / step) * step));
    return Array.from(set)
      .filter((v) => v > due)
      .sort((a, b) => a - b)
      .slice(0, 3);
  }, [totals.due]);

  const toggleChecked = (id: string) =>
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleCollect = useCallback(async () => {
    if (!checkedInvoices.length || submitting || cashShort) return;
    setSubmitting(true);
    const cashNote =
      method === 'COUNTER_CASH' && tenderedAmount > 0
        ? `Khách đưa ${formatMoneyVN(tenderedAmount)}, trả lại ${formatMoneyVN(Math.max(0, change))}`
        : '';
    const finalNotes = [notes.trim(), cashNote].filter(Boolean).join(' • ') || undefined;
    const done: InvoiceDto[] = [];
    try {
      for (const inv of checkedInvoices) {
        await cashierApi.confirmPayment(inv.id, { method, notes: finalNotes });
        done.push(inv);
      }
      toast.success(
        `Đã xác nhận thanh toán ${done.map((i) => i.invoiceCode).join(', ')}`,
        done.some((i) => i.invoiceType === 'CLS_SERVICE')
          ? 'Khoa cận lâm sàng có thể thực hiện chỉ định.'
          : `Số tiền ${formatCurrencyVND(totals.due)} đã ghi nhận thành công.`
      );
    } catch (err) {
      toast.error(
        done.length
          ? `Đã thu ${done.length}/${checkedInvoices.length} hóa đơn, phần còn lại bị lỗi`
          : 'Xác nhận thanh toán thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
      await loadPayments();
    }
  }, [
    checkedInvoices,
    submitting,
    cashShort,
    method,
    tenderedAmount,
    change,
    notes,
    toast,
    totals.due,
    loadPayments,
  ]);

  // Phím tắt: F2 tìm kiếm, F5 làm mới danh sách, F9 xác nhận thu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (rejectTarget || cancelTarget || receiptOpen) return;
      if (e.key === 'F2') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (e.key === 'F5') {
        e.preventDefault();
        void loadPayments();
      } else if (e.key === 'F9') {
        e.preventDefault();
        void handleCollect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loadPayments, handleCollect, rejectTarget, cancelTarget, receiptOpen]);

  const handleReceiptCreated = (inv: InvoiceDto) => {
    setReceiptOpen(false);
    pendingSelectRef.current = inv.patientId;
    setTypeFilter('ALL');
    setPaymentSearch('');
    if (inv.status === 'PAID') {
      setInvoiceStatusFilter('PAID');
    } else if (invoiceStatusFilter !== 'PENDING') {
      setInvoiceStatusFilter('PENDING');
    } else {
      void loadPayments();
    }
  };

  const handleCancelDone = () => {
    setCancelTarget(null);
    void loadPayments();
  };

  const handleRejectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setProcessingId(rejectTarget.id);
    try {
      await cashierApi.rejectPayment(rejectTarget.id, {
        reason: rejectReason.trim() || undefined,
      });
      toast.info(`Đã từ chối giao dịch chờ xác nhận của ${rejectTarget.invoiceCode}`);
      setRejectTarget(null);
      await loadPayments();
    } catch (err) {
      toast.error(
        'Từ chối thanh toán thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setProcessingId(null);
    }
  };

  const showPayPanel = invoiceStatusFilter !== 'PAID' && invoiceStatusFilter !== 'CANCELLED';

  return (
    <div className="space-y-4">
      {/* Thanh tiêu đề */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Quầy Thu ngân
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Thu trước CLS, viện phí, tiền thuốc, tạm ứng và quyết toán nội trú.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            activeId={invoiceStatusFilter}
            onChange={setInvoiceStatusFilter}
            items={[
              { id: 'PENDING', label: 'Cần thu' },
              { id: 'PENDING_VERIFICATION', label: 'QR chờ đối soát' },
              { id: 'PAID', label: 'Đã thu' },
              { id: 'CANCELLED', label: 'Hủy / hoàn' },
              { id: 'ALL', label: 'Tất cả' },
            ]}
          />
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadPayments()}
          >
            Làm mới
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<FilePlus2 className="h-4 w-4" />}
            onClick={() => setReceiptOpen(true)}
          >
            Lập phiếu thu
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_360px] gap-4 items-start">
        {/* CỘT TRÁI: hàng đợi */}
        <section
          aria-label="Hàng đợi thu ngân"
          className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card overflow-hidden lg:sticky lg:top-20"
        >
          <div className="p-3 space-y-2.5 border-b border-[#C7D6EA]">
            <SearchCombobox
              ref={searchRef}
              placeholder="Tìm mã hóa đơn, tên BN..."
              title="Tìm theo mã hóa đơn, mã BN, tên, SĐT, mã hẹn. Enter chọn người đầu tiên, Esc xóa."
              value={paymentSearch}
              onValueChange={setPaymentSearch}
              suggestions={searchSuggestions}
              shortcut="F2"
              onSelect={(item) => {
                const [kind, id] = item.id.split(':');
                const inv = kind === 'inv' ? invoices.find((x) => x.id === id) : undefined;
                setTypeFilter('ALL');
                setSelectedPatientId(inv ? inv.patientId : id);
              }}
              onSubmit={() => groups[0] && setSelectedPatientId(groups[0].patientId)}
            />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo loại hóa đơn">
              {TYPE_FILTERS.filter((t) => t.id === 'ALL' || (typeCounts[t.id] ?? 0) > 0).map((t) => {
                const active = typeFilter === t.id;
                const isCls = t.id === 'CLS_SERVICE';
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTypeFilter(t.id)}
                    aria-pressed={active}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[#1D5BB8] border-[#1D5BB8] text-white'
                        : isCls
                          ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200'
                          : 'bg-white border-[#C7D6EA] text-slate-700 hover:bg-[#EDF3FB]'
                    }`}
                  >
                    {t.label} {typeCounts[t.id] ?? 0}
                  </button>
                );
              })}
            </div>
          </div>

          {loadingPayments ? (
            <div className="p-6">
              <Spinner label="Đang tải hàng đợi..." />
            </div>
          ) : groups.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-600 space-y-3">
              <p>
                {paymentSearch.trim()
                  ? `Không có hóa đơn khớp "${paymentSearch.trim()}" trong bộ lọc này.`
                  : 'Không có hóa đơn nào trong bộ lọc này.'}
              </p>
              {(paymentSearch.trim() || typeFilter !== 'ALL') && (
                <div className="flex flex-wrap justify-center gap-2">
                  {paymentSearch.trim() && invoiceStatusFilter !== 'ALL' && (
                    <Button variant="outline" size="sm" onClick={() => setInvoiceStatusFilter('ALL')}>
                      Tìm ở mọi trạng thái
                    </Button>
                  )}
                  {typeFilter !== 'ALL' && (
                    <Button variant="outline" size="sm" onClick={() => setTypeFilter('ALL')}>
                      Bỏ lọc loại
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <ol className="max-h-[calc(100vh-280px)] overflow-y-auto">
              {groups.map((g) => {
                const active = g.patientId === selectedPatientId;
                return (
                  <li key={g.patientId}>
                    <button
                      type="button"
                      onClick={() => setSelectedPatientId(g.patientId)}
                      aria-current={active ? 'true' : undefined}
                      className={`w-full text-left px-3.5 py-3 border-t border-[#EDF3FB] border-l-4 transition-colors ${
                        active ? 'bg-[#EDF3FB] border-l-[#1D5BB8]' : 'border-l-transparent hover:bg-[#F8FBFF]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-600">
                          {g.patientCode} · chờ {waitedLabel(g.oldestAt)}
                        </span>
                        <span className="font-extrabold text-sm text-[#1D5BB8]">{formatCurrencyVND(g.payableTotal)}</span>
                      </div>
                      <div className="font-bold text-slate-900 text-sm mt-0.5">{g.patientName}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {g.hasCls && (
                          <Badge variant="amber" size="sm">
                            CLS thu trước
                          </Badge>
                        )}
                        {g.hasQrPending && (
                          <Badge variant="blue" size="sm">
                            QR chờ đối soát
                          </Badge>
                        )}
                        <span className="text-[11px] text-slate-600">
                          {g.invoices.length} hóa đơn{g.hasBhyt ? ' · BHYT' : ''}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* CỘT GIỮA: hồ sơ thanh toán của người bệnh */}
        <section aria-label="Hồ sơ thanh toán" className="min-w-0 space-y-4">
          {!selected ? (
            <EmptyState
              icon={<Banknote className="h-6 w-6" />}
              title="Không có hóa đơn cần xử lý"
              description="Tất cả hóa đơn trong bộ lọc này đã được xử lý."
            />
          ) : (
            <>
              <div className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card p-4 flex flex-wrap items-center gap-4">
                <div className="h-12 w-12 rounded-full bg-[#DCEAFB] text-[#1D5BB8] font-extrabold flex items-center justify-center">
                  {initials(selected.patientName)}
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold text-slate-900">{selected.patientName}</h3>
                  <div className="text-xs text-slate-600">{selected.patientCode}</div>
                </div>
                {selected.hasBhyt ? (
                  <Badge variant="emerald">
                    <ShieldCheck className="h-3.5 w-3.5" /> Có hưởng BHYT
                  </Badge>
                ) : (
                  <Badge variant="slate">Không áp dụng BHYT</Badge>
                )}
              </div>

              {selected.invoices.map((inv) => {
                const payable = PAYABLE_STATUSES.has(inv.status);
                const pendingPayment = inv.payments?.find((p) => p.status === 'PENDING');
                const hasBhytCols = inv.items?.some((it) => it.bhytCovered) ?? false;
                return (
                  <article
                    key={inv.id}
                    data-testid={`cashier-invoice-${inv.invoiceCode}`}
                    className={`bg-white border rounded-2xl shadow-card overflow-hidden ${
                      payable && checkedIds.has(inv.id) ? 'border-[#1D5BB8]' : 'border-[#C7D6EA]'
                    }`}
                  >
                    <header className="flex flex-wrap items-center gap-2 px-4 py-3 bg-[#EDF3FB] border-b border-[#C7D6EA]">
                      {payable && (
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[#1D5BB8]"
                          checked={checkedIds.has(inv.id)}
                          onChange={() => toggleChecked(inv.id)}
                          aria-label={`Gộp ${inv.invoiceCode} vào lần thu này`}
                        />
                      )}
                      <span className="font-mono text-sm font-bold text-slate-900">{inv.invoiceCode}</span>
                      <Badge variant={INVOICE_TYPE_META[inv.invoiceType].variant} size="sm">
                        {INVOICE_TYPE_META[inv.invoiceType].label}
                      </Badge>
                      <InvoiceStatusBadge status={inv.status} />
                      <span className="text-xs text-slate-600">
                        {inv.appointmentCode && `Mã hẹn ${inv.appointmentCode} · `}
                        {inv.prescriptionCode && `Đơn ${inv.prescriptionCode} · `}
                        {formatDateTimeVN(inv.createdAt)}
                      </span>
                      <span className="ml-auto text-base font-extrabold text-[#1D5BB8]">
                        {formatCurrencyVND(inv.totalAmount)}
                      </span>
                    </header>

                    {inv.items && inv.items.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm min-w-[620px]">
                          <thead>
                            <tr className="text-[11px] uppercase tracking-wide text-slate-600 bg-[#F8FBFF]">
                              <th scope="col" className="text-left font-semibold px-4 py-2 w-[38%]">
                                Dịch vụ / thuốc
                              </th>
                              <th scope="col" className="text-right font-semibold px-2 py-2">SL</th>
                              <th scope="col" className="text-right font-semibold px-2 py-2">Đơn giá</th>
                              {hasBhytCols && (
                                <th scope="col" className="text-right font-semibold px-2 py-2">Giá BHYT</th>
                              )}
                              <th scope="col" className="text-center font-semibold px-2 py-2">Phạm vi</th>
                              <th scope="col" className="text-right font-semibold px-2 py-2">BHYT trả</th>
                              <th scope="col" className="text-right font-semibold px-4 py-2">BN trả</th>
                            </tr>
                          </thead>
                          <tbody>
                            {inv.items.map((item) => {
                              const bhytPay = item.bhytPayAmount ?? 0;
                              return (
                                <tr key={item.id} className="border-t border-[#EDF3FB]">
                                  <td className="px-4 py-2.5 font-medium text-slate-900">{item.description}</td>
                                  <td className="px-2 py-2.5 text-right">{item.quantity}</td>
                                  <td className="px-2 py-2.5 text-right">{formatMoneyVN(item.unitPrice)}</td>
                                  {hasBhytCols && (
                                    <td className="px-2 py-2.5 text-right text-slate-600">
                                      {item.bhytCovered && item.bhytUnitPrice != null
                                        ? formatMoneyVN(item.bhytUnitPrice)
                                        : '—'}
                                    </td>
                                  )}
                                  <td className="px-2 py-2.5 text-center">
                                    {item.bhytCovered ? (
                                      <Badge variant="emerald" size="sm">
                                        Trong DM
                                      </Badge>
                                    ) : inv.insuranceDiscount > 0 ? (
                                      <Badge variant="amber" size="sm">
                                        Ngoài DM
                                      </Badge>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="px-2 py-2.5 text-right text-emerald-700">{formatMoneyVN(bhytPay)}</td>
                                  <td className="px-4 py-2.5 text-right font-semibold">
                                    {formatMoneyVN(item.lineTotal - bhytPay)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className="border-t border-[#C7D6EA] bg-[#EDF3FB] font-bold">
                              <td className="px-4 py-2" colSpan={hasBhytCols ? 5 : 4}>
                                Cộng {inv.items.length} dòng · tổng {formatMoneyVN(inv.subtotal)}
                                {(inv.depositApplied ?? 0) > 0 &&
                                  ` · trừ tạm ứng ${formatMoneyVN(inv.depositApplied ?? 0)}`}
                              </td>
                              <td className="px-2 py-2 text-right text-emerald-700">
                                {formatMoneyVN(inv.insuranceDiscount)}
                              </td>
                              <td className="px-4 py-2 text-right text-[#1D5BB8]">{formatMoneyVN(inv.totalAmount)}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}

                    {inv.status === 'CANCELLED' && (
                      <div className="flex flex-wrap items-start gap-2 px-4 py-3 border-t border-[#EDF3FB] text-xs text-slate-700 bg-slate-50">
                        {(inv.refundAmount ?? 0) > 0 ? (
                          <RotateCcw className="h-4 w-4 shrink-0 text-rose-600" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-slate-500" />
                        )}
                        <span className="flex-1 min-w-[240px]">
                          {(inv.refundAmount ?? 0) > 0 ? (
                            <>
                              <strong className="text-rose-700">
                                Đã hoàn {formatCurrencyVND(inv.refundAmount ?? 0)}
                              </strong>
                              {inv.refundMethod && ` bằng ${METHOD_LABEL[inv.refundMethod]}`}
                            </>
                          ) : (
                            <strong>Đã hủy</strong>
                          )}
                          {inv.cancelledAt && ` · ${formatDateTimeVN(inv.cancelledAt)}`}
                          {inv.cancelReason && ` · Lý do: ${inv.cancelReason}`}
                          {inv.approvedBy && ` · Duyệt: ${inv.approvedBy}`}
                        </span>
                      </div>
                    )}

                    {inv.notes && inv.status !== 'CANCELLED' && (
                      <div className="px-4 py-2 border-t border-[#EDF3FB] text-xs text-slate-600">
                        Ghi chú: {inv.notes}
                      </div>
                    )}

                    {(pendingPayment || inv.status === 'PAID' || canCancelInvoice(inv)) && (
                      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-[#EDF3FB]">
                        {pendingPayment && (
                          <div className="flex-1 min-w-[240px] flex items-center gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
                            {pendingPayment.method === 'QR_TRANSFER' ? (
                              <QrCode className="h-4 w-4 shrink-0" />
                            ) : (
                              <Banknote className="h-4 w-4 shrink-0" />
                            )}
                            <span>
                              Người bệnh đã báo thanh toán{' '}
                              <strong>
                                {pendingPayment.method === 'QR_TRANSFER' ? 'chuyển khoản QR' : 'tiền mặt'}
                              </strong>
                              {pendingPayment.qrReference && ` · Mã CK: ${pendingPayment.qrReference}`} ·{' '}
                              {formatDateTimeVN(pendingPayment.createdAt)}
                            </span>
                          </div>
                        )}
                        {inv.status === 'PENDING_VERIFICATION' && (
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<XCircle className="h-4 w-4 text-rose-500" />}
                            onClick={() => setRejectTarget(inv)}
                          >
                            Từ chối
                          </Button>
                        )}
                        {canCancelInvoice(inv) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className={inv.status === 'PAID' ? 'ml-auto' : 'ml-auto text-rose-700'}
                            leftIcon={
                              inv.status === 'PAID' ? (
                                <Undo2 className="h-4 w-4 text-rose-600" />
                              ) : (
                                <XCircle className="h-4 w-4 text-rose-600" />
                              )
                            }
                            onClick={() => setCancelTarget(inv)}
                          >
                            {inv.status === 'PAID' ? 'Hoàn phí' : 'Hủy phiếu'}
                          </Button>
                        )}
                        {inv.status === 'PAID' && (
                          <Button
                            variant="outline"
                            size="sm"
                            className={canCancelInvoice(inv) ? '' : 'ml-auto'}
                            leftIcon={<Printer className="h-4 w-4" />}
                            onClick={() => window.print()}
                          >
                            In biên lai
                          </Button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}

              {checkedInvoices.some((i) => i.invoiceType === 'CLS_SERVICE') && (
                <div className="flex items-start gap-2 text-sm bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-amber-900">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>
                    Có phiếu chỉ định cận lâm sàng đang chờ thu. Thu xong thì khoa xét nghiệm và chẩn đoán
                    hình ảnh mới nhập được kết quả.
                  </span>
                </div>
              )}
            </>
          )}
        </section>

        {/* CỘT PHẢI: thu tiền */}
        {showPayPanel && (
          <aside
            aria-label="Thu tiền"
            className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card overflow-hidden lg:col-span-2 xl:col-span-1 xl:sticky xl:top-20"
          >
            <div className="p-4 border-b border-[#C7D6EA] space-y-1">
              <div className="flex justify-between text-sm text-slate-600">
                <span>Tổng chi phí</span>
                <span className="font-semibold">{formatMoneyVN(totals.subtotal)}</span>
              </div>
              {totals.bhyt > 0 && (
                <div className="flex justify-between text-sm text-emerald-700">
                  <span>Quỹ BHYT chi trả</span>
                  <span className="font-semibold">−{formatMoneyVN(totals.bhyt)}</span>
                </div>
              )}
              {totals.deposit > 0 && (
                <div className="flex justify-between text-sm text-[#1D5BB8]">
                  <span>Cấn trừ tạm ứng</span>
                  <span className="font-semibold">−{formatMoneyVN(totals.deposit)}</span>
                </div>
              )}
              <div className="pt-2 text-xs text-slate-600">
                Người bệnh cần nộp ({checkedInvoices.length} hóa đơn)
              </div>
              <div className="text-3xl font-extrabold text-[#1D5BB8] tracking-tight">
                {formatCurrencyVND(totals.due)}
              </div>
            </div>

            <div className="p-4 space-y-3.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">Hình thức</div>
              <div className="grid grid-cols-3 gap-2">
                {METHODS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setMethod(m.value)}
                    aria-pressed={method === m.value}
                    className={`h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      method === m.value
                        ? 'bg-[#DCEAFB] border border-[#1D5BB8] text-[#1D5BB8]'
                        : 'bg-white border border-[#C7D6EA] text-slate-600 hover:bg-[#EDF3FB]'
                    }`}
                  >
                    {m.icon}
                    {m.label}
                  </button>
                ))}
              </div>

              {method === 'COUNTER_CASH' && totals.due > 0 && (
                <>
                  <div>
                    <label htmlFor="cashier-tendered" className="block text-sm font-semibold text-slate-800 mb-1.5">
                      Khách đưa
                    </label>
                    <input
                      id="cashier-tendered"
                      inputMode="numeric"
                      value={tendered}
                      placeholder={formatMoneyVN(totals.due)}
                      onChange={(e) => {
                        const v = parseMoneyInput(e.target.value);
                        setTendered(v ? formatMoneyVN(v) : '');
                      }}
                      className="w-full h-12 rounded-xl border border-[#C7D6EA] bg-white px-3 text-right text-xl font-bold text-slate-900 focus:outline-none focus:border-[#1D5BB8] focus:ring-2 focus:ring-[#1D5BB8]/30"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTendered(formatMoneyVN(totals.due))}
                      className="h-9 rounded-lg border border-[#C7D6EA] bg-[#EDF3FB] hover:bg-[#DCEAFB] text-xs font-semibold text-slate-700"
                    >
                      Đủ tiền
                    </button>
                    {quickAmounts.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setTendered(formatMoneyVN(v))}
                        className="h-9 rounded-lg border border-[#C7D6EA] bg-[#EDF3FB] hover:bg-[#DCEAFB] text-xs font-semibold text-slate-700"
                      >
                        {formatMoneyVN(v / 1000)}k
                      </button>
                    ))}
                  </div>
                  {tendered !== '' && (
                    <div
                      className={`flex items-baseline justify-between rounded-xl px-3.5 py-2.5 ${
                        cashShort ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      <span className="text-sm font-semibold">{cashShort ? 'Còn thiếu' : 'Tiền thừa trả khách'}</span>
                      <span className="text-xl font-extrabold">{formatMoneyVN(Math.abs(change))}</span>
                    </div>
                  )}
                </>
              )}

              <Textarea
                label="Ghi chú thu ngân"
                placeholder="Ví dụ: Đã đối chiếu biên lai chuyển khoản / thu đủ tiền mặt..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
              />

              <Button
                variant="primary"
                className="w-full h-14 text-base"
                disabled={!checkedInvoices.length || cashShort}
                loading={submitting}
                leftIcon={<CheckCircle2 className="h-5 w-5" />}
                onClick={() => void handleCollect()}
              >
                Xác nhận đã thu {formatCurrencyVND(totals.due)}
                <kbd className="ml-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/20">F9</kbd>
              </Button>
            </div>

            <div className="px-4 py-2.5 border-t border-[#C7D6EA] text-[11px] text-slate-600 flex flex-wrap gap-3">
              <span>
                <kbd className="font-mono px-1 border border-[#C7D6EA] rounded bg-[#EDF3FB]">F2</kbd> tìm
              </span>
              <span>
                <kbd className="font-mono px-1 border border-[#C7D6EA] rounded bg-[#EDF3FB]">F5</kbd> làm mới
              </span>
              <span>
                <kbd className="font-mono px-1 border border-[#C7D6EA] rounded bg-[#EDF3FB]">F9</kbd> thu tiền
              </span>
            </div>
          </aside>
        )}
      </div>

      <CounterReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        onCreated={handleReceiptCreated}
      />
      <CancelInvoiceModal invoice={cancelTarget} onClose={() => setCancelTarget(null)} onDone={handleCancelDone} />

      {/* Từ chối yêu cầu thanh toán QR */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Từ chối Yêu cầu Thanh toán QR"
        description={rejectTarget ? `${rejectTarget.invoiceCode} • ${rejectTarget.patientName}` : undefined}
      >
        <form onSubmit={handleRejectPayment} className="space-y-4">
          <Textarea
            label="Lý do từ chối"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Đóng
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={Boolean(rejectTarget && processingId === rejectTarget.id)}
            >
              Xác nhận từ chối
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
