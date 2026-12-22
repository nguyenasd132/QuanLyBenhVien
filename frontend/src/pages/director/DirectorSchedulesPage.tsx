import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, CalendarPlus, RefreshCw, SlidersHorizontal, UserCheck } from 'lucide-react';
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
  Tabs,
  useToast,
} from '@/components/ui';

type ShiftLimits = Pick<DoctorDto, 'minPatientsPerShift' | 'maxPatientsPerShift'>;

/** "10 – 25 lượt / buổi", "Ít nhất 10 lượt / buổi", "Tối đa 25 lượt / buổi" hoặc "Chưa đặt giới hạn". */
const formatShiftLimits = (d?: ShiftLimits | null): string => {
  const min = d?.minPatientsPerShift ?? null;
  const max = d?.maxPatientsPerShift ?? null;
  if (min != null && max != null) return `${min} – ${max} lượt / buổi`;
  if (min != null) return `Ít nhất ${min} lượt / buổi`;
  if (max != null) return `Tối đa ${max} lượt / buổi`;
  return 'Chưa đặt giới hạn';
};

const hasShiftLimits = (d?: ShiftLimits | null) =>
  d?.minPatientsPerShift != null || d?.maxPatientsPerShift != null;

/** Kéo số lượt vào khoảng giới hạn của bác sĩ. */
const clampToShiftLimits = (value: number, d?: ShiftLimits | null): number => {
  let v = value;
  if (d?.maxPatientsPerShift != null) v = Math.min(v, d.maxPatientsPerShift);
  if (d?.minPatientsPerShift != null) v = Math.max(v, d.minPatientsPerShift);
  return v;
};

const isWithinShiftLimits = (value: number, d?: ShiftLimits | null) =>
  clampToShiftLimits(value, d) === value;

const parseLimitInput = (raw: string): number | null => {
  const t = raw.trim();
  return t === '' ? null : Number(t);
};

/**
 * Lịch làm việc bác sĩ (cổng Giám đốc): xem toàn viện và điều chỉnh khi cần
 * (thêm buổi khám, đổi số lượt, tạm ngưng hoặc mở lại buổi), và đặt giới hạn
 * số bệnh nhân tối thiểu / tối đa mỗi buổi cho từng bác sĩ.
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

  const [view, setView] = useState<'SCHEDULES' | 'LIMITS'>('SCHEDULES');
  const [limitsDoctor, setLimitsDoctor] = useState<DoctorDto | null>(null);
  const [limitsForm, setLimitsForm] = useState({ min: '', max: '', applyToUpcoming: true });
  const [savingLimits, setSavingLimits] = useState<boolean>(false);

  const doctorsById = useMemo(() => new Map(doctors.map((d) => [d.id, d] as const)), [doctors]);
  const selectedDoctor = doctorsById.get(schedForm.doctorId);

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
    if (!isWithinShiftLimits(Number(schedForm.maxPatients), selectedDoctor)) {
      toast.warning(
        'Số lượt ngoài giới hạn của bác sĩ',
        `Bác sĩ này được nhận ${formatShiftLimits(selectedDoctor).toLowerCase()}.`
      );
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

  const openLimitsModal = (d: DoctorDto) => {
    setLimitsDoctor(d);
    setLimitsForm({
      min: d.minPatientsPerShift != null ? String(d.minPatientsPerShift) : '',
      max: d.maxPatientsPerShift != null ? String(d.maxPatientsPerShift) : '',
      applyToUpcoming: true,
    });
  };

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!limitsDoctor) return;
    const min = parseLimitInput(limitsForm.min);
    const max = parseLimitInput(limitsForm.max);
    for (const v of [min, max]) {
      if (v != null && (!Number.isInteger(v) || v < 1 || v > 100)) {
        toast.warning('Giới hạn không hợp lệ', 'Nhập số nguyên từ 1 đến 100, hoặc để trống.');
        return;
      }
    }
    if (min != null && max != null && min > max) {
      toast.warning('Giới hạn không hợp lệ', 'Số bệnh nhân tối thiểu không được lớn hơn tối đa.');
      return;
    }
    setSavingLimits(true);
    try {
      const res = await directorApi.updateDoctorShiftLimits(limitsDoctor.id, {
        minPatientsPerShift: min,
        maxPatientsPerShift: max,
        applyToUpcoming: limitsForm.applyToUpcoming,
      });
      toast.success(
        `Đã lưu giới hạn cho ${limitsDoctor.fullName}`,
        limitsForm.applyToUpcoming && res.adjustedCount > 0
          ? `Đã điều chỉnh ${res.adjustedCount} buổi sắp tới theo giới hạn mới.`
          : formatShiftLimits(res.doctor)
      );
      if (res.skipped.length > 0) {
        toast.warning(
          `${res.skipped.length} buổi chưa thể giảm số lượt`,
          `Các buổi này đã có nhiều lượt đặt hơn mức tối đa mới: ${res.skipped
            .slice(0, 3)
            .map((s) => `${formatDateVN(s.scheduleDate)} (${getSessionShortLabel(s.session)})`)
            .join(', ')}${res.skipped.length > 3 ? '…' : ''}.`
        );
      }
      setLimitsDoctor(null);
      await loadAll();
    } catch (err) {
      toast.error('Lưu giới hạn thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSavingLimits(false);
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
            Xem lịch khám toàn viện theo Buổi Sáng / Chiều, điều chỉnh khi cần và đặt giới hạn số
            bệnh nhân mỗi buổi cho từng bác sĩ.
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
              setSchedForm((f) => {
                const doctorId = f.doctorId || doctors[0]?.id || '';
                return {
                  ...f,
                  doctorId,
                  maxPatients: clampToShiftLimits(f.maxPatients, doctorsById.get(doctorId)),
                };
              });
              setSchedModalOpen(true);
            }}
          >
            Điều chỉnh lịch
          </Button>
        </div>
      </div>

      <Tabs
        activeId={view}
        onChange={(id) => setView(id as 'SCHEDULES' | 'LIMITS')}
        items={[
          {
            id: 'SCHEDULES',
            label: 'Lịch khám',
            count: schedules.length,
            icon: <CalendarDays className="h-4 w-4" />,
          },
          {
            id: 'LIMITS',
            label: 'Giới hạn bệnh nhân / buổi',
            count: doctors.filter(hasShiftLimits).length,
            icon: <SlidersHorizontal className="h-4 w-4" />,
          },
        ]}
      />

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
        {view === 'SCHEDULES' && (
          <div className="w-full sm:w-48">
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
        )}
      </div>

      {loading ? (
        <Spinner label="Đang tải lịch bác sĩ..." />
      ) : view === 'LIMITS' ? (
        <div className="space-y-3">
          <Card className="bg-[#EDF3FB]">
            <CardContent className="p-3 text-xs text-slate-600">
              Đặt số bệnh nhân tối thiểu và tối đa mỗi buổi cho từng bác sĩ. Khi phân lịch, "Số lượt
              tối đa / buổi" phải nằm trong khoảng này (áp dụng cả khi bác sĩ tự chỉnh lịch). Để trống
              một ô nghĩa là không giới hạn ở đầu đó.
            </CardContent>
          </Card>
          <Table
            data={doctors}
            rowKey={(d) => d.id}
            emptyState={<EmptyState title="Chưa có bác sĩ đang hoạt động" />}
            columns={[
              {
                key: 'doctor',
                header: 'Bác sĩ & Khoa',
                render: (d) => (
                  <div>
                    <p className="font-bold text-slate-900">{d.fullName}</p>
                    <p className="text-xs text-slate-600">
                      {d.doctorCode} • {d.department.name}
                    </p>
                  </div>
                ),
              },
              {
                key: 'limits',
                header: 'Giới hạn mỗi buổi',
                render: (d) => (
                  <Badge variant={hasShiftLimits(d) ? 'emerald' : 'slate'} size="sm">
                    {formatShiftLimits(d)}
                  </Badge>
                ),
              },
              {
                key: 'action',
                header: '',
                render: (d) => (
                  <Button
                    variant="outline"
                    size="xs"
                    leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                    onClick={() => openLimitsModal(d)}
                  >
                    Đặt giới hạn
                  </Button>
                ),
              },
            ]}
          />
        </div>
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
              render: (s) => {
                const doc = doctorsById.get(s.doctorId);
                const outside = !isWithinShiftLimits(s.maxPatients, doc);
                return (
                  <div>
                    <span className="text-xs font-bold text-[#1D5BB8]">
                      {s.bookedCount} / {s.maxPatients} lượt
                    </span>
                    {outside && (
                      <p className="text-[11px] font-semibold text-amber-700">
                        Ngoài giới hạn ({formatShiftLimits(doc)})
                      </p>
                    )}
                  </div>
                );
              },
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
            onChange={(e) =>
              setSchedForm((f) => ({
                ...f,
                doctorId: e.target.value,
                maxPatients: clampToShiftLimits(f.maxPatients, doctorsById.get(e.target.value)),
              }))
            }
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
              min={selectedDoctor?.minPatientsPerShift ?? 1}
              max={selectedDoctor?.maxPatientsPerShift ?? 60}
              hint={`Giới hạn của bác sĩ: ${formatShiftLimits(selectedDoctor).toLowerCase()}`}
              error={
                isWithinShiftLimits(Number(schedForm.maxPatients), selectedDoctor)
                  ? undefined
                  : `Phải trong khoảng: ${formatShiftLimits(selectedDoctor).toLowerCase()}`
              }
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

      <Modal
        open={limitsDoctor !== null}
        onClose={() => setLimitsDoctor(null)}
        title="Giới hạn bệnh nhân mỗi buổi"
        description={
          limitsDoctor ? `${limitsDoctor.fullName} — ${limitsDoctor.department.name}` : undefined
        }
      >
        <form onSubmit={handleSaveLimits} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Tối thiểu / buổi"
              type="number"
              min={1}
              max={100}
              placeholder="Không giới hạn"
              value={limitsForm.min}
              onChange={(e) => setLimitsForm((f) => ({ ...f, min: e.target.value }))}
              hint="Để trống nếu không cần"
            />
            <Input
              label="Tối đa / buổi"
              type="number"
              min={1}
              max={100}
              placeholder="Không giới hạn"
              value={limitsForm.max}
              onChange={(e) => setLimitsForm((f) => ({ ...f, max: e.target.value }))}
              hint="Để trống nếu không cần"
            />
          </div>

          <label className="flex items-start gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={limitsForm.applyToUpcoming}
              onChange={(e) => setLimitsForm((f) => ({ ...f, applyToUpcoming: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded text-[#1D5BB8]"
            />
            <span>
              Áp dụng cho các buổi từ hôm nay trở đi
              <span className="block text-xs font-normal text-slate-600">
                Số lượt tối đa của các buổi sắp tới được kéo vào khoảng mới. Buổi đã có nhiều lượt đặt
                hơn mức tối đa mới sẽ giữ nguyên.
              </span>
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLimitsDoctor(null)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={savingLimits}>
              Lưu giới hạn
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
