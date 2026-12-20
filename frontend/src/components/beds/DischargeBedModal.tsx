import React from 'react';
import { Button, Modal, Textarea } from '@/components/ui';
import type { BedDto } from '@/types';

interface DischargeBedModalProps {
  dischargeBed: BedDto | null;
  dischargeNotes: string;
  handleDischarge: (e: React.FormEvent) => Promise<void>;
  setDischargeBed: React.Dispatch<React.SetStateAction<BedDto | null>>;
  setDischargeNotes: React.Dispatch<React.SetStateAction<string>>;
  submitting: boolean;
}

/** Xuất viện, giải phóng giường. */
export const DischargeBedModal: React.FC<DischargeBedModalProps> = ({
  dischargeBed,
  dischargeNotes,
  handleDischarge,
  setDischargeBed,
  setDischargeNotes,
  submitting
}) => (
  <Modal
    open={Boolean(dischargeBed)}
    onClose={() => setDischargeBed(null)}
    title={`Xuất viện & Trả giường ${dischargeBed?.bedNumber || ''}`}
    description={
      dischargeBed?.currentPatient
        ? `Bệnh nhân: ${dischargeBed.currentPatient.fullName} (${dischargeBed.currentPatient.patientCode})`
        : undefined
    }
  >
    <form onSubmit={handleDischarge} className="space-y-4">
      <Textarea
        label="Ghi chú xuất viện"
        placeholder="Tình trạng ổn định, hoàn tất thủ tục ra viện..."
        value={dischargeNotes}
        onChange={(e) => setDischargeNotes(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setDischargeBed(null)}>
          Hủy
        </Button>
        <Button type="submit" variant="primary" loading={submitting}>
          Xác nhận xuất viện
        </Button>
      </div>
    </form>
  </Modal>
);
