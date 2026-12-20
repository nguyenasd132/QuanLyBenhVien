import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BedDouble,
  HandCoins,
  Printer,
  RefreshCw,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import { cashierApi } from '@/lib/api';
import { matchesQuery } from '@/components/ui/SearchCombobox';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { formatCurrencyVND, formatDateTimeVN, INVOICE_TYPE_META, formatMoneyVN, parseMoneyInput } from '@/lib/format';
import type { InpatientStayDto, InpatientStayStatus, PaymentMethod } from '@/types';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  SearchCombobox,
  type SearchSuggestion,
  InvoiceStatusBadge,
  Spinner,
  Tabs,
  Textarea,
  useToast,
} from '@/components/ui';

const STAY_STATUS: Record<InpatientStayStatus, { label: string; variant: 'emerald' | 'amber' | 'slate' }> = {
  ACTIVE: { label: 'Đang nằm viện', variant: 'emerald' },
  DISCHARGED: { label: 'Đã ra viện · chờ quyết toán', variant: 'amber' },
  SETTLED: { label: 'Đã quyết toán', variant: 'slate' },
};

const REFUND_METHODS: Array<[PaymentMethod, string]> = [
  ['COUNTER_CASH', 'Tiền mặt'],
  ['QR_TRANSFER', 'Chuyển khoản'],
  ['CARD', 'Hoàn về thẻ'],
];


/** Phần trăm tạm ứng đã dùng: phần người bệnh trả / số đã tạm ứng */
const usagePercent = (s: InpatientStayDto) =>
  s.bill.depositPaid > 0 ? Math.round((s.bill.patientShare / s.bill.depositPaid) * 100) : null;

/**
 * Thu ngân nội trú, bố cục 3 cột:
 *  - Trái: danh sách đợt điều trị, thanh mức dùng tạm ứng (cảnh báo khi ≥ 80%).
 *  - Giữa: chi phí tạm tính theo dòng (BHYT theo dòng), tiền giường theo đoạn, lịch sử phiếu.
 *  - Phải: cấn trừ tạm ứng, lập tạm ứng bổ sung, hoàn tạm ứng dư.
 */
export const CashierInpatientPage: React.FC = () => {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<InpatientStayStatus | 'ALL'>('ACTIVE');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [searchParams, setSearchParams] = useSearchParams();

  // Mở từ Tìm nhanh (Ctrl + K): ?search=<mã đợt>
  useEffect(() => {
    const q = searchParams.get('search');
    if (q === null) return;
    setSearch(q);
    setStatusFilter('ALL');
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [stays, setStays] = useState<InpatientStayDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [depositAmount, setDepositAmount] = useState('');
  const [depositNotes, setDepositNotes] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('COUNTER_CASH');
  const [processing, setProcessing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStays(
        await cashierApi.getInpatientStays({
          status: statusFilter,
          search: debouncedSearch || undefined,
        })
      );
    } catch (err) {
      toast.error('Không thể tải danh sách nội trú', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  // Ưu tiên hiển thị đợt cần xử lý: chờ hoàn ứng, dùng gần hết tạm ứng
  const sorted = useMemo(() => {
    const score = (s: InpatientStayDto) => {
      if (s.refundStatus === 'PENDING') return 0;
      if (s.status === 'ACTIVE' && s.bill.depositPaid === 0) return 1;
      const u = usagePercent(s);
      if (u != null && u >= 80) return 2;
      return 3;
    };
    return [...stays].sort((a, b) => score(a) - score(b) || a.admittedAt.localeCompare(b.admittedAt));
  }, [stays]);

  /** Gợi ý thả xuống: đợt điều trị khớp từ khóa, kèm số dư tạm ứng */
  const staySuggestions = useMemo<SearchSuggestion[]>(() => {
    const q = search.trim();
    if (!q) return [];
    return sorted
      .filter((st) =>
        matchesQuery(q, st.stayCode, st.patientCode, st.patientName, st.patientPhone, st.currentBed, st.departmentName)
      )
      .map((st) => ({
        id: st.id,
        title: st.patientName,
        subtitle: [st.stayCode, st.patientCode, st.departmentName, st.currentBed && `Giường ${st.currentBed}`]
          .filter(Boolean)
          .join(' · '),
        meta: formatCurrencyVND(st.bill.depositPaid),
        tags:
          st.refundStatus === 'PENDING'
            ? [{ label: 'Chờ hoàn ứng', tone: 'rose' as const }]
            : st.status === 'ACTIVE'
              ? [{ label: 'Đang điều trị', tone: 'emerald' as const }]
              : [{ label: st.status === 'SETTLED' ? 'Đã quyết toán' : 'Đã ra viện', tone: 'slate' as const }],
        icon: <BedDouble />,
      }));
  }, [sorted, search]);

  const selected = useMemo(
    () => sorted.find((s) => s.id === selectedId) ?? null,
    [sorted, selectedId]
  );

  useEffect(() => {
    if (!sorted.length) {
      setSelectedId(null);
    } else if (!selectedId || !sorted.some((s) => s.id === selectedId)) {
      setSelectedId(sorted[0].id);
    }
  }, [sorted, selectedId]);

  useEffect(() => {
    if (!selected) return;
    const need = Math.max(0, selected.bill.balance);
    setDepositAmount(formatMoneyVN(Math.max(1000000, Math.ceil(need / 100000) * 100000)));
    setDepositNotes('');
    setRefundMethod('COUNTER_CASH');
  }, [selected]);

  const submitDeposit = async () => {
    if (!selected) return;
    const amount = parseMoneyInput(depositAmount);
    if (!amount || amount < 100000) {
      toast.error('Số tiền tạm ứng tối thiểu 100.000đ');
      return;
    }
    setProcessing(true);
    try {
      await cashierApi.addDeposit(selected.id, { amount, notes: depositNotes.trim() || undefined });
      toast.success(
        `Đã lập phiếu tạm ứng ${formatCurrencyVND(amount)}`,
        'Phiếu đang chờ thu ở Quầy thu, hoặc người bệnh trả qua VietQR.'
      );
      await load();
    } catch (err) {
      toast.error('Không thể lập phiếu tạm ứng', err instanceof Error ? err.message : undefined);
    } finally {
      setProcessing(false);
    }
  };

  const submitRefund = async () => {
    if (!selected) return;
    setProcessing(true);
    try {
      await cashierApi.refund(selected.id, { method: refundMethod });
      toast.success(`Đã hoàn ${formatCurrencyVND(selected.refundAmount)} cho ${selected.patientName}`);
      await load();
    } catch (err) {
      toast.error('Hoàn tạm ứng thất bại', err instanceof Error ? err.message : undefined);
    } finally {
      setProcessing(false);
    }
  };

  const b = selected?.bill;

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Tạm ứng & Quyết toán Nội trú
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Tiền giường tính theo ngày (ngày ra − ngày vào), BHYT trả theo từng dòng, tạm ứng cấn trừ khi ra viện.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            activeId={statusFilter}
            onChange={(id) => setStatusFilter(id as InpatientStayStatus | 'ALL')}
            items={[
              { id: 'ACTIVE', label: 'Đang nằm viện' },
              { id: 'DISCHARGED', label: 'Chờ quyết toán' },
              { id: 'SETTLED', label: 'Đã quyết toán' },
              { id: 'ALL', label: 'Tất cả' },
            ]}
          />
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>
            Làm mới
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_340px] gap-4 items-start">
        {/* TRÁI: danh sách đợt điều trị */}
        <section
          aria-label="Đợt điều trị nội trú"
          className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card overflow-hidden lg:sticky lg:top-20"
        >
          <div className="p-3 border-b border-[#C7D6EA]">
            <SearchCombobox
              placeholder="Mã đợt, mã BN, tên, SĐT..."
              value={search}
              onValueChange={setSearch}
              suggestions={staySuggestions}
              onSelect={(item) => setSelectedId(item.id)}
              onSubmit={() => sorted[0] && setSelectedId(sorted[0].id)}
            />
          </div>
          {loading ? (
            <div className="p-6">
              <Spinner label="Đang tải..." />
            </div>
          ) : sorted.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-600 space-y-3">
              <p>
                {search.trim() ? `Không có đợt điều trị khớp "${search.trim()}".` : 'Không có đợt điều trị nào.'}
              </p>
              {search.trim() && statusFilter !== 'ALL' && (
                <Button variant="outline" size="sm" onClick={() => setStatusFilter('ALL')}>
                  Tìm ở mọi trạng thái
                </Button>
              )}
            </div>
          ) : (
            <ol className="max-h-[calc(100vh-260px)] overflow-y-auto">
              {sorted.map((s) => {
                const active = s.id === selectedId;
                const u = usagePercent(s);
                const warn = u != null && u >= 80;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      data-testid={`cashier-stay-${s.stayCode}`}
                      onClick={() => setSelectedId(s.id)}
                      aria-current={active ? 'true' : undefined}
                      className={`w-full text-left px-3.5 py-3 border-t border-[#EDF3FB] border-l-4 transition-colors ${
                        active ? 'bg-[#EDF3FB] border-l-[#1D5BB8]' : 'border-l-transparent hover:bg-[#F8FBFF]'
                      }`}
                    >
                      <div className="font-bold text-sm text-slate-900">{s.patientName}</div>
                      <div className="text-xs text-slate-600">
                        <span className="font-mono">{s.stayCode}</span> · {s.departmentName}
                        {s.currentBed ? ` · Giường ${s.currentBed}` : ''}
                      </div>
                      {s.refundStatus === 'PENDING' ? (
                        <Badge variant="emerald" size="sm" className="mt-1.5">
                          Hoàn ứng {formatCurrencyVND(s.refundAmount)}
                        </Badge>
                      ) : s.status === 'ACTIVE' && s.bill.depositPaid === 0 ? (
                        <Badge variant="rose" size="sm" className="mt-1.5">
                          Chưa nộp tạm ứng
                        </Badge>
                      ) : u != null && s.status === 'ACTIVE' ? (
                        <>
                          <div className="mt-2 h-1.5 rounded-full bg-[#EDF3FB] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${warn ? 'bg-amber-500' : 'bg-[#1D5BB8]'}`}
                              style={{ width: `${Math.min(100, u)}%` }}
                            />
                          </div>
                          <div className={`mt-1 text-[11px] font-semibold ${warn ? 'text-amber-800' : 'text-slate-600'}`}>
                            Đã dùng {u}% tạm ứng{warn ? ' · cần ứng thêm' : ''}
                          </div>
                        </>
                      ) : (
                        <Badge variant={STAY_STATUS[s.status].variant} size="sm" className="mt-1.5">
                          {STAY_STATUS[s.status].label}
                        </Badge>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* GIỮA: chi phí */}
        <section aria-label="Chi phí đợt điều trị" className="min-w-0 space-y-4">
          {!selected || !b ? (
            <EmptyState
              icon={<BedDouble className="h-6 w-6" />}
              title="Không có đợt điều trị nào"
              description="Đợt nội trú được mở tự động khi điều dưỡng xếp giường cho bệnh nhân."
            />
          ) : (
            <>
              <div className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card p-4 flex flex-wrap items-center gap-3">
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold text-slate-900">{selected.patientName}</h3>
                  <p className="text-xs text-slate-600">
                    {selected.patientCode} · <span className="font-mono">{selected.stayCode}</span> ·{' '}
                    {selected.departmentName}
                    {selected.currentBed ? ` · Giường ${selected.currentBed}` : ''} · Vào{' '}
                    {formatDateTimeVN(selected.admittedAt)}
                    {selected.dischargedAt ? ` → Ra ${formatDateTimeVN(selected.dischargedAt)}` : ''} ·{' '}
                    {b.bedDays} ngày giường
                  </p>
                </div>
                <div className="ml-auto flex flex-wrap gap-2">
                  <Badge variant={STAY_STATUS[selected.status].variant}>{STAY_STATUS[selected.status].label}</Badge>
                  {selected.bhytCoverageRate > 0 ? (
                    <Badge variant="emerald">
                      <ShieldCheck className="h-3.5 w-3.5" /> BHYT {selected.bhytCoverageRate}%
                    </Badge>
                  ) : (
                    <Badge variant="slate">Không BHYT</Badge>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Tổng chi phí', value: b.subtotal, tone: 'text-slate-900' },
                  { label: 'Quỹ BHYT trả', value: b.insuranceDiscount, tone: 'text-emerald-700' },
                  { label: 'Người bệnh trả', value: b.patientShare, tone: 'text-slate-900' },
                  { label: 'Đã tạm ứng', value: b.depositPaid, tone: 'text-[#1D5BB8]' },
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card p-3.5">
                    <p className="text-[11px] uppercase font-bold text-slate-500">{k.label}</p>
                    <p className={`text-lg font-extrabold ${k.tone}`}>{formatCurrencyVND(k.value)}</p>
                  </div>
                ))}
              </div>

              {b.items.length > 0 && (
                <div className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card overflow-hidden">
                  <div className="px-4 py-3 bg-[#EDF3FB] border-b border-[#C7D6EA] font-bold text-sm text-slate-900">
                    Chi phí tạm tính ({b.items.length} dòng)
                  </div>
                  <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                    <table className="w-full text-sm min-w-[600px]">
                      <thead className="sticky top-0 bg-[#F8FBFF]">
                        <tr className="text-[11px] uppercase tracking-wide text-slate-600">
                          <th scope="col" className="text-left font-semibold px-4 py-2 w-[40%]">Dịch vụ / thuốc</th>
                          <th scope="col" className="text-right font-semibold px-2 py-2">SL</th>
                          <th scope="col" className="text-right font-semibold px-2 py-2">Thành tiền</th>
                          <th scope="col" className="text-center font-semibold px-2 py-2">Phạm vi</th>
                          <th scope="col" className="text-right font-semibold px-2 py-2">BHYT trả</th>
                          <th scope="col" className="text-right font-semibold px-4 py-2">BN trả</th>
                        </tr>
                      </thead>
                      <tbody>
                        {b.items.map((it, idx) => {
                          const bhyt = it.bhytPayAmount ?? 0;
                          return (
                            <tr key={it.id || idx} className="border-t border-[#EDF3FB]">
                              <td className="px-4 py-2 text-slate-900">{it.description}</td>
                              <td className="px-2 py-2 text-right">{it.quantity}</td>
                              <td className="px-2 py-2 text-right">{formatMoneyVN(it.lineTotal)}</td>
                              <td className="px-2 py-2 text-center">
                                {it.bhytCovered ? (
                                  <Badge variant="emerald" size="sm">Trong DM</Badge>
                                ) : selected.bhytCoverageRate > 0 ? (
                                  <Badge variant="amber" size="sm">Ngoài DM</Badge>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="px-2 py-2 text-right text-emerald-700">{formatMoneyVN(bhyt)}</td>
                              <td className="px-4 py-2 text-right font-semibold">{formatMoneyVN(it.lineTotal - bhyt)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-[#C7D6EA] bg-[#EDF3FB] font-bold">
                          <td className="px-4 py-2" colSpan={2}>Cộng</td>
                          <td className="px-2 py-2 text-right">{formatMoneyVN(b.subtotal)}</td>
                          <td className="px-2 py-2" />
                          <td className="px-2 py-2 text-right text-emerald-700">{formatMoneyVN(b.insuranceDiscount)}</td>
                          <td className="px-4 py-2 text-right text-[#1D5BB8]">{formatMoneyVN(b.patientShare)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4">
                {selected.bedSegments.length > 0 && (
                  <div className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card p-4">
                    <h4 className="font-bold text-sm text-slate-900 mb-2">Tiền giường theo đoạn</h4>
                    <ul className="space-y-1.5 text-xs text-slate-700">
                      {selected.bedSegments.map((seg) => (
                        <li key={`${seg.bedId}-${seg.from}`} className="flex justify-between gap-2">
                          <span>
                            Giường {seg.bedNumber} · {seg.roomName}
                            <span className="block text-slate-500">
                              {formatDateTimeVN(seg.from)} → {seg.to ? formatDateTimeVN(seg.to) : 'nay'}
                            </span>
                          </span>
                          <span className="font-semibold text-right shrink-0">
                            {seg.days} ngày × {formatMoneyVN(seg.dailyRate)}
                            {seg.bhytDailyRate != null && (
                              <span className="block text-emerald-700">BHYT {formatMoneyVN(seg.bhytDailyRate)}/ngày</span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {selected.invoices.length > 0 && (
                  <div className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card p-4">
                    <h4 className="font-bold text-sm text-slate-900 mb-2">Phiếu tạm ứng và hóa đơn</h4>
                    <ul className="space-y-2 text-xs">
                      {selected.invoices.map((inv) => (
                        <li key={inv.id} className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900">{inv.invoiceCode}</span>
                          <span className="text-slate-600">{INVOICE_TYPE_META[inv.invoiceType].label}</span>
                          <InvoiceStatusBadge status={inv.status} />
                          <span className="ml-auto font-bold text-slate-900">{formatCurrencyVND(inv.totalAmount)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* PHẢI: cấn trừ và thao tác */}
        {selected && b && (
          <aside
            aria-label="Cấn trừ tạm ứng"
            className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card overflow-hidden lg:col-span-2 xl:col-span-1 xl:sticky xl:top-20"
          >
            <div className="p-4 border-b border-[#C7D6EA] space-y-1.5 text-sm">
              <h3 className="font-bold text-slate-900 mb-1">Cấn trừ tạm ứng</h3>
              <div className="flex justify-between text-slate-700">
                <span>Người bệnh phải trả</span>
                <span className="font-semibold">{formatMoneyVN(b.patientShare)}</span>
              </div>
              <div className="flex justify-between text-[#1D5BB8]">
                <span>Đã tạm ứng</span>
                <span className="font-semibold">−{formatMoneyVN(b.depositPaid)}</span>
              </div>
              {b.depositPending > 0 && (
                <div className="flex justify-between text-amber-800 text-xs">
                  <span>Phiếu tạm ứng chưa thu</span>
                  <span className="font-semibold">{formatMoneyVN(b.depositPending)}</span>
                </div>
              )}
              <div
                className={`mt-2 rounded-xl px-3.5 py-3 ${
                  b.balance > 0 ? 'bg-rose-50 border border-rose-200' : 'bg-emerald-50 border border-emerald-200'
                }`}
              >
                <div className={`text-xs font-semibold ${b.balance > 0 ? 'text-rose-800' : 'text-emerald-800'}`}>
                  {b.balance > 0 ? 'Còn phải nộp' : selected.status === 'ACTIVE' ? 'Tạm ứng còn dư' : 'Hoàn lại người bệnh'}
                </div>
                <div className={`text-2xl font-extrabold ${b.balance > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {formatCurrencyVND(Math.abs(b.balance))}
                </div>
              </div>
            </div>

            <div className="p-4 space-y-3">
              {selected.refundStatus === 'PENDING' && (
                <>
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">Hoàn qua</div>
                  <div className="grid grid-cols-3 gap-2">
                    {REFUND_METHODS.map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={refundMethod === value}
                        onClick={() => setRefundMethod(value)}
                        className={`h-11 rounded-xl border text-xs font-bold transition-colors ${
                          refundMethod === value
                            ? 'bg-[#DCEAFB] border-[#1D5BB8] text-[#1D5BB8]'
                            : 'bg-white border-[#C7D6EA] text-slate-600 hover:bg-[#EDF3FB]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <Button
                    variant="success"
                    className="w-full h-12"
                    loading={processing}
                    leftIcon={<Undo2 className="h-4 w-4" />}
                    onClick={() => void submitRefund()}
                  >
                    Xác nhận đã hoàn {formatCurrencyVND(selected.refundAmount)}
                  </Button>
                </>
              )}

              {selected.status === 'ACTIVE' && (
                <>
                  {usagePercent(selected) != null && (usagePercent(selected) ?? 0) >= 80 && (
                    <div className="flex items-start gap-2 text-xs bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-amber-900">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Chi phí đã dùng {usagePercent(selected)}% tạm ứng, nên báo người nhà ứng thêm.
                    </div>
                  )}
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">Tạm ứng bổ sung</div>
                  <Input
                    label="Số tiền (đồng)"
                    inputMode="numeric"
                    value={depositAmount}
                    onChange={(e) => {
                      const v = parseMoneyInput(e.target.value);
                      setDepositAmount(v ? formatMoneyVN(v) : '');
                    }}
                    leftIcon={<HandCoins className="h-4 w-4" />}
                  />
                  <div className="grid grid-cols-3 gap-1.5">
                    {[1000000, 2000000, 5000000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setDepositAmount(formatMoneyVN(v))}
                        className="h-9 rounded-lg border border-[#C7D6EA] bg-[#EDF3FB] hover:bg-[#DCEAFB] text-xs font-semibold text-slate-700"
                      >
                        {formatMoneyVN(v / 1000000)} triệu
                      </button>
                    ))}
                  </div>
                  <Textarea
                    label="Ghi chú"
                    placeholder="Ví dụ: Bổ sung tạm ứng trước phẫu thuật"
                    value={depositNotes}
                    onChange={(e) => setDepositNotes(e.target.value)}
                    rows={2}
                  />
                  <Button className="w-full h-12" loading={processing} onClick={() => void submitDeposit()}>
                    Lập phiếu tạm ứng
                  </Button>
                  <p className="text-[11px] text-slate-600">
                    Phiếu sẽ hiện ở <Link to="/cashier" className="text-[#1D5BB8] font-semibold">Quầy thu</Link> để thu tiền.
                  </p>
                </>
              )}

              {selected.status !== 'ACTIVE' && b.balance > 0 && (
                <p className="text-sm text-slate-700">
                  Hóa đơn quyết toán đang chờ thu ở{' '}
                  <Link to="/cashier" className="text-[#1D5BB8] font-semibold">Quầy thu</Link>.
                </p>
              )}

              <Button
                variant="outline"
                className="w-full"
                leftIcon={<Printer className="h-4 w-4" />}
                onClick={() => window.print()}
              >
                In bảng kê chi phí
              </Button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
