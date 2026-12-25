import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Megaphone,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Stethoscope,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { doctorApi } from '@/lib/api';
import {
  formatDateVN,
  formatQueueNumber,
  getSessionLabel,
} from '@/lib/format';
import type {
  AppointmentDto,
  DoctorQueueResponseDto,
  DoctorQueueSessionDto,
  SessionType,
} from '@/types';
import {
  AppointmentStatusBadge,
  Badge,
  BookingTypeBadge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DatePickerCalendar,
  EmptyState,
  Input,
  Spinner,
  Tabs,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';

type QueueTabMode = 'CURRENT' | 'MORNING' | 'AFTERNOON' | 'PAST';

function getVietnamClockInfo(): {
  dateISO: string;
  hour: number;
  timeLabel: string;
  session: SessionType;
} {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour ?? 12);
  const minute = parts.minute ?? '00';
  return {
    dateISO: `${parts.year}-${parts.month}-${parts.day}`,
    hour,
    timeLabel: `${String(hour).padStart(2, '0')}:${minute}`,
    session: hour < 12 ? 'MORNING' : 'AFTERNOON',
  };
}

function shiftISODate(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export const DoctorQueuePage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [vnClock, setVnClock] = useState(() => getVietnamClockInfo());
  const [selectedDate, setSelectedDate] = useState<string>(() => getVietnamClockInfo().dateISO);
  const [tabMode, setTabMode] = useState<QueueTabMode>('CURRENT');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [queueData, setQueueData] = useState<DoctorQueueResponseDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Cập nhật đồng hồ giờ Việt Nam mỗi phút
  useEffect(() => {
    const id = window.setInterval(() => setVnClock(getVietnamClockInfo()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveSession: 'ALL' | SessionType =
    tabMode === 'CURRENT'
      ? vnClock.session
      : tabMode === 'PAST'
        ? 'ALL'
        : tabMode;

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const data = await doctorApi.getQueue({
        date: selectedDate,
        session: effectiveSession === 'ALL' ? undefined : effectiveSession,
      });
      setQueueData(data);
    } catch (err) {
      toast.error(
        'Không thể tải hàng đợi khám',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedDate, effectiveSession, toast]);

  useEffect(() => {
    void loadQueue();
    const timer = window.setInterval(() => {
      void loadQueue();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadQueue]);

  // Chỉ gọi số: không tự hoàn tất người đang khám. Lượt khám hoàn tất khi bác sĩ "Kết thúc ca khám" trong hồ sơ.
  const handleCallNext = async (session: SessionType) => {
    setBusyKey(`call-next-${session}`);
    try {
      const called = await doctorApi.callNext({ date: selectedDate, session });
      if (called) {
        toast.success(
          `Đã gọi số ${formatQueueNumber(called.queueNumber)}`,
          `Bệnh nhân ${called.patientName} (${called.patientCode})`
        );
      } else {
        toast.info('Không còn bệnh nhân chờ trong buổi này');
      }
      await loadQueue();
    } catch (err) {
      toast.error(
        'Không thể gọi số tiếp theo',
        err instanceof Error ? err.message : 'Đã xảy ra lỗi'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleStatusChange = async (
    apt: AppointmentDto,
    action: 'START' | 'COMPLETE' | 'NO_SHOW'
  ) => {
    setBusyKey(`${apt.id}-${action}`);
    try {
      const statusMap = {
        START: 'IN_PROGRESS',
        COMPLETE: 'COMPLETED',
        NO_SHOW: 'NO_SHOW',
      } as const;
      await doctorApi.updateAppointmentStatus(apt.id, {
        action,
        status: statusMap[action],
      });
      const labelMap = {
        START: 'Đã bắt đầu khám',
        COMPLETE: 'Đã hoàn tất lượt khám',
        NO_SHOW: 'Đã đánh dấu vắng mặt',
      };
      toast.success(labelMap[action], `${formatQueueNumber(apt.queueNumber)} • ${apt.patientName}`);
      await loadQueue();
    } catch (err) {
      toast.error(
        'Cập nhật trạng thái thất bại',
        err instanceof Error ? err.message : 'Đã xảy ra lỗi'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const filterAppointments = useCallback(
    (list: AppointmentDto[]) => {
      const sorted = [...list].sort((a, b) => a.queueNumber - b.queueNumber);
      if (!searchQuery.trim()) return sorted;
      const q = searchQuery.trim().toLowerCase();
      return sorted.filter(
        (a) =>
          a.patientName.toLowerCase().includes(q) ||
          a.patientCode.toLowerCase().includes(q) ||
          a.appointmentCode.toLowerCase().includes(q) ||
          String(a.queueNumber).includes(q) ||
          (a.chiefComplaint || '').toLowerCase().includes(q)
      );
    },
    [searchQuery]
  );

  const summaryStats = useMemo(() => {
    if (!queueData) return { total: 0, waiting: 0, inProgress: 0, completed: 0 };
    const m = queueData.morning.stats;
    const a = queueData.afternoon.stats;
    if (effectiveSession === 'MORNING') return m;
    if (effectiveSession === 'AFTERNOON') return a;
    return {
      total: m.total + a.total,
      waiting: m.waiting + a.waiting,
      inProgress: m.inProgress + a.inProgress,
      completed: m.completed + a.completed,
    };
  }, [queueData, effectiveSession]);

  const handleTabChange = (nextTab: QueueTabMode) => {
    setTabMode(nextTab);
    if (nextTab === 'PAST') {
      if (selectedDate >= vnClock.dateISO) {
        setSelectedDate(shiftISODate(vnClock.dateISO, -1));
      }
    } else if (nextTab === 'CURRENT') {
      setSelectedDate(vnClock.dateISO);
    }
  };

  const renderSessionSection = (sessionKey: SessionType, sessionData: DoctorQueueSessionDto) => {
    const filteredList = filterAppointments(sessionData.appointments || []);
    const { currentServing, nextWaiting, schedule, stats } = sessionData;
    const isMorning = sessionKey === 'MORNING';

    return (
      <Card key={sessionKey} className="overflow-hidden">
        <CardHeader className="bg-[#EDF3FB] flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div
              className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                isMorning
                  ? 'bg-amber-50 text-amber-800 border border-amber-300'
                  : 'bg-[#DCEAFB] text-[#1D5BB8] border border-[#9EC0EC]'
              }`}
            >
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{getSessionLabel(sessionKey)}</CardTitle>
                {schedule ? (
                  <Badge variant={schedule.isAvailable ? 'emerald' : 'slate'} size="sm" dot>
                    {schedule.isAvailable
                      ? `Mở nhận • ${schedule.bookedCount}/${schedule.maxPatients} lượt`
                      : 'Tạm ngưng nhận'}
                  </Badge>
                ) : (
                  <Badge variant="slate" size="sm">
                    Chưa cấu hình lịch
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Chờ khám: <strong className="text-slate-700">{stats.waiting}</strong> • Đang khám:{' '}
                <strong className="text-slate-700">{stats.inProgress}</strong> • Hoàn thành:{' '}
                <strong className="text-slate-700">{stats.completed}</strong>
              </p>
            </div>
          </div>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Megaphone className="h-4 w-4" />}
            loading={busyKey === `call-next-${sessionKey}`}
            disabled={!nextWaiting || Boolean(currentServing)}
            title={
              currentServing
                ? `Đang khám STT ${formatQueueNumber(currentServing.queueNumber)}: kết thúc ca khám trong hồ sơ trước khi gọi số tiếp theo`
                : undefined
            }
            data-testid={`call-next-${sessionKey}`}
            onClick={() => handleCallNext(sessionKey)}
          >
            Gọi số tiếp theo
            {nextWaiting ? ` (${formatQueueNumber(nextWaiting.queueNumber)})` : ''}
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Current serving highlight */}
          {currentServing && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-[#DCEAFB] to-[#EDF3FB] border border-[#9EC0EC] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="h-14 w-14 rounded-2xl bg-[#1D5BB8] text-white flex flex-col items-center justify-center shrink-0 shadow-sm">
                  <span className="text-[10px] font-semibold uppercase opacity-80">STT</span>
                  <span className="text-lg font-extrabold leading-none">
                    {formatQueueNumber(currentServing.queueNumber)}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#1D5BB8]">
                      Đang khám hiện tại
                    </span>
                    <AppointmentStatusBadge status={currentServing.status} />
                    {currentServing.isPriority && (
                      <Badge variant="rose" size="sm">
                        Ưu tiên
                      </Badge>
                    )}
                    {typeof currentServing.nursingProcedure?.vitals?.temperature === 'number' &&
                      currentServing.nursingProcedure.vitals.temperature >= 38 && (
                        <span
                          data-testid={`current-fever-badge-${currentServing.appointmentCode}`}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300 text-xs font-bold"
                        >
                          Sốt {currentServing.nursingProcedure.vitals.temperature}°C
                        </span>
                      )}
                    {currentServing.patientAllergies && currentServing.patientAllergies.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold">
                        Dị ứng: {currentServing.patientAllergies.map((a) => a.name).join(', ')}
                      </span>
                    )}
                    {currentServing.clinicalStage === 'WAITING_CLS' && (
                      <Badge variant="amber" size="sm">
                        Chờ kết quả CLS
                      </Badge>
                    )}
                    {currentServing.clinicalStage === 'CLS_READY' && (
                      <Badge variant="emerald" size="sm">
                        Đã có kết quả CLS
                      </Badge>
                    )}
                    {currentServing.clinicalStage === 'WAITING_PAYMENT_ORDERS' && (
                      <Badge variant="amber" size="sm">
                        Chờ thanh toán & Thực hiện y lệnh
                      </Badge>
                    )}
                  </div>
                  <p className="text-base font-bold text-slate-900 mt-0.5">
                    {currentServing.patientName}{' '}
                    <span className="text-xs font-semibold text-slate-600">
                      ({currentServing.patientCode})
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">
                    {currentServing.chiefComplaint || 'Chưa ghi nhận lý do khám'} • Giờ dự kiến:{' '}
                    {currentServing.estimatedTime}
                  </p>
                  <p
                    data-testid={`finish-exam-hint-${sessionKey}`}
                    className="text-[11px] text-[#15458E] font-semibold mt-1"
                  >
                    Kết thúc ca khám trong hồ sơ (hoặc chỉ định CLS cho BN đi làm) để gọi số tiếp theo.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Stethoscope className="h-4 w-4" />}
                  onClick={() =>
                    navigate(`/doctor/exam/${currentServing.id}?date=${selectedDate}`, {
                      state: { appointment: currentServing },
                    })
                  }
                >
                  Mở phòng khám & Kê đơn
                </Button>
              </div>
            </div>
          )}

          {/* Queue list */}
          {filteredList.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="Chưa có lượt khám trong buổi này"
              description={
                searchQuery
                  ? 'Không tìm thấy bệnh nhân khớp với từ khóa tìm kiếm.'
                  : 'Khi bệnh nhân đặt lịch hoặc điều dưỡng tiếp nhận tại quầy, danh sách STT sẽ hiển thị tại đây.'
              }
            />
          ) : (
            <div className="divide-y divide-[#C7D6EA] border border-[#C7D6EA] rounded-2xl overflow-hidden bg-white">
              {filteredList.map((apt) => {
                const isServing = apt.status === 'IN_PROGRESS';
                const canStart = apt.status === 'BOOKED' || apt.status === 'CHECKED_IN';
                return (
                  <div
                    key={apt.id}
                    className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                      isServing ? 'bg-[#DCEAFB]/40' : 'hover:bg-[#EDF3FB]'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div
                        className={`h-12 w-12 rounded-xl flex flex-col items-center justify-center shrink-0 font-extrabold border ${
                          isServing
                            ? 'bg-[#1D5BB8] text-white border-[#1D5BB8]'
                            : apt.status === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : apt.status === 'CANCELLED' || apt.status === 'NO_SHOW'
                                ? 'bg-slate-100 text-slate-600 border-slate-300'
                                : 'bg-[#EDF3FB] text-[#1D5BB8] border-[#9EC0EC]'
                        }`}
                      >
                        <span className="text-sm">{formatQueueNumber(apt.queueNumber)}</span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm sm:text-base">
                            {apt.patientName}
                          </span>
                          <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                            {apt.patientCode}
                          </span>
                          <AppointmentStatusBadge status={apt.status} />
                          <BookingTypeBadge type={apt.bookingType} />
                          {apt.isPriority && (
                            <Badge variant="rose" size="sm">
                              Ưu tiên
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600 mt-1">
                          <span>Mã hẹn: {apt.appointmentCode}</span>
                          <span>Dự kiến: {apt.estimatedTime}</span>
                          {apt.timeSlot && (
                            <span className="font-semibold text-[#15458E]">
                              Khung giờ: {apt.timeSlot}
                            </span>
                          )}
                          {apt.patientPhone && <span>SĐT: {apt.patientPhone}</span>}
                          {apt.hasNursingProcedure ? (
                            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <Activity className="h-3.5 w-3.5" /> Đã đo sinh hiệu
                            </span>
                          ) : (
                            <span className="text-amber-800 font-medium">Chưa đo sinh hiệu</span>
                          )}
                          {typeof apt.nursingProcedure?.vitals?.temperature === 'number' &&
                            apt.nursingProcedure.vitals.temperature >= 38 && (
                              <span
                                data-testid={`fever-badge-${apt.appointmentCode}`}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300 font-bold"
                              >
                                Sốt {apt.nursingProcedure.vitals.temperature}°C
                              </span>
                            )}
                          {apt.patientAllergies && apt.patientAllergies.length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 font-bold">
                              Dị ứng: {apt.patientAllergies.map((a) => a.name).join(', ')}
                            </span>
                          )}
                          {apt.clinicalStage === 'WAITING_CLS' && (
                            <Badge variant="amber" size="sm">
                              Chờ kết quả CLS
                            </Badge>
                          )}
                          {apt.clinicalStage === 'CLS_READY' && (
                            <Badge variant="emerald" size="sm">
                              Đã có kết quả CLS
                            </Badge>
                          )}
                          {apt.clinicalStage === 'WAITING_PAYMENT_ORDERS' && (
                            <Badge variant="amber" size="sm">
                              Chờ thanh toán & Thực hiện y lệnh
                            </Badge>
                          )}
                          {apt.hasMedicalRecord && (
                            <span className="text-[#1D5BB8] font-semibold inline-flex items-center gap-1">
                              <FileText className="h-3.5 w-3.5" /> Đã có bệnh án
                            </span>
                          )}
                        </div>

                        {apt.chiefComplaint && (
                          <p className="text-xs text-slate-700 mt-1.5 bg-[#EDF3FB] px-3 py-1.5 rounded-lg border border-[#C7D6EA]">
                            <strong>Triệu chứng ban đầu:</strong> {apt.chiefComplaint}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
                      {canStart && (
                        <>
                          <Button
                            variant="primary"
                            size="xs"
                            leftIcon={<Play className="h-3.5 w-3.5" />}
                            loading={busyKey === `${apt.id}-START`}
                            onClick={async () => {
                              await handleStatusChange(apt, 'START');
                              navigate(`/doctor/exam/${apt.id}?date=${selectedDate}`, {
                                state: { appointment: apt },
                              });
                            }}
                          >
                            Bắt đầu khám
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            leftIcon={<UserX className="h-3.5 w-3.5" />}
                            loading={busyKey === `${apt.id}-NO_SHOW`}
                            onClick={() => handleStatusChange(apt, 'NO_SHOW')}
                          >
                            Vắng mặt
                          </Button>
                        </>
                      )}

                      {isServing && (
                        <>
                          <Button
                            variant="primary"
                            size="xs"
                            leftIcon={<Stethoscope className="h-3.5 w-3.5" />}
                            onClick={() =>
                              navigate(`/doctor/exam/${apt.id}?date=${selectedDate}`, {
                                state: { appointment: apt },
                              })
                            }
                          >
                            Khám & Kê đơn
                          </Button>
                          {/* Hồ sơ đã kết thúc ca khám, chỉ còn chờ thanh toán / y lệnh → cho đóng lượt khám.
                              Các trường hợp khác phải "Kết thúc ca khám" trong hồ sơ (backend cũng chặn). */}
                          {apt.clinicalStage === 'WAITING_PAYMENT_ORDERS' && (
                            <Button
                              variant="success"
                              size="xs"
                              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                              loading={busyKey === `${apt.id}-COMPLETE`}
                              onClick={() => handleStatusChange(apt, 'COMPLETE')}
                            >
                              Hoàn tất
                            </Button>
                          )}
                        </>
                      )}

                      {apt.status === 'COMPLETED' && (
                        <Button
                          variant="secondary"
                          size="xs"
                          leftIcon={<FileText className="h-3.5 w-3.5" />}
                          onClick={() =>
                            navigate(`/doctor/exam/${apt.id}?date=${selectedDate}`, {
                              state: { appointment: apt },
                            })
                          }
                        >
                          Xem hồ sơ khám
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Hàng đợi Khám bệnh
            </h2>
            {user?.doctorProfile && (
              <Badge variant="blue">
                {user.doctorProfile.departmentName}
                {user.doctorProfile.roomName ? ` • ${user.doctorProfile.roomName}` : ''}
              </Badge>
            )}
            <Badge variant={vnClock.session === 'MORNING' ? 'amber' : 'violet'}>
              Giờ VN: {vnClock.timeLabel} •{' '}
              {vnClock.session === 'MORNING' ? 'Buổi Sáng' : 'Buổi Chiều'}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {tabMode === 'PAST' ? (
              <>
                Đang xem lại <strong className="text-slate-800">lịch khám cũ</strong> ngày{' '}
                <strong className="text-slate-700">{formatDateVN(selectedDate)}</strong> (cả sáng &amp; chiều).
              </>
            ) : (
              <>
                Tự động hiển thị theo giờ Việt Nam ({vnClock.session === 'MORNING' ? 'Buổi Sáng' : 'Buổi Chiều'}), ngày{' '}
                <strong className="text-slate-700">{formatDateVN(selectedDate)}</strong>.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <DatePickerCalendar
            value={selectedDate}
            onChange={(iso) => {
              setSelectedDate(iso);
              if (iso < vnClock.dateISO) {
                setTabMode('PAST');
              } else if (tabMode === 'PAST' && iso === vnClock.dateISO) {
                setTabMode('CURRENT');
              }
            }}
            align="right"
            className="w-44"
          />
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadQueue()}
          >
            Làm mới hàng đợi
          </Button>
        </div>
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card padding="sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-600">Tổng lượt hôm nay</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">{summaryStats.total}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-[#DCEAFB] text-[#1D5BB8] flex items-center justify-center">
              <Users className="h-5 w-5" />
            </div>
          </div>
        </Card>
        <Card padding="sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-600">Đang chờ khám</p>
              <p className="text-2xl font-extrabold text-amber-800 mt-1">{summaryStats.waiting}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center">
              <Clock className="h-5 w-5" />
            </div>
          </div>
        </Card>
        <Card padding="sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-600">Đang trong phòng</p>
              <p className="text-2xl font-extrabold text-[#1D5BB8] mt-1">
                {summaryStats.inProgress}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-[#DCEAFB] text-[#1D5BB8] flex items-center justify-center">
              <Sparkles className="h-5 w-5" />
            </div>
          </div>
        </Card>
        <Card padding="sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-600">Đã hoàn thành</p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                {summaryStats.completed}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <UserCheck className="h-5 w-5" />
            </div>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Tabs
            activeId={tabMode}
            onChange={(id) => handleTabChange(id as QueueTabMode)}
            items={[
              {
                id: 'CURRENT',
                label:
                  vnClock.session === 'MORNING'
                    ? 'Hiện tại • Buổi Sáng'
                    : 'Hiện tại • Buổi Chiều',
              },
              { id: 'MORNING', label: 'Buổi Sáng (07:30 - 11:30)' },
              { id: 'AFTERNOON', label: 'Buổi Chiều (13:30 - 17:00)' },
              {
                id: 'PAST',
                label: 'Xem lại lịch khám cũ',
                icon: <History className="h-3.5 w-3.5" />,
              },
            ]}
          />
          <div className="w-full sm:w-72">
            <Input
              placeholder="Tìm tên, mã BN, STT..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
          </div>
        </div>

        {/* Quick Past Date Picker Strip with Calendar Widget when in PAST mode */}
        {tabMode === 'PAST' && (
          <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-[#C7D6EA] text-xs">
            <span className="font-bold text-slate-700 inline-flex items-center gap-1.5">
              <History className="h-4 w-4 text-[#1D5BB8]" /> Chọn ngày khám cũ:
            </span>
            <DatePickerCalendar
              value={selectedDate}
              onChange={(iso) => setSelectedDate(iso)}
              maxDate={shiftISODate(vnClock.dateISO, -1)}
              size="sm"
              className="w-40"
              quickPresets={[
                { label: 'Hôm qua', isoDate: shiftISODate(vnClock.dateISO, -1) },
                { label: '-3 ngày', isoDate: shiftISODate(vnClock.dateISO, -3) },
                { label: '-7 ngày', isoDate: shiftISODate(vnClock.dateISO, -7) },
              ]}
            />
            {[
              { label: 'Hôm qua', delta: -1 },
              { label: '2 ngày trước', delta: -2 },
              { label: '7 ngày trước', delta: -7 },
            ].map((d) => {
              const iso = shiftISODate(vnClock.dateISO, d.delta);
              const active = selectedDate === iso;
              return (
                <button
                  key={d.delta}
                  type="button"
                  onClick={() => setSelectedDate(iso)}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold border transition-colors ${
                    active
                      ? 'bg-[#1D5BB8] text-white border-[#1D5BB8]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-[#EDF3FB]'
                  }`}
                >
                  {d.label} ({formatDateVN(iso)})
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleTabChange('CURRENT')}
              className="ml-auto px-2.5 py-1.5 rounded-lg font-semibold bg-white border border-sky-300 text-[#1D5BB8] hover:bg-sky-50"
            >
              Về buổi hiện tại ({formatDateVN(vnClock.dateISO)})
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <Spinner label="Đang tải hàng đợi khám..." />
      ) : !queueData ? (
        <EmptyState
          title="Không có dữ liệu hàng đợi"
          description="Vui lòng thử làm mới hoặc chọn ngày khác."
        />
      ) : (
        <div className="space-y-6">
          {(effectiveSession === 'ALL' || effectiveSession === 'MORNING') &&
            renderSessionSection('MORNING', queueData.morning)}
          {(effectiveSession === 'ALL' || effectiveSession === 'AFTERNOON') &&
            renderSessionSection('AFTERNOON', queueData.afternoon)}
        </div>
      )}
    </div>
  );
};
