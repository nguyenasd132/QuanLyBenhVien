import React from 'react';
import { Alert, Button, Input, Modal } from '@/components/ui';
import { Camera } from 'lucide-react';

interface QrCheckInModalProps {
  cameraActive: boolean;
  cameraError: string | null;
  handleQrCheckInSubmit: (rawQr?: string) => Promise<void>;
  handleStartCameraScanner: () => Promise<void>;
  qrInput: string;
  qrModalOpen: boolean;
  qrScanning: boolean;
  setQrInput: React.Dispatch<React.SetStateAction<string>>;
  setQrModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  stopCameraScanner: () => void;
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
}

/** Quét hoặc nhập mã QR để check-in bệnh nhân. */
export const QrCheckInModal: React.FC<QrCheckInModalProps> = ({
  cameraActive,
  cameraError,
  handleQrCheckInSubmit,
  handleStartCameraScanner,
  qrInput,
  qrModalOpen,
  qrScanning,
  setQrInput,
  setQrModalOpen,
  stopCameraScanner,
  videoRef
}) => (
  <Modal
    open={qrModalOpen}
    onClose={() => setQrModalOpen(false)}
    title="Quét mã QR Check-in Bệnh nhân"
    description="Quét từ camera hoặc nhập/dán mã QR (Mã hồ sơ / Số phiếu) để tiếp nhận & chuyển sang Đang sàng lọc."
    size="md"
  >
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#15458E] flex items-center gap-1.5">
            <Camera className="h-4 w-4" /> Quét bằng Camera thiết bị
          </span>
          {!cameraActive ? (
            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={() => void handleStartCameraScanner()}
            >
              Bật Camera quét QR
            </Button>
          ) : (
            <Button type="button" size="xs" variant="outline" onClick={stopCameraScanner}>
              Tắt Camera
            </Button>
          )}
        </div>
        {cameraActive && (
          <div className="rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
          </div>
        )}
        {cameraError && <Alert variant="warning">{cameraError}</Alert>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleQrCheckInSubmit();
        }}
        className="space-y-3"
      >
        <Input
          label="Mã QR / Mã hồ sơ (hoặc mô phỏng quét mã)"
          placeholder="VD: HS-20261206-012"
          value={qrInput}
          onChange={(e) => setQrInput(e.target.value)}
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setQrModalOpen(false)}>
            Đóng
          </Button>
          <Button type="submit" variant="primary" loading={qrScanning}>
            Xác thực QR & Tiếp nhận
          </Button>
        </div>
      </form>
    </div>
  </Modal>
);
