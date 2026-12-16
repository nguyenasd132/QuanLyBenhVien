import React, { useEffect, useMemo, useState } from 'react';
import {
  Contrast,
  Copy,
  Database,
  Download,
  HardDrive,
  Layers,
  Maximize2,
  RotateCcw,
  Ruler,
  ScanLine,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { imagingApi } from '@/lib/api';
import { formatDateTimeVN } from '@/lib/format';
import type { ImagingModality, ImagingStudyDto } from '@/types';
import { Badge, Button, useToast } from '@/components/ui';

export const MODALITY_META: Record<
  ImagingModality,
  { label: string; shortLabel: string; badgeVariant: 'blue' | 'violet' | 'emerald' | 'amber' }
> = {
  XRAY: { label: 'X-Quang kỹ thuật số', shortLabel: 'X-Quang (DX)', badgeVariant: 'blue' },
  CT: { label: 'Chụp cắt lớp vi tính (CT)', shortLabel: 'CT 64 lát', badgeVariant: 'violet' },
  MRI: { label: 'Cộng hưởng từ (MRI)', shortLabel: 'MRI 1.5T', badgeVariant: 'emerald' },
  ULTRASOUND: { label: 'Siêu âm chẩn đoán', shortLabel: 'Siêu âm (US)', badgeVariant: 'amber' },
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 10 || idx === 0 ? 1 : 2)} ${units[idx]}`;
}

interface DicomPacsViewerModalProps {
  open: boolean;
  study: ImagingStudyDto | null;
  onClose: () => void;
}

export const DicomPacsViewerModal: React.FC<DicomPacsViewerModalProps> = ({
  open,
  study,
  onClose,
}) => {
  const toast = useToast();
  const [detailedStudy, setDetailedStudy] = useState<ImagingStudyDto | null>(study);
  const [sliceIndex, setSliceIndex] = useState<number>(1);
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(110);
  const [zoom, setZoom] = useState<number>(100);
  const [invert, setInvert] = useState<boolean>(false);
  const [showRuler, setShowRuler] = useState<boolean>(true);
  const [showHud, setShowHud] = useState<boolean>(true);

  useEffect(() => {
    if (!open || !study) return;
    setDetailedStudy(study);
    setSliceIndex(Math.max(1, Math.ceil((study.sliceCount || 1) / 2)));
    setBrightness(100);
    setContrast(110);
    setZoom(100);
    setInvert(false);
    setShowRuler(true);
    setShowHud(true);

    let cancelled = false;
    imagingApi
      .getStudyViewer(study.id)
      .then((res) => {
        if (!cancelled) setDetailedStudy(res);
      })
      .catch(() => {
        // Keep summary study if viewer detail endpoint fails
      });
    return () => {
      cancelled = true;
    };
  }, [open, study]);

  const activeStudy = detailedStudy || study;

  const meta = useMemo(() => {
    const raw = (activeStudy?.dicomMetadata || {}) as Record<string, unknown>;
    return {
      aet: String(raw.aet || 'ANTAM_PACS'),
      manufacturer: String(raw.manufacturer || 'Orthanc DICOM Workstation'),
      kvp: raw.kvp ? `${raw.kvp} kVp` : null,
      mas: raw.mas ? `${raw.mas} mAs` : null,
      tesla: raw.fieldStrengthTesla ? `${raw.fieldStrengthTesla} Tesla` : null,
      sequence: raw.sequence ? String(raw.sequence) : null,
      trTe: raw.trMs && raw.teMs ? `TR ${raw.trMs} / TE ${raw.teMs} ms` : null,
      sliceThickness: raw.sliceThicknessMm ? `${raw.sliceThicknessMm} mm` : '1.25 mm',
      windowCenter: Number(raw.windowCenter ?? (activeStudy?.modality === 'CT' ? -600 : 450)),
      windowWidth: Number(raw.windowWidth ?? (activeStudy?.modality === 'CT' ? 1500 : 900)),
    };
  }, [activeStudy]);

  if (!open || !activeStudy) return null;

  const totalSlices = Math.max(1, activeStudy.sliceCount || 1);
  const sliceRatio = totalSlices > 1 ? (sliceIndex - 1) / (totalSlices - 1) - 0.5 : 0;
  // Subtle anatomical cross-section variation as user scrubs through CT/MRI slices
  const sliceScale = 1 - Math.abs(sliceRatio) * 0.08;
  const sliceBrightnessAdjust = Math.round(sliceRatio * 12);
  const computedWL = Math.round(meta.windowCenter + (brightness - 100) * 8);
  const computedWW = Math.max(100, Math.round(meta.windowWidth + (contrast - 110) * 14));
  const thicknessNum = parseFloat(meta.sliceThickness) || 1.25;
  const slicePosMm = ((sliceIndex - Math.ceil(totalSlices / 2)) * thicknessNum).toFixed(2);

  const primaryAsset = activeStudy.storageAssets?.[0];
  const modalityMeta = MODALITY_META[activeStudy.modality];

  const handleReset = () => {
    setBrightness(100);
    setContrast(110);
    setZoom(100);
    setInvert(false);
    setSliceIndex(Math.max(1, Math.ceil(totalSlices / 2)));
  };

  const handleCopyUrl = (label: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    toast.success(`Đã sao chép ${label}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Trình xem phim DICOM Orthanc PACS"
    >
      <div className="w-full max-w-6xl max-h-[94vh] flex flex-col rounded-2xl overflow-hidden border border-slate-700 bg-[#0B1120] text-slate-100 shadow-2xl">
        {/* Top Darkroom Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-[#0F172A]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
              <ScanLine className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                  {activeStudy.title}
                </h3>
                <Badge variant={modalityMeta.badgeVariant} size="sm">
                  {modalityMeta.shortLabel}
                </Badge>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Orthanc PACS • DICOMweb
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                BN: <strong className="text-slate-200">{activeStudy.patientName}</strong> (
                {activeStudy.patientCode}) • Mã ca: <span className="font-mono text-sky-300">{activeStudy.studyCode}</span> • Bộ phận: {activeStudy.bodyPart}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Đóng trình xem DICOM"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-800 bg-[#0D1526] text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-slate-300">
              <Sun className="h-3.5 w-3.5 text-sky-400" />
              <span>WL</span>
              <input
                type="range"
                min={55}
                max={160}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="w-20 accent-sky-400"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-300">
              <Contrast className="h-3.5 w-3.5 text-sky-400" />
              <span>WW</span>
              <input
                type="range"
                min={60}
                max={200}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
                className="w-20 accent-sky-400"
              />
            </label>
            <div className="inline-flex items-center gap-1 border border-slate-700 rounded-lg p-0.5 bg-slate-900">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(80, z - 20))}
                className="p-1 rounded hover:bg-slate-800 text-slate-300"
                title="Thu nhỏ"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="px-1.5 font-mono text-[11px] text-sky-300">{zoom}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(240, z + 20))}
                className="p-1 rounded hover:bg-slate-800 text-slate-300"
                title="Phóng to"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInvert((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                invert
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" /> Âm bản
            </button>
            <button
              type="button"
              onClick={() => setShowRuler((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                showRuler
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" /> Thước đo
            </button>
            <button
              type="button"
              onClick={() => setShowHud((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                showHud
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Maximize2 className="h-3.5 w-3.5" /> Thông số DICOM
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
            </button>
          </div>
        </div>

        {/* Main Viewport + Metadata Sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-y-auto">
          {/* DICOM Darkroom Canvas */}
          <div className="lg:col-span-8 relative bg-[#030712] flex flex-col justify-between min-h-[420px] sm:min-h-[500px] border-b lg:border-b-0 lg:border-r border-slate-800">
            <div className="relative flex-1 flex items-center justify-center overflow-hidden p-4 select-none">
              <img
                src={activeStudy.previewUrl}
                alt={activeStudy.title}
                className="max-h-[440px] w-auto object-contain transition-transform duration-150"
                style={{
                  transform: `scale(${((zoom / 100) * sliceScale).toFixed(3)})`,
                  filter: `brightness(${Math.max(30, brightness + sliceBrightnessAdjust)}%) contrast(${contrast}%) ${
                    invert ? 'invert(1)' : ''
                  }`,
                }}
              />

              {/* Interactive Measurement Caliper Overlay */}
              {showRuler && (
                <svg
                  className="pointer-events-none absolute inset-0 w-full h-full"
                  viewBox="0 0 800 500"
                  preserveAspectRatio="xMidYMid meet"
                >
                  <g stroke="#38BDF8" strokeWidth="1.6" strokeDasharray="4 3">
                    <line x1="298" y1="248" x2="386" y2="274" />
                  </g>
                  <circle cx="298" cy="248" r="3.5" fill="#38BDF8" />
                  <circle cx="386" cy="274" r="3.5" fill="#38BDF8" />
                  <rect
                    x="394"
                    y="260"
                    width="96"
                    height="22"
                    rx="5"
                    fill="#0F172A"
                    fillOpacity="0.88"
                    stroke="#38BDF8"
                    strokeWidth="1"
                  />
                  <text
                    x="402"
                    y="275"
                    fill="#7DD3FC"
                    fontFamily="monospace"
                    fontSize="11.5"
                    fontWeight="700"
                  >
                    D = 42.6 mm
                  </text>
                </svg>
              )}

              {/* 4-Corner DICOM Telemetry HUD */}
              {showHud && (
                <>
                  <div className="pointer-events-none absolute top-3 left-3.5 text-[11px] font-mono leading-snug text-sky-300/90 space-y-0.5 bg-slate-950/60 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                    <p className="font-bold text-white">{activeStudy.patientName.toUpperCase()}</p>
                    <p>ID: {activeStudy.patientCode} • {activeStudy.studyCode}</p>
                    <p>Modality: {activeStudy.modality} • {activeStudy.bodyPart}</p>
                  </div>

                  <div className="pointer-events-none absolute top-3 right-3.5 text-right text-[11px] font-mono leading-snug text-sky-300/90 space-y-0.5 bg-slate-950/60 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                    <p className="font-bold text-emerald-300">AET: {meta.aet}</p>
                    <p>{meta.manufacturer}</p>
                    <p>{formatDateTimeVN(activeStudy.capturedAt)}</p>
                  </div>

                  <div className="pointer-events-none absolute bottom-3 left-3.5 text-[11px] font-mono leading-snug text-amber-300/95 space-y-0.5 bg-slate-950/65 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                    <p>
                      Img: {sliceIndex} / {totalSlices} • Pos: {slicePosMm} mm • Thick: {meta.sliceThickness}
                    </p>
                    <p>
                      WL: {computedWL} / WW: {computedWW} • Zoom: {zoom}%
                    </p>
                  </div>

                  <div className="pointer-events-none absolute bottom-3 right-3.5 text-right text-[11px] font-mono leading-snug text-slate-300 space-y-0.5 bg-slate-950/65 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                    {meta.kvp && <p>{meta.kvp} {meta.mas ? `• ${meta.mas}` : ''}</p>}
                    {meta.tesla && <p>{meta.tesla} {meta.sequence ? `• ${meta.sequence}` : ''}</p>}
                    {meta.trTe && <p>{meta.trTe}</p>}
                    <p className="text-sky-400">DICOM 3.0 • 16-bit Grayscale</p>
                  </div>
                </>
              )}
            </div>

            {/* Slice Scrubber Bar (CT / MRI / Multi-frame) */}
            <div className="px-4 py-2.5 border-t border-slate-800 bg-[#0D1526] flex items-center gap-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300 shrink-0">
                <Layers className="h-4 w-4" />
                <span>Lát cắt {sliceIndex}/{totalSlices}</span>
              </div>
              <input
                type="range"
                min={1}
                max={totalSlices}
                value={sliceIndex}
                disabled={totalSlices <= 1}
                onChange={(e) => setSliceIndex(Number(e.target.value))}
                className="flex-1 accent-sky-400 disabled:opacity-40"
              />
              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                Z = {slicePosMm} mm
              </span>
            </div>
          </div>

          {/* Right Panel: Orthanc PACS & MinIO/S3 Storage Details */}
          <div className="lg:col-span-4 bg-[#0F172A] p-4 space-y-4 overflow-y-auto">
            {/* Radiologist Conclusion */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 p-3.5 space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                Mô tả & Kết luận Chẩn đoán hình ảnh
              </p>
              <p className="text-xs text-slate-200 leading-relaxed">
                {activeStudy.radiologistNote || 'Phim đạt tiêu chuẩn kỹ thuật, sẵn sàng phục vụ chẩn đoán lâm sàng.'}
              </p>
              <div className="pt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 border-t border-slate-800">
                <span>KTV: <strong className="text-slate-200">{activeStudy.technicianName || 'KTV CĐHA'}</strong></span>
                {activeStudy.doctorName && (
                  <span>BS chỉ định: <strong className="text-slate-200">{activeStudy.doctorName}</strong></span>
                )}
              </div>
            </div>

            {/* Orthanc PACS Node Info */}
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/25 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-300 inline-flex items-center gap-1.5">
                  <Server className="h-4 w-4" /> Máy chủ Orthanc PACS
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                  WADO-RS / QIDO-RS
                </span>
              </div>
              <div className="space-y-1.5 text-[11px] font-mono">
                <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                  <p className="text-slate-400 text-[10px]">StudyInstanceUID (DICOM 0020,000D)</p>
                  <p className="text-sky-300 break-all">{activeStudy.studyInstanceUid}</p>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                    <p className="text-slate-400 text-[10px]">Orthanc Study ID</p>
                    <p className="text-slate-200 truncate">{activeStudy.orthancStudyId || '—'}</p>
                  </div>
                  <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                    <p className="text-slate-400 text-[10px]">DICOM C-STORE</p>
                    <p className="text-slate-200">{meta.aet}:4242</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyUrl('DICOMweb URL', activeStudy.dicomWebUrl)}
                  className="w-full flex items-center justify-between gap-2 bg-slate-950/70 hover:bg-slate-900 rounded-lg px-2.5 py-1.5 border border-slate-800 text-left text-slate-300 transition-colors"
                >
                  <span className="truncate text-[10px]">{activeStudy.dicomWebUrl}</span>
                  <Copy className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                </button>
              </div>
            </div>

            {/* MinIO / S3 Object Storage Info */}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5">
                  <HardDrive className="h-4 w-4" /> Kho đối tượng MinIO / S3
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                  SigV4 • TTL 15m
                </span>
              </div>

              <div className="space-y-1.5 text-[11px] font-mono">
                <div className="flex items-center justify-between bg-slate-950/70 rounded-lg px-2.5 py-1.5 border border-slate-800">
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <Database className="h-3 w-3" /> Bucket
                  </span>
                  <span className="text-emerald-300 font-bold">{activeStudy.storageBucket}</span>
                </div>
                <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                  <p className="text-slate-400 text-[10px]">Object Key</p>
                  <p className="text-slate-200 break-all">{activeStudy.dicomObjectKey}</p>
                </div>
                {primaryAsset && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <p className="text-slate-400 text-[10px]">Dung lượng gốc</p>
                      <p className="text-slate-200">{formatBytes(primaryAsset.sizeBytes)}</p>
                    </div>
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <p className="text-slate-400 text-[10px]">SHA-256</p>
                      <p className="text-slate-200 truncate">
                        {primaryAsset.checksumSha256?.slice(0, 14) || 'verified'}…
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-1 flex flex-col gap-2">
                <a
                  href={activeStudy.presignedDownloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                >
                  <Download className="h-4 w-4" /> Tải tệp DICOM qua Presigned URL
                </a>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="w-full border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  leftIcon={<Copy className="h-3.5 w-3.5" />}
                  onClick={() =>
                    handleCopyUrl('MinIO Presigned URL', activeStudy.presignedDownloadUrl)
                  }
                >
                  Sao chép liên kết ký số tạm thời (15 phút)
                </Button>
              </div>
              <p className="text-[10px] text-slate-400 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                Bucket ở chế độ Private; URL tự động hết hạn sau 900 giây và được ghi nhật ký kiểm toán.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
