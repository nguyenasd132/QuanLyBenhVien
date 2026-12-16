import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  FileImage,
  FileText,
  FlaskConical,
  HardDrive,
  Layers,
  Microscope,
  Plus,
  RefreshCw,
  ScanLine,
  Search,
  Server,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { imagingApi, nurseApi } from '@/lib/api';
import { formatDateTimeVN, formatDateVN } from '@/lib/format';
import { useRbac } from '@/lib/rbac';
import { useAuth } from '@/contexts/AuthContext';
import {
  DicomPacsViewerModal,
  MODALITY_META,
} from '@/components/imaging/DicomPacsViewerModal';
import {
  ClinicalReportFormModal,
  type ClinicalReportPatientContext,
} from '@/components/imaging/ClinicalReportFormModal';
import type {
  ClsOrderTicketDto,
  ImagingStudyDto,
  LabMetricItem,
  LabOrderItem,
  PacsClusterStatusDto,
} from '@/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  Tabs,
  Textarea,
  useToast,
} from '@/components/ui';

type StatusFilter = 'ALL' | 'ORDERED' | 'COMPLETED';
type CategoryFilter = 'ALL' | 'LAB_TEST' | 'IMAGING';

export const NurseClsPage: React.FC = () => {
  const toast = useToast();
  const { user } = useAuth();
  const { hasPermission } = useRbac();
  const canInputPacs = hasPermission(user, 'PACS_DICOM_INPUT');

  const [tickets, setTickets] = useState<ClsOrderTicketDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Result Entry Modal
  const [activeTicket, setActiveTicket] = useState<ClsOrderTicketDto | null>(null);
  const [resultText, setResultText] = useState('');
  const [normalRange, setNormalRange] = useState('');
  const [unit, setUnit] = useState('');
  const [notes, setNotes] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [metrics, setMetrics] = useState<LabMetricItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Lightbox preview for X-ray/imaging
  const [previewImage, setPreviewImage] = useState<{ url: string; caption?: string } | null>(null);

  // Orthanc PACS + MinIO/S3 read-only gallery (auto-populated by 5s simulated radiology technician)
  const [pacsStudies, setPacsStudies] = useState<ImagingStudyDto[]>([]);
  const [clusterStatus, setClusterStatus] = useState<PacsClusterStatusDto | null>(null);
  const [activeViewerStudy, setActiveViewerStudy] = useState<ImagingStudyDto | null>(null);
  const [reportModalTarget, setReportModalTarget] = useState<{
    order?: LabOrderItem;
    study?: ImagingStudyDto;
    patientContext: ClinicalReportPatientContext;
  } | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const [data, studiesRes, clusterRes] = await Promise.all([
        nurseApi.getClsOrders({
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          category: categoryFilter === 'ALL' ? undefined : categoryFilter,
          search: searchQuery.trim() || undefined,
        }),
        imagingApi.listStudies().catch(() => [] as ImagingStudyDto[]),
        imagingApi.getClusterStatus().catch(() => null),
      ]);
      setTickets(data);
      setPacsStudies(studiesRes);
      setClusterStatus(clusterRes);
    } catch (err) {
      toast.error(
        'Không thể tải danh sách chỉ định CLS',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, searchQuery, toast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const counts = useMemo(() => {
    const ordered = tickets.filter((t) => t.status !== 'COMPLETED').length;
    const completed = tickets.filter((t) => t.status === 'COMPLETED').length;
    return { all: tickets.length, ordered, completed };
  }, [tickets]);

  const applyBloodCountPreset = () => {
    setResultText('WBC: 12.8 G/L (Tăng), RBC: 4.52 T/L, HGB: 136 g/L, PLT: 245 G/L');
    setNormalRange('WBC: 4.0 - 10.0');
    setUnit('G/L');
    setNotes('Tăng nhẹ bạch cầu đa nhân trung tính (12.8 G/L), gợi ý đáp ứng viêm/nhiễm khuẩn đường hô hấp.');
    setMetrics([
      { name: 'Bạch cầu (WBC)', value: '12.8', unit: 'G/L', normalRange: '4.0 - 10.0', flag: 'HIGH' },
      { name: 'Hồng cầu (RBC)', value: '4.52', unit: 'T/L', normalRange: '4.0 - 5.5', flag: 'NORMAL' },
      { name: 'Hemoglobin (HGB)', value: '136', unit: 'g/L', normalRange: '120 - 160', flag: 'NORMAL' },
      { name: 'Tiểu cầu (PLT)', value: '245', unit: 'G/L', normalRange: '150 - 400', flag: 'NORMAL' },
    ]);
  };

  const openResultModal = (ticket: ClsOrderTicketDto) => {
    setActiveTicket(ticket);
    setResultText(ticket.result || '');
    setNormalRange(ticket.normalRange || '');
    setUnit(ticket.unit || '');
    setNotes(ticket.notes || '');
    setImageUrl(ticket.imageUrl || '');
    setImageCaption(ticket.imageCaption || '');
    setMetrics(Array.isArray(ticket.metrics) ? ticket.metrics : []);
  };

  const handleAddMetric = () => {
    setMetrics((prev) => [
      ...prev,
      { name: '', value: '', unit: '', normalRange: '', flag: 'NORMAL' },
    ]);
  };

  const handleSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket) return;
    if (!resultText.trim()) {
      toast.error('Thiếu kết quả CLS', 'Vui lòng nhập kết quả xét nghiệm / chẩn đoán hình ảnh.');
      return;
    }
    setSubmitting(true);
    try {
      const cleanedMetrics = metrics.filter((m) => m.name.trim() && m.value.trim());
      const res = await nurseApi.submitClsResult(activeTicket.recordId, activeTicket.orderKey, {
        status: 'COMPLETED',
        result: resultText.trim(),
        normalRange: normalRange.trim() || undefined,
        unit: unit.trim() || undefined,
        notes: notes.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        imageCaption: imageCaption.trim() || undefined,
        metrics: cleanedMetrics.length > 0 ? cleanedMetrics : undefined,
      });
      toast.success(
        'Đã trả kết quả CLS & Thông báo Bác sĩ',
        res.allCompleted
          ? `Tất cả phiếu CLS của ${activeTicket.patientName} đã hoàn tất!`
          : `Đã cập nhật "${activeTicket.testName}".`
      );
      setActiveTicket(null);
      await loadOrders();
    } catch (err) {
      toast.error(
        'Trả kết quả thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Phòng Xét nghiệm & Chẩn đoán hình ảnh (CLS)
            </h2>
            <Badge variant="blue">Theo dõi CLS</Badge>
            <Badge variant="emerald">Tự động trả phim PACS sau 5s</Badge>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Theo dõi kết quả xét nghiệm và kho phim DICOM (X-Quang, CT 64 lát, MRI 1.5T, Siêu âm) được hệ thống tự động mô phỏng Kỹ thuật viên Hình ảnh y học thực hiện qua Orthanc PACS & MinIO/S3.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => void loadOrders()}
        >
          Làm mới
        </Button>
      </div>

      <Alert variant="info">
        <strong>Chế độ tự động CĐHA (Orthanc PACS + MinIO/S3):</strong> Điều dưỡng không cần thao tác chụp hay tải phim X-Quang/CT/MRI thủ công. Ngay khi Bác sĩ gửi phiếu chỉ định CLS, hệ thống tự động mô phỏng Kỹ thuật viên Hình ảnh y học thực hiện và trả kết quả kèm ảnh chụp thực tế về cho Bác sĩ sau <strong>5 giây</strong>.
      </Alert>

      {/* Orthanc PACS + MinIO/S3 Integrated Imaging Cluster Card */}
      <Card className="border-[#9EC0EC] bg-gradient-to-br from-[#F8FBFF] to-[#EDF3FB]/70">
        <CardHeader className="py-3 px-4 border-b border-[#C7D6EA]">
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-xl bg-[#1D5BB8] text-white flex items-center justify-center">
                <Server className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-sm sm:text-base text-slate-900">
                  Kho phim Chẩn đoán hình ảnh Orthanc PACS & MinIO/S3
                </CardTitle>
                <p className="text-[11px] text-slate-600">
                  AET: <strong className="font-mono text-[#15458E]">{clusterStatus?.orthanc.dicomAet || 'ANTAM_PACS'}</strong> (DICOM :4242 / DICOMweb :8042) • Bucket S3:{' '}
                  <strong className="font-mono text-emerald-700">{clusterStatus?.minio.bucket || 'antam-medical'}</strong>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="emerald" size="sm" dot>
                {clusterStatus?.orthanc.status === 'ONLINE' ? 'Orthanc Online' : 'PACS Hybrid Ready'}
              </Badge>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-[#C7D6EA] font-semibold text-slate-700 inline-flex items-center gap-1">
                <Database className="h-3.5 w-3.5 text-[#1D5BB8]" />
                {pacsStudies.length} ca chụp •{' '}
                {pacsStudies.reduce((acc, s) => acc + (s.sliceCount || 1), 0)} lát cắt
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          {pacsStudies.length === 0 ? (
            <p className="text-xs text-slate-600 text-center py-4">
              Chưa có ca chụp DICOM nào trên máy chủ Orthanc PACS. Bấm <strong>Tải phim DICOM lên PACS</strong> để đồng bộ phim mới.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {pacsStudies.slice(0, 6).map((study) => {
                const mMeta = MODALITY_META[study.modality];
                return (
                  <div
                    key={study.id}
                    className="rounded-2xl border border-[#C7D6EA] bg-white overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col"
                  >
                    <div className="relative h-36 bg-[#050914] flex items-center justify-center overflow-hidden p-2">
                      <img
                        src={study.previewUrl}
                        alt={study.title}
                        className="max-h-full w-auto object-contain"
                      />
                      <div className="absolute top-2 left-2 flex items-center gap-1">
                        <Badge variant={mMeta.badgeVariant} size="sm">
                          {mMeta.shortLabel}
                        </Badge>
                      </div>
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-950/80 border border-slate-700 text-[10px] font-mono text-sky-300 inline-flex items-center gap-1">
                        <Layers className="h-3 w-3" /> {study.sliceCount} lát cắt
                      </span>
                    </div>
                    <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-bold text-[#1D5BB8]">{study.studyCode}</span>
                          <span className="text-slate-500">{formatDateVN(study.capturedAt)}</span>
                        </div>
                        <p className="text-xs font-extrabold text-slate-900 line-clamp-1">
                          {study.title}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          BN: <strong className="text-slate-800">{study.patientName}</strong> ({study.patientCode})
                        </p>
                        <p className="text-[10px] font-mono text-slate-500 truncate flex items-center gap-1">
                          <HardDrive className="h-3 w-3 text-emerald-600 shrink-0" />
                          s3://{study.storageBucket}/{study.dicomObjectKey}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className="w-full"
                          leftIcon={<FileText className="h-3.5 w-3.5" />}
                          onClick={() =>
                            setReportModalTarget({
                              study,
                              patientContext: {
                                fullName: study.patientName,
                                patientCode: study.patientCode,
                                doctorName: study.doctorName,
                              },
                            })
                          }
                        >
                          Xem phiếu KQ
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          className="w-full"
                          leftIcon={<ScanLine className="h-3.5 w-3.5" />}
                          onClick={() => setActiveViewerStudy(study)}
                        >
                          Xem DICOM
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            activeId={statusFilter}
            onChange={(id) => setStatusFilter(id as StatusFilter)}
            items={[
              { id: 'ALL', label: 'Tất cả phiếu', count: counts.all },
              { id: 'ORDERED', label: 'Chờ thực hiện', count: counts.ordered },
              { id: 'COMPLETED', label: 'Đã trả kết quả', count: counts.completed },
            ]}
          />
          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
            className="w-48"
            options={[
              { value: 'ALL', label: 'Mọi loại CLS' },
              { value: 'LAB_TEST', label: 'Xét nghiệm (Lab)' },
              { value: 'IMAGING', label: 'Chẩn đoán hình ảnh' },
            ]}
          />
        </div>

        <div className="w-full md:w-72">
          <Input
            placeholder="Tìm tên BN, mã HS, tên dịch vụ..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang tải danh sách chỉ định CLS..." />
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={<FlaskConical className="h-6 w-6" />}
          title="Chưa có phiếu chỉ định CLS nào"
          description="Khi bác sĩ gửi phiếu chỉ định Xét nghiệm / Chẩn đoán hình ảnh, phiếu sẽ hiển thị tại đây."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {tickets.map((ticket) => {
            const isCompleted = ticket.status === 'COMPLETED';
            const isImaging =
              ticket.category === 'IMAGING' ||
              ticket.testName.toLowerCase().includes('x-quang') ||
              ticket.testName.toLowerCase().includes('siêu âm');

            return (
              <Card key={`${ticket.recordId}-${ticket.orderKey}`} padding="md">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={isCompleted ? 'emerald' : 'amber'} dot={!isCompleted} pulse={!isCompleted}>
                        {isCompleted ? 'Đã trả kết quả' : 'Chờ thực hiện'}
                      </Badge>
                      <Badge variant={isImaging ? 'violet' : 'blue'} size="sm">
                        {isImaging ? (
                          <span className="inline-flex items-center gap-1">
                            <ScanLine className="h-3 w-3" /> Chẩn đoán hình ảnh
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Microscope className="h-3 w-3" /> Xét nghiệm
                          </span>
                        )}
                      </Badge>
                      <span className="text-xs font-bold text-slate-700 bg-[#EDF3FB] px-2 py-0.5 rounded-lg border border-[#C7D6EA]">
                        {ticket.appointmentCode}
                      </span>
                      <span className="text-xs text-slate-500">Hồ sơ: {ticket.recordCode}</span>
                    </div>

                    <h3 className="text-base font-extrabold text-slate-900">{ticket.testName}</h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>
                        Bệnh nhân: <strong className="text-slate-900">{ticket.patientName}</strong> (
                        {ticket.patientCode})
                      </span>
                      <span>
                        Bác sĩ chỉ định: <strong>{ticket.doctorName}</strong> ({ticket.departmentName})
                      </span>
                      <span>Ngày khám: {formatDateVN(ticket.appointmentDate)}</span>
                      {ticket.orderedAt && <span>Chỉ định lúc: {formatDateTimeVN(ticket.orderedAt)}</span>}
                    </div>

                    {isCompleted && ticket.result && (
                      <div className="mt-2 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-slate-800 space-y-1.5">
                        <p>
                          <strong className="text-emerald-900">Kết quả:</strong> {ticket.result}
                          {ticket.unit ? ` (${ticket.unit})` : ''}
                        </p>
                        {ticket.metrics && ticket.metrics.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {ticket.metrics.map((m, idx) => (
                              <span
                                key={idx}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
                                  m.flag === 'HIGH' || m.flag === 'LOW'
                                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                                    : 'bg-white text-slate-700 border-emerald-200'
                                }`}
                              >
                                {m.name}: <strong>{m.value}</strong>
                                {m.unit ? ` ${m.unit}` : ''}
                                {m.flag === 'HIGH' ? ' ↑' : m.flag === 'LOW' ? ' ↓' : ''}
                              </span>
                            ))}
                          </div>
                        )}
                        {ticket.imageUrl && (
                          <div className="pt-1 flex items-center gap-2">
                            <Button
                              variant="outline"
                              size="xs"
                              leftIcon={<FileImage className="h-3.5 w-3.5" />}
                              onClick={() =>
                                setPreviewImage({
                                  url: ticket.imageUrl || '',
                                  caption: ticket.imageCaption || ticket.testName,
                                })
                              }
                            >
                              Xem phim / ảnh đính kèm
                            </Button>
                            {ticket.imageCaption && (
                              <span className="text-slate-600">{ticket.imageCaption}</span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isCompleted && (
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<FileText className="h-4 w-4" />}
                        onClick={() =>
                          setReportModalTarget({
                            order: {
                              id: ticket.orderKey,
                              testName: ticket.testName,
                              category: ticket.category,
                              status: ticket.status,
                              result: ticket.result,
                              normalRange: ticket.normalRange,
                              unit: ticket.unit,
                              notes: ticket.notes,
                              completedAt: ticket.completedAt || undefined,
                              imageUrl: ticket.imageUrl || undefined,
                              imageCaption: ticket.imageCaption || undefined,
                              metrics: ticket.metrics,
                            },
                            patientContext: {
                              fullName: ticket.patientName,
                              patientCode: ticket.patientCode,
                              doctorName: ticket.doctorName,
                              departmentName: ticket.departmentName,
                              recordCode: ticket.recordCode,
                              appointmentCode: ticket.appointmentCode,
                            },
                          })
                        }
                      >
                        Xem phiếu kết quả
                      </Button>
                    )}
                    <Button
                      variant={isCompleted ? 'outline' : 'primary'}
                      size="sm"
                      leftIcon={
                        isCompleted ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <FlaskConical className="h-4 w-4" />
                        )
                      }
                      onClick={() => openResultModal(ticket)}
                    >
                      {isCompleted ? 'Cập nhật kết quả' : 'Nhập kết quả CLS'}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Result Entry Modal */}
      <Modal
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title="Nhập kết quả Cận lâm sàng (CLS)"
        description={
          activeTicket
            ? `${activeTicket.testName} • BN: ${activeTicket.patientName} (${activeTicket.appointmentCode})`
            : ''
        }
        size="lg"
      >
        {activeTicket && (
          <form onSubmit={handleSubmitResult} className="space-y-4">
            {/* Smart 1-click realistic presets */}
            <div className="p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] space-y-2">
              <p className="text-xs font-bold text-[#15458E] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4" /> Điền nhanh mẫu kết quả chuẩn:
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={applyBloodCountPreset}
                >
                  Mẫu Công thức máu (Bạch cầu 12.8 G/L)
                </Button>
              </div>
            </div>

            <Textarea
              label="Kết luận / Kết quả chính"
              required
              placeholder="Nhập kết quả xét nghiệm hoặc mô tả tổn thương trên phim..."
              value={resultText}
              onChange={(e) => setResultText(e.target.value)}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Trị số tham chiếu / Bình thường"
                placeholder="VD: 4.0 - 10.0"
                value={normalRange}
                onChange={(e) => setNormalRange(e.target.value)}
              />
              <Input
                label="Đơn vị đo"
                placeholder="VD: G/L, mmol/L"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>

            {/* Structured metrics */}
            <Card className="bg-slate-50/70">
              <CardHeader className="py-2.5 px-4">
                <CardTitle className="text-xs uppercase tracking-wider text-slate-700">
                  Bảng chỉ số chi tiết
                </CardTitle>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={handleAddMetric}
                >
                  Thêm chỉ số
                </Button>
              </CardHeader>
              <CardContent className="p-3 space-y-2">
                {metrics.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-2">
                    Chưa có chỉ số chi tiết. Bấm "Thêm chỉ số" hoặc chọn mẫu điền nhanh phía trên.
                  </p>
                ) : (
                  metrics.map((m, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded-xl border border-slate-200"
                    >
                      <div className="col-span-4">
                        <Input
                          placeholder="Tên chỉ số (VD: WBC)"
                          value={m.name}
                          onChange={(e) =>
                            setMetrics((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                            )
                          }
                        />
                      </div>
                      <div className="col-span-3">
                        <Input
                          placeholder="Giá trị"
                          value={m.value}
                          onChange={(e) =>
                            setMetrics((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item))
                            )
                          }
                        />
                      </div>
                      <div className="col-span-2">
                        <Input
                          placeholder="Đơn vị"
                          value={m.unit || ''}
                          onChange={(e) =>
                            setMetrics((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, unit: e.target.value } : item))
                            )
                          }
                        />
                      </div>
                      <div className="col-span-2">
                        <Select
                          value={m.flag || 'NORMAL'}
                          onChange={(e) =>
                            setMetrics((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, flag: e.target.value as 'NORMAL' | 'HIGH' | 'LOW' }
                                  : item
                              )
                            )
                          }
                          options={[
                            { value: 'NORMAL', label: 'Bình thường' },
                            { value: 'HIGH', label: 'Tăng (Cao)' },
                            { value: 'LOW', label: 'Giảm (Thấp)' },
                          ]}
                        />
                      </div>
                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setMetrics((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                          aria-label="Xóa chỉ số"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Textarea
              label="Nhận xét xét nghiệm"
              placeholder="Ghi chú thêm gửi bác sĩ điều trị..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />

            <Alert variant="info">
              Khi bấm <strong>Trả kết quả & Thông báo Bác sĩ</strong>, hệ thống tự động cập nhật hồ sơ bệnh án sang trạng thái{' '}
              <strong>Đã có kết quả CLS</strong> và gửi thông báo tới bác sĩ điều trị.
            </Alert>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setActiveTicket(null)}>
                Đóng
              </Button>
              <Button type="submit" variant="primary" loading={submitting}>
                Trả kết quả & Thông báo Bác sĩ
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Lightbox Image Modal */}
      <Modal
        open={Boolean(previewImage)}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.caption || 'Xem phim chẩn đoán hình ảnh'}
        size="lg"
      >
        {previewImage && (
          <div className="bg-slate-950 rounded-xl p-3 flex items-center justify-center">
            <img
              src={previewImage.url}
              alt={previewImage.caption || 'Phim X-Quang'}
              className="max-h-[70vh] w-auto object-contain rounded"
            />
          </div>
        )}
      </Modal>

      {/* Interactive DICOM PACS Viewer (Quyền nhập liệu theo Ma trận phân quyền Giám đốc BV) */}
      <DicomPacsViewerModal
        open={Boolean(activeViewerStudy)}
        study={activeViewerStudy}
        canEditReport={canInputPacs}
        defaultShowReportPanel={canInputPacs}
        historyStudies={pacsStudies}
        onStudyUpdated={(updated) => {
          setActiveViewerStudy(updated);
          setPacsStudies((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
        }}
        onClose={() => setActiveViewerStudy(null)}
      />

      {/* Official Hospital Clinical Report Form Modal */}
      {reportModalTarget && (
        <ClinicalReportFormModal
          open={Boolean(reportModalTarget)}
          onClose={() => setReportModalTarget(null)}
          order={reportModalTarget.order}
          study={reportModalTarget.study}
          patientContext={reportModalTarget.patientContext}
          onOpenDicomViewer={
            reportModalTarget.study
              ? () => setActiveViewerStudy(reportModalTarget.study!)
              : undefined
          }
        />
      )}
    </div>
  );
};
