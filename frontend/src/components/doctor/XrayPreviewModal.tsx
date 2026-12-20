import React from 'react';
import { Modal } from '@/components/ui';

interface XrayPreviewModalProps {
  setXrayPreview: React.Dispatch<React.SetStateAction<{ url: string; caption?: string; } | null>>;
  xrayPreview: { url: string; caption?: string; } | null;
}

/** Xem phóng to phim X-quang / hình ảnh CLS. */
export const XrayPreviewModal: React.FC<XrayPreviewModalProps> = ({
  setXrayPreview,
  xrayPreview
}) => (
  <Modal
    open={Boolean(xrayPreview)}
    onClose={() => setXrayPreview(null)}
    title={xrayPreview?.caption || 'Xem phim Chẩn đoán hình ảnh'}
    size="xl"
  >
    {xrayPreview && (
      <div
        data-testid="xray-viewer-modal"
        className="bg-slate-950 rounded-2xl p-4 flex flex-col items-center justify-center gap-3"
      >
        <img
          src={xrayPreview.url}
          alt={xrayPreview.caption || 'Phim X-Quang'}
          className="max-h-[75vh] w-auto object-contain rounded-lg border border-slate-700"
        />
        {xrayPreview.caption && (
          <p className="text-xs text-slate-300 font-medium">{xrayPreview.caption}</p>
        )}
      </div>
    )}
  </Modal>
);
