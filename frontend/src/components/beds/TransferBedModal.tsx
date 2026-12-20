import React from 'react';
import { Button, Modal, Select, Textarea } from '@/components/ui';
import type { BedDto } from '@/types';

interface TransferBedModalProps {
  availableBedsForTransfer: BedDto[];
  handleTransfer: (e: React.FormEvent) => Promise<void>;
  setTargetBedId: React.Dispatch<React.SetStateAction<string>>;
  setTransferBed: React.Dispatch<React.SetStateAction<BedDto | null>>;
  setTransferNotes: React.Dispatch<React.SetStateAction<string>>;
  submitting: boolean;
  targetBedId: string;
  transferBed: BedDto | null;
  transferNotes: string;
}

/** Chuyển bệnh nhân sang giường khác. */
export const TransferBedModal: React.FC<TransferBedModalProps> = ({
  availableBedsForTransfer,
  handleTransfer,
  setTargetBedId,
  setTransferBed,
  setTransferNotes,
  submitting,
  targetBedId,
  transferBed,
  transferNotes
}) => (
  <Modal
    open={Boolean(transferBed)}
    onClose={() => setTransferBed(null)}
    title={`Chuyển giường cho ${transferBed?.currentPatient?.fullName || ''}`}
    description={
      transferBed
        ? `Từ giường ${transferBed.bedNumber} (${transferBed.roomName} • ${transferBed.departmentName})`
        : undefined
    }
  >
    <form onSubmit={handleTransfer} className="space-y-4">
      <Select
        label="Chọn giường đích còn trống"
        value={targetBedId}
        onChange={(e) => setTargetBedId(e.target.value)}
        required
      >
        {availableBedsForTransfer.map((b) => (
          <option key={b.id} value={b.id}>
            {b.departmentName} • {b.roomName} • Giường {b.bedNumber}
          </option>
        ))}
      </Select>
      <Textarea
        label="Lý do chuyển giường"
        placeholder="Ví dụ: Chuyển phòng theo dõi chuyên sâu..."
        value={transferNotes}
        onChange={(e) => setTransferNotes(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setTransferBed(null)}>
          Hủy
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={submitting}
          disabled={availableBedsForTransfer.length === 0}
        >
          Xác nhận chuyển giường
        </Button>
      </div>
    </form>
  </Modal>
);
