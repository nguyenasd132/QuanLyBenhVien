import React, { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, RefreshCw, UserCheck } from 'lucide-react';
import { directorApi } from '@/lib/api';
import { formatDateVN, getSessionShortLabel, getTodayISODate } from '@/lib/format';
import type { DepartmentDto, DoctorDto, DoctorScheduleDto, SessionType } from '@/types';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  Table,
  useToast,
} from '@/components/ui';

/**
 * Lịch làm việc bác sĩ (cổng Giám đốc): xem toàn viện và điều chỉnh khi cần
 * (thêm buổi khám, đổi số lượt, tạm ngưng hoặc mở lại buổi).
 */
export const DirectorSchedulesPage: React.FC = () => {
  const toast = useToast();

  const [loading, setLoading] = useState<boolean>(true);
  const [deptFilter, setDeptFilter] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>(getTodayISODate());

  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [doctors, setDoctors] = useState<DoctorDto[]>([]);
  const [schedules, setSchedules] = useState<DoctorScheduleDto[]>([]);

  const [schedModalOpen, setSchedModalOpen] = useState<boolean>(false);
  const [schedForm, setSchedForm] = useState({
    doctorId: '',
    fromDate: getTodayISODate(),
    toDate: getTodayISODate(),
    morning: true,
    afternoon: true,
    maxPatients: 20,
    avgMinutesPerPatient: 12,
    isAvailable: true,
  });
  const [saving, setSaving] = useState<boolean>(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [deptsRes, docsRes, schedRes] = await Promise.all([
        directorApi.getDepartments(),
        directorApi.getDoctors({ departmentId: deptFilter || undefined }),
        directorApi.getSchedules({ departmentId: deptFilter || undefined, from: fromDate }),
      ]);
      setDepartments(deptsRes);
      setDoctors(docsRes.filter((d) => d.isActive));
      setSchedules(schedRes);
    } catch (err) {
      toast.error(
        'Không thể tải lịch bác sĩ',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [deptFilter, fromDate, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateBulkSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const sessions: SessionType[] = [];
    if (schedForm.morning) sessions.push('MORNING');
    if (schedForm.afternoon) sessions.push('AFTERNOON');
    if (sessions.length === 0) {
      toast.warning('Chọn ít nhất 1 buổi khám (Sáng hoặc Chiều)');
      return;
    }
    setSaving(true);
    try {
      await directorApi.createSchedules({
        doctorId: schedForm.doctorId,
        fromDate: schedForm.fromDate,
        toDate: schedForm.toDate,
        sessions,
        maxPatients: Number(schedForm.maxPatients),
        avgMinutesPerPatient: Number(schedForm.avgMinutesPerPatient),
        isAvailable: schedForm.isAvailable,
      });
      toast.success('Đã cập nhật lịch khám cho bác sĩ');
      setSchedModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error('Phân lịch thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSchedule = async (s: DoctorScheduleDto) => {
    try {
      await directorApi.updateSchedule(s.id, { isAvailable: !s.isAvailable });
      toast.success(s.isAvailable ? 'Đã tạm ngưng buổi khám' : 'Đã mở lại buổi khám');
      await loadAll();
    } catch (err) {
      toast.error('Cập nhật thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Lịch làm việc Bác sĩ
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Xem lịch khám toàn viện theo Buổi Sáng / Chiều và điều chỉnh khi cần.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadAll()}
          >
            Làm mới
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<CalendarPlus className="h-4 w-4" />}
            disabled={doctors.length === 0}
            onClick={() => {
              setSchedForm((f) => ({ ...f, doctorId: f.doctorId || doctors[0]?.id || '' }));
              setSchedModalOpen(true);
            }}
          >
            Điều chỉnh lịch
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="w-full sm:w-56">
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="">Tất cả chuyên khoa</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-48">
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang tải lịch bác sĩ..." />
      ) : (
        <Table
          data={schedules}
          rowKey={(s) => s.id}
          emptyState={<EmptyState title="Chưa có lịch khám từ ngày đã chọn" />}
          columns={[
            {
              key: 'date',
              header: 'Ngày khám',
              render: (s) => (
                <span className="font-semibold text-slate-900">{formatDateVN(s.scheduleDate)}</span>
              ),
            },
            {
              key: 'doctor',
              header: 'Bác sĩ & Khoa',
              render: (s) => (
                <div>
                  <p className="font-bold text-slate-900">{s.doctorName || '—'}</p>
                  <p className="text-xs text-slate-600">{s.departmentName || '—'}</p>
                </div>
              ),
            },
            {
              key: 'session',
              header: 'Buổi khám',
              render: (s) => (
                <span className="text-xs font-semibold text-slate-700">
                  {getSessionShortLabel(s.session)} ({s.startTime} - {s.endTime})
                </span>
              ),
            },
            {
              key: 'cap',
              header: 'Số lượt',
              render: (s) => (
                <span className="text-xs font-bold text-[#1D5BB8]">
                  {s.bookedCount} / {s.maxPatients} lượt
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (s) => (
                <Badge variant={s.isAvailable ? 'emerald' : 'slate'} size="sm" dot>
                  {s.isAvailable ? 'Đang mở' : 'Tạm ngưng'}
                </Badge>
              ),
            },
            {
              key: 'action',
              header: '',
              render: (s) => (
                <Button
                  variant="outline"
                  size="xs"
                  leftIcon={<UserCheck className="h-3.5 w-3.5" />}
                  onClick={() => void handleToggleSchedule(s)}
                >
                  {s.isAvailable ? 'Tạm ngưng' : 'Mở lại'}
                </Button>
              ),
            },
          ]}
        />
      )}

      <Modal
        open={schedModalOpen}
        onClose={() => setSchedModalOpen(false)}
        title="Điều chỉnh lịch khám của Bác sĩ"
        description="Thêm hoặc cập nhật buổi khám theo khoảng ngày và Buổi Sáng / Buổi Chiều."
      >
        <form onSubmit={handleCreateBulkSchedule} className="space-y-4">
          <Select
            label="Chọn Bác sĩ"
            value={schedForm.doctorId}
            onChange={(e) => setSchedForm((f) => ({ ...f, doctorId: e.target.value }))}
            required
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName} — {d.department.name}
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Từ ngày"
              type="date"
              value={schedForm.fromDate}
              onChange={(e) => setSchedForm((f) => ({ ...f, fromDate: e.target.value }))}
              required
            />
            <Input
              label="Đến ngày"
              type="date"
              value={schedForm.toDate}
              onChange={(e) => setSchedForm((f) => ({ ...f, toDate: e.target.value }))}
              required
            />
            <Input
              label="Số lượt tối đa / buổi"
              type="number"
              min={1}
              max={60}
              value={schedForm.maxPatients}
              onChange={(e) => setSchedForm((f) => ({ ...f, maxPatients: Number(e.target.value) }))}
            />
            <Input
              label="Phút TB / bệnh nhân"
              type="number"
              min={5}
              max={60}
              value={schedForm.avgMinutesPerPatient}
              onChange={(e) =>
                setSchedForm((f) => ({ ...f, avgMinutesPerPatient: Number(e.target.value) }))
              }
            />
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={schedForm.morning}
                onChange={(e) => setSchedForm((f) => ({ ...f, morning: e.target.checked }))}
                className="h-4 w-4 rounded text-[#1D5BB8]"
              />
              Buổi Sáng (07:30 - 11:30)
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={schedForm.afternoon}
                onChange={(e) => setSchedForm((f) => ({ ...f, afternoon: e.target.checked }))}
                className="h-4 w-4 rounded text-[#1D5BB8]"
              />
              Buổi Chiều (13:30 - 17:00)
            </label>
          </div>

          <Card className="bg-[#EDF3FB]">
            <CardContent className="p-3 text-xs text-slate-600">
              Buổi đã có sẽ giữ nguyên số lượt đã đặt và chỉ cập nhật cấu hình mới.
            </CardContent>
          </Card>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSchedModalOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Lưu lịch khám
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
