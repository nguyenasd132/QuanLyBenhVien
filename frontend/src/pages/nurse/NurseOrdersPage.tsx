import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { matchesQuery, SearchCombobox, type SearchSuggestion } from '@/components/ui/SearchCombobox';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Clock,
  Pill,
  RefreshCw,
  Thermometer,
} from 'lucide-react';
import { nurseApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTimeVN, formatDateVN } from '@/lib/format';
import type { NursingOrderItem, NursingOrderTicketDto } from '@/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Spinner,
  Tabs,
  Textarea,
  useToast,
} from '@/components/ui';

type OrderFilter = 'ALL' | 'PENDING' | 'COMPLETED';

/** Quy tắc 5 đúng khi dùng thuốc cho người bệnh */
const FIVE_RIGHTS: Array<{ id: string; label: (o: NursingOrderItem, patient: string) => string }> = [
  { id: 'patient', label: (_o, p) => `Đúng người bệnh: ${p} (đối chiếu ít nhất 2 thông tin)` },
  { id: 'drug', label: (o) => `Đúng thuốc: ${o.medicationName || o.title}` },
  { id: 'dose', label: (o) => `Đúng liều: ${o.dosage || 'theo y lệnh'}` },
  { id: 'route', label: () => 'Đúng đường dùng' },
  { id: 'time', label: () => 'Đúng thời gian (giờ thực hiện được ghi tự động)' },
];

export const NurseOrdersPage: React.FC = () => {
  const toast = useToast();

  const [tickets, setTickets] = useState<NursingOrderTicketDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<OrderFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 300);
  const [searchParams, setSearchParams] = useSearchParams();
  // Mở từ Tìm nhanh (Ctrl + K): ?search=...
  useEffect(() => {
    const q = searchParams.get('search');
    if (q === null) return;
    setSearchQuery(q);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  // Execute modal
  const [execState, setExecState] = useState<{
    ticket: NursingOrderTicketDto;
    order: NursingOrderItem;
  } | null>(null);
  const [followUpTemp, setFollowUpTemp] = useState('37.4');
  const [followUpSysBp, setFollowUpSysBp] = useState('');
  const [followUpDiaBp, setFollowUpDiaBp] = useState('');
  const [followUpHeartRate, setFollowUpHeartRate] = useState('');
  const [followUpSpo2, setFollowUpSpo2] = useState('');
  const [executionNotes, setExecutionNotes] = useState('');
  const [completeVisit, setCompleteVisit] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [rightsChecked, setRightsChecked] = useState<Record<string, boolean>>({});

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await nurseApi.getNursingOrders({
        status: statusFilter,
        search: debouncedSearch || undefined,
      });
      setTickets(data);
    } catch (err) {
      toast.error(
        'Không thể tải danh sách y lệnh ngoại trú',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch, toast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // Phiếu đang chọn ở cột chi tiết bên phải
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const listRef = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    setSelectedId((prev) =>
      prev && tickets.some((t) => t.recordId === prev) ? prev : tickets[0]?.recordId ?? null
    );
  }, [tickets]);
  const selectedTicket = useMemo(
    () => tickets.find((t) => t.recordId === selectedId) ?? null,
    [tickets, selectedId]
  );

  /** Phím mũi tên lên / xuống để chuyển phiếu trong bảng */
  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const idx = tickets.findIndex((t) => t.recordId === selectedId);
    const nextIdx = e.key === 'ArrowDown' ? Math.min(idx + 1, tickets.length - 1) : Math.max(idx - 1, 0);
    const next = tickets[nextIdx];
    if (!next) return;
    setSelectedId(next.recordId);
    const row = listRef.current?.querySelector<HTMLTableRowElement>(`[data-row-id="${next.recordId}"]`);
    row?.focus();
    row?.scrollIntoView({ block: 'nearest' });
  };

  const counts = useMemo(() => {
    const pending = tickets.filter((t) =>
      t.nursingOrders.some((o) => o.status !== 'COMPLETED')
    ).length;
    const completed = tickets.filter(
      (t) => t.nursingOrders.length > 0 && t.nursingOrders.every((o) => o.status === 'COMPLETED')
    ).length;
    return { all: tickets.length, pending, completed };
  }, [tickets]);

  const openExecuteModal = (ticket: NursingOrderTicketDto, order: NursingOrderItem) => {
    setExecState({ ticket, order });
    setFollowUpTemp(
      order.followUpTemperature ? String(order.followUpTemperature) : '37.4'
    );
    setFollowUpSysBp(
      ticket.initialVitals?.bloodPressureSystolic
        ? String(ticket.initialVitals.bloodPressureSystolic)
        : '115'
    );
    setFollowUpDiaBp(
      ticket.initialVitals?.bloodPressureDiastolic
        ? String(ticket.initialVitals.bloodPressureDiastolic)
        : '75'
    );
    setFollowUpHeartRate(
      ticket.initialVitals?.heartRate ? String(ticket.initialVitals.heartRate) : '84'
    );
    setFollowUpSpo2(ticket.initialVitals?.spo2 ? String(ticket.initialVitals.spo2) : '99');
    setExecutionNotes(
      order.executionNotes ||
        `Đã thực hiện ${order.medicationName || order.title}, theo dõi tại chỗ ${order.monitoringMinutes || 30} phút. Bệnh nhân tỉnh táo, thân nhiệt ổn định.`
    );
    setCompleteVisit(true);
    setRightsChecked({});
  };

  const handleConfirmExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!execState) return;
    if (!FIVE_RIGHTS.every((r) => rightsChecked[r.id])) {
      toast.error('Chưa kiểm tra đủ 5 đúng', 'Vui lòng xác nhận đủ 5 đúng trước khi thực hiện y lệnh.');
      return;
    }
    const parsedTemp = Number(followUpTemp);
    if (Number.isNaN(parsedTemp) || parsedTemp < 34 || parsedTemp > 43) {
      toast.error('Nhiệt độ không hợp lệ', 'Vui lòng nhập thân nhiệt đo lại từ 34°C đến 43°C.');
      return;
    }

    setSubmitting(true);
    try {
      await nurseApi.executeNursingOrder(execState.ticket.recordId, {
        orderId: execState.order.id,
        followUpTemperature: parsedTemp,
        followUpVitals: {
          temperature: parsedTemp,
          bloodPressureSystolic: followUpSysBp ? Number(followUpSysBp) : undefined,
          bloodPressureDiastolic: followUpDiaBp ? Number(followUpDiaBp) : undefined,
          heartRate: followUpHeartRate ? Number(followUpHeartRate) : undefined,
          spo2: followUpSpo2 ? Number(followUpSpo2) : undefined,
        },
        executionNotes: executionNotes.trim() || undefined,
        completeVisit,
      });

      toast.success(
        completeVisit
          ? 'Đã thực hiện y lệnh & Hoàn tất quy trình khám'
          : 'Đã cập nhật kết quả thực hiện y lệnh',
        `Bệnh nhân ${execState.ticket.patientName} — Nhiệt độ đo lại: ${parsedTemp}°C`
      );
      setExecState(null);
      await loadOrders();
    } catch (err) {
      toast.error(
        'Thực hiện y lệnh thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const parsedModalTemp = Number(followUpTemp);

  /** Gợi ý thả xuống: phiếu y lệnh khớp từ khóa (chọn để lọc đúng hồ sơ đó) */
  const searchSuggestions = useMemo<SearchSuggestion[]>(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    return tickets
      .filter((t) => matchesQuery(q, t.patientName, t.patientCode, t.recordCode, t.diagnosis, t.patientPhone))
      .map((t) => {
        const pending = t.nursingOrders.filter((o) => o.status !== 'COMPLETED').length;
        return {
          id: `${t.recordId}|${t.recordCode}`,
          title: t.patientName,
          subtitle: [t.recordCode, t.diagnosis, t.departmentName].filter(Boolean).join(' · '),
          tags: pending > 0 ? [{ label: `${pending} y lệnh chờ`, tone: 'amber' as const }] : [{ label: 'Đã xong', tone: 'emerald' as const }],
          icon: <ClipboardList />,
        };
      });
  }, [tickets, searchQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Y lệnh cần thực hiện & Bàn giao
            </h2>
            <Badge variant="blue">Điều dưỡng theo dõi tại chỗ</Badge>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Thực hiện y lệnh điều trị ngoại trú (cấp thuốc hạ sốt, theo dõi sinh hiệu sau xử trí) và xác nhận hoàn tất quy trình khám.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => void loadOrders()}
        >
          Làm mới
        </Button>
      </div>

      {/* Filters */}
      <Card padding="sm" className="border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Tabs
              activeId={statusFilter}
              onChange={(id) => setStatusFilter(id as OrderFilter)}
              items={[
                { id: 'ALL', label: 'Tất cả', count: counts.all },
                { id: 'PENDING', label: 'Chờ thực hiện', count: counts.pending },
                { id: 'COMPLETED', label: 'Đã hoàn tất', count: counts.completed },
              ]}
            />
          </div>
          <div className="w-full sm:w-72">
            <SearchCombobox
              placeholder="Tìm tên BN, mã HS, chẩn đoán..."
              value={searchQuery}
              onValueChange={setSearchQuery}
              suggestions={searchSuggestions}
              onSelect={(item) => setSearchQuery(item.id.split('|')[1] ?? item.title)}
            />
          </div>
        </div>
      </Card>

      {loading && tickets.length === 0 ? (
        <Spinner label="Đang tải danh sách y lệnh cần thực hiện..." />
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="Chưa có y lệnh điều dưỡng nào"
          description="Khi bác sĩ kê kèm y lệnh thực hiện tại chỗ (VD: uống 1 liều hạ sốt theo dõi 30 phút), phiếu sẽ xuất hiện tại đây."
        />
      ) : (
        <div
          aria-busy={loading}
          className={cn(
            'grid grid-cols-1 lg:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] gap-4 items-start transition-opacity',
            loading && 'opacity-60 pointer-events-none'
          )}
        >
          {/* ===== Cột trái: bảng phiếu y lệnh gọn ===== */}
          <Card className="overflow-hidden">
            <div className="max-h-[calc(100vh-17rem)] overflow-y-auto scrollbar-thin">
              <table className="w-full text-xs">
                <thead className="sticky top-0 z-10 bg-[#EDF3FB] text-left text-[11px] uppercase tracking-wide text-slate-600 whitespace-nowrap">
                  <tr>
                    <th className="px-3 py-2 font-bold">Mã hẹn</th>
                    <th className="px-3 py-2 font-bold">Bệnh nhân</th>
                    <th className="px-2 py-2 font-bold text-center">Y lệnh</th>
                    <th className="px-3 py-2 font-bold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody ref={listRef} onKeyDown={handleListKeyDown} className="divide-y divide-[#E3EBF6]">
                  {tickets.map((ticket) => {
                    const isSelected = ticket.recordId === selectedId;
                    const initTemp = ticket.initialVitals?.temperature;
                    const hasFeverInit = typeof initTemp === 'number' && initTemp >= 38;
                    const allDone = ticket.clinicalStage === 'COMPLETED';
                    const doneCount = ticket.nursingOrders.filter((o) => o.status === 'COMPLETED').length;
                    return (
                      <tr
                        key={ticket.recordId}
                        data-row-id={ticket.recordId}
                        data-testid={`order-row-${ticket.appointmentCode}`}
                        tabIndex={0}
                        aria-selected={isSelected}
                        onClick={() => setSelectedId(ticket.recordId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(ticket.recordId);
                          }
                        }}
                        className={cn(
                          'cursor-pointer outline-none transition-colors focus-visible:bg-[#EDF3FB]',
                          isSelected ? 'bg-[#DCEAFB] shadow-[inset_3px_0_0_#1D5BB8]' : 'hover:bg-[#F4F8FD]'
                        )}
                      >
                        <td className="px-3 py-2 font-mono text-[11px] sm:text-xs text-slate-800 whitespace-nowrap">
                          {ticket.appointmentCode}
                        </td>
                        <td className="px-3 py-2 max-w-0 w-full">
                          <p
                            className="truncate flex items-center gap-1"
                            title={`${ticket.patientName} (${ticket.patientCode}) · ${ticket.departmentName}`}
                          >
                            {hasFeverInit && (
                              <Thermometer className="h-3.5 w-3.5 text-rose-600 shrink-0" aria-label={`Sốt ${initTemp}°C`} />
                            )}
                            <span className="font-semibold text-slate-900 truncate">{ticket.patientName}</span>
                            <span className="text-[11px] text-slate-500 shrink-0">{ticket.patientCode}</span>
                          </p>
                        </td>
                        <td className="px-2 py-2 text-center tabular-nums text-slate-700 whitespace-nowrap">
                          {doneCount}/{ticket.nursingOrders.length}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <Badge variant={allDone ? 'emerald' : 'amber'} size="sm">
                            {allDone ? 'Hoàn tất' : 'Chờ thực hiện'}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 border-t border-[#C7D6EA] bg-white text-[11px] text-slate-500 flex justify-between">
              <span>{tickets.length} phiếu</span>
              <span className="hidden sm:inline">Dùng phím ↑ ↓ để chuyển phiếu</span>
            </div>
          </Card>

          {/* ===== Cột phải: chi tiết phiếu đang chọn ===== */}
          {selectedTicket ? (
            (() => {
              const ticket = selectedTicket;
              const initTemp = ticket.initialVitals?.temperature;
              const hasFeverInit = typeof initTemp === 'number' && initTemp >= 38;
              const allDone = ticket.clinicalStage === 'COMPLETED';
              return (
                <Card
                  data-testid={`order-ticket-${ticket.appointmentCode}`}
                  className="overflow-hidden flex flex-col lg:sticky lg:top-4 lg:max-h-[calc(100vh-12rem)]"
                >
                  {/* Đầu phiếu */}
                  <div className="px-4 py-3 bg-[#EDF3FB] border-b border-[#C7D6EA] space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold font-mono text-slate-900">{ticket.appointmentCode}</span>
                      <Badge variant={allDone ? 'emerald' : 'amber'} dot={!allDone} pulse={!allDone}>
                        {allDone ? 'Hoàn tất quy trình khám' : 'Y lệnh cần thực hiện'}
                      </Badge>
                      {hasFeverInit && (
                        <Badge variant="rose" size="sm">
                          <Thermometer className="h-3 w-3" /> Thân nhiệt lúc tiếp nhận: {initTemp}°C
                        </Badge>
                      )}
                      <Badge
                        variant={
                          ticket.invoicePaidCount >= ticket.invoiceTotalCount && ticket.invoiceTotalCount > 0
                            ? 'emerald'
                            : 'slate'
                        }
                        size="sm"
                      >
                        Thanh toán: {ticket.invoicePaidCount}/{ticket.invoiceTotalCount} hóa đơn
                      </Badge>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-4">
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-sm">
                      <div>
                        <dt className="text-[11px] uppercase tracking-wide text-slate-500">Bệnh nhân</dt>
                        <dd className="font-bold text-slate-900">
                          {ticket.patientName}{' '}
                          <span className="font-normal text-slate-600">({ticket.patientCode})</span>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] uppercase tracking-wide text-slate-500">Bác sĩ chỉ định</dt>
                        <dd className="text-slate-800">
                          {ticket.doctorName} · {ticket.departmentName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] uppercase tracking-wide text-slate-500">Ngày khám</dt>
                        <dd className="text-slate-800">{formatDateVN(ticket.appointmentDate)}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] uppercase tracking-wide text-slate-500">Mã hồ sơ</dt>
                        <dd className="text-slate-800 font-mono text-xs">{ticket.recordCode}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-[11px] uppercase tracking-wide text-slate-500">Chẩn đoán</dt>
                        <dd className="font-semibold text-slate-800">{ticket.diagnosis}</dd>
                      </div>
                    </dl>

                    {/* Danh sách y lệnh */}
                    <div className="space-y-2.5">
                      {ticket.nursingOrders.map((order) => {
                        const isDone = order.status === 'COMPLETED';
                        return (
                          <div
                            key={order.id}
                            className={`p-3.5 rounded-xl border space-y-2 ${
                              isDone ? 'bg-emerald-50/70 border-emerald-300' : 'bg-amber-50/70 border-amber-300'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                                    <Pill className="h-4 w-4 text-[#1D5BB8]" />
                                    {order.title}
                                  </span>
                                  {order.monitoringMinutes && (
                                    <Badge variant="blue" size="sm">
                                      <Clock className="h-3 w-3" /> Theo dõi tại chỗ {order.monitoringMinutes} phút
                                    </Badge>
                                  )}
                                  <Badge variant={isDone ? 'emerald' : 'amber'} size="sm">
                                    {isDone ? 'Đã thực hiện' : 'Chờ thực hiện'}
                                  </Badge>
                                </div>
                                {order.medicationName && (
                                  <p className="text-xs text-slate-700">
                                    Thuốc / Vật tư: <strong>{order.medicationName}</strong>
                                    {order.dosage ? ` — Liều dùng: ${order.dosage}` : ''}
                                  </p>
                                )}
                                {order.instructions && (
                                  <p className="text-xs text-slate-600">{order.instructions}</p>
                                )}
                              </div>
                              <Button
                                variant={isDone ? 'outline' : 'success'}
                                size="sm"
                                className="shrink-0"
                                leftIcon={
                                  isDone ? (
                                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                  ) : (
                                    <Thermometer className="h-4 w-4" />
                                  )
                                }
                                onClick={() => openExecuteModal(ticket, order)}
                              >
                                {isDone ? 'Xem / Cập nhật' : 'Thực hiện y lệnh & Đo lại'}
                              </Button>
                            </div>

                            {isDone && (
                              <div className="text-xs text-emerald-900 space-y-0.5">
                                <p className="font-semibold flex flex-wrap items-center gap-1.5">
                                  <Activity className="h-3.5 w-3.5" />
                                  Thân nhiệt sau theo dõi:{' '}
                                  <strong>{order.followUpTemperature ?? '—'} °C</strong>
                                  {order.completedByNurseName ? ` • Điều dưỡng: ${order.completedByNurseName}` : ''}
                                  {order.completedAt ? ` (${formatDateTimeVN(order.completedAt)})` : ''}
                                </p>
                                {order.executionNotes && <p>Ghi chú: {order.executionNotes}</p>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </Card>
              );
            })()
          ) : (
            <Card padding="lg" className="text-sm text-slate-500 text-center">
              Chọn một phiếu ở bảng bên trái để xem y lệnh.
            </Card>
          )}
        </div>
      )}

      {/* Execute Modal */}
      <Modal
        open={Boolean(execState)}
        onClose={() => setExecState(null)}
        title="Thực hiện Y lệnh & Đo lại sinh hiệu"
        description={
          execState
            ? `BN: ${execState.ticket.patientName} (${execState.ticket.appointmentCode}) — ${execState.order.title}`
            : ''
        }
        size="md"
      >
        {execState && (
          <form onSubmit={handleConfirmExecute} className="space-y-4">
            <div className="p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] text-xs space-y-1 text-slate-800">
              <p className="font-bold text-[#15458E]">{execState.order.title}</p>
              {execState.order.medicationName && (
                <p>
                  Thuốc chỉ định: <strong>{execState.order.medicationName}</strong>{' '}
                  {execState.order.dosage ? `(${execState.order.dosage})` : ''}
                </p>
              )}
              {execState.order.instructions && <p>{execState.order.instructions}</p>}
            </div>

            <fieldset className="rounded-xl border border-[#C7D6EA] p-3 space-y-1.5">
              <legend className="px-1 text-xs font-bold uppercase tracking-wide text-slate-700">
                Kiểm tra 5 đúng ({FIVE_RIGHTS.filter((r) => rightsChecked[r.id]).length}/5)
              </legend>
              {FIVE_RIGHTS.map((r) => (
                <label key={r.id} className="flex items-center gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#1D5BB8]"
                    checked={Boolean(rightsChecked[r.id])}
                    onChange={(e) => setRightsChecked((prev) => ({ ...prev, [r.id]: e.target.checked }))}
                  />
                  {r.label(execState.order, execState.ticket.patientName)}
                </label>
              ))}
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Input
                  label="Nhiệt độ đo lại (°C)"
                  type="number"
                  step="0.1"
                  required
                  value={followUpTemp}
                  onChange={(e) => setFollowUpTemp(e.target.value)}
                  className={
                    !Number.isNaN(parsedModalTemp) && parsedModalTemp >= 38
                      ? 'border-rose-500 bg-rose-50/50'
                      : 'border-emerald-500 bg-emerald-50/40'
                  }
                />
                {!Number.isNaN(parsedModalTemp) && (
                  <p
                    className={`text-[11px] font-semibold mt-1 ${
                      parsedModalTemp >= 38 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {parsedModalTemp >= 38
                      ? 'Vẫn còn sốt (>= 38.0°C) — Tiếp tục theo dõi'
                      : 'Thân nhiệt đã hạ ổn định (< 38.0°C)'}
                  </p>
                )}
              </div>

              <Input
                label="Mạch sau xử trí (lần/phút)"
                type="number"
                value={followUpHeartRate}
                onChange={(e) => setFollowUpHeartRate(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <Input
                label="HA tâm thu"
                type="number"
                value={followUpSysBp}
                onChange={(e) => setFollowUpSysBp(e.target.value)}
              />
              <Input
                label="HA tâm trương"
                type="number"
                value={followUpDiaBp}
                onChange={(e) => setFollowUpDiaBp(e.target.value)}
              />
              <Input
                label="SpO2 (%)"
                type="number"
                value={followUpSpo2}
                onChange={(e) => setFollowUpSpo2(e.target.value)}
              />
            </div>

            <Textarea
              label="Ghi chú thực hiện & Theo dõi tại chỗ"
              value={executionNotes}
              onChange={(e) => setExecutionNotes(e.target.value)}
            />

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-300 bg-emerald-50/60 cursor-pointer">
              <input
                type="checkbox"
                checked={completeVisit}
                onChange={(e) => setCompleteVisit(e.target.checked)}
                className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
              />
              <div className="text-xs">
                <p className="font-bold text-emerald-900">
                  Chuyển trạng thái hồ sơ sang "Hoàn tất"
                </p>
                <p className="text-emerald-800">
                  Sau khi xác nhận, bệnh nhân hoàn tất quy trình khám & có thể gửi đánh giá dịch vụ.
                </p>
              </div>
            </label>

            {execState.ticket.invoicePaidCount < execState.ticket.invoiceTotalCount && (
              <Alert variant="warning">
                Bệnh nhân hiện có {execState.ticket.invoicePaidCount}/
                {execState.ticket.invoiceTotalCount} hóa đơn đã thanh toán. Vẫn có thể hoàn tất y lệnh lâm sàng nếu cấp cứu/hạ sốt trước.
              </Alert>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setExecState(null)}>
                Đóng
              </Button>
              <Button
                type="submit"
                variant="success"
                loading={submitting}
                disabled={!FIVE_RIGHTS.every((r) => rightsChecked[r.id])}
              >
                Xác nhận hoàn tất quy trình khám
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
