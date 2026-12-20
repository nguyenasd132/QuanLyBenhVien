import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Banknote, CreditCard, Printer, QrCode, RefreshCw } from 'lucide-react';
import { normalizeVi } from '@/lib/fuzzy';
import { cashierApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { formatCurrencyVND, INVOICE_TYPE_META, formatMoneyVN, parseMoneyInput } from '@/lib/format';
import type { InvoiceDto, InvoiceType, PaymentMethod } from '@/types';
import { Badge, Button, Input, SearchCombobox, Spinner, useToast } from '@/components/ui';

/**
 * Kết ca thu ngân: tổng hợp các giao dịch đã xác nhận trong ngày theo hình thức và loại hóa đơn,
 * kiểm đếm tiền mặt theo mệnh giá và so với sổ thu.
 * Hoàn phí trong ngày được ghi thành dòng chi (số âm) và trừ vào đúng hình thức đã hoàn.
 * Số liệu tính ở trình duyệt từ danh sách hóa đơn đã thu và đã hủy/hoàn; biên bản chốt ca chưa được lưu lên máy chủ.
 */

const DENOMINATIONS = [500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000];
const METHOD_META: Record<PaymentMethod, { label: string; icon: React.ReactNode }> = {
  COUNTER_CASH: { label: 'Tiền mặt', icon: <Banknote className="h-4 w-4" /> },
  QR_TRANSFER: { label: 'Chuyển khoản / VietQR', icon: <QrCode className="h-4 w-4" /> },
  CARD: { label: 'Thẻ POS', icon: <CreditCard className="h-4 w-4" /> },
};

const todayKey = () => new Date().toLocaleDateString('sv-SE');
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('sv-SE');

interface Txn {
  id: string;
  /** IN: thu tiền; OUT: hoàn phí (amount âm) */
  kind: 'IN' | 'OUT';
  note?: string;
  invoiceCode: string;
  invoiceType: InvoiceType;
  patientName: string;
  amount: number;
  method: PaymentMethod;
  confirmedAt: string;
  confirmedBy: string | null;
}

export const CashierShiftPage: React.FC = () => {
  const toast = useToast();
  const { user } = useAuth();
  const [invoices, setInvoices] = useState<InvoiceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyMine, setOnlyMine] = useState(true);
  const [openingFloat, setOpeningFloat] = useState('2.000.000');
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerFilter, setLedgerFilter] = useState<'ALL' | PaymentMethod | 'REFUND'>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Hóa đơn đã hoàn phí chuyển sang CANCELLED nhưng khoản thu ban đầu vẫn thuộc sổ thu trong ngày
      const [paid, cancelled] = await Promise.all([
        cashierApi.getInvoices({ status: 'PAID' }),
        cashierApi.getInvoices({ status: 'CANCELLED' }),
      ]);
      setInvoices([...paid, ...cancelled]);
    } catch (err) {
      toast.error('Không thể tải giao dịch trong ca', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const txns = useMemo<Txn[]>(() => {
    const today = todayKey();
    const list: (Txn & { mine: boolean })[] = [];
    invoices.forEach((inv) => {
      inv.payments
        ?.filter((p) => p.status === 'CONFIRMED' && p.confirmedAt && dayKey(p.confirmedAt) === today)
        .forEach((p) =>
          list.push({
            id: p.id,
            kind: 'IN',
            mine: p.confirmedByNurseName === user?.fullName,
            invoiceCode: inv.invoiceCode,
            invoiceType: inv.invoiceType,
            patientName: inv.patientName,
            amount: p.amount,
            method: p.method,
            confirmedAt: p.confirmedAt as string,
            confirmedBy: p.confirmedByNurseName,
          })
        );
      if ((inv.refundAmount ?? 0) > 0 && inv.refundedAt && dayKey(inv.refundedAt) === today) {
        list.push({
          id: `refund-${inv.id}`,
          kind: 'OUT',
          mine: Boolean(user?.id && inv.cancelledByUserId === user.id),
          invoiceCode: inv.invoiceCode,
          invoiceType: inv.invoiceType,
          patientName: inv.patientName,
          amount: -(inv.refundAmount ?? 0),
          method: inv.refundMethod ?? 'COUNTER_CASH',
          confirmedAt: inv.refundedAt,
          confirmedBy: null,
          note: [inv.cancelReason, inv.approvedBy && `Duyệt: ${inv.approvedBy}`].filter(Boolean).join(' · '),
        });
      }
    });
    const visible = onlyMine && user ? list.filter((t) => t.mine) : list;
    return visible.sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));
  }, [invoices, onlyMine, user]);

  const refundTotal = txns.filter((t) => t.kind === 'OUT').reduce((s, t) => s - t.amount, 0);
  const refundCount = txns.filter((t) => t.kind === 'OUT').length;

  const byMethod = useMemo(() => {
    const m: Record<PaymentMethod, { total: number; count: number }> = {
      COUNTER_CASH: { total: 0, count: 0 },
      QR_TRANSFER: { total: 0, count: 0 },
      CARD: { total: 0, count: 0 },
    };
    txns.forEach((t) => {
      m[t.method].total += t.amount;
      if (t.kind === 'IN') m[t.method].count += 1;
    });
    return m;
  }, [txns]);

  const byType = useMemo(() => {
    const m = new Map<InvoiceType, number>();
    txns.forEach((t) => m.set(t.invoiceType, (m.get(t.invoiceType) ?? 0) + t.amount));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [txns]);

  /** Lọc sổ thu để đối chiếu từng giao dịch (không ảnh hưởng số tổng) */
  const ledgerRows = useMemo(() => {
    const q = normalizeVi(ledgerSearch);
    return txns.filter((t) => {
      if (ledgerFilter === 'REFUND' && t.kind !== 'OUT') return false;
      if (ledgerFilter !== 'ALL' && ledgerFilter !== 'REFUND' && t.method !== ledgerFilter) return false;
      if (!q) return true;
      return normalizeVi(`${t.invoiceCode} ${t.patientName} ${t.amount} ${Math.abs(t.amount)}`).includes(q);
    });
  }, [txns, ledgerSearch, ledgerFilter]);
  const ledgerSum = ledgerRows.reduce((sum, t) => sum + t.amount, 0);

  const grandTotal = txns.reduce((s, t) => s + t.amount, 0);
  const counted = DENOMINATIONS.reduce((s, d) => s + d * (Number(counts[d]) || 0), 0);
  const expectedCash = parseMoneyInput(openingFloat) + byMethod.COUNTER_CASH.total;
  const cashDiff = counted - expectedCash;
  const hasCount = Object.values(counts).some((v) => Number(v) > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">Kết ca & Đối soát</h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Ngày {new Date().toLocaleDateString('vi-VN')} · {user?.fullName ?? 'Thu ngân'} ·{' '}
            {txns.length - refundCount} giao dịch thu
            {refundCount > 0 && `, ${refundCount} lần hoàn phí (${formatCurrencyVND(refundTotal)})`} · thực thu{' '}
            {formatCurrencyVND(grandTotal)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#1D5BB8]"
              checked={onlyMine}
              onChange={(e) => setOnlyMine(e.target.checked)}
            />
            Chỉ giao dịch của tôi
          </label>
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>
            Làm mới
          </Button>
          <Button variant="outline" size="sm" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
            In biên bản
          </Button>
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang tổng hợp giao dịch..." />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
          <div className="min-w-0 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(Object.keys(METHOD_META) as PaymentMethod[]).map((m) => (
                <div key={m} className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                    <span className="text-[#1D5BB8]">{METHOD_META[m].icon}</span>
                    {METHOD_META[m].label}
                  </div>
                  <div className="text-xl font-extrabold text-slate-900 mt-1">{formatCurrencyVND(byMethod[m].total)}</div>
                  <div className="text-xs text-slate-600">
                    {byMethod[m].count} giao dịch
                    {txns.some((t) => t.kind === 'OUT' && t.method === m) && ' · đã trừ hoàn phí'}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card p-4">
              <h3 className="font-bold text-sm text-slate-900 mb-3">Thu theo loại</h3>
              {byType.length === 0 ? (
                <p className="text-sm text-slate-600">Chưa có giao dịch nào trong ngày.</p>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  {byType.map(([type, total]) => (
                    <div key={type}>
                      <div className="text-xs text-slate-600">{INVOICE_TYPE_META[type].label}</div>
                      <div className="font-bold text-slate-900">{formatMoneyVN(total)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card overflow-hidden">
              <div className="px-4 py-3 bg-[#EDF3FB] border-b border-[#C7D6EA] flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm text-slate-900 mr-auto">
                  Sổ thu trong ngày
                  {(ledgerSearch || ledgerFilter !== 'ALL') && (
                    <span className="font-normal text-slate-600">
                      {' '}
                      · {ledgerRows.length}/{txns.length} dòng · {formatMoneyVN(ledgerSum)}
                    </span>
                  )}
                </span>
                <div className="flex flex-wrap gap-1" role="group" aria-label="Lọc sổ thu">
                  {(
                    [
                      ['ALL', 'Tất cả'],
                      ['COUNTER_CASH', 'Tiền mặt'],
                      ['QR_TRANSFER', 'Chuyển khoản'],
                      ['CARD', 'Thẻ'],
                      ['REFUND', 'Hoàn phí'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={ledgerFilter === id}
                      onClick={() => setLedgerFilter(id)}
                      className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                        ledgerFilter === id
                          ? 'bg-[#1D5BB8] border-[#1D5BB8] text-white'
                          : 'bg-white border-[#C7D6EA] text-slate-700 hover:bg-[#DCEAFB]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <SearchCombobox
                  size="sm"
                  className="sm:w-64"
                  value={ledgerSearch}
                  onValueChange={setLedgerSearch}
                  placeholder="Mã HĐ, tên BN, số tiền..."
                  aria-label="Tìm trong sổ thu"
                  suggestions={ledgerRows.slice(0, 8).map((t) => ({
                    id: t.id,
                    title: `${t.invoiceCode} · ${t.patientName}`,
                    subtitle: `${new Date(t.confirmedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} · ${METHOD_META[t.method].label}${t.kind === 'OUT' ? ' · Hoàn phí' : ''}`,
                    meta: t.kind === 'OUT' ? `−${formatMoneyVN(-t.amount)}` : formatMoneyVN(t.amount),
                  }))}
                  onSelect={(item) => {
                    const t = ledgerRows.find((x) => x.id === item.id);
                    if (t) setLedgerSearch(t.invoiceCode);
                  }}
                />
              </div>
              <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-sm min-w-[620px]">
                  <thead className="sticky top-0 bg-[#F8FBFF]">
                    <tr className="text-[11px] uppercase tracking-wide text-slate-600">
                      <th scope="col" className="text-left font-semibold px-4 py-2">Giờ</th>
                      <th scope="col" className="text-left font-semibold px-2 py-2">Hóa đơn</th>
                      <th scope="col" className="text-left font-semibold px-2 py-2">Người bệnh</th>
                      <th scope="col" className="text-left font-semibold px-2 py-2">Hình thức</th>
                      <th scope="col" className="text-right font-semibold px-4 py-2">Số tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerRows.map((t) => (
                      <tr key={t.id} className={`border-t border-[#EDF3FB] ${t.kind === 'OUT' ? 'bg-rose-50/60' : ''}`}>
                        <td className="px-4 py-2 text-slate-600 whitespace-nowrap">
                          {new Date(t.confirmedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-2 py-2">
                          <span className="font-mono font-semibold text-slate-900">{t.invoiceCode}</span>
                          <span className="block text-[11px] text-slate-600">
                            {t.kind === 'OUT' ? (
                              <span className="text-rose-700 font-semibold">Hoàn phí{t.note && ` · ${t.note}`}</span>
                            ) : (
                              INVOICE_TYPE_META[t.invoiceType].label
                            )}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-slate-900">{t.patientName}</td>
                        <td className="px-2 py-2">
                          <Badge variant={t.method === 'COUNTER_CASH' ? 'slate' : 'blue'} size="sm">
                            {METHOD_META[t.method].label}
                          </Badge>
                        </td>
                        <td
                          className={`px-4 py-2 text-right font-bold ${t.kind === 'OUT' ? 'text-rose-700' : 'text-slate-900'}`}
                        >
                          {t.kind === 'OUT' ? `−${formatMoneyVN(-t.amount)}` : formatMoneyVN(t.amount)}
                        </td>
                      </tr>
                    ))}
                    {ledgerRows.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-600">
                          {txns.length === 0
                            ? 'Chưa có giao dịch nào được xác nhận hôm nay.'
                            : 'Không có giao dịch khớp bộ lọc.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <aside
            aria-label="Kiểm đếm tiền mặt"
            className="bg-white border border-[#C7D6EA] rounded-2xl shadow-card p-4 space-y-3 xl:sticky xl:top-20"
          >
            <h3 className="font-bold text-slate-900">Kiểm đếm tiền mặt</h3>
            <Input
              label="Quỹ đầu ca"
              inputMode="numeric"
              value={openingFloat}
              onChange={(e) => {
                const v = parseMoneyInput(e.target.value);
                setOpeningFloat(v ? formatMoneyVN(v) : '');
              }}
            />
            <div className="space-y-1.5">
              {DENOMINATIONS.map((d) => (
                <div key={d} className="flex items-center gap-2 text-sm">
                  <span className="w-20 font-semibold text-slate-700">{formatMoneyVN(d)}</span>
                  <span className="text-slate-400">×</span>
                  <input
                    inputMode="numeric"
                    aria-label={`Số tờ ${formatMoneyVN(d)}`}
                    value={counts[d] ?? ''}
                    onChange={(e) => setCounts((c) => ({ ...c, [d]: e.target.value.replace(/[^\d]/g, '') }))}
                    className="w-16 h-9 rounded-lg border border-[#C7D6EA] text-center focus:outline-none focus:border-[#1D5BB8] focus:ring-2 focus:ring-[#1D5BB8]/30"
                  />
                  <span className="ml-auto font-semibold text-slate-900">
                    {formatMoneyVN(d * (Number(counts[d]) || 0))}
                  </span>
                </div>
              ))}
            </div>
            <div className="border-t border-[#C7D6EA] pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-700">
                <span>Sổ quỹ (đầu ca + thu − hoàn tiền mặt)</span>
                <span className="font-semibold">{formatMoneyVN(expectedCash)}</span>
              </div>
              <div className="flex justify-between font-bold text-slate-900">
                <span>Thực tế trong két</span>
                <span>{formatMoneyVN(counted)}</span>
              </div>
            </div>
            {hasCount && (
              <div
                className={`rounded-xl px-3.5 py-3 ${
                  cashDiff === 0
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border border-amber-200 text-amber-900'
                }`}
              >
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  {cashDiff !== 0 && <AlertTriangle className="h-4 w-4" />}
                  {cashDiff === 0 ? 'Khớp sổ thu' : cashDiff > 0 ? 'Thừa so với sổ' : 'Thiếu so với sổ'}
                </div>
                <div className="text-xl font-extrabold">{formatMoneyVN(Math.abs(cashDiff))}</div>
              </div>
            )}
            <div className="flex justify-between text-sm text-slate-700">
              <span>Nộp quỹ (giữ lại quỹ đầu ca)</span>
              <span className="font-semibold">{formatMoneyVN(Math.max(0, counted - parseMoneyInput(openingFloat)))}</span>
            </div>
            <Button
              className="w-full h-12"
              leftIcon={<Printer className="h-4 w-4" />}
              disabled={!hasCount}
              onClick={() => window.print()}
            >
              Chốt ca & in biên bản nộp quỹ
            </Button>
            <p className="text-[11px] text-slate-600">
              Chuyển khoản và POS cần đối chiếu với sao kê ngân hàng và máy POS. Hoàn phí hóa đơn đã được trừ;
              hoàn tạm ứng dư khi ra viện (màn hình Nội trú) chưa được trừ ở đây.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
};
