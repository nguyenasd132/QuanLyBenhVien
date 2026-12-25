import React, { useState } from 'react';
import { Ban, CheckCircle2, Clock, PenLine, Plus, Trash2, UserCheck, Users } from 'lucide-react';
import { publicApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateVN, getTodayISODate } from '@/lib/format';
import type { MedicalOrderDto, MedicalOrderItemInput, MedicalOrderType, ResponsibleNursesDto } from '@/types';
import { Badge, Button, Input, SearchCombobox, Select, Textarea } from '@/components/ui';

/**
 * Thành phần dùng chung để bác sĩ ra y lệnh cho NGƯỜI BỆNH (không chọn điều dưỡng).
 * Điều dưỡng thực hiện được hệ thống tra theo giường → buồng → phân công ca.
 */

export const ORDER_TYPE_OPTIONS: Array<{ value: MedicalOrderType; label: string }> = [
  { value: 'MEDICATION', label: 'Thuốc' },
  { value: 'PROCEDURE', label: 'Thủ thuật' },
  { value: 'MONITORING', label: 'Theo dõi' },
  { value: 'CARE', label: 'Chăm sóc' },
  { value: 'DIET', label: 'Dinh dưỡng' },
];

export const ORDER_TYPE_LABEL: Record<MedicalOrderType, string> = Object.fromEntries(
  ORDER_TYPE_OPTIONS.map((o) => [o.value, o.label])
) as Record<MedicalOrderType, string>;

export const ROUTE_OPTIONS = [
  'Uống',
  'Tiêm tĩnh mạch',
  'Tiêm bắp',
  'Tiêm dưới da',
  'Truyền tĩnh mạch',
  'Ngậm dưới lưỡi',
  'Đặt hậu môn',
  'Khí dung',
  'Bôi ngoài da',
  'Nhỏ mắt',
];

export function defaultScheduleTimes(n: number): string[] {
  switch (n) {
    case 1:
      return ['08:00'];
    case 2:
      return ['08:00', '20:00'];
    case 3:
      return ['08:00', '14:00', '20:00'];
    case 4:
      return ['06:00', '12:00', '18:00', '22:00'];
    default:
      return [];
  }
}

export type DraftOrderItem = MedicalOrderItemInput & { key: string };

let keySeq = 0;
const nextKey = () => `o${Date.now()}_${keySeq++}`;

export function emptyOrderItem(orderType: MedicalOrderType = 'MEDICATION'): DraftOrderItem {
  return {
    key: nextKey(),
    orderType,
    title: '',
    medicineId: null,
    medicationName: '',
    strength: '',
    dose: '',
    route: orderType === 'MEDICATION' ? 'Uống' : '',
    timesPerDay: orderType === 'MEDICATION' ? 2 : null,
    scheduleTimes: orderType === 'MEDICATION' ? defaultScheduleTimes(2) : [],
    startDate: getTodayISODate(),
    durationDays: 1,
    isStat: false,
    monitoringMinutes: null,
    instructions: '',
  };
}

/** Y lệnh mẫu hay dùng */
export const ORDER_PRESETS: Array<{ id: string; label: string; build: () => DraftOrderItem }> = [
  {
    id: 'fever',
    label: '+ Y lệnh hạ sốt theo dõi tại chỗ 30 phút',
    build: () => ({
      ...emptyOrderItem('MEDICATION'),
      medicationName: 'Paracetamol',
      strength: '500mg',
      dose: '1 viên',
      route: 'Uống',
      timesPerDay: null,
      scheduleTimes: [],
      isStat: true,
      monitoringMinutes: 30,
      instructions: 'Dùng ngay, đo lại nhiệt độ sau 30 phút. Báo bác sĩ nếu nhiệt độ ≥ 38,5°C.',
    }),
  },
  {
    id: 'vitals',
    label: '+ Đo sinh hiệu 4 lần/ngày',
    build: () => ({
      ...emptyOrderItem('MONITORING'),
      title: 'Đo mạch, nhiệt độ, huyết áp, nhịp thở, SpO₂',
      timesPerDay: 4,
      scheduleTimes: defaultScheduleTimes(4),
      durationDays: 3,
    }),
  },
  {
    id: 'dressing',
    label: '+ Thay băng vết thương',
    build: () => ({
      ...emptyOrderItem('PROCEDURE'),
      title: 'Thay băng, rửa vết thương',
      timesPerDay: 1,
      scheduleTimes: defaultScheduleTimes(1),
      durationDays: 3,
    }),
  },
];

/** Bỏ khóa cục bộ, chuẩn hóa chuỗi rỗng trước khi gửi lên API */
export function toOrderInputs(items: DraftOrderItem[]): MedicalOrderItemInput[] {
  return items.map(({ key: _key, ...it }) => {
    const clean = (v?: string | null) => (v && v.trim() ? v.trim() : null);
    const isMed = it.orderType === 'MEDICATION';
    return {
      orderType: it.orderType,
      title: clean(it.title),
      medicineId: isMed ? it.medicineId || null : null,
      medicationName: isMed ? clean(it.medicationName) : null,
      strength: isMed ? clean(it.strength) : null,
      dose: clean(it.dose),
      route: clean(it.route),
      timesPerDay: it.isStat ? null : it.timesPerDay || null,
      scheduleTimes: it.isStat ? [] : (it.scheduleTimes || []).filter((t) => /^\d{2}:\d{2}$/.test(t)),
      startDate: it.startDate || undefined,
      durationDays: it.isStat ? 1 : it.durationDays || 1,
      isStat: Boolean(it.isStat),
      monitoringMinutes: it.monitoringMinutes || null,
      instructions: clean(it.instructions),
    };
  });
}

/** Kiểm tra nhanh phía giao diện (máy chủ kiểm tra lại đầy đủ) */
export function orderItemProblem(it: DraftOrderItem): string | null {
  if (it.orderType === 'MEDICATION') {
    if (!it.medicationName?.trim() && !it.medicineId) return 'Chưa nhập tên thuốc';
    if (!it.dose?.trim()) return 'Chưa nhập liều mỗi lần';
    if (!it.route?.trim()) return 'Chưa chọn đường dùng';
  } else if (!it.title?.trim()) {
    return 'Chưa nhập nội dung y lệnh';
  }
  return null;
}

// ---------------------------------------------------------------------------

export const OrderItemsEditor: React.FC<{
  items: DraftOrderItem[];
  onChange: (items: DraftOrderItem[]) => void;
  /** Ẩn loại Thuốc (ví dụ tờ điều trị đã có bảng thuốc riêng) */
  allowMedication?: boolean;
  showPresets?: boolean;
}> = ({ items, onChange, allowMedication = true, showPresets = true }) => {
  const typeOptions = allowMedication ? ORDER_TYPE_OPTIONS : ORDER_TYPE_OPTIONS.filter((o) => o.value !== 'MEDICATION');
  const patch = (key: string, p: Partial<DraftOrderItem>) =>
    onChange(items.map((it) => (it.key === key ? { ...it, ...p } : it)));

  return (
    <div className="space-y-3">
      {items.map((it, idx) => {
        const isMed = it.orderType === 'MEDICATION';
        const problem = orderItemProblem(it);
        return (
          <div key={it.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-500">Y lệnh {idx + 1}</span>
              <Button
                size="xs"
                variant="ghost"
                aria-label="Xóa y lệnh"
                onClick={() => onChange(items.filter((x) => x.key !== it.key))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-2">
              <Select
                aria-label="Loại y lệnh"
                value={it.orderType}
                onChange={(e) => {
                  const t = e.target.value as MedicalOrderType;
                  patch(it.key, {
                    orderType: t,
                    route: t === 'MEDICATION' ? it.route || 'Uống' : it.route,
                  });
                }}
                options={typeOptions}
              />
              {isMed ? (
                <SearchCombobox
                  value={it.medicationName || ''}
                  onValueChange={(v) => patch(it.key, { medicationName: v, medicineId: null })}
                  onSelect={(s) => patch(it.key, { medicationName: s.title, medicineId: s.id })}
                  loadSuggestions={async (q) => {
                    const meds = await publicApi.getMedicines({ search: q });
                    return meds.slice(0, 10).map((m) => ({
                      id: m.id,
                      title: m.name,
                      subtitle: [m.genericName, m.dosageForm, m.unit].filter(Boolean).join(' · '),
                      tags: m.stockQuantity <= 0 ? [{ label: 'Hết hàng', tone: 'rose' as const }] : undefined,
                    }));
                  }}
                  placeholder="Tên thuốc (tìm trong danh mục)"
                />
              ) : (
                <Input
                  aria-label="Nội dung y lệnh"
                  placeholder="Ví dụ: Đo huyết áp, thay băng, cho ăn cháo..."
                  value={it.title || ''}
                  onChange={(e) => patch(it.key, { title: e.target.value })}
                />
              )}
            </div>
            {isMed && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <Input
                  placeholder="Hàm lượng (500mg)"
                  aria-label="Hàm lượng"
                  value={it.strength || ''}
                  onChange={(e) => patch(it.key, { strength: e.target.value })}
                />
                <Input
                  placeholder="Liều mỗi lần (1 viên)"
                  aria-label="Liều mỗi lần"
                  value={it.dose || ''}
                  onChange={(e) => patch(it.key, { dose: e.target.value })}
                />
                <Select
                  aria-label="Đường dùng"
                  value={it.route || ''}
                  onChange={(e) => patch(it.key, { route: e.target.value })}
                  options={[{ value: '', label: 'Đường dùng' }, ...ROUTE_OPTIONS.map((r) => ({ value: r, label: r }))]}
                />
              </div>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <label className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 h-10">
                <input
                  type="checkbox"
                  checked={Boolean(it.isStat)}
                  onChange={(e) => patch(it.key, { isStat: e.target.checked })}
                />
                Dùng ngay (1 lần)
              </label>
              {!it.isStat && (
                <>
                  <Select
                    aria-label="Số lần mỗi ngày"
                    className="w-32"
                    value={String(it.timesPerDay || 0)}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      patch(it.key, { timesPerDay: n || null, scheduleTimes: defaultScheduleTimes(n) });
                    }}
                    options={[
                      { value: '0', label: 'Không định giờ' },
                      { value: '1', label: '1 lần/ngày' },
                      { value: '2', label: '2 lần/ngày' },
                      { value: '3', label: '3 lần/ngày' },
                      { value: '4', label: '4 lần/ngày' },
                    ]}
                  />
                  {(it.scheduleTimes || []).map((t, i) => (
                    <Input
                      key={i}
                      type="time"
                      aria-label={`Giờ thực hiện ${i + 1}`}
                      className="w-28"
                      value={t}
                      onChange={(e) =>
                        patch(it.key, {
                          scheduleTimes: (it.scheduleTimes || []).map((x, j) => (j === i ? e.target.value : x)),
                        })
                      }
                    />
                  ))}
                  <Input
                    type="number"
                    min={1}
                    max={14}
                    aria-label="Số ngày"
                    className="w-24"
                    value={it.durationDays || 1}
                    onChange={(e) => patch(it.key, { durationDays: Math.max(1, Math.min(14, Number(e.target.value) || 1)) })}
                  />
                  <span className="text-sm text-slate-500 h-10 inline-flex items-center">ngày</span>
                </>
              )}
              <Input
                type="number"
                min={0}
                max={240}
                aria-label="Theo dõi sau (phút)"
                placeholder="Theo dõi sau (phút)"
                className="w-44"
                value={it.monitoringMinutes ?? ''}
                onChange={(e) => patch(it.key, { monitoringMinutes: e.target.value ? Number(e.target.value) : null })}
              />
            </div>
            <Textarea
              aria-label="Ghi chú cho điều dưỡng"
              placeholder="Ghi chú cho điều dưỡng (ví dụ: báo bác sĩ nếu HA > 160/100)"
              rows={2}
              value={it.instructions || ''}
              onChange={(e) => patch(it.key, { instructions: e.target.value })}
            />
            {problem && <p className="text-xs text-amber-700">{problem}</p>}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button
          size="xs"
          variant="outline"
          leftIcon={<Plus className="h-3.5 w-3.5" />}
          onClick={() => onChange([...items, emptyOrderItem(allowMedication ? 'MEDICATION' : 'MONITORING')])}
        >
          Thêm y lệnh
        </Button>
        {showPresets &&
          ORDER_PRESETS.filter((p) => allowMedication || p.id !== 'fever').map((p) => (
            <Button key={p.id} size="xs" variant="ghost" onClick={() => onChange([...items, p.build()])}>
              {p.label}
            </Button>
          ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------

export const ResponsibleNurseNote: React.FC<{ responsible: ResponsibleNursesDto | null; outpatientRoom?: string | null }> = ({
  responsible,
  outpatientRoom,
}) => {
  if (!responsible) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 flex items-start gap-2">
        <Users className="h-4 w-4 mt-0.5 shrink-0" />
        <span>
          Y lệnh gửi cho người bệnh{outpatientRoom ? ` tại ${outpatientRoom}` : ''}. Điều dưỡng được phân công buồng trong ca
          sẽ nhận và thực hiện.
        </span>
      </div>
    );
  }
  const loc = responsible.location;
  return (
    <div
      className={cn(
        'rounded-xl border px-3 py-2 text-xs flex items-start gap-2',
        responsible.assigned ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-amber-200 bg-amber-50 text-amber-900'
      )}
    >
      {responsible.assigned ? <UserCheck className="h-4 w-4 mt-0.5 shrink-0" /> : <Users className="h-4 w-4 mt-0.5 shrink-0" />}
      <span>
        {loc ? `${loc.roomName}${loc.bedNumber ? `, giường ${loc.bedNumber}` : ''} · ` : ''}
        {responsible.shiftLabel}:{' '}
        {responsible.assigned ? (
          <strong>{responsible.nurses.join(', ')}</strong>
        ) : (
          <strong>buồng chưa được phân công, y lệnh báo cho cả khoa</strong>
        )}
        . Hệ thống tự chuyển cho điều dưỡng ca sau theo phân công.
      </span>
    </div>
  );
};

const ORDER_STATUS: Record<string, { label: string; variant: 'amber' | 'emerald' | 'rose' | 'slate' | 'blue' }> = {
  DRAFT: { label: 'Nháp, chưa ký', variant: 'amber' },
  ACTIVE: { label: 'Đang hiệu lực', variant: 'blue' },
  COMPLETED: { label: 'Đã hoàn thành', variant: 'emerald' },
  STOPPED: { label: 'Đã ngưng', variant: 'rose' },
  CANCELLED: { label: 'Đã hủy', variant: 'slate' },
};

function timeVN(iso: string): string {
  return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
}

export function orderScheduleText(o: Pick<MedicalOrderDto, 'isStat' | 'scheduleTimes' | 'durationDays' | 'startDate' | 'monitoringMinutes'>): string {
  const parts: string[] = [];
  if (o.isStat) parts.push('Dùng ngay');
  else if (o.scheduleTimes.length) parts.push(`${o.scheduleTimes.join(', ')} × ${o.durationDays} ngày từ ${formatDateVN(o.startDate)}`);
  else parts.push(`${o.durationDays} ngày từ ${formatDateVN(o.startDate)}`);
  if (o.monitoringMinutes) parts.push(`theo dõi lại sau ${o.monitoringMinutes} phút`);
  return parts.join(' · ');
}

export const OrderList: React.FC<{
  orders: MedicalOrderDto[];
  busyId?: string | null;
  onSign?: (order: MedicalOrderDto) => void;
  onStop?: (order: MedicalOrderDto, reason: string) => void;
  emptyText?: string;
}> = ({ orders, busyId, onSign, onStop, emptyText = 'Chưa có y lệnh.' }) => {
  const [stopping, setStopping] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  if (orders.length === 0) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return (
    <div className="space-y-2">
      {orders.map((o) => {
        const st = ORDER_STATUS[o.status] ?? ORDER_STATUS.DRAFT;
        const doneCount = o.administrations.filter((a) => a.status === 'DONE').length;
        const total = o.administrations.filter((a) => a.status !== 'CANCELLED').length;
        const lastNotDone = o.administrations.find((a) => a.status === 'NOT_DONE');
        return (
          <div key={o.id} className="rounded-xl border border-slate-200 p-3 text-sm space-y-1.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="slate">{ORDER_TYPE_LABEL[o.orderType]}</Badge>
                  <span className="font-semibold text-slate-900">{o.title}</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {orderScheduleText(o)}
                  {o.executionRoom ? ` · ${o.executionRoom.name}` : ''}
                </div>
                {o.instructions && <div className="text-xs text-slate-600 mt-0.5">Ghi chú: {o.instructions}</div>}
              </div>
              <div className="flex flex-col items-end gap-1">
                <Badge variant={st.variant}>{st.label}</Badge>
                {total > 0 && (
                  <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Đã làm {doneCount}/{total}
                  </span>
                )}
              </div>
            </div>
            {lastNotDone && (
              <div className="text-xs text-rose-700">
                Không thực hiện được lúc {timeVN(lastNotDone.scheduledAt)}: {lastNotDone.notDoneReason}
              </div>
            )}
            {o.status === 'STOPPED' && o.stopReason && <div className="text-xs text-rose-700">Lý do ngưng: {o.stopReason}</div>}
            <div className="text-[11px] text-slate-400">
              BS {o.orderedByDoctorName}
              {o.signedAt ? ` · ký ${timeVN(o.signedAt)} ${formatDateVN(o.signedAt)}` : ''}
            </div>
            {(o.status === 'DRAFT' || o.status === 'ACTIVE') && (onSign || onStop) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {o.status === 'DRAFT' && onSign && (
                  <Button size="xs" variant="success" loading={busyId === o.id} onClick={() => onSign(o)}>
                    <PenLine className="h-3.5 w-3.5" /> Ký y lệnh
                  </Button>
                )}
                {onStop && stopping !== o.id && (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setStopping(o.id);
                      setReason('');
                    }}
                  >
                    <Ban className="h-3.5 w-3.5" /> {o.status === 'DRAFT' ? 'Hủy' : 'Ngưng y lệnh'}
                  </Button>
                )}
                {onStop && stopping === o.id && (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <Input
                      className="min-w-[220px]"
                      placeholder="Lý do ngưng (bắt buộc)"
                      aria-label="Lý do ngưng"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                    <Button
                      size="xs"
                      variant="danger"
                      disabled={reason.trim().length < 3}
                      loading={busyId === o.id}
                      onClick={() => {
                        onStop(o, reason.trim());
                        setStopping(null);
                      }}
                    >
                      Xác nhận ngưng
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setStopping(null)}>
                      Thôi
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
