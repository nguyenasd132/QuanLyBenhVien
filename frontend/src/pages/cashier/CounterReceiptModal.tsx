import React, { useEffect, useMemo, useState } from 'react';
import { BedDouble, Minus, Plus, Search, ShieldCheck, Stethoscope, Trash2, UserRound } from 'lucide-react';
import { cashierApi } from '@/lib/api';
import { formatCurrencyVND, formatMoneyVN, parseMoneyInput } from '@/lib/format';
import type { CashierPatientDto, CashierServiceDto, InvoiceDto } from '@/types';
import { Badge, Button, Input, Modal, Spinner, Textarea, useToast } from '@/components/ui';

/**
 * Lập phiếu thu tại quầy:
 *  - Dịch vụ lẻ trong danh mục (người bệnh tự yêu cầu, không qua bác sĩ chỉ định), BHYT theo từng dòng.
 *  - Phiếu tạm ứng cho đợt điều trị nội trú đang mở.
 * Phiếu lập xong ở trạng thái chưa thu và hiện ngay trong hàng đợi để thu tiền.
 */

type Kind = 'SERVICE' | 'DEPOSIT';

interface CartLine {
  service: CashierServiceDto;
  quantity: number;
}


const CATEGORY_LABEL: Record<string, string> = {
  CONSULTATION: 'Khám',
  LAB_TEST: 'Xét nghiệm',
  IMAGING: 'CĐHA',
  PROCEDURE: 'Thủ thuật',
};

export interface CounterReceiptModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (invoice: InvoiceDto) => void;
}

export const CounterReceiptModal: React.FC<CounterReceiptModalProps> = ({ open, onClose, onCreated }) => {
  const toast = useToast();

  const [patientQuery, setPatientQuery] = useState('');
  const [patients, setPatients] = useState<CashierPatientDto[]>([]);
  const [searchingPatients, setSearchingPatients] = useState(false);
  const [patient, setPatient] = useState<CashierPatientDto | null>(null);

  const [kind, setKind] = useState<Kind>('SERVICE');
  const [serviceQuery, setServiceQuery] = useState('');
  const [services, setServices] = useState<CashierServiceDto[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [applyBhyt, setApplyBhyt] = useState(true);

  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Mở lại modal thì bắt đầu phiếu mới
  useEffect(() => {
    if (!open) return;
    setPatientQuery('');
    setPatients([]);
    setPatient(null);
    setKind('SERVICE');
    setServiceQuery('');
    setCart([]);
    setApplyBhyt(true);
    setAmount('');
    setNotes('');
  }, [open]);

  // Tìm người bệnh (chờ người dùng gõ xong 300ms)
  useEffect(() => {
    if (!open || patient) return;
    const q = patientQuery.trim();
    if (q.length < 2) {
      setPatients([]);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setSearchingPatients(true);
      try {
        const data = await cashierApi.searchPatients(q);
        if (!cancelled) setPatients(data);
      } catch (err) {
        if (!cancelled) toast.error('Không tìm được người bệnh', err instanceof Error ? err.message : undefined);
      } finally {
        if (!cancelled) setSearchingPatients(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, patient, patientQuery, toast]);

  // Danh mục dịch vụ
  useEffect(() => {
    if (!open || !patient || kind !== 'SERVICE') return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setLoadingServices(true);
      try {
        const data = await cashierApi.getServices(serviceQuery.trim() || undefined);
        if (!cancelled) setServices(data);
      } catch (err) {
        if (!cancelled) toast.error('Không tải được danh mục dịch vụ', err instanceof Error ? err.message : undefined);
      } finally {
        if (!cancelled) setLoadingServices(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, patient, kind, serviceQuery, toast]);

  const selectPatient = (p: CashierPatientDto) => {
    setPatient(p);
    setKind('SERVICE');
    setCart([]);
  };

  const addService = (s: CashierServiceDto) =>
    setCart((prev) => {
      const found = prev.find((l) => l.service.id === s.id);
      if (found) return prev.map((l) => (l.service.id === s.id ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l));
      return [...prev, { service: s, quantity: 1 }];
    });
  const setQty = (id: string, quantity: number) =>
    setCart((prev) =>
      quantity <= 0
        ? prev.filter((l) => l.service.id !== id)
        : prev.map((l) => (l.service.id === id ? { ...l, quantity: Math.min(50, quantity) } : l))
    );

  const bhytActive = Boolean(patient?.bhytValid && applyBhyt);
  const rate = patient?.bhytCoverageRate ?? 0;

  /** Ước tính theo đúng quy tắc của máy chủ: BHYT chỉ trả trên dòng trong danh mục, theo giá BHYT */
  const preview = useMemo(() => {
    const lines = cart.map((l) => {
      const total = l.service.unitPrice * l.quantity;
      const bhytBase = (l.service.bhytPrice ?? l.service.unitPrice) * l.quantity;
      const bhytPay = bhytActive && l.service.bhytCovered ? Math.round((bhytBase * rate) / 100) : 0;
      return { ...l, total, bhytPay, patientPay: total - bhytPay };
    });
    return {
      lines,
      subtotal: lines.reduce((s, l) => s + l.total, 0),
      bhyt: lines.reduce((s, l) => s + l.bhytPay, 0),
      due: lines.reduce((s, l) => s + l.patientPay, 0),
    };
  }, [cart, bhytActive, rate]);

  const depositAmount = parseMoneyInput(amount);
  const canSubmit =
    Boolean(patient) &&
    (kind === 'SERVICE' ? cart.length > 0 : Boolean(patient?.activeStay) && depositAmount >= 100_000);

  const submit = async () => {
    if (!patient || !canSubmit) return;
    setSubmitting(true);
    try {
      const invoice =
        kind === 'SERVICE'
          ? await cashierApi.createInvoice({
              kind: 'SERVICE',
              patientId: patient.id,
              items: cart.map((l) => ({ serviceId: l.service.id, quantity: l.quantity })),
              applyBhyt,
              notes: notes.trim() || undefined,
            })
          : await cashierApi.createInvoice({
              kind: 'DEPOSIT',
              patientId: patient.id,
              amount: depositAmount,
              notes: notes.trim() || undefined,
            });
      toast.success(
        `Đã lập phiếu ${invoice.invoiceCode}`,
        invoice.status === 'PAID'
          ? 'Quỹ BHYT chi trả toàn bộ, không cần thu thêm.'
          : `Cần thu ${formatCurrencyVND(invoice.totalAmount)}. Phiếu đã có trong hàng đợi.`
      );
      onCreated(invoice);
    } catch (err) {
      toast.error('Không lập được phiếu thu', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSubmitting(false);
    }
  };

  const tabBtn = (id: Kind, label: string, icon: React.ReactNode, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setKind(id)}
      aria-pressed={kind === id}
      className={`flex-1 h-11 rounded-xl text-sm font-bold flex items-center justify-center gap-2 border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        kind === id
          ? 'bg-[#DCEAFB] border-[#1D5BB8] text-[#1D5BB8]'
          : 'bg-white border-[#C7D6EA] text-slate-600 hover:bg-[#EDF3FB]'
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="2xl"
      title="Lập phiếu thu tại quầy"
      description="Dịch vụ lẻ người bệnh tự yêu cầu, hoặc tạm ứng cho đợt điều trị nội trú."
      footer={
        <div className="flex flex-wrap items-center justify-end gap-3 w-full">
          {patient && kind === 'SERVICE' && cart.length > 0 && (
            <span className="mr-auto text-sm text-slate-600">
              Người bệnh trả <strong className="text-[#1D5BB8] text-base">{formatCurrencyVND(preview.due)}</strong>
              {preview.bhyt > 0 && <> · BHYT trả {formatMoneyVN(preview.bhyt)} (ước tính)</>}
            </span>
          )}
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
          <Button variant="primary" disabled={!canSubmit} loading={submitting} onClick={() => void submit()}>
            Lập phiếu
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Bước 1: người bệnh */}
        {!patient ? (
          <div className="space-y-2">
            <Input
              autoFocus
              label="Người bệnh"
              placeholder="Mã BN, họ tên, số điện thoại, CCCD hoặc số thẻ BHYT"
              value={patientQuery}
              onChange={(e) => setPatientQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
            {searchingPatients ? (
              <Spinner label="Đang tìm..." />
            ) : patientQuery.trim().length >= 2 && patients.length === 0 ? (
              <p className="text-sm text-slate-600 px-1">Không tìm thấy người bệnh phù hợp.</p>
            ) : (
              <ul className="border border-[#C7D6EA] rounded-xl divide-y divide-[#EDF3FB] max-h-72 overflow-y-auto empty:hidden">
                {patients.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => selectPatient(p)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-[#EDF3FB] flex flex-wrap items-center gap-x-3 gap-y-1"
                    >
                      <span className="font-bold text-slate-900">{p.fullName}</span>
                      <span className="text-xs text-slate-600">
                        {p.patientCode}
                        {p.phone && ` · ${p.phone}`}
                        {p.dateOfBirth && ` · ${p.dateOfBirth.split('-').reverse().join('/')}`}
                      </span>
                      <span className="ml-auto flex gap-1.5">
                        {p.activeStay && (
                          <Badge variant="violet" size="sm">
                            Nội trú {p.activeStay.stayCode}
                          </Badge>
                        )}
                        {p.bhytValid ? (
                          <Badge variant="emerald" size="sm">
                            BHYT {p.bhytCoverageRate}%
                          </Badge>
                        ) : p.insuranceNumber ? (
                          <Badge variant="amber" size="sm">
                            BHYT không hợp lệ
                          </Badge>
                        ) : null}
                        {p.unpaidInvoiceCount > 0 && (
                          <Badge variant="rose" size="sm">
                            {p.unpaidInvoiceCount} phiếu chưa thu
                          </Badge>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] px-4 py-3">
            <div className="h-10 w-10 rounded-full bg-[#DCEAFB] text-[#1D5BB8] flex items-center justify-center">
              <UserRound className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900">{patient.fullName}</div>
              <div className="text-xs text-slate-600">
                {patient.patientCode}
                {patient.phone && ` · ${patient.phone}`}
                {patient.insuranceNumber && ` · Thẻ ${patient.insuranceNumber}`}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {patient.bhytValid ? (
                <Badge variant="emerald">
                  <ShieldCheck className="h-3.5 w-3.5" /> BHYT {patient.bhytCoverageRate}%
                </Badge>
              ) : (
                <Badge variant="slate">{patient.bhytMessage ?? 'Không có BHYT'}</Badge>
              )}
              {patient.activeStay && (
                <Badge variant="violet">
                  Nội trú {patient.activeStay.stayCode} · {patient.activeStay.departmentName}
                </Badge>
              )}
            </div>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setPatient(null)}>
              Đổi người bệnh
            </Button>
          </div>
        )}

        {patient && (
          <>
            <div className="flex gap-2">
              {tabBtn('SERVICE', 'Dịch vụ lẻ', <Stethoscope className="h-4 w-4" />)}
              {tabBtn('DEPOSIT', 'Tạm ứng nội trú', <BedDouble className="h-4 w-4" />, !patient.activeStay)}
            </div>
            {!patient.activeStay && (
              <p className="text-xs text-slate-600 -mt-2">
                Tạm ứng chỉ lập được khi người bệnh đang có đợt nội trú (điều dưỡng xếp giường nhập viện).
              </p>
            )}

            {kind === 'SERVICE' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Input
                    placeholder="Tìm dịch vụ theo tên hoặc mã"
                    value={serviceQuery}
                    onChange={(e) => setServiceQuery(e.target.value)}
                    leftIcon={<Search className="h-4 w-4" />}
                  />
                  <ul className="border border-[#C7D6EA] rounded-xl divide-y divide-[#EDF3FB] h-72 overflow-y-auto">
                    {loadingServices && services.length === 0 ? (
                      <li className="p-4">
                        <Spinner label="Đang tải danh mục..." />
                      </li>
                    ) : services.length === 0 ? (
                      <li className="p-4 text-sm text-slate-600">Không có dịch vụ phù hợp.</li>
                    ) : (
                      services.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() => addService(s)}
                            className="w-full text-left px-3 py-2 hover:bg-[#EDF3FB] flex items-center gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-slate-900 truncate">{s.name}</div>
                              <div className="text-[11px] text-slate-600">
                                {s.code} · {CATEGORY_LABEL[s.category] ?? s.category}
                                {s.departmentName && ` · ${s.departmentName}`}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-sm font-bold text-slate-900">{formatMoneyVN(s.unitPrice)}</div>
                              {s.bhytCovered ? (
                                <div className="text-[11px] text-emerald-700">
                                  BHYT {formatMoneyVN(s.bhytPrice ?? s.unitPrice)}
                                </div>
                              ) : (
                                <div className="text-[11px] text-slate-500">Ngoài DM</div>
                              )}
                            </div>
                            <Plus className="h-4 w-4 text-[#1D5BB8] shrink-0" />
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-800">Phiếu thu ({cart.length} dòng)</span>
                    {patient.bhytValid && (
                      <label className="flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[#1D5BB8]"
                          checked={applyBhyt}
                          onChange={(e) => setApplyBhyt(e.target.checked)}
                        />
                        Áp dụng BHYT
                      </label>
                    )}
                  </div>
                  <div className="border border-[#C7D6EA] rounded-xl h-72 overflow-y-auto">
                    {preview.lines.length === 0 ? (
                      <p className="p-4 text-sm text-slate-600">Chọn dịch vụ ở danh mục bên trái để thêm vào phiếu.</p>
                    ) : (
                      <ul className="divide-y divide-[#EDF3FB]">
                        {preview.lines.map((l) => (
                          <li key={l.service.id} className="px-3 py-2 space-y-1">
                            <div className="flex items-start gap-2">
                              <span className="text-sm font-semibold text-slate-900 flex-1">{l.service.name}</span>
                              <button
                                type="button"
                                aria-label={`Bỏ ${l.service.name}`}
                                onClick={() => setQty(l.service.id, 0)}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                            <div className="flex items-center gap-2 text-xs">
                              <div className="flex items-center border border-[#C7D6EA] rounded-lg">
                                <button
                                  type="button"
                                  aria-label="Giảm số lượng"
                                  className="h-7 w-7 flex items-center justify-center hover:bg-[#EDF3FB]"
                                  onClick={() => setQty(l.service.id, l.quantity - 1)}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-7 text-center font-bold">{l.quantity}</span>
                                <button
                                  type="button"
                                  aria-label="Tăng số lượng"
                                  className="h-7 w-7 flex items-center justify-center hover:bg-[#EDF3FB]"
                                  onClick={() => setQty(l.service.id, l.quantity + 1)}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <span className="text-slate-600">× {formatMoneyVN(l.service.unitPrice)}</span>
                              <span className="ml-auto text-right">
                                {l.bhytPay > 0 && (
                                  <span className="text-emerald-700 mr-2">BHYT −{formatMoneyVN(l.bhytPay)}</span>
                                )}
                                <strong className="text-slate-900">{formatMoneyVN(l.patientPay)}</strong>
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {preview.lines.length > 0 && (
                    <div className="rounded-xl bg-[#EDF3FB] px-3 py-2 text-sm space-y-0.5">
                      <div className="flex justify-between text-slate-600">
                        <span>Tổng chi phí</span>
                        <span>{formatMoneyVN(preview.subtotal)}</span>
                      </div>
                      {preview.bhyt > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>BHYT chi trả (ước tính)</span>
                          <span>−{formatMoneyVN(preview.bhyt)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-extrabold text-[#1D5BB8]">
                        <span>Người bệnh trả</span>
                        <span>{formatCurrencyVND(preview.due)}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label htmlFor="counter-deposit" className="block text-sm font-semibold text-slate-800 mb-1.5">
                    Số tiền tạm ứng
                  </label>
                  <input
                    id="counter-deposit"
                    inputMode="numeric"
                    value={amount}
                    placeholder="Tối thiểu 100.000"
                    onChange={(e) => {
                      const v = parseMoneyInput(e.target.value);
                      setAmount(v ? formatMoneyVN(v) : '');
                    }}
                    className="w-full h-12 rounded-xl border border-[#C7D6EA] bg-white px-3 text-right text-xl font-bold text-slate-900 focus:outline-none focus:border-[#1D5BB8] focus:ring-2 focus:ring-[#1D5BB8]/30"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1_000_000, 2_000_000, 3_000_000, 5_000_000].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setAmount(formatMoneyVN(v))}
                      className="h-9 rounded-lg border border-[#C7D6EA] bg-[#EDF3FB] hover:bg-[#DCEAFB] text-xs font-semibold text-slate-700"
                    >
                      {formatMoneyVN(v / 1_000_000)} triệu
                    </button>
                  ))}
                </div>
                {amount !== '' && depositAmount < 100_000 && (
                  <p className="text-xs text-rose-700">Tạm ứng tối thiểu 100.000đ.</p>
                )}
                <p className="text-xs text-slate-600">
                  Phiếu tạm ứng sẽ được cấn trừ khi quyết toán ra viện. Phần dư hoàn lại ở màn hình Nội trú.
                </p>
              </div>
            )}

            <Textarea
              label="Ghi chú"
              placeholder={kind === 'SERVICE' ? 'Ví dụ: Người bệnh yêu cầu thêm xét nghiệm' : 'Ví dụ: Tạm ứng bổ sung theo yêu cầu khoa'}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={300}
            />
          </>
        )}
      </div>
    </Modal>
  );
};
