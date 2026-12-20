import React, { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { CARE_LEVEL_SHORT, inpatientApi, type StaySummary } from '@/lib/inpatient-api';
import { Badge, Card, EmptyState, Input, Spinner, useToast } from '@/components/ui';

/** Danh sách người bệnh đang nằm viện — dùng chung cho điều dưỡng và bác sĩ. */
export const StayListPanel: React.FC<{
  selectedId: string | null;
  onSelect: (id: string) => void;
  refreshKey?: number;
  /** Hiện nhãn "Chưa có tờ điều trị hôm nay" (màn hình bác sĩ) */
  showTreatmentFlag?: boolean;
}> = ({ selectedId, onSelect, refreshKey = 0, showTreatmentFlag = false }) => {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<StaySummary[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await inpatientApi.listStays({ search: search.trim() || undefined }));
    } catch (e) {
      toast.error('Không tải được danh sách nội trú', e instanceof Error ? e.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [search, toast]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load, refreshKey]);

  return (
    <Card padding="sm" className="space-y-3">
      <Input
        label={`Người bệnh nội trú (${rows.length})`}
        placeholder="Tên, mã BN, SĐT"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        leftIcon={<Search className="h-4 w-4" />}
      />
      {loading && rows.length === 0 ? (
        <Spinner label="Đang tải..." />
      ) : rows.length === 0 ? (
        <EmptyState title="Không có người bệnh nội trú" />
      ) : (
        <ul className="space-y-1.5 max-h-[65vh] overflow-y-auto pr-1">
          {rows.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onSelect(s.id)}
                className={`w-full text-left rounded-xl border px-3 py-2 transition-colors ${
                  selectedId === s.id ? 'border-[#1D5BB8] bg-[#EDF3FB]' : 'border-slate-200 bg-white hover:border-[#9EC0EC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-slate-900 truncate">{s.patientName}</span>
                  {s.careLevel ? (
                    <Badge variant={s.careLevel === 1 ? 'rose' : s.careLevel === 2 ? 'amber' : 'emerald'} size="sm">
                      {CARE_LEVEL_SHORT[s.careLevel]}
                    </Badge>
                  ) : (
                    <Badge variant="slate" size="sm">Chưa phân cấp</Badge>
                  )}
                </div>
                <p className="text-xs text-slate-500 truncate">
                  {s.bedLabel || s.departmentName} • ngày thứ {s.daysInHospital}
                </p>
                {showTreatmentFlag && !s.treatmentSheetToday && (
                  <p className="text-[11px] font-semibold text-amber-700">Chưa có tờ điều trị hôm nay</p>
                )}
                {s.dischargeSummarySigned && <p className="text-[11px] font-semibold text-emerald-700">Đã ký giấy ra viện</p>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};
