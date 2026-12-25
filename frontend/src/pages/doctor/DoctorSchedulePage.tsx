import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Power,
  Users,
} from 'lucide-react';
import { doctorApi } from '@/lib/api';
import { formatDateVN, getSessionShortLabel, getTodayISODate } from '@/lib/format';
import type { DoctorScheduleDto, SessionType } from '@/types';

// Lịch làm việc do Giám đốc phân công (POST /api/director/schedules).
// Bác sĩ chỉ xem lịch, chỉnh thời gian TB mỗi BN, ghi chú và tạm nghỉ, không tự mở buổi khám.
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Modal,
  Spinner,
  Textarea,
  useToast,
} from '@/components/ui';

function addDaysISO(baseIso: string, delta: number): string {
  const d = new Date(`${baseIso}T00:00:00`);
  d.setDate(d.getDate() + delta);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Mô tả định mức BN mỗi buổi Giám đốc đặt cho bác sĩ (giống describeShiftLimits ở backend). */
function describeShiftLimits(min?: number | null, max?: number | null): string {
  if (min != null && max != null) return `từ ${min} đến ${max} bệnh nhân`;
  if (min != null) return `ít nhất ${min} bệnh nhân`;
  if (max != null) return `tối đa ${max} bệnh nhân`;
  return 'chưa đặt giới hạn';
}

export const DoctorSchedulePage: React.FC = () => {
  const toast = useToast();
  const [startDate, setStartDate] = useState<string>(getTodayISODate());
  const [schedules, setSchedules] = useState<DoctorScheduleDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingSchedule, setEditingSchedule] = useState<DoctorScheduleDto | null>(null);
  const [formAvgMinutes, setFormAvgMinutes] = useState<number>(12);
  const [leaveTarget, setLeaveTarget] = useState<DoctorScheduleDto | null>(null);
  const [leaveReason, setLeaveReason] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const endDate = useMemo(() => addDaysISO(startDate, 6), [startDate]);

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    try {
      const data = await doctorApi.getSchedules({ from: startDate, to: endDate });
      setSchedules(data);
    } catch (err) {
      toast.error(
        'Không thể tải lịch làm việc',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, toast]);

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  const weekDates = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDaysISO(startDate, i));
  }, [startDate]);

  const scheduleMap = useMemo(() => {
    const map = new Map<string, DoctorScheduleDto>();
    schedules.forEach((s) => {
      map.set(`${s.scheduleDate}_${s.session}`, s);
    });
    return map;
  }, [schedules]);

  // Định mức là của bác sĩ (không theo từng buổi) nên lấy từ buổi bất kỳ trong tuần đang xem.
  const shiftLimitsText = useMemo(() => {
    const withLimits = schedules.find((s) => s.minPatientsPerShift !== undefined);
    return withLimits
      ? describeShiftLimits(withLimits.minPatientsPerShift, withLimits.maxPatientsPerShift)
      : null;
  }, [schedules]);

  const openEditModal = (s: DoctorScheduleDto) => {
    setEditingSchedule(s);
    setFormAvgMinutes(s.avgMinutesPerPatient);
    setFormNotes(s.notes || '');
    setModalOpen(true);
  };

  const openLeaveModal = (s: DoctorScheduleDto) => {
    setLeaveTarget(s);
    setLeaveReason('');
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveTarget) return;
    if (leaveReason.trim().length < 5) {
      toast.warning('Thiếu lý do', 'Vui lòng nhập lý do xin nghỉ (ít nhất 5 ký tự).');
      return;
    }
    setSavingId(leaveTarget.id);
    try {
      await doctorApi.requestLeave(leaveTarget.id, { reason: leaveReason.trim() });
      toast.success(
        'Đã gửi đơn xin nghỉ cho Giám đốc',
        `${formatDateVN(leaveTarget.scheduleDate)} • ${getSessionShortLabel(leaveTarget.session)}. Buổi khám vẫn mở cho tới khi Giám đốc duyệt.`
      );
      setLeaveTarget(null);
      await loadSchedules();
    } catch (err) {
      toast.error('Gửi đơn xin nghỉ thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSchedule) return;
    setSubmitting(true);
    try {
      await doctorApi.updateSchedule(editingSchedule.id, {
        avgMinutesPerPatient: Number(formAvgMinutes),
        notes: formNotes.trim() || undefined,
      });
      toast.success('Đã cập nhật thông tin buổi khám');
      setModalOpen(false);
      await loadSchedules();
    } catch (err) {
      toast.error(
        'Không thể lưu lịch khám',
        err instanceof Error ? err.message : 'Vui lòng kiểm tra lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Lịch làm việc do Giám đốc phân công
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Buổi khám và số lượt khám tối đa do Giám đốc sắp xếp. Bác sĩ xem lịch, ghi chú và
            chỉnh thời gian trung bình mỗi bệnh nhân.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ChevronLeft className="h-4 w-4" />}
            onClick={() => setStartDate((d) => addDaysISO(d, -7))}
          >
            Tuần trước
          </Button>
          <Button variant="outline" size="sm" onClick={() => setStartDate(getTodayISODate())}>
            Hôm nay
          </Button>
          <Button
            variant="outline"
            size="sm"
            rightIcon={<ChevronRight className="h-4 w-4" />}
            onClick={() => setStartDate((d) => addDaysISO(d, 7))}
          >
            Tuần sau
          </Button>
        </div>
      </div>

      <Card padding="sm" className="bg-[#EDF3FB]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-600">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <Calendar className="h-4 w-4 text-[#1D5BB8]" />
            <span>
              Khoảng hiển thị: {formatDateVN(startDate)} – {formatDateVN(endDate)}
            </span>
          </div>
          <span>Buổi Sáng: 07:30 - 11:30 • Buổi Chiều: 13:30 - 17:00</span>
        </div>
        {shiftLimitsText && (
          <p
            data-testid="shift-limits-info"
            className="mt-2 flex items-center gap-2 text-xs sm:text-sm text-slate-700"
          >
            <Users className="h-4 w-4 text-[#1D5BB8]" />
            Định mức do Giám đốc quy định: <strong>{shiftLimitsText}</strong> mỗi buổi
          </p>
        )}
      </Card>

      {loading ? (
        <Spinner label="Đang tải lịch làm việc..." />
      ) : weekDates.length === 0 ? (
        <EmptyState title="Không có lịch" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {weekDates.map((dateStr) => {
            const morning = scheduleMap.get(`${dateStr}_MORNING`);
            const afternoon = scheduleMap.get(`${dateStr}_AFTERNOON`);
            const dayName = new Date(`${dateStr}T00:00:00`).toLocaleDateString('vi-VN', {
              weekday: 'long',
            });
            const isToday = dateStr === getTodayISODate();

            return (
              <Card key={dateStr} className={isToday ? 'border-[#1D5BB8] ring-1 ring-[#1D5BB8]/20' : ''}>
                <CardHeader className="py-3.5 bg-[#EDF3FB]">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-sm capitalize">{dayName}</CardTitle>
                      {isToday && (
                        <Badge variant="blue" size="sm">
                          Hôm nay
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{formatDateVN(dateStr)}</p>
                  </div>
                </CardHeader>
                <CardContent className="p-4 space-y-3">
                  {(['MORNING', 'AFTERNOON'] as SessionType[]).map((sess) => {
                    const item = sess === 'MORNING' ? morning : afternoon;
                    if (!item) {
                      return (
                        <div
                          key={sess}
                          className="p-3 rounded-xl border border-dashed border-[#9EC0EC] bg-[#EDF3FB] flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-700">
                              {getSessionShortLabel(sess)}
                            </p>
                            <p className="text-[11px] text-slate-600">Chưa được phân công</p>
                          </div>
                        </div>
                      );
                    }

                    const pct = item.maxPatients
                      ? Math.min(100, Math.round((item.bookedCount / item.maxPatients) * 100))
                      : 0;

                    return (
                      <div
                        key={sess}
                        className={`p-3.5 rounded-xl border transition-colors ${
                          item.isAvailable
                            ? 'bg-white border-[#C7D6EA]'
                            : 'bg-slate-50 border-slate-300 opacity-85'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4 text-[#1D5BB8]" />
                            <span className="text-xs sm:text-sm font-bold text-slate-900">
                              {getSessionShortLabel(sess)}
                            </span>
                            <span className="text-[11px] text-slate-600">
                              ({item.startTime} - {item.endTime})
                            </span>
                          </div>
                          {!item.isAvailable ? (
                            <Badge variant="slate" size="sm" dot>
                              {item.leaveRequest ? 'Nghỉ (GĐ đã duyệt)' : 'Tạm ngưng'}
                            </Badge>
                          ) : item.leaveRequest ? (
                            <Badge variant="amber" size="sm" dot>
                              Chờ duyệt nghỉ
                            </Badge>
                          ) : (
                            <Badge variant="emerald" size="sm" dot>
                              Đang mở
                            </Badge>
                          )}
                        </div>

                        <div className="mt-2.5">
                          <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-3.5 w-3.5 text-slate-600" />
                              Đã đặt: <strong>{item.bookedCount}</strong> / {item.maxPatients} lượt
                            </span>
                            <span className="text-[11px] text-slate-600">
                              ~{item.avgMinutesPerPatient} phút/BN
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#DCEAFB] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#1D5BB8] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        {item.notes && (
                          <p className="text-[11px] text-slate-600 mt-2 italic">"{item.notes}"</p>
                        )}
                        {item.leaveRequest && (
                          <p
                            data-testid={`leave-request-${item.id}`}
                            className="text-[11px] text-amber-800 mt-2"
                          >
                            Đơn xin nghỉ: {item.leaveRequest.reason}
                          </p>
                        )}

                        <div className="mt-3 flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="xs"
                            leftIcon={<Edit3 className="h-3 w-3" />}
                            onClick={() => openEditModal(item)}
                          >
                            Chi tiết buổi
                          </Button>
                          {item.isAvailable && !item.leaveRequest && dateStr >= getTodayISODate() && (
                            <Button
                              variant="ghost"
                              size="xs"
                              leftIcon={<Power className="h-3 w-3" />}
                              loading={savingId === item.id}
                              onClick={() => openLeaveModal(item)}
                            >
                              Xin nghỉ
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Thông tin buổi khám"
        description={
          editingSchedule
            ? `${formatDateVN(editingSchedule.scheduleDate)} • ${getSessionShortLabel(editingSchedule.session)}`
            : undefined
        }
      >
        <form onSubmit={handleSaveModal} className="space-y-4">

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              data-testid="schedule-capacity-readonly"
              className="p-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB]"
            >
              <p className="text-xs font-semibold text-slate-700">Số lượt khám tối đa</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5">
                {editingSchedule ? `${editingSchedule.maxPatients} lượt` : '—'}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Do Giám đốc quy định
                {shiftLimitsText ? ` (${shiftLimitsText} mỗi buổi)` : ''}, bác sĩ không tự điều
                chỉnh.
              </p>
            </div>
            <Input
              label="Thời gian TB mỗi BN (phút)"
              type="number"
              min={5}
              max={60}
              value={formAvgMinutes}
              onChange={(e) => setFormAvgMinutes(Number(e.target.value))}
              required
            />
          </div>

          <Textarea
            label="Ghi chú lịch khám"
            placeholder="Ví dụ: Khám ưu tiên tái khám tim mạch..."
            value={formNotes}
            onChange={(e) => setFormNotes(e.target.value)}
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Lưu thay đổi
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(leaveTarget)}
        onClose={() => setLeaveTarget(null)}
        title="Xin nghỉ buổi khám"
        description={
          leaveTarget
            ? `${formatDateVN(leaveTarget.scheduleDate)} • ${getSessionShortLabel(leaveTarget.session)} • đã có ${leaveTarget.bookedCount} lượt đặt`
            : undefined
        }
      >
        <form onSubmit={handleSubmitLeave} className="space-y-4">
          <p className="text-xs sm:text-sm text-slate-700">
            Đơn được gửi tới Giám đốc. Buổi khám vẫn mở nhận bệnh nhân cho tới khi Giám đốc duyệt
            (tạm ngưng buổi khám và sắp xếp lại bệnh nhân đã đặt).
          </p>
          <Textarea
            label="Lý do xin nghỉ *"
            placeholder="Ví dụ: Ốm, đi hội thảo chuyên môn, việc gia đình..."
            value={leaveReason}
            onChange={(e) => setLeaveReason(e.target.value)}
            data-testid="leave-reason"
          />
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setLeaveTarget(null)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={Boolean(leaveTarget && savingId === leaveTarget.id)}>
              Gửi đơn xin nghỉ
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
