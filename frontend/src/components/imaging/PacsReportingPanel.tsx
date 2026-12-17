import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Check,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileSignature,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Lock,
  Pencil,
  Printer,
  Redo2,
  Save,
  Send,
  Star,
  Trash2,
  Underline,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { imagingApi } from '@/lib/api';
import { formatDateTimeVN } from '@/lib/format';
import { useAuth } from '@/contexts/AuthContext';
import type {
  ImagingStudyDto,
  PacsDoctorReading,
  PacsRadiologyReport,
  PacsReportKeyImage,
  PacsReportStatus,
  PacsTemplateScope,
} from '@/types';
import {
  getDefaultTemplateForStudy,
  PACS_REPORT_TEMPLATES,
  type PacsReportTemplate,
} from './pacsTemplates';

interface PacsReportingPanelProps {
  study: ImagingStudyDto;
  canEdit: boolean;
  currentSliceIndex: number;
  onClosePanel: () => void;
  onCaptureKeyImage: () => PacsReportKeyImage;
  onStudyUpdated?: (updatedStudy: ImagingStudyDto) => void;
  onOpenPrintForm?: (study: ImagingStudyDto, mode: 'full' | 'compact') => void;
}

type ActiveFieldKey = 'description' | 'conclusion' | 'recommendation';

const FIELD_LABELS: Record<ActiveFieldKey, string> = {
  description: 'Mô tả',
  conclusion: 'Kết luận',
  recommendation: 'Khuyến nghị',
};

const PERSONAL_TEMPLATES_STORAGE_KEY = 'antam_pacs_personal_templates_v1';

function loadPersonalTemplates(): PacsReportTemplate[] {
  try {
    const raw = localStorage.getItem(PERSONAL_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePersonalTemplates(templates: PacsReportTemplate[]) {
  try {
    localStorage.setItem(PERSONAL_TEMPLATES_STORAGE_KEY, JSON.stringify(templates));
  } catch {
    // Ignore storage quota errors
  }
}

function extractPacsReport(study: ImagingStudyDto): PacsRadiologyReport | null {
  const meta = study.dicomMetadata as Record<string, unknown> | undefined;
  if (!meta || typeof meta !== 'object') return null;
  const report = meta.pacsReport;
  if (!report || typeof report !== 'object') return null;
  return report as PacsRadiologyReport;
}

function toHtmlContent(value?: string | null): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  if (/<[a-z][\s\S]*>/i.test(trimmed)) return trimmed;
  return `<p>${trimmed.replace(/\n/g, '<br/>')}</p>`;
}

function stripHtmlText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function printPacsReportWindow(
  study: ImagingStudyDto,
  report: {
    descriptionHtml: string;
    conclusion: string;
    recommendation: string;
    selectedImages: PacsReportKeyImage[];
    digitalSigned?: boolean;
    digitalSignedBy?: string;
    digitalSignedAt?: string;
  },
  mode: 'full' | 'compact'
) {
  const win = window.open('', '_blank', 'width=900,height=1000');
  if (!win) {
    window.print();
    return;
  }

  const imagesHtml =
    mode === 'full' && report.selectedImages.length > 0
      ? `<div style="margin-top:16px;">
          <div style="font-weight:700;margin-bottom:8px;text-transform:uppercase;font-size:12px;">Hình ảnh đính kèm (${report.selectedImages.length})</div>
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;">
            ${report.selectedImages
              .map(
                (img) => `
              <div style="border:1px solid #cbd5e1;border-radius:6px;padding:6px;text-align:center;background:#0f172a;">
                <img src="${img.url}" style="max-height:200px;max-width:100%;object-fit:contain;margin:0 auto;" />
                <div style="color:#e2e8f0;font-size:11px;margin-top:4px;">${img.caption}</div>
              </div>`
              )
              .join('')}
          </div>
        </div>`
      : '';

  const html = `<!DOCTYPE html>
  <html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <title>${mode === 'compact' ? 'Phiếu kết quả gọn' : 'Phiếu kết quả CĐHA'} - ${study.patientName}</title>
    <style>
      body { font-family: 'Times New Roman', serif; color: #0f172a; margin: ${mode === 'compact' ? '16px 24px' : '24px 36px'}; font-size: ${mode === 'compact' ? '13px' : '14px'}; line-height: 1.5; }
      .header { display:flex; justify-content:space-between; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:14px; }
      .title { text-align:center; font-size:${mode === 'compact' ? '17px' : '20px'}; font-weight:700; margin:12px 0; text-transform:uppercase; }
      .meta { display:grid; grid-template-columns:1fr 1fr; gap:6px 16px; margin-bottom:14px; font-size:13px; }
      .section-title { font-weight:700; text-transform:uppercase; margin-top:12px; margin-bottom:4px; font-size:13px; }
      .box { border:1px solid #cbd5e1; border-radius:4px; padding:10px 12px; }
      .box p { margin: 0 0 4px 0; }
      .box ul, .box ol { margin: 4px 0; padding-left: 20px; }
      .sign { margin-top:24px; display:flex; justify-content:flex-end; }
      .sign-box { text-align:center; min-width:220px; }
      .digital-badge { display:inline-block; border:1.5px solid #059669; color:#047857; background:#ecfdf5; padding:6px 10px; border-radius:6px; font-family:sans-serif; font-size:11px; margin-top:8px; text-align:left; }
    </style>
  </head>
  <body>
    <div class="header">
      <div>
        <div style="font-weight:700;">BỆNH VIỆN ĐA KHOA AN TÂM</div>
        <div style="font-size:12px;">KHOA CHẨN ĐOÁN HÌNH ẢNH — HỆ THỐNG PACS</div>
      </div>
      <div style="text-align:right;font-size:12px;">
        <div>Mã ca: <strong>${study.studyCode}</strong></div>
        <div>Ngày chụp: ${formatDateTimeVN(study.capturedAt)}</div>
      </div>
    </div>
    <div class="title">${mode === 'compact' ? 'KẾT QUẢ CHẨN ĐOÁN HÌNH ẢNH (BẢN GỌN)' : 'PHIẾU KẾT QUẢ CHẨN ĐOÁN HÌNH ẢNH'}</div>
    <div class="meta">
      <div>Họ và tên: <strong>${study.patientName}</strong></div>
      <div>Mã bệnh nhân: <strong>${study.patientCode}</strong></div>
      <div>Chỉ định: <strong>${study.title}</strong></div>
      <div>Bộ phận / Kỹ thuật: <strong>${study.bodyPart} (${study.modality})</strong></div>
    </div>
    <div class="section-title">I. Mô tả hình ảnh</div>
    <div class="box">${report.descriptionHtml || '<em>Chưa có mô tả chi tiết</em>'}</div>
    <div class="section-title">II. Kết luận</div>
    <div class="box">${report.conclusion || '—'}</div>
    ${
      stripHtmlText(report.recommendation)
        ? `<div class="section-title">III. Khuyến nghị</div><div class="box">${report.recommendation}</div>`
        : ''
    }
    ${imagesHtml}
    <div class="sign">
      <div class="sign-box">
        <div style="font-style:italic;font-size:12px;">Ngày ${new Date().toLocaleDateString('vi-VN')}</div>
        <div style="font-weight:700;margin-top:2px;">BÁC SĨ CHẨN ĐOÁN HÌNH ẢNH</div>
        ${
          report.digitalSigned
            ? `<div class="digital-badge">
                <strong>✔ ĐÃ KÝ SỐ ĐIỆN TỬ</strong><br/>
                Ký bởi: ${report.digitalSignedBy || study.doctorName || 'Bác sĩ CĐHA'}<br/>
                Thời gian: ${formatDateTimeVN(report.digitalSignedAt || new Date().toISOString())}
              </div>`
            : `<div style="height:56px;"></div><div><strong>${study.doctorName || 'Bác sĩ CĐHA'}</strong></div>`
        }
      </div>
    </div>
    <script>window.onload = function(){ window.print(); };</script>
  </body>
  </html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

export const PacsReportingPanel: React.FC<PacsReportingPanelProps> = ({
  study,
  canEdit,
  currentSliceIndex,
  onClosePanel,
  onCaptureKeyImage,
  onStudyUpdated,
  onOpenPrintForm,
}) => {
  const { user } = useAuth();
  const existingReport = useMemo(() => extractPacsReport(study), [study]);

  const [personalTemplates, setPersonalTemplates] = useState<PacsReportTemplate[]>(() =>
    loadPersonalTemplates()
  );

  const [status, setStatus] = useState<PacsReportStatus>(existingReport?.status || 'DRAFT');
  const [templateScope, setTemplateScope] = useState<PacsTemplateScope>(
    existingReport?.templateScope || 'TEMPLATE'
  );
  const [templateCode, setTemplateCode] = useState<string>(
    existingReport?.templateCode || getDefaultTemplateForStudy(study.modality, study.title).code
  );
  const [descriptionHtml, setDescriptionHtml] = useState<string>(
    toHtmlContent(existingReport?.descriptionHtml || study.radiologistNote || '')
  );
  const [conclusionHtml, setConclusionHtml] = useState<string>(
    toHtmlContent(existingReport?.conclusion || study.radiologistNote || '')
  );
  const [recommendationHtml, setRecommendationHtml] = useState<string>(
    toHtmlContent(existingReport?.recommendation || '')
  );
  const [selectedImages, setSelectedImages] = useState<PacsReportKeyImage[]>(
    existingReport?.selectedImages || []
  );
  const [digitalSigned, setDigitalSigned] = useState<boolean>(
    Boolean(existingReport?.digitalSigned)
  );
  const [digitalSignedAt, setDigitalSignedAt] = useState<string | undefined>(
    existingReport?.digitalSignedAt
  );
  const [digitalSignedBy, setDigitalSignedBy] = useState<string | undefined>(
    existingReport?.digitalSignedBy
  );
  const [sentToHis, setSentToHis] = useState<boolean>(Boolean(existingReport?.sentToHis));
  const [history, setHistory] = useState(existingReport?.history || []);
  const [doctorReadings, setDoctorReadings] = useState<PacsDoctorReading[]>(
    existingReport?.doctorReadings || []
  );
  const [primaryDoctorUserId, setPrimaryDoctorUserId] = useState<string | undefined>(
    existingReport?.primaryDoctorUserId
  );

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [showHistoryPopover, setShowHistoryPopover] = useState(false);
  const [selectedReaderId, setSelectedReaderId] = useState<string>('ME');
  const [activeField, setActiveField] = useState<ActiveFieldKey>('description');
  const [, setToolbarTick] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isViewingOtherDoctor = selectedReaderId !== 'ME';
  const isLocked = !canEdit || status === 'APPROVED' || isViewingOtherDoctor;

  // 3 Tiptap Editor instances sharing 1 unified toolbar
  const descEditor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3, 4] },
        link: { openOnClick: false },
      }),
      Placeholder.configure({
        placeholder: 'Nhập mô tả hình ảnh hoặc chọn mẫu kết quả ở trên...',
      }),
    ],
    content: descriptionHtml,
    editable: !isLocked,
    onFocus: () => setActiveField('description'),
    onUpdate: ({ editor }) => {
      setDescriptionHtml(editor.getHTML());
    },
    onSelectionUpdate: () => setToolbarTick((t) => t + 1),
    onTransaction: () => setToolbarTick((t) => t + 1),
  });

  const conclusionEditor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3, 4] },
        link: { openOnClick: false },
      }),
      Placeholder.configure({
        placeholder: 'Nhập kết luận chẩn đoán hình ảnh...',
      }),
    ],
    content: conclusionHtml,
    editable: !isLocked,
    onFocus: () => setActiveField('conclusion'),
    onUpdate: ({ editor }) => {
      setConclusionHtml(editor.getHTML());
    },
    onSelectionUpdate: () => setToolbarTick((t) => t + 1),
    onTransaction: () => setToolbarTick((t) => t + 1),
  });

  const recommendationEditor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3, 4] },
        link: { openOnClick: false },
      }),
      Placeholder.configure({
        placeholder: 'Nhập khuyến nghị theo dõi, tái khám hoặc chụp bổ sung...',
      }),
    ],
    content: recommendationHtml,
    editable: !isLocked,
    onFocus: () => setActiveField('recommendation'),
    onUpdate: ({ editor }) => {
      setRecommendationHtml(editor.getHTML());
    },
    onSelectionUpdate: () => setToolbarTick((t) => t + 1),
    onTransaction: () => setToolbarTick((t) => t + 1),
  });

  // Sync editable state whenever lock changes
  useEffect(() => {
    descEditor?.setEditable(!isLocked);
    conclusionEditor?.setEditable(!isLocked);
    recommendationEditor?.setEditable(!isLocked);
  }, [isLocked, descEditor, conclusionEditor, recommendationEditor]);

  const setAllEditorsContent = (desc: string, conc: string, rec: string) => {
    const dHtml = toHtmlContent(desc);
    const cHtml = toHtmlContent(conc);
    const rHtml = toHtmlContent(rec);
    setDescriptionHtml(dHtml);
    setConclusionHtml(cHtml);
    setRecommendationHtml(rHtml);
    descEditor?.commands.setContent(dHtml, { emitUpdate: false });
    conclusionEditor?.commands.setContent(cHtml, { emitUpdate: false });
    recommendationEditor?.commands.setContent(rHtml, { emitUpdate: false });
  };

  // Sync state when switching to a different study
  useEffect(() => {
    const rep = extractPacsReport(study);
    setTemplateScope(rep?.templateScope || 'TEMPLATE');
    setTemplateCode(
      rep?.templateCode || getDefaultTemplateForStudy(study.modality, study.title).code
    );
    setSelectedImages(rep?.selectedImages || []);
    setDigitalSigned(Boolean(rep?.digitalSigned));
    setDigitalSignedAt(rep?.digitalSignedAt);
    setDigitalSignedBy(rep?.digitalSignedBy);
    setSentToHis(Boolean(rep?.sentToHis));
    setHistory(rep?.history || []);
    const readings = rep?.doctorReadings || [];
    setDoctorReadings(readings);
    setPrimaryDoctorUserId(rep?.primaryDoctorUserId);
    setSelectedReaderId('ME');

    const mySaved = user?.id ? readings.find((r) => r.doctorUserId === user.id) : undefined;
    if (mySaved) {
      setStatus(mySaved.status || 'DRAFT');
      setAllEditorsContent(
        mySaved.descriptionHtml || '',
        mySaved.conclusion || '',
        mySaved.recommendation || ''
      );
    } else if (readings.length > 0) {
      setStatus('DRAFT');
      setAllEditorsContent('', '', '');
    } else {
      setStatus(rep?.status || 'DRAFT');
      setAllEditorsContent(
        rep?.descriptionHtml ?? (study.radiologistNote || ''),
        rep?.conclusion ?? (study.radiologistNote || ''),
        rep?.recommendation ?? ''
      );
    }
    setFeedback(null);
  }, [study.id, user?.id, descEditor, conclusionEditor, recommendationEditor]);

  const activeEditor: Editor | null =
    activeField === 'conclusion'
      ? conclusionEditor
      : activeField === 'recommendation'
        ? recommendationEditor
        : descEditor;

  const allTemplates = useMemo(() => {
    const combined = [...personalTemplates, ...PACS_REPORT_TEMPLATES];
    const modalityMatches = combined.filter((t) => t.modality === study.modality);
    const scoped = modalityMatches.filter((t) => t.scope === templateScope);
    return scoped.length > 0 ? scoped : modalityMatches;
  }, [personalTemplates, study.modality, templateScope]);

  const peerReadings = useMemo(() => {
    return doctorReadings.filter((r) => !user?.id || r.doctorUserId !== user.id);
  }, [doctorReadings, user?.id]);

  const mySavedReading = useMemo(() => {
    return user?.id ? doctorReadings.find((r) => r.doctorUserId === user.id) || null : null;
  }, [doctorReadings, user?.id]);

  const activePeerReading = useMemo(
    () =>
      selectedReaderId === 'ME'
        ? null
        : peerReadings.find((p) => p.doctorUserId === selectedReaderId) || null,
    [peerReadings, selectedReaderId]
  );

  const viewedDoctorUserId =
    selectedReaderId === 'ME' ? user?.id : activePeerReading?.doctorUserId;
  const isViewedReadingPrimary = Boolean(
    viewedDoctorUserId && primaryDoctorUserId && viewedDoctorUserId === primaryDoctorUserId
  );

  const showToastBanner = (type: 'success' | 'info' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const handleApplyTemplate = (code: string) => {
    setTemplateCode(code);
    if (isLocked) return;
    const found = [...personalTemplates, ...PACS_REPORT_TEMPLATES].find((t) => t.code === code);
    if (found) {
      setAllEditorsContent(found.descriptionHtml, found.conclusion, found.recommendation);
      showToastBanner('info', `Đã áp dụng mẫu kết quả ${found.code}`);
    }
  };

  const handleSelectReader = (readerId: string) => {
    setSelectedReaderId(readerId);
    if (readerId === 'ME') {
      const myRep = mySavedReading;
      setStatus(myRep?.status || 'DRAFT');
      setAllEditorsContent(
        myRep?.descriptionHtml || '',
        myRep?.conclusion || '',
        myRep?.recommendation || ''
      );
    } else {
      const peer = peerReadings.find((p) => p.doctorUserId === readerId);
      if (peer) {
        setAllEditorsContent(
          peer.descriptionHtml || '',
          peer.conclusion || '',
          peer.recommendation || ''
        );
      }
    }
  };

  const handleCopyPeerIntoMyReport = (peer: PacsDoctorReading) => {
    setSelectedReaderId('ME');
    setStatus('DRAFT');
    setAllEditorsContent(
      peer.descriptionHtml || '',
      peer.conclusion || '',
      peer.recommendation || ''
    );
    showToastBanner('info', `Đã chép nội dung đọc của ${peer.doctorName} sang bản của Tôi`);
  };

  const handleSaveAsPersonalTemplate = () => {
    const curDesc = descEditor?.getHTML() ?? descriptionHtml;
    const curConc = conclusionEditor?.getHTML() ?? conclusionHtml;
    const curRec = recommendationEditor?.getHTML() ?? recommendationHtml;
    if (!stripHtmlText(curConc) && !stripHtmlText(curDesc)) {
      showToastBanner('error', 'Vui lòng nhập nội dung mô tả hoặc kết luận trước khi lưu mẫu.');
      return;
    }
    const newCode = `CN-${String(personalTemplates.length + 1).padStart(3, '0')}`;
    const newTpl: PacsReportTemplate = {
      code: newCode,
      name: `${newCode} — ${study.title.slice(0, 38)} (Cá nhân)`,
      modality: study.modality,
      scope: 'PERSONAL',
      descriptionHtml: curDesc,
      conclusion: curConc,
      recommendation: curRec,
    };
    const next = [newTpl, ...personalTemplates].slice(0, 20);
    setPersonalTemplates(next);
    savePersonalTemplates(next);
    setTemplateScope('PERSONAL');
    setTemplateCode(newCode);
    showToastBanner('success', `Đã lưu mẫu cá nhân ${newCode}`);
  };

  const persistReport = async (overrides: {
    status: PacsReportStatus;
    actionLabel: string;
    digitalSigned?: boolean;
    digitalSignedAt?: string;
    sentToHis?: boolean;
    sentToHisAt?: string;
    selectedImages?: PacsReportKeyImage[];
    setAsPrimary?: boolean;
    primaryDoctorUserId?: string;
  }) => {
    setSaving(true);
    const curDesc = descEditor?.getHTML() ?? descriptionHtml;
    const curConc = conclusionEditor?.getHTML() ?? conclusionHtml;
    const curRec = recommendationEditor?.getHTML() ?? recommendationHtml;
    setDescriptionHtml(curDesc);
    setConclusionHtml(curConc);
    setRecommendationHtml(curRec);

    try {
      const updatedStudy = await imagingApi.updateStudyReport(study.id, {
        status: overrides.status,
        templateScope,
        templateCode,
        descriptionHtml: curDesc,
        conclusion: curConc,
        recommendation: curRec,
        selectedImages: overrides.selectedImages ?? selectedImages,
        digitalSigned: overrides.digitalSigned ?? digitalSigned,
        digitalSignedAt: overrides.digitalSignedAt ?? digitalSignedAt,
        sentToHis: overrides.sentToHis ?? sentToHis,
        sentToHisAt: overrides.sentToHisAt,
        actionLabel: overrides.actionLabel,
        setAsPrimary: overrides.setAsPrimary,
        primaryDoctorUserId: overrides.primaryDoctorUserId,
      });

      const updatedRep = extractPacsReport(updatedStudy);
      if (!overrides.primaryDoctorUserId || overrides.primaryDoctorUserId === user?.id) {
        setStatus(overrides.status);
      }
      if (updatedRep?.history) setHistory(updatedRep.history);
      if (updatedRep?.doctorReadings) setDoctorReadings(updatedRep.doctorReadings);
      if (updatedRep?.primaryDoctorUserId) setPrimaryDoctorUserId(updatedRep.primaryDoctorUserId);
      if (updatedRep?.digitalSigned !== undefined) setDigitalSigned(updatedRep.digitalSigned);
      if (updatedRep?.digitalSignedAt) setDigitalSignedAt(updatedRep.digitalSignedAt);
      if (updatedRep?.digitalSignedBy) setDigitalSignedBy(updatedRep.digitalSignedBy);
      if (updatedRep?.sentToHis !== undefined) setSentToHis(updatedRep.sentToHis);

      onStudyUpdated?.(updatedStudy);
      showToastBanner('success', `${overrides.actionLabel} thành công`);
      return updatedStudy;
    } catch (err) {
      showToastBanner(
        'error',
        err instanceof Error ? err.message : 'Không thể lưu kết quả đọc phim'
      );
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSetAsPrimary = () => {
    if (isViewingOtherDoctor && activePeerReading) {
      void persistReport({
        status: activePeerReading.status,
        setAsPrimary: true,
        primaryDoctorUserId: activePeerReading.doctorUserId,
        actionLabel: `Chọn bản của ${activePeerReading.doctorName} làm bản chính`,
      });
      return;
    }

    const curDesc = descEditor?.getHTML() ?? descriptionHtml;
    const curConc = conclusionEditor?.getHTML() ?? conclusionHtml;
    if (!stripHtmlText(curConc) && !stripHtmlText(curDesc)) {
      showToastBanner('error', 'Vui lòng nhập Mô tả hoặc Kết luận trước khi chọn làm bản chính.');
      return;
    }
    void persistReport({
      status: status === 'DRAFT' ? 'READ_DONE' : status,
      setAsPrimary: true,
      primaryDoctorUserId: user?.id,
      actionLabel: 'Chọn bản của Tôi làm bản chính (BN xem)',
    });
  };

  const handleCaptureImage = () => {
    if (isLocked) return;
    const captured = onCaptureKeyImage();
    setSelectedImages((prev) => {
      const nextIndex = prev.length + 1;
      return [
        ...prev,
        {
          ...captured,
          id: `keyimg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          caption: `Ảnh #${nextIndex} • Lát #${captured.sliceIndex}`,
        },
      ];
    });
    showToastBanner(
      'info',
      `Đã thêm ảnh lát cắt #${currentSliceIndex} vào phiếu kết quả (hỗ trợ đính kèm nhiều ảnh)`
    );
  };

  const handleUploadMultipleImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isLocked) return;
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    Promise.all(
      files.map(
        (file, idx) =>
          new Promise<PacsReportKeyImage | null>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result !== 'string') {
                resolve(null);
                return;
              }
              resolve({
                id: `upload-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                url: reader.result,
                caption: file.name.replace(/\.[^/.]+$/, '').slice(0, 32) || `Ảnh tải lên #${idx + 1}`,
                sliceIndex: currentSliceIndex,
                capturedAt: new Date().toISOString(),
              });
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          })
      )
    ).then((loaded) => {
      const valid = loaded.filter((x): x is PacsReportKeyImage => Boolean(x));
      if (valid.length > 0) {
        setSelectedImages((prev) => [...prev, ...valid]);
        showToastBanner('success', `Đã đính kèm thêm ${valid.length} ảnh vào phiếu kết quả`);
      }
    });

    // Reset input so user can re-select files
    e.target.value = '';
  };

  const handlePrint = (mode: 'full' | 'compact') => {
    if (onOpenPrintForm) {
      onOpenPrintForm(study, mode);
      return;
    }
    printPacsReportWindow(
      study,
      {
        descriptionHtml: descEditor?.getHTML() ?? descriptionHtml,
        conclusion: conclusionEditor?.getHTML() ?? conclusionHtml,
        recommendation: recommendationEditor?.getHTML() ?? recommendationHtml,
        selectedImages,
        digitalSigned,
        digitalSignedBy,
        digitalSignedAt,
      },
      mode
    );
  };

  const currentHeadingValue = activeEditor?.isActive('heading', { level: 3 })
    ? 'h3'
    : activeEditor?.isActive('heading', { level: 4 })
      ? 'h4'
      : 'p';

  const handleHeadingChange = (tag: 'p' | 'h3' | 'h4') => {
    if (!activeEditor || isLocked) return;
    if (tag === 'p') {
      activeEditor.chain().focus().setParagraph().run();
    } else if (tag === 'h3') {
      activeEditor.chain().focus().toggleHeading({ level: 3 }).run();
    } else {
      activeEditor.chain().focus().toggleHeading({ level: 4 }).run();
    }
  };

  const handleSetLink = () => {
    if (!activeEditor || isLocked) return;
    const prevUrl = activeEditor.getAttributes('link').href || '';
    const url = window.prompt('Nhập đường dẫn liên kết (URL):', prevUrl);
    if (url === null) return;
    if (url.trim() === '') {
      activeEditor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    activeEditor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  return (
    <aside className="w-full lg:w-[420px] xl:w-[460px] shrink-0 bg-white text-slate-800 border-l border-slate-700 flex flex-col min-h-0 select-text">
      {/* Top Patient & Study Order Banner */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-[13px] font-bold text-slate-900 truncate">
              {study.patientName.toUpperCase()} - {study.title}
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-slate-600">
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="pacs-template-scope"
                checked={templateScope === 'TEMPLATE'}
                onChange={() => setTemplateScope('TEMPLATE')}
                disabled={isLocked}
                className="accent-sky-600"
              />
              <span>Mẫu kết quả</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="pacs-template-scope"
                checked={templateScope === 'ORDER'}
                onChange={() => setTemplateScope('ORDER')}
                disabled={isLocked}
                className="accent-sky-600"
              />
              <span>Chỉ định</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="pacs-template-scope"
                checked={templateScope === 'PERSONAL'}
                onChange={() => setTemplateScope('PERSONAL')}
                disabled={isLocked}
                className="accent-sky-600"
              />
              <span>Cá nhân ({personalTemplates.length})</span>
            </label>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {status === 'APPROVED' && !isViewingOtherDoctor ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
              <Lock className="h-3 w-3" /> Đã duyệt
            </span>
          ) : status === 'READ_DONE' && !isViewingOtherDoctor ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-700 border border-sky-200">
              <Check className="h-3 w-3" /> Đọc xong
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 border border-amber-200">
              {isViewingOtherDoctor ? 'Đối chiếu' : 'Đang đọc'}
            </span>
          )}
          <button
            type="button"
            onClick={onClosePanel}
            className="p-1 rounded hover:bg-slate-200 text-slate-500"
            title="Thu gọn khung nhập kết quả"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Feedback Toast Banner */}
      {feedback && (
        <div
          className={`px-3.5 py-1.5 text-xs font-medium flex items-center justify-between border-b ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : feedback.type === 'error'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-sky-50 text-sky-800 border-sky-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Dual Dropdown Row: Template + Doctor Switcher ("Tôi" + other doctors) */}
      <div className="px-3.5 pt-2.5 pb-2 bg-white border-b border-slate-200 space-y-2 shrink-0">
        <div className="grid grid-cols-2 gap-2">
          <select
            value={templateCode}
            disabled={isLocked}
            onChange={(e) => handleApplyTemplate(e.target.value)}
            className="w-full h-8 px-2 text-xs rounded border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
            title="Chọn mẫu kết quả"
          >
            <option value="">-- Chọn mẫu kết quả --</option>
            {allTemplates.map((tpl) => (
              <option key={tpl.code} value={tpl.code}>
                {tpl.name}
              </option>
            ))}
          </select>

          <select
            value={selectedReaderId}
            onChange={(e) => handleSelectReader(e.target.value)}
            className="w-full h-8 px-2 text-xs rounded border border-slate-300 bg-white text-slate-800 font-medium focus:outline-none focus:ring-1 focus:ring-sky-500"
            title="Chuyển giữa bản đọc của Tôi và kết quả các bác sĩ khác đã chẩn đoán"
          >
            <option value="ME">
              Tôi ({user?.fullName || 'Bản đọc của tôi'})
              {user?.id && primaryDoctorUserId === user.id ? ' ★ Bản chính' : ''}
            </option>
            {peerReadings.map((peer) => (
              <option key={peer.doctorUserId} value={peer.doctorUserId}>
                {peer.doctorName}
                {primaryDoctorUserId === peer.doctorUserId ? ' ★ Bản chính' : ''}
                {' • '}
                {peer.status === 'APPROVED'
                  ? 'Đã duyệt'
                  : peer.status === 'READ_DONE'
                    ? 'Đọc xong'
                    : 'Đang đọc'}
              </option>
            ))}
          </select>
        </div>

        {/* Unified Sticky Tiptap WYSIWYG Toolbar — shared for Mô tả, Kết luận & Khuyến nghị */}
        <div
          className={`flex flex-wrap items-center gap-0.5 px-1.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-700 ${
            isLocked ? 'opacity-50 pointer-events-none' : ''
          }`}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => activeEditor?.chain().focus().toggleBold().run()}
            className={`p-1 rounded ${
              activeEditor?.isActive('bold')
                ? 'bg-sky-100 text-sky-800'
                : 'hover:bg-slate-200'
            }`}
            title="In đậm (Ctrl+B)"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => activeEditor?.chain().focus().toggleItalic().run()}
            className={`p-1 rounded ${
              activeEditor?.isActive('italic')
                ? 'bg-sky-100 text-sky-800'
                : 'hover:bg-slate-200'
            }`}
            title="In nghiêng (Ctrl+I)"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => activeEditor?.chain().focus().toggleUnderline().run()}
            className={`p-1 rounded ${
              activeEditor?.isActive('underline')
                ? 'bg-sky-100 text-sky-800'
                : 'hover:bg-slate-200'
            }`}
            title="Gạch chân (Ctrl+U)"
          >
            <Underline className="h-3.5 w-3.5" />
          </button>

          <select
            value={currentHeadingValue}
            onChange={(e) => handleHeadingChange(e.target.value as 'p' | 'h3' | 'h4')}
            className="h-6 px-1 text-[11px] rounded border border-slate-200 bg-white text-slate-700 mx-0.5"
            title="Kiểu đoạn văn (Paragraph / Heading)"
          >
            <option value="p">Paragraph</option>
            <option value="h3">Heading 1</option>
            <option value="h4">Heading 2</option>
          </select>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleSetLink}
            className={`p-1 rounded ${
              activeEditor?.isActive('link')
                ? 'bg-sky-100 text-sky-800'
                : 'hover:bg-slate-200'
            }`}
            title="Chèn liên kết"
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => activeEditor?.chain().focus().toggleBulletList().run()}
            className={`p-1 rounded ${
              activeEditor?.isActive('bulletList')
                ? 'bg-sky-100 text-sky-800'
                : 'hover:bg-slate-200'
            }`}
            title="Danh sách gạch đầu dòng"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => activeEditor?.chain().focus().toggleOrderedList().run()}
            className={`p-1 rounded ${
              activeEditor?.isActive('orderedList')
                ? 'bg-sky-100 text-sky-800'
                : 'hover:bg-slate-200'
            }`}
            title="Danh sách đánh số"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>

          <span className="h-4 w-px bg-slate-300 mx-0.5" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => activeEditor?.chain().focus().undo().run()}
            disabled={!activeEditor?.can().undo()}
            className="p-1 rounded hover:bg-slate-200 disabled:opacity-35"
            title="Hoàn tác (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => activeEditor?.chain().focus().redo().run()}
            disabled={!activeEditor?.can().redo()}
            className="p-1 rounded hover:bg-slate-200 disabled:opacity-35"
            title="Làm lại (Ctrl+Y)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <span className="ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-100/80 text-sky-800">
            {FIELD_LABELS[activeField]}
          </span>
        </div>
      </div>

      {/* Scrollable Form Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-3">
        {/* Banner when viewing another doctor's diagnosis */}
        {activePeerReading && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-bold text-indigo-950 truncate flex items-center gap-1.5">
                <span>Đang xem: {activePeerReading.doctorName}</span>
                {primaryDoctorUserId === activePeerReading.doctorUserId && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">
                    ★ Bản chính
                  </span>
                )}
              </div>
              <div className="text-[10px] text-indigo-700">
                {activePeerReading.specialty} • {formatDateTimeVN(activePeerReading.updatedAt)}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => handleCopyPeerIntoMyReport(activePeerReading)}
                  className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-semibold"
                  title="Chép nội dung này sang bản đọc của Tôi để chỉnh sửa"
                >
                  Chép sang Tôi
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSelectReader('ME')}
                className="px-2 py-1 rounded border border-indigo-300 bg-white hover:bg-indigo-50 text-indigo-700 text-[10px] font-semibold"
              >
                Về bản Tôi
              </button>
            </div>
          </div>
        )}

        {/* 1. Mô tả hình ảnh (Tiptap) */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold text-slate-800">Mô tả hình ảnh</label>
            {status === 'APPROVED' && !isViewingOtherDoctor && (
              <span className="text-[11px] text-slate-400 italic">
                Đã khóa — bấm &quot;Sửa (duyệt)&quot; để chỉnh sửa
              </span>
            )}
          </div>
          <div
            onClick={() => {
              setActiveField('description');
              descEditor?.commands.focus();
            }}
            className={`rounded border transition-colors ${
              isLocked
                ? 'border-slate-200 bg-slate-50/70 cursor-not-allowed'
                : activeField === 'description'
                  ? 'border-sky-500 ring-1 ring-sky-200 bg-white'
                  : 'border-slate-300 bg-white hover:border-slate-400'
            }`}
          >
            <EditorContent
              editor={descEditor}
              className="min-h-[180px] max-h-[260px] overflow-y-auto px-3 py-2 text-[13px] leading-relaxed [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[164px]"
            />
          </div>
        </div>

        {/* 2. Kết luận (Tiptap + Save Template + History) */}
        <div className="relative">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-1.5">
              <label className="text-xs font-bold text-slate-800">Kết luận</label>
              {!isLocked && (
                <button
                  type="button"
                  onClick={handleSaveAsPersonalTemplate}
                  className="p-1 rounded hover:bg-slate-100 text-slate-600 hover:text-sky-700"
                  title="Lưu nội dung hiện tại thành Mẫu cá nhân"
                >
                  <Save className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowHistoryPopover((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 p-1 rounded hover:bg-slate-100"
              title="Lịch sử đọc & duyệt kết quả"
            >
              <Clock className="h-3.5 w-3.5" />
              {history.length > 0 && <span>({history.length})</span>}
            </button>
          </div>

          {showHistoryPopover && (
            <div className="mb-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] space-y-1.5 max-h-36 overflow-y-auto">
              <div className="flex items-center justify-between font-bold text-slate-700">
                <span>Lịch sử thao tác</span>
                <button type="button" onClick={() => setShowHistoryPopover(false)}>
                  <X className="h-3 w-3" />
                </button>
              </div>
              {history.length === 0 ? (
                <p className="text-slate-400 italic">Chưa có lịch sử lưu kết quả.</p>
              ) : (
                history.map((h, idx) => (
                  <div key={idx} className="border-t border-slate-200 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">{h.action}</span>
                      <span className="text-slate-400">{formatDateTimeVN(h.timestamp)}</span>
                    </div>
                    <div className="text-slate-600">Người thực hiện: {h.actor}</div>
                  </div>
                ))
              )}
            </div>
          )}

          <div
            onClick={() => {
              setActiveField('conclusion');
              conclusionEditor?.commands.focus();
            }}
            className={`rounded border transition-colors ${
              isLocked
                ? 'border-slate-200 bg-slate-50/70 cursor-not-allowed'
                : activeField === 'conclusion'
                  ? 'border-sky-500 ring-1 ring-sky-200 bg-white'
                  : 'border-slate-300 bg-white hover:border-slate-400'
            }`}
          >
            <EditorContent
              editor={conclusionEditor}
              className="min-h-[84px] max-h-[150px] overflow-y-auto px-3 py-2 text-[13px] leading-relaxed [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[68px]"
            />
          </div>
        </div>

        {/* 3. Khuyến nghị (Tiptap) */}
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-1">Khuyến nghị</label>
          <div
            onClick={() => {
              setActiveField('recommendation');
              recommendationEditor?.commands.focus();
            }}
            className={`rounded border transition-colors ${
              isLocked
                ? 'border-slate-200 bg-slate-50/70 cursor-not-allowed'
                : activeField === 'recommendation'
                  ? 'border-sky-500 ring-1 ring-sky-200 bg-white'
                  : 'border-slate-300 bg-white hover:border-slate-400'
            }`}
          >
            <EditorContent
              editor={recommendationEditor}
              className="min-h-[72px] max-h-[140px] overflow-y-auto px-3 py-2 text-[13px] leading-relaxed [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[56px]"
            />
          </div>
        </div>

        {/* Selected Key Images Preview (Hỗ trợ đính kèm nhiều ảnh từ PACS & từ máy) */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleUploadMultipleImages}
          className="hidden"
        />
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-bold text-slate-800">
              Ảnh đính kèm phiếu in ({selectedImages.length})
            </span>
            {!isLocked && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCaptureImage}
                  className="px-2 py-0.5 rounded border border-sky-300 bg-sky-50 hover:bg-sky-100 text-[10px] font-semibold text-sky-700 inline-flex items-center gap-1"
                  title="Chụp thêm ảnh lát cắt đang xem trên PACS"
                >
                  <ImageIcon className="h-3 w-3" /> + Chụp PACS
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1"
                  title="Chọn nhiều ảnh từ máy tính để đính kèm phiếu kết quả"
                >
                  <Upload className="h-3 w-3" /> Tải nhiều ảnh
                </button>
              </div>
            )}
          </div>
          {selectedImages.length > 0 ? (
            <div className="grid grid-cols-3 gap-1.5">
              {selectedImages.map((img, idx) => (
                <div
                  key={img.id}
                  className="relative group rounded border border-slate-200 bg-slate-950 overflow-hidden"
                >
                  <img
                    src={img.url}
                    alt={img.caption}
                    className="h-16 w-full object-contain"
                  />
                  <div
                    className="px-1 py-0.5 text-[10px] text-slate-200 truncate bg-slate-900/90"
                    title={img.caption}
                  >
                    {img.caption || `Ảnh #${idx + 1} • Lát #${img.sliceIndex}`}
                  </div>
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedImages((prev) => prev.filter((item) => item.id !== img.id))
                      }
                      className="absolute top-1 right-1 p-0.5 rounded bg-rose-600/90 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Xóa ảnh khỏi phiếu"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 italic">
              Chưa chọn ảnh đính kèm. Bấm &quot;Chọn ảnh&quot; hoặc &quot;Tải nhiều ảnh&quot; để đính
              kèm nhiều hình ảnh vào phiếu kết quả.
            </p>
          )}
        </div>

        {/* Digital Signature & HIS Sync Status Strip */}
        {(digitalSigned || sentToHis) && (
          <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
            {digitalSigned && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                <CheckCircle2 className="h-3 w-3" /> Đã ký số{' '}
                {digitalSignedBy ? `(${digitalSignedBy})` : ''}
              </span>
            )}
            {sentToHis && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-medium">
                <Send className="h-3 w-3" /> Đã gửi HIS
              </span>
            )}
          </div>
        )}
      </div>

      {/* Sticky Bottom Action Bar */}
      <div className="border-t border-slate-200 bg-slate-50 px-2 py-2 shrink-0 space-y-1.5">
        {/* Nút Chọn làm bản chính (bản đưa cho khách hàng xem) */}
        {canEdit && (
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              disabled={saving || isViewedReadingPrimary}
              onClick={handleSetAsPrimary}
              className={`flex-1 h-8 px-2.5 rounded border text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                isViewedReadingPrimary
                  ? 'border-amber-300 bg-amber-50 text-amber-800 cursor-default'
                  : 'border-amber-500 bg-amber-500 hover:bg-amber-600 text-white shadow-sm disabled:opacity-50'
              }`}
              title="Chọn bản đọc đang hiển thị làm bản chính thức đưa cho bệnh nhân xem trên Phiếu KQ"
            >
              <Star
                className={`h-3.5 w-3.5 shrink-0 ${
                  isViewedReadingPrimary ? 'fill-amber-500 text-amber-500' : 'fill-white'
                }`}
              />
              <span>
                {isViewedReadingPrimary
                  ? 'Đang là bản chính (Khách hàng xem)'
                  : isViewingOtherDoctor && activePeerReading
                    ? `Chọn bản của ${activePeerReading.doctorName} làm bản chính`
                    : 'Chọn làm bản chính (Đưa cho khách hàng xem)'}
              </span>
            </button>
          </div>
        )}

        {!canEdit || isViewingOtherDoctor ? (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => handlePrint('full')}
              className="h-9 px-2 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
            >
              <Printer className="h-3.5 w-3.5" /> In phiếu kết quả
            </button>
            <button
              type="button"
              onClick={() => handlePrint('compact')}
              className="h-9 px-2 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
            >
              <Printer className="h-3.5 w-3.5" /> In Gọn
            </button>
          </div>
        ) : status !== 'APPROVED' ? (
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistReport({ status: 'DRAFT', actionLabel: 'Lưu (đọc)' })}
              className="h-9 px-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Lưu (đọc)</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void persistReport({ status: 'READ_DONE', actionLabel: 'Đọc xong' })}
              className="h-9 px-1.5 rounded border border-sky-400 bg-sky-50/70 hover:bg-sky-100 text-[11px] font-semibold text-sky-700 inline-flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <Pencil className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Đọc xong</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => {
                const curConc = conclusionEditor?.getHTML() ?? conclusionHtml;
                if (!stripHtmlText(curConc)) {
                  showToastBanner('error', 'Vui lòng nhập Kết luận trước khi Duyệt.');
                  return;
                }
                void persistReport({ status: 'APPROVED', actionLabel: 'Duyệt kết quả' });
              }}
              className="h-9 px-1.5 rounded border border-emerald-500 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-bold text-emerald-700 inline-flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Duyệt</span>
            </button>

            <button
              type="button"
              onClick={handleCaptureImage}
              className="h-9 px-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center justify-center gap-1 relative"
            >
              <ImageIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Chọn ảnh</span>
              {selectedImages.length > 0 && (
                <span className="absolute -top-1.5 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {selectedImages.length}
                </span>
              )}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-1">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void persistReport({
                  status: 'DRAFT',
                  actionLabel: 'Mở khóa Sửa (duyệt)',
                })
              }
              className="h-9 px-1 rounded border border-sky-400 bg-sky-50 hover:bg-sky-100 text-[11px] font-semibold text-sky-700 inline-flex items-center justify-center gap-1 disabled:opacity-50"
              title="Mở khóa để sửa lại kết quả đã duyệt"
            >
              <Pencil className="h-3 w-3 shrink-0" />
              <span className="truncate">Sửa (duyệt)</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void persistReport({
                  status: 'APPROVED',
                  digitalSigned: true,
                  digitalSignedAt: new Date().toISOString(),
                  actionLabel: 'Ký số kết quả',
                })
              }
              className={`h-9 px-1 rounded border text-[11px] font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50 ${
                digitalSigned
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-700'
                  : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
              }`}
              title="Ký số điện tử kết quả CĐHA"
            >
              <FileSignature className="h-3 w-3 shrink-0" />
              <span className="truncate">{digitalSigned ? 'Đã ký số' : 'Ký số'}</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void persistReport({
                  status: 'APPROVED',
                  sentToHis: true,
                  sentToHisAt: new Date().toISOString(),
                  actionLabel: 'Gửi kết quả về HIS',
                })
              }
              className={`h-9 px-1 rounded border text-[11px] font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50 ${
                sentToHis
                  ? 'border-sky-500 bg-sky-50 text-sky-700'
                  : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
              }`}
              title="Đồng bộ kết quả CĐHA về hệ thống HIS"
            >
              <Send className="h-3 w-3 shrink-0" />
              <span className="truncate">Gửi HIS</span>
              <input
                type="checkbox"
                readOnly
                checked={sentToHis}
                className="h-3 w-3 accent-sky-600 pointer-events-none"
              />
            </button>

            <button
              type="button"
              onClick={() => handlePrint('full')}
              className="h-9 px-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center justify-center gap-1"
              title="In phiếu kết quả đầy đủ kèm ảnh"
            >
              <Printer className="h-3 w-3 shrink-0" />
              <span>In</span>
            </button>

            <button
              type="button"
              onClick={() => handlePrint('compact')}
              className="h-9 px-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center justify-center gap-1"
              title="In phiếu kết quả bản gọn (không ảnh)"
            >
              <Printer className="h-3 w-3 shrink-0" />
              <span className="truncate">In Gọn</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
