import React from 'react';
import { Button } from '@/components/ui';
import type { AllergyWarningDto } from '@/types';
import { ShieldAlert, X } from 'lucide-react';

interface AllergyAlertPopupProps {
  handleRemoveHighAllergyDrugs: () => void;
  highAllergyKey: string;
  highAllergyWarnings: AllergyWarningDto[];
  setAllergyPopupDismissedKey: React.Dispatch<React.SetStateAction<string>>;
}

/** Cảnh báo dị ứng nổi (không chặn thao tác) khi kê thuốc có nguy cơ. */
export const AllergyAlertPopup: React.FC<AllergyAlertPopupProps> = ({
  handleRemoveHighAllergyDrugs,
  highAllergyKey,
  highAllergyWarnings,
  setAllergyPopupDismissedKey
}) => (
  <div
    data-testid="allergy-block-popup"
    role="alert"
    className="fixed bottom-5 right-5 z-40 max-w-md w-[calc(100vw-2.5rem)] p-4 rounded-2xl bg-rose-600 text-white shadow-2xl border-2 border-rose-200 animate-in fade-in slide-in-from-bottom-4 duration-150"
  >
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-center gap-2 font-extrabold text-sm">
        <ShieldAlert className="h-5 w-5 shrink-0 text-white" />
        <span>CẢNH BÁO DỊ ỨNG NGHIÊM TRỌNG — CHẶN KÊ ĐƠN</span>
      </div>
      <button
        type="button"
        onClick={() => setAllergyPopupDismissedKey(highAllergyKey)}
        className="p-1 rounded-lg hover:bg-rose-700 text-rose-100"
        aria-label="Ẩn popup cảnh báo"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
    <div className="mt-2 space-y-1 text-xs text-rose-50">
      {highAllergyWarnings.map((w) => (
        <p key={w.medicineId}>
          • <strong>{w.medicineName}</strong> trùng khớp tiền sử dị ứng:{' '}
          <strong>{w.matchedAllergens.join(', ')}</strong>. Không được phép kê cho bệnh nhân!
        </p>
      ))}
    </div>
    <div className="mt-3 flex justify-end gap-2">
      <Button
        type="button"
        size="xs"
        variant="outline"
        className="bg-white text-rose-700 border-white hover:bg-rose-50 font-bold"
        onClick={handleRemoveHighAllergyDrugs}
      >
        Gỡ thuốc dị ứng ngay
      </Button>
    </div>
  </div>
);
