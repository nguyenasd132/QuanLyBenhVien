import { createPortal } from 'react-dom';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  Contrast,
  Eye,
  EyeOff,
  FileText,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  History,
  Layers,
  Link2,
  PanelLeft,
  RotateCcw,
  RotateCw,
  Rows2,
  Ruler,
  ScanLine,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { imagingApi } from '@/lib/api';
import { formatDateTimeVN } from '@/lib/format';
import type { ImagingModality, ImagingStudyDto, PacsReportKeyImage } from '@/types';
import { Badge } from '@/components/ui';
import { PacsReportingPanel } from './PacsReportingPanel';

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

type ViewportLayout = '1x1' | '1x2' | '2x1';
type MprPlane = 'Axial' | 'Coronal' | 'Sagittal';

interface RulerLine {
  id: string;
  viewportIdx: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthMm: number;
}

interface SeriesThumb {
  id: string;
  label: string;
  sublabel: string;
  url: string;
  sliceCount: number;
  defaultContrast: number;
  defaultBrightness: number;
}

interface DicomPacsViewerModalProps {
  open: boolean;
  study: ImagingStudyDto | null;
  onClose: () => void;
  /** Cho phép nhập / lưu / duyệt kết quả ngay trên màn hình PACS (Bác sĩ / KTV CLS) */
  canEditReport?: boolean;
  /** Hiển thị khung nhập kết quả bên phải ngay khi mở */
  defaultShowReportPanel?: boolean;
  /** Danh sách ca chụp lịch sử để hiển thị ở cột History bên trái */
  historyStudies?: ImagingStudyDto[];
  /** Callback khi kết quả đọc phim được cập nhật */
  onStudyUpdated?: (updatedStudy: ImagingStudyDto) => void;
  /** Callback tùy chọn khi bấm In / In Gọn */
  onOpenPrintForm?: (study: ImagingStudyDto, mode: 'full' | 'compact') => void;
}

export const DicomPacsViewerModal: React.FC<DicomPacsViewerModalProps> = ({
  open,
  study,
  onClose,
  canEditReport = false,
  defaultShowReportPanel,
  historyStudies = [],
  onStudyUpdated,
  onOpenPrintForm,
}) => {
  const [detailedStudy, setDetailedStudy] = useState<ImagingStudyDto | null>(study);
  const [sliceIndex, setSliceIndex] = useState<number>(1);
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(110);
  const [zoom, setZoom] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [flipH, setFlipH] = useState<boolean>(false);
  const [flipV, setFlipV] = useState<boolean>(false);
  const [invert, setInvert] = useState<boolean>(false);
  const [showHud, setShowHud] = useState<boolean>(true);
  const [showScaleBar, setShowScaleBar] = useState<boolean>(true);

  // Viettel PACS Workstation layout controls
  const [layout, setLayout] = useState<ViewportLayout>('1x2');
  const [showLeftSidebar, setShowLeftSidebar] = useState<boolean>(true);
  const [showReportPanel, setShowReportPanel] = useState<boolean>(
    defaultShowReportPanel ?? canEditReport
  );
  const [activeViewport, setActiveViewport] = useState<number>(0);
  const [activeSeriesIndices, setActiveSeriesIndices] = useState<[number, number]>([0, 1]);
  const [syncViewports, setSyncViewports] = useState<boolean>(true);
  const [mprPlane, setMprPlane] = useState<MprPlane>('Axial');

  // Accordion collapse state in left sidebar
  const [openGroups, setOpenGroups] = useState({
    history: true,
    layout: true,
    measurement: true,
    image: true,
    sync: false,
    mpr: false,
    annotation: false,
  });

  // Interactive Ruler Measurement
  const [rulerActive, setRulerActive] = useState<boolean>(false);
  const [pendingPoint, setPendingPoint] = useState<{ viewportIdx: number; x: number; y: number } | null>(
    null
  );
  const [rulerLines, setRulerLines] = useState<RulerLine[]>([]);

  useEffect(() => {
    if (!open || !study) return;
    setDetailedStudy(study);
    setSliceIndex(Math.max(1, Math.ceil((study.sliceCount || 1) / 2)));
    setBrightness(100);
    setContrast(110);
    setZoom(100);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setInvert(false);
    setShowHud(true);
    setShowScaleBar(true);
    setRulerActive(false);
    setPendingPoint(null);
    setRulerLines([]);
    setActiveSeriesIndices([0, 1]);
    setShowReportPanel(defaultShowReportPanel ?? canEditReport);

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
  }, [open, study?.id, canEditReport, defaultShowReportPanel]);

  const activeStudy = detailedStudy || study;

  const meta = useMemo(() => {
    const raw = (activeStudy?.dicomMetadata || {}) as Record<string, unknown>;
    return {
      aet: String(raw.aet || 'ANTAM_PACS'),
      manufacturer: String(raw.manufacturer || 'Orthanc DICOM Workstation'),
      kvp: raw.kvp ? `${raw.kvp} kV` : '70 kV',
      mas: raw.mas ? `${raw.mas} mA` : '200 mA',
      tesla: raw.fieldStrengthTesla ? `${raw.fieldStrengthTesla} Tesla` : null,
      sequence: raw.sequence ? String(raw.sequence) : null,
      trTe: raw.trMs && raw.teMs ? `TR ${raw.trMs} / TE ${raw.teMs} ms` : null,
      sliceThickness: raw.sliceThicknessMm ? `${raw.sliceThicknessMm} mm` : '1.25 mm',
      windowCenter: Number(raw.windowCenter ?? (activeStudy?.modality === 'CT' ? -600 : 450)),
      windowWidth: Number(raw.windowWidth ?? (activeStudy?.modality === 'CT' ? 1500 : 900)),
    };
  }, [activeStudy]);

  const seriesList = useMemo<SeriesThumb[]>(() => {
    if (!activeStudy) return [];
    const baseUrl = activeStudy.previewUrl;
    const count = Math.max(1, activeStudy.sliceCount || 1);
    const bodyLower = `${activeStudy.bodyPart || ''} ${activeStudy.title || ''}`.toLowerCase();
    if (activeStudy.modality === 'CT') {
      const isBrainCt = bodyLower.includes('não') || bodyLower.includes('sọ');
      return [
        {
          id: 's-1',
          label: isBrainCt ? 'CT Sọ não (Nhu mô)' : 'Cửa sổ Phổi (Lung)',
          sublabel: `${count} lát`,
          url: isBrainCt ? '/imaging/ct-brain.png' : baseUrl,
          sliceCount: count,
          defaultBrightness: 100,
          defaultContrast: 115,
        },
        {
          id: 's-2',
          label: isBrainCt ? 'CT Sọ não (Xương)' : 'Cửa sổ Trung thất',
          sublabel: `${count} lát`,
          url: isBrainCt ? '/imaging/ct-brain.png' : baseUrl,
          sliceCount: count,
          defaultBrightness: 90,
          defaultContrast: 145,
        },
      ];
    }
    if (activeStudy.modality === 'MRI') {
      const isKneeMri = bodyLower.includes('gối') || bodyLower.includes('khớp');
      if (isKneeMri) {
        return [
          {
            id: 's-1',
            label: 'Sagittal PDW FS',
            sublabel: `${count} lát`,
            url: '/imaging/mri-knee.jpg',
            sliceCount: count,
            defaultBrightness: 100,
            defaultContrast: 112,
          },
          {
            id: 's-2',
            label: 'T2W Tương phản cao',
            sublabel: `${count} lát`,
            url: '/imaging/mri-knee.jpg',
            sliceCount: count,
            defaultBrightness: 106,
            defaultContrast: 135,
          },
        ];
      }
      return [
        {
          id: 's-1',
          label: 'T2W Axial',
          sublabel: `${count} lát`,
          url: baseUrl,
          sliceCount: count,
          defaultBrightness: 100,
          defaultContrast: 110,
        },
        {
          id: 's-2',
          label: 'T2-FLAIR Axial',
          sublabel: `${count} lát`,
          url: '/imaging/mri-brain-flair.jpg',
          sliceCount: count,
          defaultBrightness: 104,
          defaultContrast: 118,
        },
        {
          id: 's-3',
          label: 'T1W Axial',
          sublabel: `${count} lát`,
          url: '/imaging/mri-brain-t1.jpg',
          sliceCount: count,
          defaultBrightness: 102,
          defaultContrast: 115,
        },
      ];
    }
    if (activeStudy.modality === 'ULTRASOUND') {
      const isHeartUs = bodyLower.includes('tim');
      return [
        {
          id: 's-1',
          label: isHeartUs ? 'Doppler Tim 4 buồng' : '2D B-Mode Ổ bụng',
          sublabel: `${count} ảnh`,
          url: isHeartUs ? '/imaging/ultrasound-heart.jpg' : baseUrl,
          sliceCount: count,
          defaultBrightness: 100,
          defaultContrast: 110,
        },
        {
          id: 's-2',
          label: isHeartUs ? 'Zoom / Đo van tim' : 'Đường mật & Túi mật',
          sublabel: `${count} ảnh`,
          url: isHeartUs ? '/imaging/ultrasound-heart.jpg' : '/imaging/ultrasound-gallbladder.png',
          sliceCount: count,
          defaultBrightness: 105,
          defaultContrast: 120,
        },
      ];
    }
    const isKneeXray = bodyLower.includes('gối') || bodyLower.includes('khớp');
    const isSpineXray = bodyLower.includes('cột sống') || bodyLower.includes('thắt lưng');
    const primaryXrayUrl = isKneeXray
      ? '/imaging/xray-knee.jpg'
      : isSpineXray
        ? '/imaging/xray-spine.jpg'
        : baseUrl;
    const secondaryXrayUrl = isKneeXray
      ? '/imaging/xray-knee.jpg'
      : isSpineXray
        ? '/imaging/xray-spine.jpg'
        : '/imaging/xray-pneumonia.jpg';
    return [
      {
        id: 's-1',
        label: 'Tư thế Thẳng (AP/PA)',
        sublabel: `${count} ảnh`,
        url: primaryXrayUrl,
        sliceCount: count,
        defaultBrightness: 100,
        defaultContrast: 110,
      },
      {
        id: 's-2',
        label: isKneeXray || isSpineXray ? 'Tư thế Nghiêng / Tương phản cao' : 'Đối chiếu bệnh lý phổi',
        sublabel: `${count} ảnh`,
        url: secondaryXrayUrl,
        sliceCount: count,
        defaultBrightness: 98,
        defaultContrast: 125,
      },
    ];
  }, [activeStudy]);

  const patientHistory = useMemo(() => {
    if (!activeStudy) return [];
    const list = historyStudies.filter((s) => s.patientId === activeStudy.patientId);
    if (!list.some((s) => s.id === activeStudy.id)) {
      return [activeStudy, ...list];
    }
    return list;
  }, [historyStudies, activeStudy]);

  if (!open || !activeStudy) return null;

  const totalSlices = Math.max(1, activeStudy.sliceCount || 1);
  const sliceRatio = totalSlices > 1 ? (sliceIndex - 1) / (totalSlices - 1) - 0.5 : 0;
  const sliceScale = 1 - Math.abs(sliceRatio) * 0.08;
  const sliceBrightnessAdjust = Math.round(sliceRatio * 12);
  const computedWL = Math.round(meta.windowCenter + (brightness - 100) * 8);
  const computedWW = Math.max(100, Math.round(meta.windowWidth + (contrast - 110) * 14));
  const thicknessNum = parseFloat(meta.sliceThickness) || 1.25;
  const slicePosMm = ((sliceIndex - Math.ceil(totalSlices / 2)) * thicknessNum).toFixed(2);
  const modalityMeta = MODALITY_META[activeStudy.modality];

  const handleReset = () => {
    setBrightness(100);
    setContrast(110);
    setZoom(100);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setInvert(false);
    setSliceIndex(Math.max(1, Math.ceil(totalSlices / 2)));
    setRulerLines([]);
    setPendingPoint(null);
  };

  const toggleGroup = (key: keyof typeof openGroups) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectHistoryStudy = (target: ImagingStudyDto) => {
    setDetailedStudy(target);
    setSliceIndex(Math.max(1, Math.ceil((target.sliceCount || 1) / 2)));
    setRulerLines([]);
    setPendingPoint(null);
    imagingApi
      .getStudyViewer(target.id)
      .then((res) => setDetailedStudy(res))
      .catch(() => {});
  };

  const handleViewportClick = (
    viewportIdx: number,
    e: React.MouseEvent<HTMLDivElement, MouseEvent>
  ) => {
    setActiveViewport(viewportIdx);
    if (!rulerActive) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    if (!pendingPoint || pendingPoint.viewportIdx !== viewportIdx) {
      setPendingPoint({ viewportIdx, x, y });
    } else {
      const dxPx = ((x - pendingPoint.x) / 100) * rect.width;
      const dyPx = ((y - pendingPoint.y) / 100) * rect.height;
      const distPx = Math.sqrt(dxPx * dxPx + dyPx * dyPx);
      const lengthMm = Number(((distPx / (zoom / 100)) * 0.42).toFixed(1));
      setRulerLines((prev) => [
        ...prev,
        {
          id: `r-${Date.now()}`,
          viewportIdx,
          x1: pendingPoint.x,
          y1: pendingPoint.y,
          x2: x,
          y2: y,
          lengthMm,
        },
      ]);
      setPendingPoint(null);
    }
  };

  const handleCaptureKeyImage = (): PacsReportKeyImage => {
    const seriesIdx = activeSeriesIndices[activeViewport] ?? 0;
    const chosenSeries = seriesList[seriesIdx] || seriesList[0];
    return {
      id: `key-${Date.now()}-${sliceIndex}`,
      url: chosenSeries?.url || activeStudy.previewUrl,
      sliceIndex,
      caption: `${activeStudy.title} — ${chosenSeries?.label || mprPlane} (Lát ${sliceIndex}/${totalSlices})`,
      capturedAt: new Date().toISOString(),
    };
  };

  const viewportCount = layout === '1x1' ? 1 : 2;
  const viewportGridClass =
    layout === '1x1'
      ? 'grid-cols-1 grid-rows-1'
      : layout === '1x2'
        ? 'grid-cols-1 md:grid-cols-2 grid-rows-1'
        : 'grid-cols-1 grid-rows-2';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#080D1A] text-slate-100 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Trình xem phim DICOM PACS & Nhập kết quả"
    >
      {/* Top Viettel-PACS style Dark Navy Bar */}
      <header className="h-11 px-3 border-b border-slate-800 bg-[#0F172A] flex items-center justify-between gap-2 shrink-0">
        {/* Left Brand + Primary Quick Tools */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 pr-2 border-r border-slate-700/80 shrink-0">
            <ScanLine className="h-4 w-4 text-sky-400" />
            <span className="text-xs sm:text-sm font-black tracking-wider text-white">
              ANTAM-PACS
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowLeftSidebar((v) => !v)}
            className={`p-1.5 rounded transition-colors ${
              showLeftSidebar
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
            title="Ẩn/hiện thanh công cụ bên trái"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          {/* Quick WL / WW Sliders */}
          <div className="hidden md:flex items-center gap-2.5 px-2 py-1 rounded bg-slate-900/90 border border-slate-800 text-[11px]">
            <label className="inline-flex items-center gap-1 text-slate-300">
              <Sun className="h-3.5 w-3.5 text-sky-400" />
              <span>WL</span>
              <input
                type="range"
                min={55}
                max={160}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="w-16 accent-sky-400"
              />
            </label>
            <label className="inline-flex items-center gap-1 text-slate-300">
              <Contrast className="h-3.5 w-3.5 text-sky-400" />
              <span>WW</span>
              <input
                type="range"
                min={60}
                max={200}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
                className="w-16 accent-sky-400"
              />
            </label>
          </div>

          {/* Quick Zoom / Ruler / Invert / Reset */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(60, z - 15))}
              className="p-1.5 rounded text-slate-300 hover:bg-slate-800"
              title="Thu nhỏ"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="text-[11px] font-mono text-sky-300 w-9 text-center">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(260, z + 15))}
              className="p-1.5 rounded text-slate-300 hover:bg-slate-800"
              title="Phóng to"
            >
              <ZoomIn className="h-4 w-4" />
            </button>

            <span className="h-4 w-px bg-slate-700 mx-1 hidden sm:block" />

            <button
              type="button"
              onClick={() => {
                setRulerActive((v) => !v);
                setPendingPoint(null);
              }}
              className={`p-1.5 rounded transition-colors ${
                rulerActive
                  ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
              title="Thước đo khoảng cách (nhấp 2 điểm trên phim)"
            >
              <Ruler className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="p-1.5 rounded text-slate-300 hover:bg-slate-800 hidden sm:inline-flex"
              title="Xoay phải 90°"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setInvert((v) => !v)}
              className={`px-2 py-1 rounded text-[11px] font-semibold hidden sm:inline-flex items-center gap-1 ${
                invert
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
              title="Đảo ngược âm bản"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Âm bản</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="p-1.5 rounded text-slate-300 hover:bg-slate-800"
              title="Đặt lại toàn bộ hiển thị"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right Status + Report Panel Toggle + Close */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden xl:flex items-center gap-2 text-[11px] text-slate-300">
            <Badge variant={modalityMeta.badgeVariant} size="sm">
              {modalityMeta.shortLabel}
            </Badge>
            <span className="font-mono text-sky-300">{activeStudy.studyCode}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowReportPanel((v) => !v)}
            className={`px-2.5 py-1 rounded text-xs font-semibold inline-flex items-center gap-1.5 transition-colors border ${
              showReportPanel
                ? 'bg-sky-600 border-sky-500 text-white'
                : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
            }`}
            title="Bật/tắt khung nhập kết quả CĐHA"
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {canEditReport ? 'Nhập kết quả' : 'Kết quả CĐHA'}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-rose-600/80 transition-colors"
            aria-label="Đóng trình xem DICOM"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main 3-Column Workstation Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Column 1: Left Collapsible Tool Sidebar */}
        {showLeftSidebar && (
          <aside className="w-[185px] shrink-0 bg-[#0D1426] border-r border-slate-800 overflow-y-auto text-[11px] hidden md:flex flex-col">
            {/* History */}
            <div className="border-b border-slate-800/80">
              <button
                type="button"
                onClick={() => toggleGroup('history')}
                className="w-full px-2.5 py-1.5 bg-[#131D35] flex items-center justify-between font-semibold text-slate-200 hover:bg-slate-800/80"
              >
                <span className="inline-flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-sky-400" /> History
                </span>
                {openGroups.history ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {openGroups.history && (
                <div className="p-1.5 space-y-1 max-h-36 overflow-y-auto">
                  {patientHistory.map((item) => {
                    const isCurrent = item.id === activeStudy.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectHistoryStudy(item)}
                        className={`w-full text-left px-2 py-1.5 rounded border transition-colors ${
                          isCurrent
                            ? 'bg-sky-500/20 border-sky-400/60 text-white'
                            : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-amber-300 text-[10px]">
                            {item.modality}
                          </span>
                          <span className="text-[9px] text-slate-400 truncate">
                            {formatDateTimeVN(item.capturedAt)}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-300 truncate mt-0.5">
                          {item.bodyPart}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Layout */}
            <div className="border-b border-slate-800/80">
              <button
                type="button"
                onClick={() => toggleGroup('layout')}
                className="w-full px-2.5 py-1.5 bg-[#131D35] flex items-center justify-between font-semibold text-slate-200 hover:bg-slate-800/80"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Grid2x2 className="h-3.5 w-3.5 text-sky-400" /> Layout
                </span>
                {openGroups.layout ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {openGroups.layout && (
                <div className="p-2 grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: '1x1', label: '1x1', icon: Square },
                      { id: '1x2', label: '1x2', icon: Columns2 },
                      { id: '2x1', label: '2x1', icon: Rows2 },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setLayout(item.id)}
                        className={`py-1.5 rounded border flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                          layout === item.id
                            ? 'bg-sky-600/30 border-sky-400 text-sky-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Measurement Tools */}
            <div className="border-b border-slate-800/80">
              <button
                type="button"
                onClick={() => toggleGroup('measurement')}
                className="w-full px-2.5 py-1.5 bg-[#131D35] flex items-center justify-between font-semibold text-slate-200 hover:bg-slate-800/80"
              >
                <span>Measurement Tools</span>
                {openGroups.measurement ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {openGroups.measurement && (
                <div className="p-2 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRulerActive((v) => !v);
                      setPendingPoint(null);
                    }}
                    className={`px-2 py-1.5 rounded border flex items-center justify-center gap-1 text-[10px] ${
                      rulerActive
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200 font-bold'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Ruler className="h-3.5 w-3.5" /> Đo mm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRulerLines([]);
                      setPendingPoint(null);
                    }}
                    className="px-2 py-1.5 rounded border bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800 flex items-center justify-center gap-1 text-[10px]"
                    title="Xóa toàn bộ đường đo"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Xóa đo
                  </button>
                </div>
              )}
            </div>

            {/* Image Tools */}
            <div className="border-b border-slate-800/80">
              <button
                type="button"
                onClick={() => toggleGroup('image')}
                className="w-full px-2.5 py-1.5 bg-[#131D35] flex items-center justify-between font-semibold text-slate-200 hover:bg-slate-800/80"
              >
                <span>Image Tools</span>
                {openGroups.image ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {openGroups.image && (
                <div className="p-2 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                    className="p-1.5 rounded border bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800 flex items-center justify-center gap-1 text-[10px]"
                  >
                    <RotateCcw className="h-3 w-3" /> -90°
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="p-1.5 rounded border bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800 flex items-center justify-center gap-1 text-[10px]"
                  >
                    <RotateCw className="h-3 w-3" /> +90°
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipH((v) => !v)}
                    className={`p-1.5 rounded border flex items-center justify-center gap-1 text-[10px] ${
                      flipH
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3 w-3" /> Lật H
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipV((v) => !v)}
                    className={`p-1.5 rounded border flex items-center justify-center gap-1 text-[10px] ${
                      flipV
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <FlipVertical2 className="h-3 w-3" /> Lật V
                  </button>
                </div>
              )}
            </div>

            {/* Sync Tools */}
            <div className="border-b border-slate-800/80">
              <button
                type="button"
                onClick={() => toggleGroup('sync')}
                className="w-full px-2.5 py-1.5 bg-[#131D35] flex items-center justify-between font-semibold text-slate-200 hover:bg-slate-800/80"
              >
                <span>Sync Tools</span>
                {openGroups.sync ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {openGroups.sync && (
                <div className="p-2">
                  <button
                    type="button"
                    onClick={() => setSyncViewports((v) => !v)}
                    className={`w-full px-2 py-1.5 rounded border flex items-center justify-center gap-1.5 text-[10px] font-semibold ${
                      syncViewports
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {syncViewports ? 'Đang đồng bộ khung' : 'Bật đồng bộ khung'}
                  </button>
                </div>
              )}
            </div>

            {/* MPR Tools */}
            <div className="border-b border-slate-800/80">
              <button
                type="button"
                onClick={() => toggleGroup('mpr')}
                className="w-full px-2.5 py-1.5 bg-[#131D35] flex items-center justify-between font-semibold text-slate-200 hover:bg-slate-800/80"
              >
                <span>MPR Tools</span>
                {openGroups.mpr ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {openGroups.mpr && (
                <div className="p-2 grid grid-cols-3 gap-1">
                  {(['Axial', 'Coronal', 'Sagittal'] as const).map((plane) => (
                    <button
                      key={plane}
                      type="button"
                      onClick={() => setMprPlane(plane)}
                      className={`py-1 rounded border text-[10px] font-semibold ${
                        mprPlane === plane
                          ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {plane.slice(0, 3)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Annotation Tools */}
            <div>
              <button
                type="button"
                onClick={() => toggleGroup('annotation')}
                className="w-full px-2.5 py-1.5 bg-[#131D35] flex items-center justify-between font-semibold text-slate-200 hover:bg-slate-800/80"
              >
                <span>Annotation Tools</span>
                {openGroups.annotation ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {openGroups.annotation && (
                <div className="p-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setShowHud((v) => !v)}
                    className={`w-full px-2 py-1.5 rounded border flex items-center justify-center gap-1.5 text-[10px] ${
                      showHud
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    {showHud ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    Thông số DICOM HUD
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowScaleBar((v) => !v)}
                    className={`w-full px-2 py-1.5 rounded border flex items-center justify-center gap-1.5 text-[10px] ${
                      showScaleBar
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    Thước tỷ lệ bên phải
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Series Thumbnail Strip (Viettel PACS style) */}
        <div className="w-[74px] shrink-0 bg-[#090F1E] border-r border-slate-800 p-1.5 space-y-2 overflow-y-auto hidden sm:block">
          {seriesList.map((series, idx) => {
            const isActive = activeSeriesIndices[activeViewport] === idx;
            return (
              <button
                key={series.id}
                type="button"
                onClick={() =>
                  setActiveSeriesIndices((prev) => {
                    const next: [number, number] = [...prev] as [number, number];
                    next[activeViewport] = idx;
                    return next;
                  })
                }
                className={`w-full rounded overflow-hidden border transition-all text-left bg-black ${
                  isActive
                    ? 'border-sky-400 ring-1 ring-sky-400/70'
                    : 'border-slate-700 hover:border-slate-500'
                }`}
              >
                <div className="px-1 py-0.5 text-[9px] text-slate-200 bg-slate-900/90 truncate">
                  {series.label}
                </div>
                <div className="relative h-14 bg-black flex items-center justify-center">
                  <img
                    src={series.url}
                    alt={series.label}
                    className="h-full w-full object-contain"
                    style={{
                      filter: `brightness(${series.defaultBrightness}%) contrast(${series.defaultContrast}%)`,
                    }}
                  />
                  <span className="absolute bottom-0.5 left-1 text-[9px] font-mono text-sky-300 bg-black/70 px-1 rounded">
                    {series.sliceCount}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Column 2: Center Multi-Viewport DICOM Darkroom */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-black">
          {rulerActive && (
            <div className="px-3 py-1 bg-amber-500/15 border-b border-amber-500/30 text-[11px] text-amber-200 flex items-center justify-between">
              <span>
                📏 Chế độ đo khoảng cách đang bật — Nhấp 2 điểm bất kỳ trên phim để đo (mm).
              </span>
              <button
                type="button"
                onClick={() => {
                  setRulerActive(false);
                  setPendingPoint(null);
                }}
                className="underline font-semibold hover:text-white"
              >
                Tắt thước đo
              </button>
            </div>
          )}

          <div className={`flex-1 min-h-0 grid gap-0.5 bg-slate-800 ${viewportGridClass}`}>
            {Array.from({ length: viewportCount }).map((_, vIdx) => {
              const sIdx = activeSeriesIndices[vIdx] ?? vIdx % seriesList.length;
              const currentSeries = seriesList[sIdx] || seriesList[0];
              const isSelectedViewport = activeViewport === vIdx;
              const applySync = syncViewports || isSelectedViewport;
              const effBrightness = applySync
                ? Math.max(30, brightness + sliceBrightnessAdjust + (vIdx === 1 ? -4 : 0))
                : currentSeries?.defaultBrightness ?? 100;
              const effContrast = applySync
                ? contrast + (vIdx === 1 ? 15 : 0)
                : currentSeries?.defaultContrast ?? 110;
              const effZoom = applySync ? zoom : 100;
              const vpLines = rulerLines.filter((l) => l.viewportIdx === vIdx);

              return (
                <div
                  key={vIdx}
                  onClick={(e) => handleViewportClick(vIdx, e)}
                  className={`relative bg-black flex items-center justify-center overflow-hidden ${
                    rulerActive ? 'cursor-crosshair' : 'cursor-default'
                  } ${
                    isSelectedViewport && viewportCount > 1
                      ? 'ring-1 ring-inset ring-sky-500/80'
                      : ''
                  }`}
                >
                  <img
                    src={currentSeries?.url || activeStudy.previewUrl}
                    alt={`${activeStudy.title} - ${currentSeries?.label || ''}`}
                    draggable={false}
                    className="max-h-full max-w-full object-contain transition-transform duration-150"
                    style={{
                      transform: `scale(${((effZoom / 100) * sliceScale).toFixed(3)}) rotate(${
                        applySync ? rotation : 0
                      }deg) scaleX(${applySync && flipH ? -1 : 1}) scaleY(${
                        applySync && flipV ? -1 : 1
                      })`,
                      filter: `brightness(${effBrightness}%) contrast(${effContrast}%) ${
                        invert ? 'invert(1)' : ''
                      }`,
                    }}
                  />

                  {/* SVG Interactive Ruler Overlay */}
                  {(vpLines.length > 0 || pendingPoint?.viewportIdx === vIdx) && (
                    <svg className="pointer-events-none absolute inset-0 w-full h-full">
                      {vpLines.map((line) => (
                        <g key={line.id}>
                          <line
                            x1={`${line.x1}%`}
                            y1={`${line.y1}%`}
                            x2={`${line.x2}%`}
                            y2={`${line.y2}%`}
                            stroke="#38bdf8"
                            strokeWidth="2"
                          />
                          <circle cx={`${line.x1}%`} cy={`${line.y1}%`} r="3.5" fill="#fbbf24" />
                          <circle cx={`${line.x2}%`} cy={`${line.y2}%`} r="3.5" fill="#fbbf24" />
                          <text
                            x={`${(line.x1 + line.x2) / 2}%`}
                            y={`${(line.y1 + line.y2) / 2 - 1.5}%`}
                            fill="#fde047"
                            fontSize="12"
                            fontWeight="bold"
                            textAnchor="middle"
                          >
                            {line.lengthMm} mm
                          </text>
                        </g>
                      ))}
                      {pendingPoint?.viewportIdx === vIdx && (
                        <circle
                          cx={`${pendingPoint.x}%`}
                          cy={`${pendingPoint.y}%`}
                          r="4"
                          fill="#f59e0b"
                        />
                      )}
                    </svg>
                  )}

                  {/* 4-Corner DICOM Telemetry HUD */}
                  {showHud && (
                    <>
                      <div className="pointer-events-none absolute top-2 left-2.5 text-[10px] font-mono leading-snug text-amber-200/95 space-y-0.5">
                        <p className="font-bold text-amber-300">
                          {activeStudy.patientName.toUpperCase()}
                        </p>
                        <p className="text-slate-200">
                          {activeStudy.patientCode} • {activeStudy.studyCode}
                        </p>
                        <p className="text-slate-300">{formatDateTimeVN(activeStudy.capturedAt)}</p>
                      </div>

                      <div className="pointer-events-none absolute top-2 right-2.5 text-right text-[10px] font-mono leading-snug text-slate-200 space-y-0.5">
                        <p className="font-bold text-sky-300">BỆNH VIỆN ĐA KHOA AN TÂM</p>
                        <p>{currentSeries?.label || activeStudy.bodyPart}</p>
                        <p className="text-slate-300">
                          Image: {sliceIndex}/{totalSlices} • {mprPlane}
                        </p>
                      </div>

                      <div className="pointer-events-none absolute bottom-2 left-2.5 text-[10px] font-mono leading-snug text-slate-200 space-y-0.5">
                        <p>KVP: {meta.kvp}</p>
                        <p>XTube: {meta.mas}</p>
                        {meta.tesla && <p>{meta.tesla}</p>}
                      </div>

                      <div className="pointer-events-none absolute bottom-2 right-2.5 text-right text-[10px] font-mono leading-snug text-slate-200 space-y-0.5">
                        <p>Slice thickness: {meta.sliceThickness}</p>
                        <p>Zoom: {(effZoom / 100).toFixed(2)}</p>
                        <p>
                          WW/WL: {computedWW}/{computedWL}
                        </p>
                      </div>
                    </>
                  )}

                  {/* Right-Edge Vertical Scale Ruler (Viettel PACS style) */}
                  {showScaleBar && (
                    <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-32 flex flex-col justify-between items-end opacity-75">
                      {Array.from({ length: 11 }).map((_, i) => (
                        <div
                          key={i}
                          className={`bg-sky-300 ${i % 5 === 0 ? 'w-3 h-[1.5px]' : 'w-1.5 h-px'}`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Bottom Slice Scrubber Bar */}
          <div className="h-9 px-3 border-t border-slate-800 bg-[#0D1526] flex items-center gap-3 shrink-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-300 shrink-0">
              <Layers className="h-3.5 w-3.5" />
              <span>
                Lát cắt {sliceIndex}/{totalSlices}
              </span>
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
        </main>

        {/* Column 3: Integrated Viettel-PACS Reporting Panel */}
        {showReportPanel && (
          <PacsReportingPanel
            study={activeStudy}
            canEdit={canEditReport}
            currentSliceIndex={sliceIndex}
            onClosePanel={() => setShowReportPanel(false)}
            onCaptureKeyImage={handleCaptureKeyImage}
            onStudyUpdated={(updated) => {
              setDetailedStudy(updated);
              onStudyUpdated?.(updated);
            }}
            onOpenPrintForm={onOpenPrintForm}
          />
        )}
      </div>
    </div>,
    document.body,
  );
};
