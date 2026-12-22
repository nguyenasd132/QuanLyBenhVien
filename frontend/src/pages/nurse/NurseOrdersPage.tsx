import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  ClipboardList,
  Clock,
  DoorOpen,
  Pill,
  RefreshCw,
  Stethoscope,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { nurseApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateVN, getTodayISODate } from '@/lib/format';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import type {
  FiveRight,
  NurseShiftCode,
  WorklistDto,
  WorklistItemDto,
  WorklistPatientDto,
} from '@/types';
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

/**
 * Bảng thực hiện y lệnh của điều dưỡng.
 * Y lệnh gắn với người bệnh; "Buồng của tôi" = các buồng điều dưỡng trưởng phân công cho mình trong ca,
 * "Cả khoa" = mọi y lệnh của khoa (để hỗ trợ đồng nghiệp). Người thực hiện luôn được ghi lại.
 */

const SHIFT_TABS: Array<{ id: NurseShiftCode; label: string }> = [
  { id: 'MORNING', label: 'Ca sáng 7–14h' },
  { id: 'AFTERNOON', label: 'Ca chiều 14–21h' },
  { id: 'NIGHT', label: 'Ca đêm 21–7h' },
];

const ORDER_TYPE_LABEL: Record<string, string> = {
  MEDICATION: 'Thuốc',
  PROCEDURE: 'Thủ thuật',
  MONITORING: 'Theo dõi',
  CARE: 'Chăm sóc',
  DIET: 'Dinh dưỡng',
};

const NOT_DONE_REASONS = [
  'Người bệnh từ chối',
  'Người bệnh vắng mặt tại giường',
  'Người bệnh nôn, chưa dùng được thuốc',
  'Chưa có thuốc / vật tư',
  'Người bệnh đang nhịn ăn chờ thủ thuật',
];

/** Ca hiện tại theo giờ máy (Việt Nam) */
function currentShift(): { date: string; shift: NurseShiftCode } {
  const now = new Date();
  const h = now.getHours();
  if (h >= 7 && h < 14) return { date: getTodayISODate(), shift: 'MORNING' };
  if (h >= 14 && h < 21) return { date: getTodayISODate(), shift: 'AFTERNOON' };
  if (h >= 21) return { date: getTodayISODate(), shift: 'NIGHT' };
  const y = new Date(now.getTime() - 86400_000);
  return { date: `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`, shift: 'NIGHT' };
}

function timeVN(iso: string): string {
  return new Date(iso).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}

function dateShortVN(iso: string): string {
  return new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
}

function rightsFor(item: WorklistItemDto, patient: WorklistPatientDto): Array<{ id: FiveRight; label: string; required: boolean }> {
  const o = item.order;
  const isMed = o.orderType === 'MEDICATION';
  return [
    { id: 'patient', label: `Đúng người bệnh: ${patient.patientName} (${patient.patientCode}), đối chiếu ít nhất 2 thông tin`, required: true },
    { id: 'drug', label: `Đúng thuốc: ${[o.medicationName || o.title, o.strength].filter(Boolean).join(' ')}`, required: isMed },
    { id: 'dose', label: `Đúng liều: ${o.dose || 'theo y lệnh'}`, required: isMed },
    { id: 'route', label: `Đúng đường dùng: ${o.route || 'theo y lệnh'}`, required: isMed },
    { id: 'time', label: `Đúng thời gian: ${timeVN(item.scheduledAt)} (giờ thực hiện được ghi tự động)`, required: isMed },
  ];
}

const STATUS_BADGE: Record<string, { label: string; variant: 'amber' | 'emerald' | 'rose' | 'slate' }> = {
  DUE: { label: 'Chờ thực hiện', variant: 'amber' },
  DONE: { label: 'Đã thực hiện', variant: 'emerald' },
  NOT_DONE: { label: 'Không thực hiện được', variant: 'rose' },
  CANCELLED: { label: 'Đã ngưng', variant: 'slate' },
};

export const NurseOrdersPage: React.FC = () => {
  const toast = useToast();
  const initial = useMemo(currentShift, []);
  const [date, setDate] = useState(initial.date);
  const [shift, setShift] = useState<NurseShiftCode>(initial.shift);
  const [scope, setScope] = useState<'mine' | 'department'>('mine');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [data, setData] = useState<WorklistDto | null>(null);
  const [loading, setLoading] = useState(true);

  const [searchParams, setSearchParams] = useSearchParams();
  // Mở từ Tìm nhanh (Ctrl + K): ?search=... → tìm trong cả khoa
  useEffect(() => {
    const q = searchParams.get('search');
    if (q === null) return;
    setSearch(q);
    setScope('department');
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await nurseApi.getWorklist({ scope, date, shift, search: debouncedSearch || undefined }));
    } catch (err) {
      toast.error('Không thể tải bảng thực hiện y lệnh', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setLoading(false);
    }
  }, [scope, date, shift, debouncedSearch, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  // --- Thực hiện ---
  const [perform, setPerform] = useState<{ item: WorklistItemDto; patient: WorklistPatientDto } | null>(null);
  const [rights, setRights] = useState<Partial<Record<FiveRight, boolean>>>({});
  const [vitals, setVitals] = useState({ temperature: '', heartRate: '', sys: '', dia: '', spo2: '' });
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openPerform = (item: WorklistItemDto, patient: WorklistPatientDto) => {
    setPerform({ item, patient });
    setRights({});
    setVitals({ temperature: '', heartRate: '', sys: '', dia: '', spo2: '' });
    setNotes('');
  };

  const performRights = perform ? rightsFor(perform.item, perform.patient) : [];
  const rightsOk = performRights.every((r) => !r.required || rights[r.id]);

  const submitPerform = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!perform) return;
    if (!rightsOk) {
      toast.error('Chưa kiểm tra đủ', 'Đánh dấu đủ các mục kiểm tra trước khi thực hiện y lệnh.');
      return;
    }
    const num = (v: string) => (v.trim() ? Number(v) : undefined);
    const v = {
      temperature: num(vitals.temperature),
      heartRate: num(vitals.heartRate),
      bloodPressureSystolic: num(vitals.sys),
      bloodPressureDiastolic: num(vitals.dia),
      spo2: num(vitals.spo2),
    };
    const hasVitals = Object.values(v).some((x) => x !== undefined && !Number.isNaN(x));
    setSubmitting(true);
    try {
      const res = await nurseApi.performAdministration(perform.item.id, {
        rightsChecked: (Object.keys(rights) as FiveRight[]).filter((k) => rights[k]),
        vitals: hasVitals ? v : undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(
        res.visitCompleted ? 'Đã thực hiện y lệnh & hoàn tất lượt khám' : 'Đã ghi nhận thực hiện y lệnh',
        `${perform.patient.patientName} • ${perform.item.order.title}`
      );
      setPerform(null);
      await load();
    } catch (err) {
      toast.error('Không ghi nhận được', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSubmitting(false);
    }
  };

  // --- Không thực hiện được ---
  const [notDone, setNotDone] = useState<{ item: WorklistItemDto; patient: WorklistPatientDto } | null>(null);
  const [reason, setReason] = useState('');
  const submitNotDone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notDone || reason.trim().length < 3) return;
    setSubmitting(true);
    try {
      await nurseApi.markAdministrationNotDone(notDone.item.id, reason.trim());
      toast.success('Đã ghi lý do và báo bác sĩ ra y lệnh', notDone.patient.patientName);
      setNotDone(null);
      await load();
    } catch (err) {
      toast.error('Không ghi nhận được', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSubmitting(false);
    }
  };

  const rooms = data?.rooms ?? [];
  const counts = data?.counts ?? { due: 0, overdue: 0, done: 0, notDone: 0 };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">Bảng thực hiện y lệnh</h2>
            {data && <Badge variant="blue">{data.nurse.departmentName}</Badge>}
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Y lệnh bác sĩ ra cho người bệnh. Bạn thấy trước các buồng điều dưỡng trưởng phân công cho mình trong ca.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data?.nurse.isHeadNurse && (
            <Link
              to="/nurse/shifts"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#9EC0EC] bg-white text-xs font-semibold text-[#15458E] hover:bg-[#EDF3FB]"
            >
              <UserCheck className="h-4 w-4" /> Phân công buồng
            </Link>
          )}
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>
            Làm mới
          </Button>
        </div>
      </div>

      <Card padding="sm" className="border-slate-200">
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-40">
              <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Ngày ca trực" />
            </div>
            <Tabs activeId={shift} onChange={(id) => setShift(id as NurseShiftCode)} items={SHIFT_TABS} />
            <Tabs
              activeId={scope}
              onChange={(id) => setScope(id as 'mine' | 'department')}
              variant="underline"
              items={[
                { id: 'mine', label: 'Buồng của tôi' },
                { id: 'department', label: 'Cả khoa' },
              ]}
            />
          </div>
          <div className="w-full sm:w-64">
            <Input
              placeholder="Tìm tên BN, mã BN, buồng, thuốc..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </Card>

      {data && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <DoorOpen className="h-4 w-4 text-[#1D5BB8]" />
            {data.myRooms.length > 0 ? (
              <>
                {data.shiftLabel} {formatDateVN(data.shiftDate)}: bạn phụ trách{' '}
                <strong>{data.myRooms.map((r) => r.name).join(', ')}</strong>
              </>
            ) : (
              <>
                {data.shiftLabel} {formatDateVN(data.shiftDate)}: bạn chưa được phân công buồng nào
              </>
            )}
          </span>
          <Badge variant="amber" size="sm">
            {counts.due} chờ
          </Badge>
          {counts.overdue > 0 && (
            <Badge variant="rose" size="sm">
              {counts.overdue} quá giờ
            </Badge>
          )}
          <Badge variant="emerald" size="sm">
            {counts.done} đã làm
          </Badge>
          {counts.notDone > 0 && (
            <Badge variant="slate" size="sm">
              {counts.notDone} không làm được
            </Badge>
          )}
        </div>
      )}

      {data && scope === 'mine' && data.myRooms.length === 0 && (
        <Alert variant="warning">
          Ca này bạn chưa được phân công buồng. Chọn <strong>Cả khoa</strong> để xem và hỗ trợ y lệnh của khoa
          {data.nurse.isHeadNurse ? ', hoặc vào Phân công buồng để chia việc.' : ', hoặc báo điều dưỡng trưởng.'}
        </Alert>
      )}

      {loading && !data ? (
        <Spinner label="Đang tải bảng thực hiện y lệnh..." />
      ) : rooms.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="Không có y lệnh cần thực hiện trong ca này"
          description="Khi bác sĩ ký y lệnh cho người bệnh nằm ở buồng bạn phụ trách, các lần cần làm sẽ hiện ở đây theo giờ."
        />
      ) : (
        <div className={cn('space-y-4 transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
          {rooms.map((room) => (
            <Card key={room.roomId ?? 'none'} className="overflow-hidden">
              <div className="px-4 py-2.5 bg-[#EDF3FB] border-b border-[#C7D6EA] flex flex-wrap items-center gap-2">
                <DoorOpen className="h-4 w-4 text-[#1D5BB8]" />
                <span className="text-sm font-bold text-slate-900">{room.roomName}</span>
                {room.mine && (
                  <Badge variant="blue" size="sm">
                    Buồng của tôi
                  </Badge>
                )}
                {!room.assigned && room.roomId && (
                  <Badge variant="rose" size="sm">
                    Chưa phân công trong ca
                  </Badge>
                )}
                <span className="ml-auto text-[11px] text-slate-500">{room.patients.length} người bệnh</span>
              </div>
              <div className="divide-y divide-[#E3EBF6]">
                {room.patients.map((p) => (
                  <div key={p.patientId} className="px-4 py-3 grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-3">
                    <div className="space-y-1">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        {p.bedNumber && (
                          <span className="inline-flex items-center gap-1 text-xs font-mono text-[#15458E]">
                            <BedDouble className="h-3.5 w-3.5" />
                            {p.bedNumber}
                          </span>
                        )}
                        <span className="truncate">{p.patientName}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {p.patientCode}
                        {p.dateOfBirth ? ` · ${p.dateOfBirth.slice(0, 4)}` : ''}
                        {p.gender ? ` · ${p.gender === 'MALE' ? 'Nam' : p.gender === 'FEMALE' ? 'Nữ' : 'Khác'}` : ''}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {p.careLevel && (
                          <Badge variant={p.careLevel === 1 ? 'rose' : 'slate'} size="sm">
                            Chăm sóc cấp {p.careLevel === 1 ? 'I' : p.careLevel === 2 ? 'II' : 'III'}
                          </Badge>
                        )}
                        {(p.allergies ?? []).length > 0 && (
                          <Badge variant="rose" size="sm">
                            <AlertTriangle className="h-3 w-3" /> Dị ứng: {(p.allergies ?? []).map((a) => a.name).join(', ')}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {p.items.map((item) => {
                        const st = STATUS_BADGE[item.status] ?? STATUS_BADGE.DUE;
                        const canAct = item.status === 'DUE' && item.order.status === 'ACTIVE';
                        return (
                          <div
                            key={item.id}
                            data-testid={`administration-${item.id}`}
                            className={cn(
                              'flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs',
                              item.status === 'DONE'
                                ? 'bg-emerald-50/60 border-emerald-200'
                                : item.status === 'NOT_DONE'
                                  ? 'bg-rose-50/60 border-rose-200'
                                  : item.status === 'CANCELLED'
                                    ? 'bg-slate-50 border-slate-200 text-slate-500'
                                    : item.overdue
                                      ? 'bg-rose-50 border-rose-300'
                                      : 'bg-amber-50/60 border-amber-200'
                            )}
                          >
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 font-mono font-bold tabular-nums',
                                item.overdue ? 'text-rose-700' : 'text-slate-800'
                              )}
                              title={item.overdue ? 'Quá giờ' : undefined}
                            >
                              <Clock className="h-3.5 w-3.5" />
                              {timeVN(item.scheduledAt)}
                              {dateShortVN(item.scheduledAt) !== dateShortVN(new Date(`${date}T12:00:00+07:00`).toISOString()) && (
                                <span className="font-normal text-[10px]">({dateShortVN(item.scheduledAt)})</span>
                              )}
                            </span>
                            <Badge variant="slate" size="sm">
                              {ORDER_TYPE_LABEL[item.order.orderType] ?? item.order.orderType}
                            </Badge>
                            <span className="font-semibold text-slate-900 min-w-0 flex-1">
                              {item.order.orderType === 'MEDICATION' && <Pill className="inline h-3.5 w-3.5 mr-1 text-[#1D5BB8]" />}
                              {item.order.title}
                              {item.order.isStat && <span className="ml-1 text-rose-700 font-bold">(dùng ngay)</span>}
                              {item.order.monitoringMinutes ? (
                                <span className="ml-1 font-normal text-slate-600">
                                  · theo dõi {item.order.monitoringMinutes} phút
                                </span>
                              ) : null}
                              {item.order.instructions && (
                                <span className="block font-normal text-slate-600">{item.order.instructions}</span>
                              )}
                              <span className="block font-normal text-[11px] text-slate-500">
                                <Stethoscope className="inline h-3 w-3 mr-0.5" />
                                {item.order.orderedByDoctorName}
                                {item.status === 'DONE' && item.performedByName
                                  ? ` · ${item.performedByName} làm lúc ${timeVN(item.performedAt!)}`
                                  : ''}
                                {item.status === 'NOT_DONE' && item.notDoneReason ? ` · Lý do: ${item.notDoneReason}` : ''}
                                {item.order.status === 'STOPPED' && item.order.stopReason
                                  ? ` · Bác sĩ ngưng: ${item.order.stopReason}`
                                  : ''}
                              </span>
                            </span>
                            <Badge variant={item.overdue ? 'rose' : st.variant} size="sm">
                              {item.overdue ? 'Quá giờ' : st.label}
                            </Badge>
                            {canAct && (
                              <span className="inline-flex gap-1.5">
                                <Button
                                  size="xs"
                                  variant="success"
                                  leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                                  onClick={() => openPerform(item, p)}
                                >
                                  Thực hiện
                                </Button>
                                <Button
                                  size="xs"
                                  variant="outline"
                                  leftIcon={<XCircle className="h-3.5 w-3.5" />}
                                  onClick={() => {
                                    setNotDone({ item, patient: p });
                                    setReason('');
                                  }}
                                >
                                  Không làm được
                                </Button>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Thực hiện một lần y lệnh */}
      <Modal
        open={Boolean(perform)}
        onClose={() => setPerform(null)}
        title="Thực hiện y lệnh"
        description={
          perform
            ? `${perform.patient.patientName} (${perform.patient.patientCode})${
                perform.patient.bedNumber ? ` • Giường ${perform.patient.bedNumber}` : ''
              } • ${timeVN(perform.item.scheduledAt)}`
            : ''
        }
        size="md"
      >
        {perform && (
          <form onSubmit={submitPerform} className="space-y-4">
            <div className="p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] text-xs space-y-1 text-slate-800">
              <p className="font-bold text-[#15458E]">{perform.item.order.title}</p>
              {perform.item.order.medicationName && (
                <p>
                  Thuốc: <strong>{[perform.item.order.medicationName, perform.item.order.strength].filter(Boolean).join(' ')}</strong>
                  {perform.item.order.dose ? ` · Liều: ${perform.item.order.dose}` : ''}
                  {perform.item.order.route ? ` · ${perform.item.order.route}` : ''}
                </p>
              )}
              {perform.item.order.instructions && <p>{perform.item.order.instructions}</p>}
              <p className="text-slate-500">Bác sĩ: {perform.item.order.orderedByDoctorName}</p>
            </div>

            {(perform.patient.allergies ?? []).length > 0 && (
              <Alert variant="error">
                Người bệnh dị ứng: {(perform.patient.allergies ?? []).map((a) => a.name).join(', ')}. Đối chiếu kỹ trước khi dùng thuốc.
              </Alert>
            )}

            <fieldset className="rounded-xl border border-[#C7D6EA] p-3 space-y-1.5">
              <legend className="px-1 text-xs font-bold uppercase tracking-wide text-slate-700">
                {perform.item.order.orderType === 'MEDICATION' ? 'Kiểm tra 5 đúng' : 'Kiểm tra trước khi làm'} (
                {performRights.filter((r) => rights[r.id]).length}/{performRights.length})
              </legend>
              {performRights.map((r) => (
                <label key={r.id} className="flex items-center gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#1D5BB8]"
                    checked={Boolean(rights[r.id])}
                    onChange={(e) => setRights((prev) => ({ ...prev, [r.id]: e.target.checked }))}
                  />
                  {r.label}
                  {!r.required && <span className="text-slate-400">(không bắt buộc)</span>}
                </label>
              ))}
            </fieldset>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <Input
                label="Nhiệt độ (°C)"
                type="number"
                step="0.1"
                value={vitals.temperature}
                onChange={(e) => setVitals((v) => ({ ...v, temperature: e.target.value }))}
              />
              <Input
                label="Mạch (l/ph)"
                type="number"
                value={vitals.heartRate}
                onChange={(e) => setVitals((v) => ({ ...v, heartRate: e.target.value }))}
              />
              <Input
                label="HA tâm thu"
                type="number"
                value={vitals.sys}
                onChange={(e) => setVitals((v) => ({ ...v, sys: e.target.value }))}
              />
              <Input
                label="HA tâm trương"
                type="number"
                value={vitals.dia}
                onChange={(e) => setVitals((v) => ({ ...v, dia: e.target.value }))}
              />
              <Input
                label="SpO2 (%)"
                type="number"
                value={vitals.spo2}
                onChange={(e) => setVitals((v) => ({ ...v, spo2: e.target.value }))}
              />
            </div>

            <Textarea
              label="Ghi chú thực hiện & theo dõi"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="VD: Tiêm chậm 3 phút, không phản ứng; theo dõi 30 phút ổn định."
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setPerform(null)}>
                Đóng
              </Button>
              <Button type="submit" variant="success" loading={submitting} disabled={!rightsOk}>
                Xác nhận đã thực hiện
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Không thực hiện được */}
      <Modal
        open={Boolean(notDone)}
        onClose={() => setNotDone(null)}
        title="Không thực hiện được y lệnh"
        description={notDone ? `${notDone.patient.patientName} • ${notDone.item.order.title} • ${timeVN(notDone.item.scheduledAt)}` : ''}
        size="md"
      >
        {notDone && (
          <form onSubmit={submitNotDone} className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {NOT_DONE_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={cn(
                    'px-2.5 py-1 rounded-full border text-xs',
                    reason === r ? 'bg-[#DCEAFB] border-[#1D5BB8] text-[#15458E]' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
            <Textarea label="Lý do" required value={reason} onChange={(e) => setReason(e.target.value)} />
            <p className="text-[11px] text-slate-500">Bác sĩ ra y lệnh sẽ nhận thông báo kèm lý do.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setNotDone(null)}>
                Đóng
              </Button>
              <Button type="submit" variant="danger" loading={submitting} disabled={reason.trim().length < 3}>
                Ghi nhận không thực hiện được
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
