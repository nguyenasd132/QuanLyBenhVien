import React from 'react';
import { Button, Modal, Textarea } from '@/components/ui';
import type { AdmissionRequestDto } from '@/types';

interface CancelAdmissionModalProps {
  cancelReason: string;
  cancelReq: AdmissionRequestDto | null;
  handleCancelAdmissionSubmit: (e: React.FormEvent) => Promise<void>;
  setCancelReason: React.Dispatch<React.SetStateAction<string>>;
  setCancelReq: React.Dispatch<React.SetStateAction<AdmissionRequestDto | null>>;
  submitting: boolean;
}

/** Hủy chỉ định nhập viện của bác sĩ. */
export const CancelAdmissionModal: React.FC<CancelAdmissionModalProps> = ({
  cancelReason,
  cancelReq,
  handleCancelAdmissionSubmit,
  setCancelReason,
  setCancelReq,
  submitting
}) => (
  <Modal
    open={Boolean(cancelReq)}
    onClose={() => setCancelReq(null)}
    title={`Hủy chỉ định nhập viện • ${cancelReq?.patientName || ''}`}
    description={cancelReq ? `Hồ sơ ${cancelReq.recordCode}` : undefined}
  >
    <form onSubmit={handleCancelAdmissionSubmit} className="space-y-4">
      <Textarea
        label="Lý do hủy chỉ định"
        placeholder="Ví dụ: Bệnh nhân xin chuyển tuyến hoặc điều trị ngoại trú theo nguyện vọng..."
        value={cancelReason}
        onChange={(e) => setCancelReason(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setCancelReq(null)}>
          Đóng
        </Button>
        <Button type="submit" variant="danger" loading={submitting}>
          Xác nhận hủy chỉ định
        </Button>
      </div>
    </form>
  </Modal>
);
