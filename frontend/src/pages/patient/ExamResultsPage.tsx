import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BedDouble,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  Download,
  FileImage,
  FileSignature,
  FileText,
  FlaskConical,
  HardDrive,
  Layers,
  Pill,
  Printer,
  ScanLine,
  Server,
  Star,
} from 'lucide-react';
import { ApiError, imagingApi, patientApi } from '@/lib/api';
import {
  DicomPacsViewerModal,
  formatBytes,
  MODALITY_META,
} from '@/components/imaging/DicomPacsViewerModal';
import { ClinicalReportFormModal } from '@/components/imaging/ClinicalReportFormModal';
import {
  formatCurrencyVND,
  formatDateTimeVN,
  formatDateVN,
  getSessionShortLabel,
} from '@/lib/format';
import {
  buildMedicationSchedulePreview,
  buildPrescriptionHtml,
  downloadTextFile,
} from '@/lib/medicationSchedule';
import type {
  AppointmentReviewDto,
  ImagingStudyDto,
  LabOrderItem,
  MedicalRecordDto,
  MedicationReminderSlot,
  PrescriptionDto,
  StorageAssetDto,
} from '@/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PrescriptionStatusBadge,
  Spinner,
  Table,
  Tabs,
  TiptapEditor,
  useToast,
} from '@/components/ui';

export const ExamResultsPage: React.FC = () => {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const targetRecordId = searchParams.get('recordId');
  const [records, setRecords] = useState<MedicalRecordDto[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionDto[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<MedicalRecordDto | null>(null);
  const [tab, setTab] = useState<'RECORDS' | 'PRESCRIPTIONS'>('RECORDS');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // X-Ray Viewer Modal & Orthanc PACS Viewer
  const [xrayModal, setXrayModal] = useState<{ url: string; caption?: string } | null>(null);
  const [pacsStudies, setPacsStudies] = useState<ImagingStudyDto[]>([]);
  const [storageAssets, setStorageAssets] = useState<StorageAssetDto[]>([]);
  const [activePacsStudy, setActivePacsStudy] = useState<ImagingStudyDto | null>(null);
  const [reportModalTarget, setReportModalTarget] = useState<{
    order?: LabOrderItem;
    study?: ImagingStudyDto;
  } | null>(null);

  // Medication Reminder activation
  const [activatedReminders, setActivatedReminders] = useState<
    Record<string, { slots: MedicationReminderSlot[]; icsContent: string }>
  >({});
  const [activatingRxId, setActivatingRxId] = useState<string | null>(null);

  // 5-Star Review state
  const [receptionRating, setReceptionRating] = useState<number>(5);
  const [doctorRating, setDoctorRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);
  const [submittedReview, setSubmittedReview] = useState<AppointmentReviewDto | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [recs, rxs, studiesRes, assetsRes] = await Promise.all([
          patientApi.getRecords(),
          patientApi.getPrescriptions(),
          imagingApi.listStudies().catch(() => [] as ImagingStudyDto[]),
          imagingApi.listAssets().catch(() => [] as StorageAssetDto[]),
        ]);
        setRecords(recs);
        setPrescriptions(rxs);
        setPacsStudies(studiesRes);
        setStorageAssets(assetsRes);
        if (recs.length > 0) {
          const matched = targetRecordId ? recs.find((r) => r.id === targetRecordId) : null;
          const picked = matched || recs[0];
          setSelectedRecord(picked);
          setSubmittedReview(picked.review || null);
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Không thể tải kết quả khám.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [targetRecordId]);

  const handleSelectRecord = async (rec: MedicalRecordDto) => {
    setSelectedRecord(rec);
    setSubmittedReview(rec.review || null);
    setReceptionRating(rec.review?.receptionRating ?? 5);
    setDoctorRating(rec.review?.doctorRating ?? 5);
    setReviewComment(rec.review?.comment || '');
    try {
      const full = await patientApi.getRecordDetail(rec.id);
      setSelectedRecord(full);
      setSubmittedReview(full.review || null);
    } catch {
      // keep summary record
    }
  };

  const handleDownloadStudyImage = async (study: ImagingStudyDto) => {
    const imgUrl = study.previewUrl || '/imaging/real-chest-xray.jpg';
    const ext = imgUrl.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
    const fileName = `${study.studyCode || 'hinh-anh-cdha'}.${ext}`;
    try {
      const response = await fetch(imgUrl);
      if (!response.ok) throw new Error('Không thể tải tệp ảnh');
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
      toast.success('Đã tải hình ảnh về máy', fileName);
    } catch {
      const link = document.createElement('a');
      link.href = imgUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success('Đã bắt đầu tải hình ảnh', fileName);
    }
  };

  const handleDownloadPrescription = (rx: PrescriptionDto) => {
    const slots =
      activatedReminders[rx.id]?.slots || buildMedicationSchedulePreview(rx);
    const html = buildPrescriptionHtml(
      rx,
      rx.patientName || selectedRecord?.patientName || 'Bệnh nhân',
      rx.patientCode || selectedRecord?.patientCode || '',
      slots
    );
    const pdfHtml = html.replace(
      '</head>',
      `<style>@page { size: A4; margin: 14mm; } @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }</style></head>`
    );

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc && iframe.contentWindow) {
      const prevTitle = document.title;
      document.title = `Don-thuoc-${rx.prescriptionCode}`;
      doc.open();
      doc.write(pdfHtml);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          document.title = prevTitle;
          iframe.remove();
        }, 1200);
      }, 250);
      toast.success('Đã mở hộp thoại lưu đơn thuốc dạng PDF', `Chọn "Lưu dưới dạng PDF" (${rx.prescriptionCode}.pdf)`);
    } else {
      iframe.remove();
      toast.error('Trình duyệt không hỗ trợ in PDF tự động');
    }
  };

  const handleActivateReminders = async (rx: PrescriptionDto) => {
    setActivatingRxId(rx.id);
    try {
      const res = await patientApi.activatePrescriptionReminders(rx.id);
      setActivatedReminders((prev) => ({
        ...prev,
        [rx.id]: { slots: res.slots, icsContent: res.icsContent },
      }));
      toast.success(
        'Đã bật lịch nhắc uống thuốc tự động',
        `${res.slots.length} khung giờ nhắc Sáng / Trưa / Tối đã được thiết lập.`
      );
    } catch (err) {
      toast.error(
        'Không thể bật lịch nhắc',
        err instanceof ApiError ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setActivatingRxId(null);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord) return;
    setSubmittingReview(true);
    try {
      const rev = await patientApi.submitAppointmentReview(selectedRecord.appointmentId, {
        receptionRating,
        doctorRating,
        comment: reviewComment.trim() || undefined,
      });
      setSubmittedReview(rev);
      setRecords((prev) =>
        prev.map((r) => (r.id === selectedRecord.id ? { ...r, review: rev } : r))
      );
      setSelectedRecord((prev) => (prev ? { ...prev, review: rev } : prev));
      toast.success('Cảm ơn bạn đã gửi đánh giá!', 'Đánh giá dịch vụ đã được ghi nhận.');
    } catch (err) {
      toast.error(
        'Gửi đánh giá thất bại',
        err instanceof ApiError ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return <Spinner label="Đang tải kết quả khám & đơn thuốc..." />;
  }

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Kết quả khám & Đơn thuốc</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Xem chẩn đoán, chỉ số sinh hiệu, kết quả cận lâm sàng và đơn thuốc chi tiết.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedRecord?.prescription && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={() => handleDownloadPrescription(selectedRecord.prescription!)}
            >
              Tải đơn thuốc (PDF)
            </Button>
          )}
          {selectedRecord && tab === 'RECORDS' && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Printer className="h-4 w-4" />}
              onClick={() => window.print()}
            >
              In phiếu kết quả
            </Button>
          )}
        </div>
      </div>

      <div className="no-print">
        <Tabs
          activeId={tab}
          onChange={(id) => setTab(id as 'RECORDS' | 'PRESCRIPTIONS')}
          items={[
            {
              id: 'RECORDS',
              label: 'Hồ sơ kết quả khám',
              icon: <FileText className="h-4 w-4" />,
              count: records.length,
            },
            {
              id: 'PRESCRIPTIONS',
              label: 'Đơn thuốc điện tử',
              icon: <Pill className="h-4 w-4" />,
              count: prescriptions.length,
            },
          ]}
        />
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {tab === 'RECORDS' ? (
        records.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title="Chưa có kết quả khám được công bố"
            description="Sau khi bác sĩ hoàn tất buổi khám và công bố hồ sơ, kết quả sẽ hiển thị tại đây."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Master list */}
            <div className="no-print lg:col-span-4 space-y-2.5">
              {records.map((rec) => {
                const active = selectedRecord?.id === rec.id;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => void handleSelectRecord(rec)}
                    className={`w-full text-left p-4 rounded-2xl border transition-all ${
                      active
                        ? 'bg-[#DCEAFB] border-[#1D5BB8] shadow-sm'
                        : 'bg-white border-[#C7D6EA] hover:bg-[#EDF3FB]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#1D5BB8]">
                        {rec.recordCode}
                      </span>
                      <span className="text-[11px] text-slate-600">
                        {formatDateVN(rec.appointmentDate)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 mt-1 line-clamp-2">
                      {rec.diagnosis}
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      {rec.departmentName} • {rec.doctorName}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Print-friendly Detail Sheet */}
            <div className="lg:col-span-8">
              {selectedRecord && (
                <Card padding="lg" className="print-only-card space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#C7D6EA]">
                    <div>
                      <p className="text-xs font-bold text-[#1D5BB8] uppercase">
                        Bệnh viện Đa khoa An Tâm • Phiếu kết quả khám bệnh
                      </p>
                      <h2 className="text-xl font-extrabold text-slate-900 mt-1">
                        {selectedRecord.diagnosis}
                      </h2>
                      <p className="text-xs text-slate-600 mt-1">
                        Mã hồ sơ: <strong>{selectedRecord.recordCode}</strong>
                        {selectedRecord.icdCode ? ` • ICD-10: ${selectedRecord.icdCode}` : ''} •{' '}
                        {formatDateVN(selectedRecord.appointmentDate)} (
                        {getSessionShortLabel(selectedRecord.session)})
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="emerald">Đã công bố</Badge>
                      {selectedRecord.bhytApplied && (
                        <Badge variant="blue" size="sm">
                          BHYT {selectedRecord.bhytCoverageRate ?? 80}%
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Digital Signature Verification Banner */}
                  {selectedRecord.specialtyResults?.digitalSignature && (
                    <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-emerald-900">
                        <FileSignature className="h-4 w-4 text-emerald-700 shrink-0" />
                        <span>
                          <strong>Đã ký số hợp lệ bởi:</strong>{' '}
                          {selectedRecord.specialtyResults.digitalSignature.signedByDoctorName} (
                          {selectedRecord.specialtyResults.digitalSignature.doctorCode}) •{' '}
                          {formatDateTimeVN(
                            selectedRecord.specialtyResults.digitalSignature.signedAt
                          )}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-emerald-200 text-emerald-800">
                        CTS: {selectedRecord.specialtyResults.digitalSignature.certificateSerial}
                      </span>
                    </div>
                  )}

                  {/* Doctor & Patient meta */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm p-3.5 rounded-2xl bg-[#EDF3FB] border border-[#C7D6EA]">
                    <div>
                      <p className="text-slate-600 text-xs">Bệnh nhân</p>
                      <p className="font-bold text-slate-900">
                        {selectedRecord.patientName} ({selectedRecord.patientCode})
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-600 text-xs">Bác sĩ phụ trách</p>
                      <p className="font-bold text-slate-900">
                        {selectedRecord.doctorTitle ? `${selectedRecord.doctorTitle} ` : ''}
                        {selectedRecord.doctorName} • {selectedRecord.departmentName}
                      </p>
                    </div>
                  </div>

                  {/* Vitals */}
                  {selectedRecord.vitals && (
                    <div className="space-y-3">
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        <Activity className="h-4 w-4 text-[#1D5BB8]" />
                        Chỉ số sinh hiệu
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        {selectedRecord.vitals.bloodPressureSystolic && (
                          <div className="p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                            <span className="text-slate-600 block">Huyết áp</span>
                            <strong className="text-sm text-slate-900">
                              {selectedRecord.vitals.bloodPressureSystolic}/
                              {selectedRecord.vitals.bloodPressureDiastolic} mmHg
                            </strong>
                          </div>
                        )}
                        {selectedRecord.vitals.heartRate && (
                          <div className="p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                            <span className="text-slate-600 block">Nhịp tim</span>
                            <strong className="text-sm text-slate-900">
                              {selectedRecord.vitals.heartRate} lần/phút
                            </strong>
                          </div>
                        )}
                        {selectedRecord.vitals.temperature && (
                          <div className="p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                            <span className="text-slate-600 block">Nhiệt độ</span>
                            <strong className="text-sm text-slate-900">
                              {selectedRecord.vitals.temperature} °C
                            </strong>
                          </div>
                        )}
                        {selectedRecord.vitals.spo2 && (
                          <div className="p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                            <span className="text-slate-600 block">SpO2</span>
                            <strong className="text-sm text-slate-900">
                              {selectedRecord.vitals.spo2}%
                            </strong>
                          </div>
                        )}
                      </div>

                      {selectedRecord.vitalsHistory && selectedRecord.vitalsHistory.length > 0 && (
                        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1">
                          <p className="font-bold text-emerald-900">
                            Lịch sử theo dõi sinh hiệu bổ sung:
                          </p>
                          {selectedRecord.vitalsHistory.map((vh, i) => (
                            <p key={i} className="text-emerald-800">
                              • {formatDateTimeVN(vh.recordedAt)} ({vh.recordedByName}): Nhiệt độ{' '}
                              <strong>{vh.vitals.temperature ?? '—'}°C</strong>
                              {vh.vitals.heartRate ? ` • Mạch ${vh.vitals.heartRate} bpm` : ''}
                              {vh.note ? ` — ${vh.note}` : ''}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Clinical Details */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    {selectedRecord.symptoms && (
                      <div className="p-3.5 rounded-xl border border-[#C7D6EA]">
                        <p className="text-xs font-bold text-slate-600 mb-1">Triệu chứng</p>
                        <p className="text-slate-900">{selectedRecord.symptoms}</p>
                      </div>
                    )}
                    {selectedRecord.clinicalNotes && (
                      <div className="p-3.5 rounded-xl border border-[#C7D6EA]">
                        <p className="text-xs font-bold text-slate-600 mb-1">Khám lâm sàng</p>
                        <p className="text-slate-900">{selectedRecord.clinicalNotes}</p>
                      </div>
                    )}
                    {selectedRecord.specialtyResults?.examFindings && (
                      <div className="p-3.5 rounded-xl border border-[#C7D6EA]">
                        <p className="text-xs font-bold text-slate-600 mb-1">Khám chuyên khoa</p>
                        <p className="text-slate-900">
                          {selectedRecord.specialtyResults.examFindings}
                        </p>
                      </div>
                    )}
                    {selectedRecord.treatmentPlan && (
                      <div className="p-3.5 rounded-xl border border-[#C7D6EA]">
                        <p className="text-xs font-bold text-slate-600 mb-1">Hướng điều trị & dặn dò</p>
                        <p className="text-slate-900">{selectedRecord.treatmentPlan}</p>
                      </div>
                    )}
                  </div>

                  {/* Inpatient Admission Status */}
                  {selectedRecord.specialtyResults?.admission?.required && (
                    <div className="p-3.5 rounded-xl border border-[#9EC0EC] bg-[#EDF3FB] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
                      <div className="space-y-0.5">
                        <p className="font-bold text-[#15458E] inline-flex items-center gap-1.5">
                          <BedDouble className="h-4 w-4 text-[#1D5BB8]" />
                          Chỉ định nhập viện nội trú:{' '}
                          {selectedRecord.specialtyResults.admission.departmentName || 'Khoa nội trú'}
                        </p>
                        {selectedRecord.specialtyResults.admission.reason && (
                          <p className="text-xs text-slate-700">
                            Lý do: {selectedRecord.specialtyResults.admission.reason}
                          </p>
                        )}
                      </div>
                      <Badge
                        variant={
                          selectedRecord.specialtyResults.admission.status === 'ASSIGNED'
                            ? 'emerald'
                            : selectedRecord.specialtyResults.admission.status === 'CANCELLED'
                              ? 'slate'
                              : 'amber'
                        }
                        size="sm"
                      >
                        {selectedRecord.specialtyResults.admission.status === 'ASSIGNED'
                          ? `Đã xếp phòng ${selectedRecord.specialtyResults.admission.assignedRoomName || ''} • Giường ${selectedRecord.specialtyResults.admission.assignedBedNumber || ''}`
                          : selectedRecord.specialtyResults.admission.status === 'CANCELLED'
                            ? 'Đã hủy nhập viện'
                            : 'Chờ điều dưỡng xếp phòng'}
                      </Badge>
                    </div>
                  )}

                  {/* Lab Orders */}
                  {selectedRecord.specialtyResults?.labOrders &&
                    selectedRecord.specialtyResults.labOrders.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <FlaskConical className="h-4 w-4 text-[#1D5BB8]" />
                          Chỉ định & Kết quả Cận lâm sàng
                        </h3>
                        <Table
                          data={selectedRecord.specialtyResults.labOrders}
                          columns={[
                            {
                              key: 'name',
                              header: 'Xét nghiệm / Dịch vụ',
                              render: (row) => <span className="font-semibold">{row.testName}</span>,
                            },
                            {
                              key: 'result',
                              header: 'Kết quả & Chỉ số',
                              render: (row) => (
                                <div className="space-y-1">
                                  {row.result ? (
                                    <span className="font-bold text-[#1D5BB8] block">
                                      {row.result} {row.unit || ''}
                                    </span>
                                  ) : (
                                    <span className="text-slate-600 block">Đang chờ</span>
                                  )}
                                  {row.metrics && row.metrics.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {row.metrics.map((m, idx) => (
                                        <span
                                          key={idx}
                                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold border ${
                                            m.flag === 'HIGH' || m.flag === 'LOW'
                                              ? 'bg-rose-50 text-rose-800 border-rose-300'
                                              : 'bg-slate-50 text-slate-700 border-slate-200'
                                          }`}
                                        >
                                          {m.name}: {m.value}
                                          {m.unit ? ` ${m.unit}` : ''}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    {row.status === 'COMPLETED' && (
                                      <Button
                                        variant="secondary"
                                        size="xs"
                                        leftIcon={<FileText className="h-3.5 w-3.5" />}
                                        onClick={() => setReportModalTarget({ order: row })}
                                      >
                                        Xem phiếu kết quả
                                      </Button>
                                    )}
                                    {row.imageUrl && (
                                      <Button
                                        variant="outline"
                                        size="xs"
                                        leftIcon={<FileImage className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                          const matched = pacsStudies.find(
                                            (s) => s.previewUrl === row.imageUrl
                                          );
                                          if (matched) {
                                            setActivePacsStudy(matched);
                                          } else {
                                            setXrayModal({
                                              url: row.imageUrl!,
                                              caption: row.imageCaption || row.testName,
                                            });
                                          }
                                        }}
                                      >
                                        Xem hình ảnh chụp
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              ),
                            },
                            {
                              key: 'range',
                              header: 'Trị số tham chiếu',
                              render: (row) => row.normalRange || '—',
                            },
                            {
                              key: 'status',
                              header: 'Trạng thái',
                              render: (row) => (
                                <Badge
                                  variant={row.status === 'COMPLETED' ? 'emerald' : 'amber'}
                                  size="sm"
                                >
                                  {row.status === 'COMPLETED' ? 'Đã có kết quả' : 'Đã chỉ định'}
                                </Badge>
                              ),
                            },
                          ]}
                        />
                      </div>
                    )}

                  {/* PACS DICOM Imaging Studies & MinIO/S3 Documents */}
                  {pacsStudies.length > 0 && (
                    <div className="space-y-3 pt-2 border-t border-[#C7D6EA]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <Server className="h-4 w-4 text-indigo-600" />
                          Phim Chẩn đoán hình ảnh trên Orthanc PACS ({pacsStudies.length})
                        </h3>
                        <Badge variant="violet" size="sm">DICOM 3.0 • MinIO S3</Badge>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {pacsStudies.map((study) => {
                          const mMeta = MODALITY_META[study.modality];
                          return (
                            <div
                              key={study.id}
                              className="p-3 rounded-xl border border-[#C7D6EA] bg-[#F8FBFF] flex items-center gap-3"
                            >
                              <div className="h-20 w-24 rounded-lg bg-[#050914] p-1.5 flex items-center justify-center shrink-0 relative">
                                <img
                                  src={study.previewUrl}
                                  alt={study.title}
                                  className="max-h-full w-auto object-contain"
                                />
                                <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-slate-900/85 text-[9px] font-mono text-sky-300 inline-flex items-center gap-0.5">
                                  <Layers className="h-2.5 w-2.5" /> {study.sliceCount}
                                </span>
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <Badge variant={mMeta.badgeVariant} size="sm">
                                    {mMeta.shortLabel}
                                  </Badge>
                                  <span className="text-[11px] font-mono text-slate-500">
                                    {study.studyCode}
                                  </span>
                                </div>
                                <p className="text-xs font-bold text-slate-900 truncate">
                                  {study.title}
                                </p>
                                {study.radiologistNote && (
                                  <p className="text-[11px] text-slate-600 line-clamp-1">
                                    {study.radiologistNote}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    leftIcon={<FileText className="h-3 w-3" />}
                                    onClick={() => setReportModalTarget({ study })}
                                  >
                                    Xem phiếu KQ
                                  </Button>
                                  <Button
                                    size="xs"
                                    variant="primary"
                                    leftIcon={<ScanLine className="h-3 w-3" />}
                                    onClick={() => setActivePacsStudy(study)}
                                  >
                                    Xem hình ảnh
                                  </Button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDownloadStudyImage(study)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
                                  >
                                    <Download className="h-3 w-3" /> Tải ảnh
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {storageAssets.filter((a) => a.category !== 'DICOM_STUDY').length > 0 && (
                        <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1.5">
                          <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                            <HardDrive className="h-3.5 w-3.5" /> Hồ sơ số lưu trữ trên MinIO/S3 (Presigned URL 15 phút)
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {storageAssets
                              .filter((a) => a.category !== 'DICOM_STUDY')
                              .map((asset) => (
                                <a
                                  key={asset.id}
                                  href={asset.presignedUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  {asset.originalName} ({formatBytes(asset.sizeBytes)})
                                </a>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Follow-up date badge */}
                  {selectedRecord.specialtyResults?.followUpDate && (
                    <div className="p-3 rounded-xl bg-[#DCEAFB] border border-[#9EC0EC] flex items-center gap-2 text-xs text-[#15458E] font-semibold">
                      <CalendarPlus className="h-4 w-4 shrink-0" />
                      Ngày hẹn tái khám dự kiến:{' '}
                      <strong>{formatDateVN(selectedRecord.specialtyResults.followUpDate)}</strong>
                    </div>
                  )}

                  {/* Attached Prescription & Medication Reminders */}
                  {selectedRecord.prescription && (() => {
                    const rx = selectedRecord.prescription;
                    const activated = activatedReminders[rx.id];
                    const scheduleSlots =
                      activated?.slots || buildMedicationSchedulePreview(rx);

                    return (
                      <div className="pt-2 border-t border-[#C7D6EA] space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            <Pill className="h-4 w-4 text-[#1D5BB8]" />
                            Đơn thuốc kèm theo ({rx.prescriptionCode})
                          </h3>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="outline"
                              size="xs"
                              leftIcon={<Download className="h-3.5 w-3.5" />}
                              onClick={() => handleDownloadPrescription(rx)}
                            >
                              Tải đơn thuốc (PDF)
                            </Button>
                            <PrescriptionStatusBadge status={rx.status} />
                          </div>
                        </div>

                        {rx.allergyWarnings?.length > 0 && (
                          <Alert variant="warning" title="Lưu ý cảnh báo dị ứng đã kiểm tra">
                            {rx.allergyWarnings.map((w) => w.message).join('; ')}
                          </Alert>
                        )}

                        <Table
                          data={rx.items}
                          columns={[
                            {
                              key: 'med',
                              header: 'Tên thuốc',
                              render: (row) => (
                                <div>
                                  <p className="font-bold text-slate-900">{row.medicineName}</p>
                                  {row.genericName && (
                                    <p className="text-[11px] text-slate-600">{row.genericName}</p>
                                  )}
                                </div>
                              ),
                            },
                            {
                              key: 'qty',
                              header: 'SL',
                              render: (row) => (
                                <span className="font-semibold">
                                  {row.quantity} {row.unit}
                                </span>
                              ),
                            },
                            {
                              key: 'dosage',
                              header: 'Cách dùng & Liều lượng',
                              render: (row) => (
                                <div className="text-xs">
                                  <p className="font-semibold text-slate-900">{row.dosage}</p>
                                  {(row.frequency || row.instructions) && (
                                    <p className="text-slate-600">
                                      {[row.frequency, row.instructions].filter(Boolean).join(' • ')}
                                    </p>
                                  )}
                                </div>
                              ),
                            },
                            {
                              key: 'total',
                              header: 'Thành tiền',
                              render: (row) => (
                                <span className="font-semibold">
                                  {formatCurrencyVND(row.lineTotal)}
                                </span>
                              ),
                            },
                          ]}
                        />

                        <div className="flex items-center justify-between text-sm pt-1">
                          <span className="text-slate-600">
                            Lời dặn: {rx.notes || 'Uống thuốc đúng giờ'}
                          </span>
                          <span className="font-extrabold text-[#1D5BB8]">
                            Tổng tiền thuốc: {formatCurrencyVND(rx.totalAmount)}
                          </span>
                        </div>

                        {/* Automatic Medication Reminder Schedule */}
                        <div className="no-print p-4 rounded-2xl bg-[#F8FBFF] border border-[#C7D6EA] space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-sm font-bold text-[#15458E] flex items-center gap-1.5">
                              <BellRing className="h-4 w-4 text-[#1D5BB8]" />
                              Lịch nhắc uống thuốc tự động
                            </h4>
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                size="xs"
                                variant={activated ? 'success' : 'secondary'}
                                loading={activatingRxId === rx.id}
                                leftIcon={<BellRing className="h-3.5 w-3.5" />}
                                onClick={() => void handleActivateReminders(rx)}
                              >
                                {activated
                                  ? 'Đã bật lịch nhắc tự động'
                                  : 'Bật lịch nhắc tự động'}
                              </Button>
                              {activated?.icsContent && (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  leftIcon={<Download className="h-3.5 w-3.5" />}
                                  onClick={() => {
                                    downloadTextFile(
                                      `Lich-uong-thuoc-${rx.prescriptionCode}.ics`,
                                      activated.icsContent,
                                      'text/calendar;charset=utf-8'
                                    );
                                    toast.success('Đã tải tệp lịch .ics');
                                  }}
                                >
                                  Tải lịch (.ics)
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {(['Sáng', 'Trưa', 'Tối'] as const).map((sess) => {
                              const items = scheduleSlots.filter((s) => s.sessionLabel === sess);
                              return (
                                <div
                                  key={sess}
                                  className="p-2.5 rounded-xl bg-white border border-[#C7D6EA] text-xs space-y-1"
                                >
                                  <p className="font-bold text-[#1D5BB8]">
                                    Buổi {sess} {items[0] ? `(${items[0].timeOfDay})` : ''}
                                  </p>
                                  {items.length === 0 ? (
                                    <p className="text-slate-400">Không có cữ uống</p>
                                  ) : (
                                    items.map((slot) => (
                                      <p key={slot.id} className="text-slate-700">
                                        • <strong>{slot.medicineName}</strong> ({slot.dosage})
                                      </p>
                                    ))
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* 5-Star Patient Satisfaction Review Card */}
                  <div
                    data-testid="appointment-review-card"
                    className="no-print pt-3 border-t border-[#C7D6EA] space-y-3"
                  >
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Star className="h-4 w-4 text-amber-500 fill-amber-400" />
                      Đánh giá quy trình khám & Bác sĩ (5/5 sao)
                    </h3>

                    {submittedReview ? (
                      <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-300 space-y-1.5 text-xs sm:text-sm">
                        <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          Cảm ơn bạn đã gửi đánh giá dịch vụ!
                        </p>
                        <div className="flex flex-wrap gap-4 text-emerald-800">
                          <span>
                            Quy trình tiếp đón:{' '}
                            <strong>{submittedReview.receptionRating}/5 sao</strong>
                          </span>
                          <span>
                            Bác sĩ điều trị:{' '}
                            <strong>{submittedReview.doctorRating}/5 sao</strong>
                          </span>
                        </div>
                        {submittedReview.comment && (
                          <p className="text-slate-700 italic">"{submittedReview.comment}"</p>
                        )}
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSubmitReview}
                        className="p-4 rounded-2xl bg-[#EDF3FB] border border-[#C7D6EA] space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <p className="text-xs font-semibold text-slate-700 mb-1.5">
                              Quy trình tiếp đón & Điều dưỡng ({receptionRating}/5)
                            </p>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  data-testid={`reception-star-${star}`}
                                  onClick={() => setReceptionRating(star)}
                                  className="p-1 rounded-lg hover:bg-white transition-colors"
                                >
                                  <Star
                                    className={`h-5 w-5 ${
                                      star <= receptionRating
                                        ? 'text-amber-500 fill-amber-400'
                                        : 'text-slate-300'
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <p className="text-xs font-semibold text-slate-700 mb-1.5">
                              Bác sĩ điều trị ({doctorRating}/5)
                            </p>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  data-testid={`doctor-star-${star}`}
                                  onClick={() => setDoctorRating(star)}
                                  className="p-1 rounded-lg hover:bg-white transition-colors"
                                >
                                  <Star
                                    className={`h-5 w-5 ${
                                      star <= doctorRating
                                        ? 'text-amber-500 fill-amber-400'
                                        : 'text-slate-300'
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <TiptapEditor
                          label="Nhận xét thêm (tùy chọn)"
                          placeholder="Chia sẻ trải nghiệm tiếp đón, đo sinh hiệu và tư vấn của bác sĩ..."
                          value={reviewComment}
                          onChange={(html) => setReviewComment(html)}
                          minHeightClass="min-h-[110px]"
                        />

                        <div className="flex justify-end">
                          <Button type="submit" variant="primary" size="sm" loading={submittingReview}>
                            Gửi đánh giá
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                </Card>
              )}
            </div>
          </div>
        )
      ) : prescriptions.length === 0 ? (
        <EmptyState
          icon={<Pill className="h-6 w-6" />}
          title="Chưa có đơn thuốc điện tử nào"
        />
      ) : (
        <div className="space-y-4">
          {prescriptions.map((rx) => (
            <Card key={rx.id} padding="md" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-extrabold text-[#1D5BB8]">
                    {rx.prescriptionCode}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">
                    {rx.diagnosis || 'Đơn thuốc điều trị'} — BS. {rx.doctorName}
                  </h3>
                  <p className="text-xs text-slate-600">Ngày kê: {formatDateVN(rx.createdAt)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="xs"
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                    onClick={() => handleDownloadPrescription(rx)}
                  >
                    Tải đơn thuốc (PDF)
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    leftIcon={<BellRing className="h-3.5 w-3.5" />}
                    loading={activatingRxId === rx.id}
                    onClick={() => void handleActivateReminders(rx)}
                  >
                    {activatedReminders[rx.id] ? 'Đã bật nhắc uống' : 'Bật lịch nhắc tự động'}
                  </Button>
                  <PrescriptionStatusBadge status={rx.status} />
                  <span className="text-sm font-extrabold text-slate-900">
                    {formatCurrencyVND(rx.totalAmount)}
                  </span>
                </div>
              </div>

              {rx.allergyWarnings?.length > 0 && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-100/80 border border-amber-300 text-xs text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{rx.allergyWarnings.map((w) => w.message).join('; ')}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {rx.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{item.medicineName}</span>
                      <span className="font-bold text-[#1D5BB8]">
                        {item.quantity} {item.unit}
                      </span>
                    </div>
                    <p className="text-slate-700 mt-1">
                      {item.dosage}
                      {item.instructions ? ` • ${item.instructions}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* X-Ray Film Viewer Modal */}
      <Modal
        open={Boolean(xrayModal)}
        onClose={() => setXrayModal(null)}
        title={xrayModal?.caption || 'Phim Chẩn đoán hình ảnh'}
        size="lg"
      >
        {xrayModal && (
          <div className="bg-slate-950 rounded-xl p-3 flex items-center justify-center">
            <img
              src={xrayModal.url}
              alt={xrayModal.caption || 'Phim X-quang'}
              className="max-h-[70vh] w-auto object-contain rounded"
            />
          </div>
        )}
      </Modal>
      {/* Interactive DICOM PACS Viewer */}
      <DicomPacsViewerModal
        open={Boolean(activePacsStudy)}
        study={activePacsStudy}
        onClose={() => setActivePacsStudy(null)}
      />

      {/* Official Hospital Clinical Report Form Modal */}
      {selectedRecord && (
        <ClinicalReportFormModal
          open={Boolean(reportModalTarget)}
          onClose={() => setReportModalTarget(null)}
          order={reportModalTarget?.order}
          study={reportModalTarget?.study}
          patientContext={{
            fullName: selectedRecord.patientName,
            patientCode: selectedRecord.patientCode,
            doctorName: selectedRecord.doctorName,
            departmentName: selectedRecord.departmentName,
            diagnosis: selectedRecord.diagnosis,
            recordCode: selectedRecord.recordCode,
            appointmentCode: selectedRecord.appointmentCode,
          }}
          onOpenDicomViewer={
            reportModalTarget?.study
              ? () => setActivePacsStudy(reportModalTarget.study!)
              : reportModalTarget?.order?.imageUrl
                ? () => {
                    const matched = pacsStudies.find(
                      (s) => s.previewUrl === reportModalTarget.order?.imageUrl
                    );
                    if (matched) {
                      setActivePacsStudy(matched);
                    } else {
                      setXrayModal({
                        url: reportModalTarget.order!.imageUrl!,
                        caption:
                          reportModalTarget.order!.imageCaption ||
                          reportModalTarget.order!.testName,
                      });
                    }
                  }
                : undefined
          }
        />
      )}
    </div>
  );
};
