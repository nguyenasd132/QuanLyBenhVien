import React from 'react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from '@/components/ui';
import { formatCurrencyVND } from '@/lib/format';
import type { AllergyWarningDto, MedicineDto } from '@/types';
import { AlertTriangle, CheckCircle2, Pill, Plus, Save, Search, Trash2 } from 'lucide-react';
import { RX_INSTRUCTION_OPTIONS, type RxDraftItem, formatDosageText, computeRxQuantity, normalizeRxInstruction } from '@/components/doctor/examHelpers';

interface PrescriptionCardProps {
  allergyWarnings: AllergyWarningDto[];
  checkingAllergy: boolean;
  filteredMedicines: MedicineDto[];
  handleAddMedicine: (med: MedicineDto) => void;
  handleRequestFinishExam: () => void;
  handleSaveOrPublish: (publish: boolean) => Promise<void>;
  labTotalAmount: number;
  medSearch: string;
  publishing: boolean;
  recordStatus: "DRAFT" | "PUBLISHED" | null;
  rxItems: RxDraftItem[];
  rxTotalAmount: number;
  saving: boolean;
  setMedSearch: React.Dispatch<React.SetStateAction<string>>;
  setRxItems: React.Dispatch<React.SetStateAction<RxDraftItem[]>>;
}

/** Kê đơn thuốc: tìm thuốc, cảnh báo dị ứng, liều dùng và lưu/kết thúc khám. */
export const PrescriptionCard: React.FC<PrescriptionCardProps> = ({
  allergyWarnings,
  checkingAllergy,
  filteredMedicines,
  handleAddMedicine,
  handleRequestFinishExam,
  handleSaveOrPublish,
  labTotalAmount,
  medSearch,
  publishing,
  recordStatus,
  rxItems,
  rxTotalAmount,
  saving,
  setMedSearch,
  setRxItems
}) => (
  <Card>
    <CardHeader className="py-3.5">
      <div className="flex items-center gap-2">
        <Pill className="h-4 w-4 text-[#1D5BB8]" />
        <CardTitle className="text-sm sm:text-base">
          Kê đơn thuốc & Kiểm tra Dị ứng Tự động
        </CardTitle>
      </div>
      <div className="flex items-center gap-2">
        {checkingAllergy && (
          <span className="text-xs text-slate-600">Đang kiểm tra dị ứng...</span>
        )}
        <Badge variant="blue">Tổng đơn thuốc: {formatCurrencyVND(rxTotalAmount)}</Badge>
      </div>
    </CardHeader>
    <CardContent className="p-5 space-y-4">
      {/* Medicine Search Picker */}
      <div className="space-y-2">
        <Input
          placeholder="Tìm thuốc theo tên thương mại, hoạt chất hoặc mã thuốc..."
          value={medSearch}
          onChange={(e) => setMedSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto scrollbar-thin p-1">
          {filteredMedicines.map((med) => {
            const outOfStock = med.stockQuantity <= 0;
            const hasAllergenMeta =
              (med.contraindications?.allergens?.length || 0) > 0 ||
              (med.contraindications?.conditions?.length || 0) > 0;
            return (
              <button
                key={med.id}
                type="button"
                disabled={outOfStock}
                onClick={() => handleAddMedicine(med)}
                className="text-left p-2.5 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] hover:bg-[#DCEAFB] hover:border-[#9EC0EC] transition-all disabled:opacity-50"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900 line-clamp-1">
                    {med.name}
                  </span>
                  <Plus className="h-3.5 w-3.5 text-[#1D5BB8] shrink-0" />
                </div>
                <p className="text-[11px] text-slate-600 truncate">
                  {med.genericName || med.code} • {med.dosageForm || med.unit}
                </p>
                <div className="flex items-center justify-between mt-1.5 text-[11px]">
                  <span className="font-bold text-[#1D5BB8]">
                    {formatCurrencyVND(med.unitPrice)}/{med.unit}
                  </span>
                  <span
                    className={
                      outOfStock
                        ? 'px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 font-bold'
                        : 'px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold'
                    }
                  >
                    {outOfStock ? 'Hết hàng' : `Còn hàng (${med.stockQuantity})`}
                  </span>
                </div>
                {hasAllergenMeta && (
                  <p className="text-[10px] text-amber-800 mt-0.5 truncate">
                    Lưu ý: {med.contraindications.allergens?.join(', ')}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Added Rx Items */}
      {rxItems.length === 0 ? (
        <div className="text-center py-6 border border-dashed border-[#9EC0EC] rounded-xl bg-[#EDF3FB]">
          <p className="text-xs text-slate-600">
            Chọn thuốc từ danh mục phía trên để thêm vào đơn thuốc.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {rxItems.map((item) => {
            const hasWarn = allergyWarnings.find(
              (w) => w.medicineId === item.medicineId
            );
            const isHigh = hasWarn?.severity === 'HIGH';
            return (
              <div
                key={item.medicineId}
                data-testid={`rx-item-${item.medicineId}`}
                data-severity={hasWarn?.severity ?? 'NONE'}
                className={`p-3.5 rounded-xl border space-y-2.5 ${
                  !hasWarn
                    ? 'bg-white border-[#C7D6EA]'
                    : isHigh
                      ? 'bg-rose-50/70 border-rose-300'
                      : 'bg-amber-50/70 border-amber-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {item.medicineName}
                    </span>
                    <span className="text-xs text-slate-600">
                      ({formatCurrencyVND(item.unitPrice)}/{item.unit})
                    </span>
                    {hasWarn && (
                      <Badge variant={isHigh ? 'rose' : 'amber'} size="sm">
                        <AlertTriangle className="h-3 w-3 mr-1" />
                        {isHigh ? 'Dị ứng - Nặng' : 'Chống chỉ định - Trung bình'}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs sm:text-sm font-extrabold text-[#1D5BB8]">
                      {formatCurrencyVND(item.quantity * item.unitPrice)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRxItems((prev) =>
                          prev.filter((i) => i.medicineId !== item.medicineId)
                        )
                      }
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 items-end">
                  <Input
                    label={`Liều (${item.unit}/lần)`}
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={item.dosePerTake}
                    onChange={(e) => {
                      const nextDose = Math.max(0.5, Number(e.target.value) || 0.5);
                      setRxItems((prev) =>
                        prev.map((i) =>
                          i.medicineId === item.medicineId
                            ? {
                                ...i,
                                dosePerTake: nextDose,
                                dosage: formatDosageText(nextDose, i.timesPerDay, i.unit),
                                quantity: computeRxQuantity(
                                  nextDose,
                                  i.timesPerDay,
                                  i.durationDays
                                ),
                              }
                            : i
                        )
                      );
                    }}
                  />
                  <Input
                    label="Số lần / ngày"
                    type="number"
                    min={1}
                    max={12}
                    value={item.timesPerDay}
                    onChange={(e) => {
                      const nextTimes = Math.max(1, Math.round(Number(e.target.value) || 1));
                      setRxItems((prev) =>
                        prev.map((i) =>
                          i.medicineId === item.medicineId
                            ? {
                                ...i,
                                timesPerDay: nextTimes,
                                frequency: `${nextTimes} lần/ngày`,
                                dosage: formatDosageText(i.dosePerTake, nextTimes, i.unit),
                                quantity: computeRxQuantity(
                                  i.dosePerTake,
                                  nextTimes,
                                  i.durationDays
                                ),
                              }
                            : i
                        )
                      );
                    }}
                  />
                  <Input
                    label="Số ngày"
                    type="number"
                    min={1}
                    value={item.durationDays}
                    onChange={(e) => {
                      const nextDays = Math.max(1, Math.round(Number(e.target.value) || 1));
                      setRxItems((prev) =>
                        prev.map((i) =>
                          i.medicineId === item.medicineId
                            ? {
                                ...i,
                                durationDays: nextDays,
                                quantity: computeRxQuantity(
                                  i.dosePerTake,
                                  i.timesPerDay,
                                  nextDays
                                ),
                              }
                            : i
                        )
                      );
                    }}
                  />
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Tổng SL ({item.unit})
                    </label>
                    <div
                      className="h-10 px-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] flex items-center justify-between text-xs sm:text-sm font-extrabold text-[#1D5BB8]"
                      title={`Tự động tính: ${item.dosePerTake} × ${item.timesPerDay} × ${item.durationDays} ngày`}
                    >
                      <span>{item.quantity}</span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        Tự tính
                      </span>
                    </div>
                  </div>
                  <Select
                    label="Cách dùng"
                    value={normalizeRxInstruction(item.instructions)}
                    onChange={(e) =>
                      setRxItems((prev) =>
                        prev.map((i) =>
                          i.medicineId === item.medicineId
                            ? { ...i, instructions: e.target.value }
                            : i
                        )
                      )
                    }
                  >
                    {RX_INSTRUCTION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Footer Save / Finish Exam */}
      <div className="pt-3 border-t border-[#C7D6EA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs sm:text-sm text-slate-600">
          Tổng tiền thuốc dự kiến:{' '}
          <strong className="text-[#1D5BB8] text-base">
            {formatCurrencyVND(rxTotalAmount)}
          </strong>
          {labTotalAmount > 0 && (
            <span className="ml-2 text-slate-600">
              (+ {formatCurrencyVND(labTotalAmount)} dịch vụ CLS)
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            leftIcon={<Save className="h-4 w-4" />}
            loading={saving}
            disabled={recordStatus === 'PUBLISHED'}
            onClick={() => void handleSaveOrPublish(false)}
          >
            Lưu nháp
          </Button>
          <Button
            variant="primary"
            leftIcon={<CheckCircle2 className="h-4 w-4" />}
            loading={publishing}
            onClick={handleRequestFinishExam}
          >
            Kết thúc ca khám
          </Button>
        </div>
      </div>
    </CardContent>
  </Card>
);
