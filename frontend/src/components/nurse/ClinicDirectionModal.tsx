import React from 'react';
import { Button, Modal, useToast } from '@/components/ui';
import { formatQueueNumber, getSessionShortLabel } from '@/lib/format';
import type { AppointmentDto } from '@/types';
import { Send, Printer } from 'lucide-react';

interface ClinicDirectionModalProps {
  directionApt: AppointmentDto | null;
  setDirectionApt: React.Dispatch<React.SetStateAction<AppointmentDto | null>>;
  setSentDirectionIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  toast: ReturnType<typeof useToast>;
}

/** Phiếu hướng dẫn vào phòng khám gửi cho bệnh nhân. */
export const ClinicDirectionModal: React.FC<ClinicDirectionModalProps> = ({
  directionApt,
  setDirectionApt,
  setSentDirectionIds,
  toast
}) => (
  <Modal
    open={Boolean(directionApt)}
    onClose={() => setDirectionApt(null)}
    size="md"
    title="Phiếu Hướng dẫn vào Phòng khám"
    description={
      directionApt
        ? `Bệnh nhân: ${directionApt.patientName} (${directionApt.patientCode})`
        : undefined
    }
  >
    {directionApt && (
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#9EC0EC] bg-[#EDF3FB] p-4 space-y-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Số thứ tự (STT)</span>
            <span className="text-lg font-extrabold text-[#1D5BB8]">
              {formatQueueNumber(directionApt.queueNumber)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Phòng khám</span>
            <span className="font-bold text-slate-900">
              {directionApt.roomName || 'Phòng khám chuyên khoa'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Chuyên khoa</span>
            <span className="font-semibold text-slate-800">{directionApt.departmentName}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Bác sĩ tiếp nhận</span>
            <span className="font-semibold text-slate-800">{directionApt.doctorName}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Khung giờ dự kiến</span>
            <span className="font-semibold text-slate-800">
              {getSessionShortLabel(directionApt.session)} •{' '}
              {directionApt.timeSlot || directionApt.estimatedTime}
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
          <p className="font-bold text-slate-900">Hướng dẫn di chuyển &amp; Chuẩn bị:</p>
          <p>
            • Quý khách vui lòng di chuyển đến{' '}
            <strong>{directionApt.roomName || 'phòng khám được phân luồng'}</strong> (Khoa{' '}
            <strong>{directionApt.departmentName}</strong>) và ngồi chờ tại khu vực ghế trước cửa phòng.
          </p>
          <p>
            • Theo dõi màn hình gọi số thứ tự{' '}
            <strong>{formatQueueNumber(directionApt.queueNumber)}</strong>. Khi bác sĩ gọi tên, vui lòng mang theo giấy tờ tùy thân và sổ khám (nếu có).
          </p>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            leftIcon={<Printer className="h-4 w-4" />}
            onClick={() => window.print()}
          >
            In phiếu hướng dẫn
          </Button>
          <Button
            type="button"
            variant="primary"
            leftIcon={<Send className="h-4 w-4" />}
            onClick={() => {
              setSentDirectionIds((prev) => ({ ...prev, [directionApt.id]: true }));
              toast.success(
                'Đã gửi hướng dẫn tới phòng khám',
                `Đã gửi thông báo chỉ dẫn ${directionApt.roomName || 'phòng khám'} (${directionApt.doctorName}) cho BN ${directionApt.patientName}.`
              );
              setDirectionApt(null);
            }}
          >
            Gửi thông báo cho bệnh nhân
          </Button>
        </div>
      </div>
    )}
  </Modal>
);
