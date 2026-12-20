import React from 'react';
import { Alert, Badge, Button, Input, Modal, Select, TiptapEditor } from '@/components/ui';
import { formatQueueNumber } from '@/lib/format';
import type { AllergyItem, AppointmentDto, ChecklistData, VitalsData } from '@/types';
import { Activity, AlertTriangle, CheckCircle2, ClipboardCheck, MapPin, ShieldAlert, Trash2 } from 'lucide-react';

const SPECIAL_HISTORY_TAGS = [
  'Tăng huyết áp',
  'Đái tháo đường',
  'Bệnh tim mạch',
  'Hen phế quản / COPD',
  'Đang mang thai / Cho con bú',
  'Người cao tuổi (>75t)',
];

interface TriageModalProps {
  allergyDropdownOpen: boolean;
  bloodGlucose: string;
  checklist: ChecklistData;
  chiefComplaint: string;
  computedBmi: number | undefined;
  consciousness: "ALERT" | "VOICE" | "PAIN" | "UNRESPONSIVE";
  filteredRoutingOptions: { doctorId: string; departmentName: string; label: string; }[];
  handleSaveTriage: (e: React.FormEvent) => Promise<void>;
  matchedAllergens: { name: string; group: string; }[];
  medicalHistoryTags: string[];
  newAllergyName: string;
  newAllergyReaction: string;
  painScore: number;
  routingDepartmentFilter: string;
  routingDepartments: string[];
  routingOptions: { doctorId: string; departmentName: string; label: string; }[];
  savingTriage: boolean;
  setAllergyDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setBloodGlucose: React.Dispatch<React.SetStateAction<string>>;
  setChecklist: React.Dispatch<React.SetStateAction<ChecklistData>>;
  setChiefComplaint: React.Dispatch<React.SetStateAction<string>>;
  setConsciousness: React.Dispatch<React.SetStateAction<"ALERT" | "VOICE" | "PAIN" | "UNRESPONSIVE">>;
  setMedicalHistoryTags: React.Dispatch<React.SetStateAction<string[]>>;
  setNewAllergyName: React.Dispatch<React.SetStateAction<string>>;
  setNewAllergyReaction: React.Dispatch<React.SetStateAction<string>>;
  setPainScore: React.Dispatch<React.SetStateAction<number>>;
  setRoutingDepartmentFilter: React.Dispatch<React.SetStateAction<string>>;
  setTargetDoctorId: React.Dispatch<React.SetStateAction<string>>;
  setTriageAllergies: React.Dispatch<React.SetStateAction<AllergyItem[]>>;
  setTriageApt: React.Dispatch<React.SetStateAction<AppointmentDto | null>>;
  setTriageNotes: React.Dispatch<React.SetStateAction<string>>;
  setTriagePriority: React.Dispatch<React.SetStateAction<"ROUTINE" | "PRIORITY" | "EMERGENCY">>;
  setVitals: React.Dispatch<React.SetStateAction<VitalsData>>;
  targetDoctorId: string;
  triageAllergies: AllergyItem[];
  triageApt: AppointmentDto | null;
  triageNotes: string;
  triagePriority: "ROUTINE" | "PRIORITY" | "EMERGENCY";
  vitals: VitalsData;
}

/** Đo sinh hiệu (Triage), sàng lọc dị ứng/ưu tiên và kiểm tra thủ tục BHYT. */
export const TriageModal: React.FC<TriageModalProps> = ({
  allergyDropdownOpen,
  bloodGlucose,
  checklist,
  chiefComplaint,
  computedBmi,
  consciousness,
  filteredRoutingOptions,
  handleSaveTriage,
  matchedAllergens,
  medicalHistoryTags,
  newAllergyName,
  newAllergyReaction,
  painScore,
  routingDepartmentFilter,
  routingDepartments,
  routingOptions,
  savingTriage,
  setAllergyDropdownOpen,
  setBloodGlucose,
  setChecklist,
  setChiefComplaint,
  setConsciousness,
  setMedicalHistoryTags,
  setNewAllergyName,
  setNewAllergyReaction,
  setPainScore,
  setRoutingDepartmentFilter,
  setTargetDoctorId,
  setTriageAllergies,
  setTriageApt,
  setTriageNotes,
  setTriagePriority,
  setVitals,
  targetDoctorId,
  triageAllergies,
  triageApt,
  triageNotes,
  triagePriority,
  vitals
}) => (
  <Modal
    open={Boolean(triageApt)}
    onClose={() => setTriageApt(null)}
    size="lg"
    title="Đo Sinh hiệu (Triage Vitals) & Kiểm tra Thủ tục BHYT"
    description={
      triageApt
        ? `${formatQueueNumber(triageApt.queueNumber)} • ${triageApt.patientName} (${triageApt.patientCode})`
        : undefined
    }
  >
    <form onSubmit={handleSaveTriage} className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-[#1D5BB8]" />
            Chỉ số Sinh hiệu ban đầu
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            {typeof vitals.temperature === 'number' && vitals.temperature >= 38 && (
              <Badge variant="rose" data-testid="triage-fever-warning">
                <AlertTriangle className="h-3.5 w-3.5" />
                Cảnh báo sốt ({vitals.temperature}°C)
              </Badge>
            )}
            {computedBmi !== undefined && (
              <Badge variant="blue">BMI ước tính: {computedBmi}</Badge>
            )}
          </div>
        </div>
        {typeof vitals.temperature === 'number' && vitals.temperature >= 38 && (
          <Alert variant="error" className="mb-3">
            <strong>Cảnh báo sốt cao ({vitals.temperature}°C):</strong> Nhiệt độ đạt ngưỡng ≥ 38.0°C — hệ thống tự động gắn nhãn cảnh báo chuyển bác sĩ khám.
          </Alert>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Input
            label="Huyết áp tâm thu (mmHg)"
            type="number"
            value={vitals.bloodPressureSystolic ?? ''}
            onChange={(e) =>
              setVitals((v) => ({
                ...v,
                bloodPressureSystolic: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
          <Input
            label="Huyết áp tâm trương (mmHg)"
            type="number"
            value={vitals.bloodPressureDiastolic ?? ''}
            onChange={(e) =>
              setVitals((v) => ({
                ...v,
                bloodPressureDiastolic: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
          <Input
            label="Nhịp tim (lần/phút)"
            type="number"
            value={vitals.heartRate ?? ''}
            onChange={(e) =>
              setVitals((v) => ({
                ...v,
                heartRate: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
          <Input
            label="Nhiệt độ (°C)"
            type="number"
            step="0.1"
            value={vitals.temperature ?? ''}
            onChange={(e) =>
              setVitals((v) => ({
                ...v,
                temperature: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
            className={
              typeof vitals.temperature === 'number' && vitals.temperature >= 38
                ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-200 font-bold text-rose-900'
                : undefined
            }
          />
          <Input
            label="SpO2 (%)"
            type="number"
            max={100}
            value={vitals.spo2 ?? ''}
            onChange={(e) =>
              setVitals((v) => ({
                ...v,
                spo2: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
          <Input
            label="Nhịp thở (lần/phút)"
            type="number"
            value={vitals.respiratoryRate ?? ''}
            onChange={(e) =>
              setVitals((v) => ({
                ...v,
                respiratoryRate: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
          <Input
            label="Chiều cao (cm)"
            type="number"
            value={vitals.heightCm ?? ''}
            onChange={(e) =>
              setVitals((v) => ({
                ...v,
                heightCm: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
          <Input
            label="Cân nặng (kg)"
            type="number"
            step="0.1"
            value={vitals.weightKg ?? ''}
            onChange={(e) =>
              setVitals((v) => ({
                ...v,
                weightKg: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          />
        </div>
      </div>

      {/* Allergy Editor */}
      <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/50 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-rose-900 flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 text-rose-600" />
            Ghi chú Tiền sử Dị ứng thuốc / hoạt chất
          </h4>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => {
              const hasPenicillin = triageAllergies.some((a) =>
                a.name.toLowerCase().includes('penicillin')
              );
              if (!hasPenicillin) {
                setTriageAllergies((prev) => [
                  ...prev,
                  {
                    name: 'Penicillin',
                    severity: 'SEVERE',
                    reaction: 'Dị ứng kháng sinh nhóm Penicillin',
                  },
                ]);
              }
            }}
          >
            + Dị ứng kháng sinh nhóm Penicillin
          </Button>
        </div>

        {triageAllergies.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {triageAllergies.map((a, idx) => (
              <span
                key={`${a.name}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-xs font-bold"
              >
                {a.name}
                {a.reaction ? ` (${a.reaction})` : ''}
                <button
                  type="button"
                  onClick={() =>
                    setTriageAllergies((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-rose-700 hover:text-rose-950"
                  aria-label={`Xóa dị ứng ${a.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-5 relative">
            <Input
              placeholder="Tìm / nhập tên hoạt chất, thuốc dị ứng..."
              value={newAllergyName}
              onFocus={() => setAllergyDropdownOpen(true)}
              onBlur={() => setTimeout(() => setAllergyDropdownOpen(false), 180)}
              onChange={(e) => {
                setNewAllergyName(e.target.value);
                setAllergyDropdownOpen(true);
              }}
            />
            {allergyDropdownOpen && matchedAllergens.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                {matchedAllergens.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setNewAllergyName(item.name);
                      setAllergyDropdownOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-rose-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-slate-900">{item.name}</span>
                    <span className="text-[10px] text-slate-500 shrink-0">{item.group}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="sm:col-span-5">
            <Input
              placeholder="Biểu hiện (VD: Nổi mẩn, khó thở)"
              value={newAllergyReaction}
              onChange={(e) => setNewAllergyReaction(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => {
                if (!newAllergyName.trim()) return;
                setTriageAllergies((prev) => [
                  ...prev,
                  {
                    name: newAllergyName.trim(),
                    severity: 'SEVERE',
                    reaction: newAllergyReaction.trim() || undefined,
                  },
                ]);
                setNewAllergyName('');
                setNewAllergyReaction('');
              }}
            >
              Thêm dị ứng
            </Button>
          </div>
        </div>
      </div>

      {/* Bổ sung nghiệp vụ sàng lọc điều dưỡng thực tế (Triage / AVPU / VAS / Đường huyết / Bệnh nền) */}
      <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-3">
        <h4 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
          <Activity className="h-4 w-4 text-amber-700" />
          Sàng lọc lâm sàng &amp; Phân loại ưu tiên (Nghiệp vụ Điều dưỡng)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <Select
            label="Mức độ phân loại (Triage)"
            value={triagePriority}
            onChange={(e) => setTriagePriority(e.target.value as 'ROUTINE' | 'PRIORITY' | 'EMERGENCY')}
          >
            <option value="ROUTINE">Xanh — Khám thường quy</option>
            <option value="PRIORITY">Vàng — Ưu tiên (cao tuổi, thai phụ, đau nhiều)</option>
            <option value="EMERGENCY">Đỏ — Cấp cứu / Cần khám ngay</option>
          </Select>
          <Select
            label="Tri giác / Ý thức (AVPU)"
            value={consciousness}
            onChange={(e) =>
              setConsciousness(e.target.value as 'ALERT' | 'VOICE' | 'PAIN' | 'UNRESPONSIVE')
            }
          >
            <option value="ALERT">Tỉnh táo, tiếp xúc tốt (A)</option>
            <option value="VOICE">Đáp ứng với lời nói (V)</option>
            <option value="PAIN">Đáp ứng với kích thích đau (P)</option>
            <option value="UNRESPONSIVE">Lơ mơ / Hôn mê (U)</option>
          </Select>
          <Input
            label="Đường huyết mao mạch (mmol/L)"
            placeholder="VD: 5.6 (tùy chọn)"
            value={bloodGlucose}
            onChange={(e) => setBloodGlucose(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
          <div className="sm:col-span-7">
            <Input
              label="Lý do đến khám chính (Chief Complaint)"
              placeholder="VD: Đau đầu chóng mặt 2 ngày, ho khan..."
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Thang điểm đau VAS: <strong className="text-amber-800">{painScore}/10</strong>
            </label>
            <input
              type="range"
              min={0}
              max={10}
              value={painScore}
              onChange={(e) => setPainScore(Number(e.target.value))}
              className="w-full accent-amber-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>0 (Không đau)</span>
              <span>5 (Đau vừa)</span>
              <span>10 (Rất đau)</span>
            </div>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-700 mb-1.5">
            Tiền sử bệnh nền / Tình trạng đặc biệt:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SPECIAL_HISTORY_TAGS.map((tag) => {
              const active = medicalHistoryTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setMedicalHistoryTags((prev) =>
                      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                    )
                  }
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                  }`}
                >
                  {active ? '✓ ' : '+ '}
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <ClipboardCheck className="h-4 w-4 text-[#1D5BB8]" />
          Bảng kiểm Thủ tục Hành chính & BHYT
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            { key: 'identityVerified' as const, label: 'Đã đối chiếu CCCD / Giấy tờ' },
            { key: 'bhytVerified' as const, label: 'Đã kiểm tra thẻ BHYT hợp lệ' },
            { key: 'allergyScreened' as const, label: 'Đã sàng lọc tiền sử dị ứng' },
            { key: 'consentSigned' as const, label: 'Bệnh nhân đã đồng ý thực hiện khám' },
          ].map((chk) => (
            <label
              key={chk.key}
              className="flex items-center gap-2.5 p-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={Boolean(checklist[chk.key])}
                onChange={(e) =>
                  setChecklist((c) => ({ ...c, [chk.key]: e.target.checked }))
                }
                className="h-4 w-4 rounded text-[#1D5BB8]"
              />
              <span className="text-xs sm:text-sm font-semibold text-slate-700">
                {chk.label}
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* Clinic Routing Selector */}
      <div className="p-3.5 rounded-xl border border-[#9EC0EC] bg-[#EDF3FB] space-y-2.5">
        <h4 className="text-sm font-bold text-[#15458E] flex items-center gap-1.5">
          <MapPin className="h-4 w-4" />
          Phân luồng Phòng khám &amp; Bác sĩ tiếp nhận
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-4">
            <Select
              label="Lọc theo chuyên khoa"
              value={routingDepartmentFilter}
              onChange={(e) => {
                const nextDept = e.target.value;
                setRoutingDepartmentFilter(nextDept);
                const nextList =
                  nextDept === 'ALL'
                    ? routingOptions
                    : routingOptions.filter((opt) => opt.departmentName === nextDept);
                if (nextList.length > 0 && !nextList.some((o) => o.doctorId === targetDoctorId)) {
                  setTargetDoctorId(nextList[0].doctorId);
                }
              }}
            >
              <option value="ALL">Tất cả chuyên khoa ({routingOptions.length})</option>
              {routingDepartments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-8">
            <Select
              label="Chọn phòng khám điều phối"
              value={targetDoctorId}
              onChange={(e) => setTargetDoctorId(e.target.value)}
            >
              {filteredRoutingOptions.map((opt) => (
                <option key={opt.doctorId} value={opt.doctorId}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      <TiptapEditor
        label="Ghi chú phân loại ban đầu (Triage Notes)"
        placeholder="Ví dụ: Bệnh nhân hơi mệt, cần ưu tiên vào phòng khám sớm..."
        value={triageNotes}
        onChange={(html) => setTriageNotes(html)}
        minHeightClass="min-h-[110px]"
      />

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={() => setTriageApt(null)}>
          Hủy
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={savingTriage}
          leftIcon={<CheckCircle2 className="h-4 w-4" />}
        >
          {targetDoctorId && triageApt && targetDoctorId !== triageApt.doctorId
            ? 'Lưu & Chuyển phòng khám'
            : 'Lưu sinh hiệu & Thủ tục'}
        </Button>
      </div>
    </form>
  </Modal>
);
