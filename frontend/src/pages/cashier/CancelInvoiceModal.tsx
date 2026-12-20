import React, { useEffect, useState } from 'react';
import { AlertTriangle, Banknote, CreditCard, QrCode } from 'lucide-react';
import { cashierApi } from '@/lib/api';
import { formatCurrencyVND, INVOICE_TYPE_META } from '@/lib/format';
import type { InvoiceDto, PaymentMethod } from '@/types';
import { Badge, Button, Input, Modal, Textarea, useToast } from '@/components/ui';

/**
 * Hủy hóa đơn chưa thu hoặc hoàn phí hóa đơn đã thu.
 * Theo quy chế tài chính bệnh viện: bắt buộc ghi lý do và người duyệt (kế toán trưởng / trưởng phòng TCKT).
 * Hoàn phí trả lại toàn bộ số tiền người bệnh đã nộp trên hóa đơn.
 */

const QUICK_REASONS_CANCEL = ['Lập nhầm dịch vụ', 'Lập trùng phiếu', 'Bác sĩ đổi chỉ định'];
const QUICK_REASONS_REFUND = [
  'Người bệnh không thực hiện dịch vụ',
  'Bác sĩ hủy chỉ định',
  'Thu trùng',
  'Người bệnh chuyển viện',
];

const METHODS: { value: PaymentMethod; label: string; icon: React.ReactNode }[] = [
  { value: 'COUNTER_CASH', label: 'Tiền mặt', icon: <Banknote className="h-4 w-4" /> },
  { value: 'QR_TRANSFER', label: 'Chuyển khoản', icon: <QrCode className="h-4 w-4" /> },
  { value: 'CARD', label: 'Hoàn về thẻ', icon: <CreditCard className="h-4 w-4" /> },
];

/** Hóa đơn có thể hủy/hoàn tại quầy (quyết toán ra viện và QR đang chờ đối soát thì không) */
export const canCancelInvoice = (inv: InvoiceDto) =>
  inv.invoiceType !== 'INPATIENT_SETTLEMENT' && (inv.status === 'UNPAID' || inv.status === 'PAID');

export interface CancelInvoiceModalProps {
  invoice: InvoiceDto | null;
  onClose: () => void;
  onDone: (invoice: InvoiceDto) => void;
}

export const CancelInvoiceModal: React.FC<CancelInvoiceModalProps> = ({ invoice, onClose, onDone }) => {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [approvedBy, setApprovedBy] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('COUNTER_CASH');
  const [submitting, setSubmitting] = useState(false);

  const isRefund = invoice?.status === 'PAID';

  useEffect(() => {
    if (!invoice) return;
    setReason('');
    setApprovedBy('');
    const paidWith = invoice.payments?.find((p) => p.status === 'CONFIRMED')?.method;
    setRefundMethod(paidWith ?? 'COUNTER_CASH');
  }, [invoice]);

  const valid = reason.trim().length >= 5 && approvedBy.trim().length >= 2;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice || !valid) return;
    setSubmitting(true);
    try {
      const result = await cashierApi.cancelInvoice(invoice.id, {
        reason: reason.trim(),
        approvedBy: approvedBy.trim(),
        refundMethod: isRefund ? refundMethod : undefined,
      });
      toast.success(
        isRefund ? `Đã hoàn phí ${invoice.invoiceCode}` : `Đã hủy ${invoice.invoiceCode}`,
        isRefund
          ? `Trả lại người bệnh ${formatCurrencyVND(result.refundAmount ?? 0)}.`
          : 'Hóa đơn không còn trong hàng đợi thu.'
      );
      onDone(result);
    } catch (err) {
      toast.error(isRefund ? 'Không hoàn phí được' : 'Không hủy được hóa đơn', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const quick = isRefund ? QUICK_REASONS_REFUND : QUICK_REASONS_CANCEL;

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={isRefund ? 'Hoàn phí hóa đơn đã thu' : 'Hủy hóa đơn chưa thu'}
      description={invoice ? `${invoice.invoiceCode} • ${invoice.patientName}` : undefined}
    >
      {invoice && (
        <form onSubmit={submit} className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] px-3.5 py-2.5">
            <Badge variant={INVOICE_TYPE_META[invoice.invoiceType].variant} size="sm">
              {INVOICE_TYPE_META[invoice.invoiceType].label}
            </Badge>
            <span className="text-sm text-slate-700">{invoice.items?.length ?? 0} dòng</span>
            <span className="ml-auto text-sm text-slate-600">
              {isRefund ? 'Hoàn lại' : 'Giá trị'}{' '}
              <strong className="text-lg text-[#1D5BB8]">{formatCurrencyVND(invoice.totalAmount)}</strong>
            </span>
          </div>

          <div className="flex items-start gap-2 text-xs rounded-xl px-3.5 py-2.5 bg-amber-50 border border-amber-200 text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {isRefund
                ? 'Chỉ hoàn được khi dịch vụ chưa thực hiện và thuốc chưa phát. Hoàn phí trả lại toàn bộ số tiền của hóa đơn.'
                : 'Hóa đơn bị hủy sẽ rời khỏi hàng đợi.'}
              {invoice.invoiceType === 'CLS_SERVICE' && ' Chỉ định cận lâm sàng của hóa đơn này sẽ không được thực hiện nữa.'}
            </span>
          </div>

          <div className="space-y-2">
            <Textarea
              label="Lý do"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Tối thiểu 5 ký tự"
              required
            />
            <div className="flex flex-wrap gap-1.5">
              {quick.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className="h-7 px-2.5 rounded-lg border border-[#C7D6EA] bg-white hover:bg-[#EDF3FB] text-xs text-slate-700"
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <Input
            label="Người duyệt"
            value={approvedBy}
            onChange={(e) => setApprovedBy(e.target.value)}
            placeholder="Ví dụ: KTT Nguyễn Văn Hòa"
            hint="Kế toán trưởng hoặc trưởng phòng Tài chính Kế toán đã đồng ý"
            required
          />

          {isRefund && (
            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-slate-800">Hình thức hoàn</div>
              <div className="grid grid-cols-3 gap-2">
                {METHODS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setRefundMethod(m.value)}
                    aria-pressed={refundMethod === m.value}
                    className={`h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      refundMethod === m.value
                        ? 'bg-[#DCEAFB] border border-[#1D5BB8] text-[#1D5BB8]'
                        : 'bg-white border border-[#C7D6EA] text-slate-600 hover:bg-[#EDF3FB]'
                    }`}
                  >
                    {m.icon}
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Đóng
            </Button>
            <Button type="submit" variant="danger" disabled={!valid} loading={submitting}>
              {isRefund ? `Hoàn ${formatCurrencyVND(invoice.totalAmount)}` : 'Hủy hóa đơn'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
