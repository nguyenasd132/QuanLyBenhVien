import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { matchesQuery, SearchCombobox, type SearchSuggestion } from '@/components/ui/SearchCombobox';
import { AlertTriangle, PackageCheck, Pill, RefreshCw } from 'lucide-react';
import { nurseApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatCurrencyVND, formatDateTimeVN } from '@/lib/format';
import type { PrescriptionDto, PrescriptionStatus } from '@/types';
import {
  Badge,
  type BadgeVariant,
  Button,
  Card,
  EmptyState,
  PrescriptionStatusBadge,
  Spinner,
  Tabs,
  useToast,
} from '@/components/ui';

/** Nhãn ngắn cho cột Trạng thái của bảng danh sách (bảng hẹp, không dùng nhãn dài) */
const SHORT_STATUS: Record<PrescriptionStatus, { label: string; variant: BadgeVariant }> = {
  PENDING_PAYMENT: { label: 'Chưa TT', variant: 'amber' },
  PAID: { label: 'Chờ phát', variant: 'blue' },
  DISPENSED: { label: 'Đã phát', variant: 'emerald' },
  CANCELLED: { label: 'Đã hủy', variant: 'slate' },
};

/**
 * Quầy dược (Điều dưỡng): cấp phát đơn thuốc đã thanh toán và trừ tồn kho.
 * Việc thu tiền đã chuyển sang cổng Thu ngân (vai trò CASHIER).
 *
 * Bố cục hai cột (master–detail): bên trái là bảng đơn gọn để lướt nhanh nhiều đơn,
 * bên phải là chi tiết đơn đang chọn và nút Xác nhận phát thuốc cố định ở cuối.
 */
export const NursePharmacyPage: React.FC = () => {
  const toast = useToast();
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rxFilter, setRxFilter] = useState<'ALL' | PrescriptionStatus>('PAID');
  const [rxSearch, setRxSearch] = useState<string>('');
  const debouncedSearch = useDebouncedValue(rxSearch.trim(), 300);
  const [searchParams, setSearchParams] = useSearchParams();
  // Mở từ Tìm nhanh (Ctrl + K): ?search=...
  useEffect(() => {
    const q = searchParams.get('search');
    if (q === null) return;
    setRxSearch(q);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionDto[]>([]);
  const [loadingRx, setLoadingRx] = useState<boolean>(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const listRef = useRef<HTMLTableSectionElement>(null);

  const loadPrescriptions = useCallback(async () => {
    setLoadingRx(true);
    try {
      const data = await nurseApi.getPrescriptions({
        status: rxFilter === 'ALL' ? undefined : rxFilter,
        search: debouncedSearch || undefined,
      });
      setPrescriptions(data);
    } catch (err) {
      toast.error(
        'Không thể tải danh sách đơn thuốc',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoadingRx(false);
    }
  }, [rxFilter, debouncedSearch, toast]);

  useEffect(() => {
    void loadPrescriptions();
  }, [loadPrescriptions]);

  // Giữ đơn đang chọn nếu vẫn còn trong danh sách, nếu không thì chọn đơn đầu tiên
  useEffect(() => {
    setSelectedId((prev) =>
      prev && prescriptions.some((rx) => rx.id === prev) ? prev : prescriptions[0]?.id ?? null
    );
  }, [prescriptions]);

  const selected = useMemo(
    () => prescriptions.find((rx) => rx.id === selectedId) ?? null,
    [prescriptions, selectedId]
  );

  const handleDispense = async (rx: PrescriptionDto) => {
    setProcessingId(rx.id);
    try {
      await nurseApi.dispensePrescription(rx.id);
      toast.success(
        `Đã cấp phát đơn thuốc ${rx.prescriptionCode}`,
        `Đã trừ tồn kho và cập nhật trạng thái cho ${rx.patientName}.`
      );
      // Ở tab Chờ cấp phát, đơn vừa phát sẽ rời danh sách: chọn sẵn đơn kế tiếp để làm liên tục
      if (rxFilter === 'PAID') {
        const idx = prescriptions.findIndex((p) => p.id === rx.id);
        const next = prescriptions[idx + 1] ?? prescriptions[idx - 1];
        if (next) setSelectedId(next.id);
      }
      await loadPrescriptions();
    } catch (err) {
      toast.error(
        'Cấp phát thuốc thất bại',
        err instanceof Error ? err.message : 'Vui lòng kiểm tra trạng thái thanh toán / tồn kho'
      );
    } finally {
      setProcessingId(null);
    }
  };

  /** Phím mũi tên lên / xuống để chuyển đơn trong bảng */
  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const idx = prescriptions.findIndex((rx) => rx.id === selectedId);
    const nextIdx =
      e.key === 'ArrowDown' ? Math.min(idx + 1, prescriptions.length - 1) : Math.max(idx - 1, 0);
    const next = prescriptions[nextIdx];
    if (!next) return;
    setSelectedId(next.id);
    const row = listRef.current?.querySelector<HTMLTableRowElement>(`[data-row-id="${next.id}"]`);
    row?.focus();
    row?.scrollIntoView({ block: 'nearest' });
  };

  /** Gợi ý thả xuống: đơn thuốc khớp từ khóa */
  const searchSuggestions = useMemo<SearchSuggestion[]>(() => {
    const q = rxSearch.trim();
    if (!q) return [];
    return prescriptions
      .filter((rx) => matchesQuery(q, rx.prescriptionCode, rx.patientName, rx.patientCode, rx.doctorName))
      .map((rx) => ({
        id: `${rx.id}|${rx.prescriptionCode}`,
        title: rx.prescriptionCode,
        subtitle: [rx.patientName, rx.patientCode, rx.doctorName && `BS ${rx.doctorName}`].filter(Boolean).join(' · '),
        meta: formatCurrencyVND(rx.totalAmount),
        tags: rx.allergyWarnings?.length ? [{ label: 'Cảnh báo dị ứng', tone: 'rose' as const }] : undefined,
        icon: <Pill />,
      }));
  }, [prescriptions, rxSearch]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Cấp phát Thuốc (Quầy dược)
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Chỉ cấp phát đơn đã được Thu ngân xác nhận thanh toán. Hệ thống tự trừ tồn kho.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => void loadPrescriptions()}
        >
          Làm mới
        </Button>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <Tabs
          activeId={rxFilter}
          onChange={(id) => setRxFilter(id as 'ALL' | PrescriptionStatus)}
          items={[
            { id: 'PAID', label: 'Chờ cấp phát (Đã thanh toán)' },
            { id: 'PENDING_PAYMENT', label: 'Chưa thanh toán' },
            { id: 'DISPENSED', label: 'Đã cấp thuốc' },
            { id: 'ALL', label: 'Tất cả' },
          ]}
        />
        <div className="w-full lg:w-80">
          <SearchCombobox
            placeholder="Tìm mã đơn thuốc, bệnh nhân..."
            value={rxSearch}
            onValueChange={setRxSearch}
            suggestions={searchSuggestions}
            onSelect={(item) => setRxSearch(item.id.split('|')[1] ?? item.title)}
          />
        </div>
      </div>

      {loadingRx && prescriptions.length === 0 ? (
        <Spinner label="Đang tải danh sách đơn thuốc..." />
      ) : prescriptions.length === 0 ? (
        <EmptyState
          icon={<Pill className="h-6 w-6" />}
          title="Không có đơn thuốc nào"
          description="Các đơn thuốc sau khi bác sĩ kê và bệnh nhân thanh toán sẽ hiển thị tại đây."
        />
      ) : (
        <div
          aria-busy={loadingRx}
          className={cn(
            'grid grid-cols-1 lg:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] gap-4 items-start transition-opacity',
            loadingRx && 'opacity-60 pointer-events-none'
          )}
        >
          {/* ===== Cột trái: bảng đơn gọn ===== */}
          <Card className="overflow-hidden">
            <div className="max-h-[calc(100vh-17rem)] overflow-y-auto scrollbar-thin">
              <table className="w-full text-xs">
                <thead className="sticky top-0 z-10 bg-[#EDF3FB] text-left text-[11px] uppercase tracking-wide text-slate-600 whitespace-nowrap">
                  <tr>
                    <th className="px-3 py-2 font-bold">Mã đơn</th>
                    <th className="px-3 py-2 font-bold">Bệnh nhân</th>
                    <th className="px-2 py-2 font-bold text-center" title="Số loại thuốc trong đơn">SL</th>
                    <th className="px-3 py-2 font-bold text-right">Tổng tiền</th>
                    <th className="px-3 py-2 font-bold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody ref={listRef} onKeyDown={handleListKeyDown} className="divide-y divide-[#E3EBF6]">
                  {prescriptions.map((rx) => {
                    const isSelected = rx.id === selectedId;
                    const st = SHORT_STATUS[rx.status] ?? { label: rx.status, variant: 'slate' as BadgeVariant };
                    return (
                      <tr
                        key={rx.id}
                        data-row-id={rx.id}
                        data-testid={`rx-row-${rx.prescriptionCode}`}
                        tabIndex={0}
                        aria-selected={isSelected}
                        onClick={() => setSelectedId(rx.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(rx.id);
                          }
                        }}
                        className={cn(
                          'cursor-pointer outline-none transition-colors focus-visible:bg-[#EDF3FB]',
                          isSelected
                            ? 'bg-[#DCEAFB] shadow-[inset_3px_0_0_#1D5BB8]'
                            : 'hover:bg-[#F4F8FD]'
                        )}
                      >
                        <td className="px-3 py-2 font-mono text-[11px] sm:text-xs text-slate-800 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            {rx.allergyWarnings?.length > 0 && (
                              <AlertTriangle
                                className="h-3.5 w-3.5 text-rose-600 shrink-0"
                                aria-label="Có lưu ý dị ứng"
                              />
                            )}
                            {rx.prescriptionCode}
                          </span>
                        </td>
                        <td className="px-3 py-2 max-w-0 w-full">
                          <p className="truncate" title={`${rx.patientName} (${rx.patientCode})`}>
                            <span className="font-semibold text-slate-900">{rx.patientName}</span>{' '}
                            <span className="text-[11px] text-slate-500">{rx.patientCode}</span>
                          </p>
                        </td>
                        <td className="px-2 py-2 text-center tabular-nums text-slate-700">{rx.items.length}</td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatCurrencyVND(rx.totalAmount)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <Badge variant={st.variant} size="sm">
                            {st.label}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 border-t border-[#C7D6EA] bg-white text-[11px] text-slate-500 flex justify-between">
              <span>{prescriptions.length} đơn</span>
              <span className="hidden sm:inline">Dùng phím ↑ ↓ để chuyển đơn</span>
            </div>
          </Card>

          {/* ===== Cột phải: chi tiết đơn đang chọn ===== */}
          {selected ? (
            <PrescriptionDetail
              rx={selected}
              processing={processingId === selected.id}
              onDispense={() => void handleDispense(selected)}
            />
          ) : (
            <Card padding="lg" className="text-sm text-slate-500 text-center">
              Chọn một đơn ở bảng bên trái để xem chi tiết.
            </Card>
          )}
        </div>
      )}
    </div>
  );
};

const PrescriptionDetail: React.FC<{
  rx: PrescriptionDto;
  processing: boolean;
  onDispense: () => void;
}> = ({ rx, processing, onDispense }) => (
  <Card
    data-testid={`cashier-rx-${rx.prescriptionCode}`}
    className="overflow-hidden flex flex-col lg:sticky lg:top-4 lg:max-h-[calc(100vh-12rem)]"
  >
    {/* Đầu phiếu */}
    <div className="px-4 py-3 bg-[#EDF3FB] border-b border-[#C7D6EA] flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold font-mono text-slate-900">{rx.prescriptionCode}</span>
        <PrescriptionStatusBadge status={rx.status} />
      </div>
      <span className="text-xs text-slate-600">Ngày kê: {formatDateTimeVN(rx.createdAt)}</span>
    </div>

    <div className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-4">
      {/* Thông tin bệnh nhân */}
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-sm">
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-500">Bệnh nhân</dt>
          <dd className="font-bold text-slate-900">
            {rx.patientName} <span className="font-normal text-slate-600">({rx.patientCode})</span>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-500">Bác sĩ kê đơn</dt>
          <dd className="text-slate-800">
            {rx.doctorName}
            {rx.departmentName ? ` · ${rx.departmentName}` : ''}
          </dd>
        </div>
        {rx.diagnosis && (
          <div className="sm:col-span-2">
            <dt className="text-[11px] uppercase tracking-wide text-slate-500">Chẩn đoán</dt>
            <dd className="font-semibold text-slate-800">{rx.diagnosis}</dd>
          </div>
        )}
      </dl>

      {rx.allergyWarnings && rx.allergyWarnings.length > 0 && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs text-rose-900 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            Có lưu ý dị ứng ({rx.allergyWarnings.length})
          </p>
          {rx.allergyWarnings.map((w, i) => (
            <p key={`${w.medicineId}-${i}`}>
              <strong>{w.medicineName}:</strong> {w.message}
            </p>
          ))}
        </div>
      )}

      {/* Bảng thuốc: số lượng đặt sát tên thuốc để mắt không phải lia xa */}
      <div className="rounded-xl border border-[#C7D6EA] overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead className="bg-[#F4F8FD] text-left text-[11px] uppercase tracking-wide text-slate-600">
            <tr>
              <th className="px-3 py-2 font-bold w-8">#</th>
              <th className="px-3 py-2 font-bold">Thuốc</th>
              <th className="px-3 py-2 font-bold text-right whitespace-nowrap">Số lượng</th>
              <th className="px-3 py-2 font-bold">Liều dùng</th>
              <th className="px-3 py-2 font-bold text-right whitespace-nowrap">Thành tiền</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E3EBF6]">
            {rx.items.map((item, i) => (
              <tr key={item.id} className="align-top">
                <td className="px-3 py-2 text-slate-500 tabular-nums">{i + 1}</td>
                <td className="px-3 py-2">
                  <p className="font-bold text-slate-900">{item.medicineName}</p>
                  <p className="text-[11px] text-slate-500">
                    {item.medicineCode}
                    {item.genericName ? ` · ${item.genericName}` : ''}
                  </p>
                </td>
                <td className="px-3 py-2 text-right font-bold text-slate-900 whitespace-nowrap tabular-nums">
                  {item.quantity} {item.unit}
                </td>
                <td className="px-3 py-2 text-slate-700">
                  {item.dosage}
                  {item.instructions && <p className="text-[11px] text-slate-500">{item.instructions}</p>}
                </td>
                <td className="px-3 py-2 text-right text-slate-700 whitespace-nowrap tabular-nums">
                  {formatCurrencyVND(item.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rx.notes && (
        <p className="text-xs text-slate-600">
          <strong className="text-slate-700">Ghi chú của bác sĩ:</strong> {rx.notes}
        </p>
      )}
    </div>

    {/* Chân phiếu cố định: tổng tiền và nút phát thuốc */}
    <div className="px-4 py-3 border-t border-[#C7D6EA] bg-white flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-[11px] uppercase tracking-wide text-slate-500">Tổng tiền</p>
        <p className="text-lg font-extrabold text-[#1D5BB8] tabular-nums">{formatCurrencyVND(rx.totalAmount)}</p>
      </div>
      {rx.status === 'PAID' ? (
        <Button
          variant="success"
          loading={processing}
          leftIcon={<PackageCheck className="h-4 w-4" />}
          onClick={onDispense}
        >
          Xác nhận Phát thuốc
        </Button>
      ) : (
        <span className="text-xs text-slate-600 text-right max-w-xs">
          {rx.dispensedAt
            ? `Đã cấp phát lúc ${formatDateTimeVN(rx.dispensedAt)} bởi ${rx.dispensedByNurseName || 'Điều dưỡng'}`
            : rx.status === 'PENDING_PAYMENT'
              ? 'Chờ Thu ngân xác nhận thanh toán trước khi phát thuốc'
              : null}
        </span>
      )}
    </div>
  </Card>
);
