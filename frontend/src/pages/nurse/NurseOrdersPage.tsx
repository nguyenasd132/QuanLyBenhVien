import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Clock,
  Pill,
  RefreshCw,
  Search,
  Thermometer,
  X,
} from 'lucide-react';
import { nurseApi } from '@/lib/api';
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

export const NurseOrdersPage: React.FC = () => {
  const toast = useToast();

  const [tickets, setTickets] = useState<NursingOrderTicketDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<OrderFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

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

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await nurseApi.getNursingOrders({
        status: statusFilter,
        search: searchQuery.trim() || undefined,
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
  }, [statusFilter, searchQuery, toast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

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
  };

  const handleConfirmExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!execState) return;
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

  return (
    <div className="space-y-6">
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
            <Input
              placeholder="Tìm tên BN, mã HS, chẩn đoán..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              rightElement={
                searchQuery ? (
                  <button
                    type="button"
                    aria-label="Xóa tìm kiếm y lệnh"
                    onClick={() => setSearchQuery('')}
                    className="text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : undefined
              }
            />
          </div>
        </div>
      </Card>

      {loading ? (
        <Spinner label="Đang tải danh sách y lệnh cần thực hiện..." />
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="Chưa có y lệnh điều dưỡng nào"
          description="Khi bác sĩ kê kèm y lệnh thực hiện tại chỗ (VD: uống 1 liều hạ sốt theo dõi 30 phút), phiếu sẽ xuất hiện tại đây."
        />
      ) : (
        <div className="space-y-4">
          {tickets.map((ticket) => {
            const initTemp = ticket.initialVitals?.temperature;
            const hasFeverInit = typeof initTemp === 'number' && initTemp >= 38;
            const allDone = ticket.clinicalStage === 'COMPLETED';

            return (
              <Card key={ticket.recordId} padding="md">
                <div className="space-y-4">
                  {/* Top Info */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-800 bg-[#EDF3FB] px-2 py-0.5 rounded-lg border border-[#C7D6EA]">
                          {ticket.appointmentCode}
                        </span>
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
                            ticket.invoicePaidCount >= ticket.invoiceTotalCount &&
                            ticket.invoiceTotalCount > 0
                              ? 'emerald'
                              : 'slate'
                          }
                          size="sm"
                        >
                          Thanh toán: {ticket.invoicePaidCount}/{ticket.invoiceTotalCount} hóa đơn
                        </Badge>
                      </div>

                      <h3 className="text-base font-extrabold text-slate-900">
                        {ticket.patientName}{' '}
                        <span className="text-xs font-medium text-slate-500">
                          ({ticket.patientCode})
                        </span>
                      </h3>
                      <p className="text-xs text-slate-600">
                        Bác sĩ chỉ định: <strong>{ticket.doctorName}</strong> •{' '}
                        {ticket.departmentName} • Ngày khám: {formatDateVN(ticket.appointmentDate)} •
                        Chẩn đoán: <strong>{ticket.diagnosis}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Nursing Orders list */}
                  <div className="space-y-2.5">
                    {ticket.nursingOrders.map((order) => {
                      const isDone = order.status === 'COMPLETED';
                      return (
                        <div
                          key={order.id}
                          className={`p-3.5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                            isDone
                              ? 'bg-emerald-50/70 border-emerald-300'
                              : 'bg-amber-50/70 border-amber-300'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                                <Pill className="h-4 w-4 text-[#1D5BB8]" />
                                {order.title}
                              </span>
                              {order.monitoringMinutes && (
                                <Badge variant="blue" size="sm">
                                  <Clock className="h-3 w-3" /> Theo dõi tại chỗ{' '}
                                  {order.monitoringMinutes} phút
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

                            {isDone && (
                              <div className="pt-1 text-xs text-emerald-900 space-y-0.5">
                                <p className="font-semibold flex items-center gap-1.5">
                                  <Activity className="h-3.5 w-3.5" />
                                  Thân nhiệt sau theo dõi:{' '}
                                  <strong>{order.followUpTemperature ?? '—'} °C</strong>
                                  {order.completedByNurseName
                                    ? ` • Điều dưỡng: ${order.completedByNurseName}`
                                    : ''}
                                  {order.completedAt
                                    ? ` (${formatDateTimeVN(order.completedAt)})`
                                    : ''}
                                </p>
                                {order.executionNotes && <p>Ghi chú: {order.executionNotes}</p>}
                              </div>
                            )}
                          </div>

                          <div className="shrink-0 flex items-center gap-2">
                            <Button
                              variant={isDone ? 'outline' : 'success'}
                              size="sm"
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
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>
            );
          })}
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
              <Button type="submit" variant="success" loading={submitting}>
                Xác nhận hoàn tất quy trình khám
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
