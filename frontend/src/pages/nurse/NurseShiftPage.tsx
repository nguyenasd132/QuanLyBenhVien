import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BedDouble, CalendarClock, Copy, DoorOpen, RefreshCw, Save, Users } from 'lucide-react';
import { nurseApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateVN, getTodayISODate } from '@/lib/format';
import type { NurseShiftCode, ShiftAssignmentDto } from '@/types';
import { Alert, Badge, Button, Card, EmptyState, Input, Spinner, Tabs, useToast } from '@/components/ui';

/**
 * Phân công điều dưỡng theo buồng cho từng ca (TT 31/2021/TT-BYT, Điều 13).
 * Điều dưỡng trưởng khoa sửa; điều dưỡng khác chỉ xem.
 * Y lệnh không gắn điều dưỡng: hệ thống tra người bệnh → giường → buồng → điều dưỡng được phân trong ca.
 */

const SHIFT_TABS: Array<{ id: NurseShiftCode; label: string }> = [
  { id: 'MORNING', label: 'Ca sáng 7–14h' },
  { id: 'AFTERNOON', label: 'Ca chiều 14–21h' },
  { id: 'NIGHT', label: 'Ca đêm 21–7h' },
];

function currentShift(): { date: string; shift: NurseShiftCode } {
  const now = new Date();
  const h = now.getHours();
  if (h >= 7 && h < 14) return { date: getTodayISODate(), shift: 'MORNING' };
  if (h >= 14 && h < 21) return { date: getTodayISODate(), shift: 'AFTERNOON' };
  if (h >= 21) return { date: getTodayISODate(), shift: 'NIGHT' };
  const y = new Date(now.getTime() - 86400_000);
  return {
    date: `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`,
    shift: 'NIGHT',
  };
}

type Draft = Record<string, string[]>;

function toDraft(data: ShiftAssignmentDto): Draft {
  return Object.fromEntries(data.rooms.map((r) => [r.id, [...r.nurseIds]]));
}

export const NurseShiftPage: React.FC = () => {
  const toast = useToast();
  const initial = useMemo(currentShift, []);
  const [date, setDate] = useState(initial.date);
  const [shift, setShift] = useState<NurseShiftCode>(initial.shift);
  const [data, setData] = useState<ShiftAssignmentDto | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const apply = (res: ShiftAssignmentDto) => {
    setData(res);
    setDraft(toDraft(res));
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      apply(await nurseApi.getShiftAssignments({ date, shift }));
    } catch (err) {
      toast.error('Không thể tải bảng phân công', err instanceof Error ? err.message : 'Vui lòng thử lại');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [date, shift, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!data) return false;
    return data.rooms.some((r) => {
      const a = [...r.nurseIds].sort().join(',');
      const b = [...(draft[r.id] || [])].sort().join(',');
      return a !== b;
    });
  }, [data, draft]);

  /** Tải công việc theo bản nháp (để ĐD trưởng thấy ngay khi bấm chọn) */
  const loads = useMemo(() => {
    const map: Record<string, { rooms: number; patients: number; level1: number }> = {};
    if (!data) return map;
    for (const n of data.nurses) map[n.id] = { rooms: 0, patients: 0, level1: 0 };
    for (const r of data.rooms) {
      for (const id of draft[r.id] || []) {
        if (!map[id]) continue;
        map[id].rooms += 1;
        map[id].patients += r.occupiedBeds;
        map[id].level1 += r.careLevel1;
      }
    }
    return map;
  }, [data, draft]);

  const unassigned = data ? data.rooms.filter((r) => (draft[r.id] || []).length === 0) : [];
  const unassignedWithPatients = unassigned.filter((r) => r.occupiedBeds > 0);

  const toggle = (roomId: string, nurseId: string) => {
    if (!data?.canEdit) return;
    setDraft((prev) => {
      const cur = prev[roomId] || [];
      return {
        ...prev,
        [roomId]: cur.includes(nurseId) ? cur.filter((x) => x !== nurseId) : [...cur, nurseId],
      };
    });
  };

  const handleSave = async () => {
    if (!data) return;
    setSaving(true);
    try {
      const res = await nurseApi.saveShiftAssignments({
        date,
        shift,
        assignments: data.rooms.map((r) => ({ roomId: r.id, nurseIds: draft[r.id] || [] })),
      });
      apply(res);
      toast.success('Đã lưu phân công', `${res.shiftLabel} ngày ${formatDateVN(date)}`);
    } catch (err) {
      toast.error('Không lưu được phân công', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    setSaving(true);
    try {
      const res = await nurseApi.copyPreviousShift({ date, shift });
      apply(res);
      toast.success('Đã chép phân công ca trước', 'Kiểm tra lại rồi chỉnh nếu cần');
    } catch (err) {
      toast.error('Không chép được ca trước', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <CalendarClock className="h-6 w-6 text-teal-600" /> Phân công buồng theo ca
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {data ? `${data.departmentName} · ` : ''}Y lệnh của người bệnh trong buồng sẽ hiện ở bảng thực hiện của điều dưỡng
            được phân công. Buồng chưa phân công thì cả khoa cùng nhận.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" aria-label="Ngày" />
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="h-4 w-4" /> Tải lại
          </Button>
        </div>
      </div>

      <Tabs activeId={shift} onChange={(id) => setShift(id as NurseShiftCode)} items={SHIFT_TABS} />

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : !data ? (
        <EmptyState title="Chưa có dữ liệu phân công" description="Tài khoản chưa thuộc khoa nào hoặc không tải được dữ liệu." />
      ) : (
        <>
          {!data.canEdit && (
            <Alert variant="info">
              Chỉ điều dưỡng trưởng khoa được sửa phân công. Bạn đang xem bảng phân công của khoa.
            </Alert>
          )}
          {unassignedWithPatients.length > 0 && (
            <Alert variant="warning">
              <span className="font-semibold">{unassignedWithPatients.length} buồng có người bệnh chưa có điều dưỡng:</span>{' '}
              {unassignedWithPatients.map((r) => r.name).join(', ')}. Y lệnh của các buồng này sẽ báo cho cả khoa.
            </Alert>
          )}

          <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
            <div className="space-y-3">
              {data.rooms.length === 0 && (
                <EmptyState title="Khoa chưa có buồng bệnh hoặc phòng thủ thuật" description="Quản trị viên thêm phòng tại mục Cơ sở vật chất." />
              )}
              {data.rooms.map((room) => {
                const selected = draft[room.id] || [];
                return (
                  <Card key={room.id} className={cn('p-4', selected.length === 0 && room.occupiedBeds > 0 && 'border-amber-300 bg-amber-50/40')}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <DoorOpen className="h-5 w-5 text-slate-500" />
                        <span className="font-bold text-slate-900">{room.name}</span>
                        <span className="text-xs text-slate-400">{room.code}</span>
                        {room.roomType === 'PROCEDURE' && <Badge variant="violet">Thủ thuật / lưu theo dõi</Badge>}
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <Badge variant="slate">
                          <BedDouble className="h-3.5 w-3.5 mr-1 inline" />
                          {room.occupiedBeds} người bệnh
                        </Badge>
                        {room.careLevel1 > 0 && <Badge variant="rose">{room.careLevel1} chăm sóc cấp I</Badge>}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {data.nurses.map((n) => {
                        const on = selected.includes(n.id);
                        return (
                          <button
                            key={n.id}
                            type="button"
                            disabled={!data.canEdit}
                            onClick={() => toggle(room.id, n.id)}
                            aria-pressed={on}
                            className={cn(
                              'px-3 py-1.5 rounded-full border text-sm font-medium transition',
                              on
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-teal-400',
                              !data.canEdit && 'cursor-default',
                              !data.canEdit && !on && 'opacity-50',
                            )}
                          >
                            {n.fullName}
                          </button>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
            </div>

            <div className="space-y-3">
              <Card className="p-4 space-y-3">
                <div className="font-bold text-slate-900 flex items-center gap-2">
                  <Users className="h-5 w-5 text-slate-500" /> Tải công việc trong ca
                </div>
                {data.nurses.map((n) => {
                  const l = loads[n.id] || { rooms: 0, patients: 0, level1: 0 };
                  return (
                    <div key={n.id} className="flex items-center justify-between gap-2 text-sm">
                      <div>
                        <div className="font-semibold text-slate-800">
                          {n.fullName}{' '}
                          {n.position === 'HEAD' && <Badge variant="violet">ĐD trưởng</Badge>}
                        </div>
                        <div className="text-xs text-slate-500">
                          {l.rooms} buồng · {l.patients} người bệnh
                          {l.level1 > 0 ? ` · ${l.level1} cấp I` : ''}
                        </div>
                      </div>
                      {l.rooms === 0 && <Badge variant="slate">Chưa phân</Badge>}
                    </div>
                  );
                })}
                {data.nurses.length === 0 && <div className="text-sm text-slate-500">Khoa chưa có điều dưỡng.</div>}
              </Card>

              {data.canEdit && (
                <Card className="p-4 space-y-2">
                  <Button className="w-full" onClick={() => void handleSave()} disabled={saving || !dirty}>
                    <Save className="h-4 w-4" /> Lưu phân công
                  </Button>
                  <Button variant="outline" className="w-full" onClick={() => void handleCopy()} disabled={saving}>
                    <Copy className="h-4 w-4" /> Chép từ ca trước
                  </Button>
                  {dirty && (
                    <div className="text-xs text-amber-700 flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5" /> Có thay đổi chưa lưu
                    </div>
                  )}
                </Card>
              )}
              <Link to="/nurse/orders" className="block text-sm text-teal-700 font-semibold hover:underline">
                → Mở bảng thực hiện y lệnh
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
