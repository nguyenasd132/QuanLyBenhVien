import React from 'react';
import { Alert, Button, Modal } from '@/components/ui';
import type { AllergyWarningDto } from '@/types';

interface AllergyBlockModalProps {
  allergyBlockModalOpen: boolean;
  handleRemoveHighAllergyDrugs: () => void;
  highAllergyWarnings: AllergyWarningDto[];
  setAllergyBlockModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

/** Chặn công bố khi đơn thuốc còn thuốc nguy cơ dị ứng cao. */
export const AllergyBlockModal: React.FC<AllergyBlockModalProps> = ({
  allergyBlockModalOpen,
  handleRemoveHighAllergyDrugs,
  highAllergyWarnings,
  setAllergyBlockModalOpen
}) => (
  <Modal
    open={allergyBlockModalOpen}
    onClose={() => setAllergyBlockModalOpen(false)}
    title="CHẶN THAO TÁC: THUỐC TRÙNG KHỚP DỊ ỨNG NẶNG"
    description="Hệ thống an toàn thuốc nghiêm cấm ký số & công bố đơn thuốc chứa hoạt chất bệnh nhân dị ứng."
    size="md"
  >
    <div data-testid="allergy-hard-block-modal" className="space-y-4">
      <Alert variant="error" title="Phát hiện dị ứng mức độ NẶNG (HIGH)">
        <ul className="space-y-1 list-disc list-inside text-xs mt-1">
          {highAllergyWarnings.map((w) => (
            <li key={w.medicineId}>
              <strong>{w.medicineName}</strong> — Dị nguyên khớp:{' '}
              <strong>{w.matchedAllergens.join(', ') || 'Không rõ'}</strong>
            </li>
          ))}
        </ul>
      </Alert>
      <p className="text-xs text-slate-700">
        Vui lòng bấm <strong>Gỡ thuốc gây dị ứng ngay</strong> và đổi sang phác đồ thay thế an toàn (ví dụ: nhóm Macrolide như Azithromycin) trước khi ký số hoàn tất khám.
      </p>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setAllergyBlockModalOpen(false)}
        >
          Đóng
        </Button>
        <Button
          type="button"
          variant="danger"
          onClick={handleRemoveHighAllergyDrugs}
        >
          Gỡ thuốc gây dị ứng ngay
        </Button>
      </div>
    </div>
  </Modal>
);
