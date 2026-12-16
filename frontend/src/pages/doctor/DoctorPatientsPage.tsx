import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  BedDouble,
  Calendar,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  FileText,
  FlaskConical,
  HardDrive,
  Layers,
  Pill,
  RefreshCw,
  ScanLine,
  Search,
  Server,
  Stethoscope,
  Users,
} from 'lucide-react';
import { doctorApi, imagingApi } from '@/lib/api';
import { formatDateTimeVN, formatDateVN } from '@/lib/format';
import {
  DicomPacsViewerModal,
  MODALITY_META,
} from '@/components/imaging/DicomPacsViewerModal';
import { ClinicalReportFormModal } from '@/components/imaging/ClinicalReportFormModal';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Modal,
  Spinner,
  useToast,
} from '@/components/ui';
import type { ImagingStudyDto, MedicalRecordDto, PatientSummaryDto } from '@/types';

type TabKey = 'IN_TREATMENT' | 'COMPLETED' | 'ALL' | 'PACS';

type MyPatientCase = Awaited<ReturnType<typeof doctorApi.getMyPatients>>['items'][number];

function stripHtml(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const DoctorPatientsPage: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<MyPatientCase[]>([]);
  const [counts, setCounts] = useState({ total: 0, inTreatment: 0, completed: 0 });
  const [pacsStudies, setPacsStudies] = useState<ImagingStudyDto[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('IN_TREATMENT');
  const [search, setSearch] = useState('');

  // Active DICOM Viewer & Official Report Modal
  const [activePacsStudy, setActivePacsStudy] = useState<ImagingStudyDto | null>(null);
  const [reportStudy, setReportStudy] = useState<ImagingStudyDto | null>(null);

  // Quick history modal (records + patient's PACS studies)
  const [historyModal, setHistoryModal] = useState<{
    loading: boolean;
    patient: PatientSummaryDto | null;
    records: MedicalRecordDto[];
    studies: ImagingStudyDto[];
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [res, studiesRes] = await Promise.all([
        doctorApi.getMyPatients(),
        imagingApi.listStudies().catch(() => [] as ImagingStudyDto[]),
      ]);
      const patientItems = res.items || [];
      setItems(patientItems);
      setCounts(res.counts || { total: 0, inTreatment: 0, completed: 0 });
      const myPatientIds = new Set(patientItems.map((i) => i.patientId));
      const myStudies =
        myPatientIds.size > 0
          ? studiesRes.filter((s) => myPatientIds.has(s.patientId))
          : studiesRes;
      setPacsStudies(myStudies);
    } catch (err) {
      toast.error(
        'Không thể tải danh sách Bệnh nhân của tôi',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredItems = useMemo(() => {
    let list = items;
    if (activeTab === 'IN_TREATMENT') {
      list = list.filter((i) => i.careStage === 'IN_TREATMENT');
    } else if (activeTab === 'COMPLETED') {
      list = list.filter((i) => i.careStage === 'COMPLETED');
    }
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (i) =>
        i.patientName.toLowerCase().includes(q) ||
        i.patientCode.toLowerCase().includes(q) ||
        (i.recordCode || '').toLowerCase().includes(q) ||
        (i.diagnosis || '').toLowerCase().includes(q) ||
        (i.icdCode || '').toLowerCase().includes(q)
    );
  }, [items, activeTab, search]);

  const filteredStudies = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pacsStudies;
    return pacsStudies.filter(
      (s) =>
        s.patientName.toLowerCase().includes(q) ||
        s.patientCode.toLowerCase().includes(q) ||
        s.studyCode.toLowerCase().includes(q) ||
        s.title.toLowerCase().includes(q) ||
        (s.radiologistNote || '').toLowerCase().includes(q)
    );
  }, [pacsStudies, search]);

  const handleOpenHistory = async (patientId: string) => {
    setHistoryModal({ loading: true, patient: null, records: [], studies: [] });
    try {
      const [res, patientStudies] = await Promise.all([
        doctorApi.getPatientHistory(patientId),
        imagingApi.listStudies({ patientId }).catch(() => [] as ImagingStudyDto[]),
      ]);
      setHistoryModal({
        loading: false,
        patient: res.patient,
        records: res.records || res.medicalRecords || [],
        studies: patientStudies,
      });
    } catch (err) {
      toast.error(
        'Không thể tải hồ sơ bệnh nhân',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
      setHistoryModal(null);
    }
  };

  const handleStudyUpdated = (updated: ImagingStudyDto) => {
    setActivePacsStudy(updated);
    setPacsStudies((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setHistoryModal((prev) =>
      prev
        ? {
            ...prev,
            studies: prev.studies.map((s) => (s.id === updated.id ? updated : s)),
          }
        : null
    );
  };

  const renderPacsStudyCard = (study: ImagingStudyDto) => {
    const mMeta = MODALITY_META[study.modality];
    return (
      <div
        key={study.id}
        className="rounded-xl border border-[#C7D6EA] bg-white overflow-hidden flex flex-col shadow-xs hover:shadow-sm transition-shadow"
      >
        <div className="relative h-32 bg-[#050914] flex items-center justify-center p-2">
          <img
            src={study.previewUrl}
            alt={study.title}
            className="max-h-full w-auto object-contain"
          />
          <div className="absolute top-1.5 left-1.5">
            <Badge variant={mMeta.badgeVariant} size="sm">
              {mMeta.shortLabel}
            </Badge>
          </div>
          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-950/85 text-[10px] font-mono text-sky-300 inline-flex items-center gap-1">
            <Layers className="h-3 w-3" /> {study.sliceCount} lát
          </span>
        </div>
        <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
          <div>
            <p className="text-[11px] font-mono font-bold text-[#1D5BB8]">
              {study.studyCode} • {formatDateVN(study.capturedAt)}
            </p>
            <p className="text-xs font-bold text-slate-900 line-clamp-1">{study.title}</p>
            <p className="text-[11px] font-semibold text-slate-700 mt-0.5">
              BN: {study.patientName} ({study.patientCode})
            </p>
            {study.radiologistNote && (
              <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
                {stripHtml(study.radiologistNote)}
              </p>
            )}
            <p className="text-[10px] font-mono text-slate-500 truncate mt-1 inline-flex items-center gap-1">
              <HardDrive className="h-3 w-3 text-emerald-600 shrink-0" />
              {study.storageBucket}/{study.dicomObjectKey}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="w-full"
              leftIcon={<FileCheck2 className="h-3.5 w-3.5" />}
              onClick={() => setReportStudy(study)}
            >
              Phiếu KQ
            </Button>
            <Button
              type="button"
              size="xs"
              variant="primary"
              className="w-full"
              leftIcon={<ScanLine className="h-3.5 w-3.5" />}
              onClick={() => setActivePacsStudy(study)}
            >
              Xem DICOM
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-[#1D5BB8]" />
            Bệnh nhân của tôi
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Theo dõi bệnh nhân đang điều trị, nội trú, đã điều trị xong và kho phim Chẩn đoán hình ảnh Orthanc PACS.
          </p>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={() => void loadData()}>
          <RefreshCw className="h-4 w-4 mr-1.5" /> Làm mới
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('IN_TREATMENT')}
          className={`text-left rounded-2xl p-4 border transition-all ${
            activeTab === 'IN_TREATMENT'
              ? 'border-amber-400 bg-amber-50/70 ring-1 ring-amber-200 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-amber-700">
            <span className="inline-flex items-center gap-1.5">
              <Activity className="h-4 w-4" /> Đang điều trị
            </span>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">{counts.inTreatment}</div>
          <p className="text-[11px] text-slate-500 mt-0.5">Chờ CLS, y lệnh hoặc nội trú</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('COMPLETED')}
          className={`text-left rounded-2xl p-4 border transition-all ${
            activeTab === 'COMPLETED'
              ? 'border-emerald-400 bg-emerald-50/70 ring-1 ring-emerald-200 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-emerald-700">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" /> Đã điều trị xong
            </span>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">{counts.completed}</div>
          <p className="text-[11px] text-slate-500 mt-0.5">Hồ sơ đã hoàn tất &amp; công bố</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ALL')}
          className={`text-left rounded-2xl p-4 border transition-all ${
            activeTab === 'ALL'
              ? 'border-sky-400 bg-sky-50/70 ring-1 ring-sky-200 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#1D5BB8]">
            <span className="inline-flex items-center gap-1.5">
              <FileText className="h-4 w-4" /> Tất cả hồ sơ
            </span>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">{counts.total}</div>
          <p className="text-[11px] text-slate-500 mt-0.5">Toàn bộ lịch sử khám của BS</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('PACS')}
          className={`text-left rounded-2xl p-4 border transition-all ${
            activeTab === 'PACS'
              ? 'border-violet-400 bg-violet-50/70 ring-1 ring-violet-200 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-violet-700">
            <span className="inline-flex items-center gap-1.5">
              <Server className="h-4 w-4" /> Phim Orthanc PACS
            </span>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">{pacsStudies.length}</div>
          <p className="text-[11px] text-slate-500 mt-0.5">Kho phim DICOM &amp; Phiếu KQ</p>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <Card className="p-3.5 border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'IN_TREATMENT', label: `Đang điều trị (${counts.inTreatment})` },
                { id: 'COMPLETED', label: `Đã điều trị xong (${counts.completed})` },
                { id: 'ALL', label: `Tất cả hồ sơ (${counts.total})` },
                { id: 'PACS', label: `Phim Orthanc PACS (${pacsStudies.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  activeTab === t.id
                    ? 'bg-[#1D5BB8] text-white border-[#1D5BB8]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên BN, mã BN, chẩn đoán, mã phim..."
              className="pl-9"
            />
          </div>
        </div>
      </Card>

      {/* Tab Content: PACS Gallery vs Patient Records Table */}
      {activeTab === 'PACS' ? (
        <Card className="border-indigo-200 bg-gradient-to-br from-white to-indigo-50/35 overflow-hidden">
          <CardHeader className="py-3 px-4 border-b border-indigo-100">
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-indigo-600" />
                <CardTitle className="text-sm sm:text-base">
                  Phim Chẩn đoán hình ảnh Orthanc PACS ({filteredStudies.length})
                </CardTitle>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant="violet" size="sm">
                  DICOMweb WADO-RS
                </Badge>
                <Badge variant="emerald" size="sm">
                  MinIO/S3 Presigned
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4">
            {loading ? (
              <div className="py-12 flex items-center justify-center">
                <Spinner />
              </div>
            ) : filteredStudies.length === 0 ? (
              <EmptyState
                icon={<ScanLine className="h-10 w-10 text-slate-400" />}
                title="Chưa có phim chụp PACS nào"
                description="Các phim X-Quang, CT, MRI, Siêu âm của bệnh nhân bạn phụ trách sẽ hiển thị tại đây."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredStudies.map((study) => renderPacsStudyCard(study))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden border-slate-200">
          {loading ? (
            <div className="py-14 flex items-center justify-center">
              <Spinner />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-10">
              <EmptyState
                icon={<Users className="h-10 w-10 text-slate-400" />}
                title="Chưa có hồ sơ bệnh nhân phù hợp"
                description="Chuyển sang tab khác hoặc thay đổi từ khóa tìm kiếm để xem danh sách bệnh nhân."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="py-3 px-4">Bệnh nhân</th>
                    <th className="py-3 px-4">Chẩn đoán &amp; Mã hồ sơ</th>
                    <th className="py-3 px-4">Theo dõi điều trị</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{item.patientName}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono">{item.patientCode}</span>
                          {item.patientPhone ? ` • ${item.patientPhone}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" /> {formatDateVN(item.appointmentDate)}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-semibold text-slate-900 line-clamp-2">
                          {item.diagnosis || (
                            <span className="italic text-slate-400">Chưa cập nhật chẩn đoán</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                          {item.icdCode && (
                            <span className="font-mono px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
                              {item.icdCode}
                            </span>
                          )}
                          {item.recordCode && (
                            <span className="font-mono text-slate-500">{item.recordCode}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          {item.inpatientBed && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                              <BedDouble className="h-3 w-3" />
                              Nội trú: Giường {item.inpatientBed.bedNumber}
                            </span>
                          )}
                          {item.clsTotal > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-medium">
                              <FlaskConical className="h-3 w-3" />
                              CLS {item.clsCompleted}/{item.clsTotal}
                            </span>
                          )}
                          {item.imagingCount > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleOpenHistory(item.patientId)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 font-semibold transition-colors"
                              title="Xem kho phim PACS của bệnh nhân này"
                            >
                              <ScanLine className="h-3 w-3" />
                              {item.imagingCount} phim PACS
                            </button>
                          )}
                          {item.nursingTotal > 0 && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
                                item.nursingPending > 0
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              <ClipboardList className="h-3 w-3" />
                              Y lệnh: {item.nursingTotal - item.nursingPending}/{item.nursingTotal}
                            </span>
                          )}
                          {item.prescriptionItemsCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-medium">
                              <Pill className="h-3 w-3" />
                              {item.prescriptionItemsCount} thuốc
                            </span>
                          )}
                          {item.followUpDate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-medium">
                              Tái khám: {formatDateVN(item.followUpDate)}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {item.careStage === 'IN_TREATMENT' ? (
                          <Badge variant="amber" size="sm">
                            Đang điều trị
                          </Badge>
                        ) : (
                          <Badge variant="emerald" size="sm">
                            Đã điều trị xong
                          </Badge>
                        )}
                        <div className="text-[11px] text-slate-400 mt-1">
                          {formatDateTimeVN(item.updatedAt)}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleOpenHistory(item.patientId)}
                          >
                            <FileText className="h-3.5 w-3.5 mr-1" /> Hồ sơ &amp; PACS
                          </Button>
                          {item.appointmentId && (
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              onClick={() =>
                                navigate(
                                  `/doctor/exam/${item.appointmentId}?date=${item.appointmentDate}`
                                )
                              }
                            >
                              <Stethoscope className="h-3.5 w-3.5 mr-1" />
                              {item.careStage === 'IN_TREATMENT' ? 'Tiếp tục khám' : 'Xem hồ sơ'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Patient Clinical History + Orthanc PACS Gallery Modal */}
      <Modal
        open={Boolean(historyModal)}
        onClose={() => setHistoryModal(null)}
        title={
          historyModal?.patient
            ? `Hồ sơ & Phim PACS: ${historyModal.patient.fullName} (${historyModal.patient.patientCode})`
            : 'Hồ sơ bệnh án & Phim PACS'
        }
        size="xl"
      >
        {historyModal?.loading ? (
          <div className="py-10 flex items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <div className="space-y-4 max-h-[72vh] overflow-y-auto pr-1">
            {/* Patient's Orthanc PACS Studies */}
            {historyModal && historyModal.studies.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-indigo-900 flex items-center gap-1.5">
                    <Server className="h-4 w-4 text-indigo-600" />
                    Phim Chẩn đoán hình ảnh Orthanc PACS ({historyModal.studies.length})
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="violet" size="sm">
                      DICOMweb WADO-RS
                    </Badge>
                    <Badge variant="emerald" size="sm">
                      MinIO/S3 Presigned
                    </Badge>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {historyModal.studies.map((study) => renderPacsStudyCard(study))}
                </div>
              </div>
            )}

            {/* Patient's Medical Records */}
            <div className="space-y-2">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-[#1D5BB8]" />
                Lịch sử hồ sơ bệnh án ({historyModal?.records.length || 0})
              </h3>
              {historyModal?.records.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  Bệnh nhân chưa có hồ sơ bệnh án nào được lưu.
                </p>
              ) : (
                historyModal?.records.map((rec) => (
                  <Card key={rec.id} className="border-slate-200">
                    <CardContent className="p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-sm text-slate-900">
                          {rec.diagnosis || 'Chưa có chẩn đoán'}{' '}
                          {rec.icdCode && (
                            <span className="font-mono text-xs text-sky-700">({rec.icdCode})</span>
                          )}
                        </div>
                        <Badge variant={rec.status === 'PUBLISHED' ? 'emerald' : 'amber'} size="sm">
                          {rec.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                        </Badge>
                      </div>
                      <div className="text-slate-500">
                        Mã HS: <span className="font-mono">{rec.recordCode}</span> • Ngày khám:{' '}
                        {formatDateTimeVN(rec.publishedAt || rec.createdAt)}
                      </div>
                      {rec.symptoms && (
                        <div>
                          <span className="font-semibold text-slate-700">
                            Triệu chứng &amp; Khám:{' '}
                          </span>
                          <span className="text-slate-600">{stripHtml(rec.symptoms)}</span>
                        </div>
                      )}
                      {rec.treatmentPlan && (
                        <div>
                          <span className="font-semibold text-slate-700">Hướng điều trị: </span>
                          <span className="text-slate-600">{stripHtml(rec.treatmentPlan)}</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Interactive DICOM PACS Viewer (Viettel-PACS + Tiptap) */}
      <DicomPacsViewerModal
        open={Boolean(activePacsStudy)}
        study={activePacsStudy}
        canEditReport
        defaultShowReportPanel
        historyStudies={pacsStudies}
        onStudyUpdated={handleStudyUpdated}
        onClose={() => setActivePacsStudy(null)}
      />

      {/* Official Clinical Report Modal (Read-only) */}
      {reportStudy && (
        <ClinicalReportFormModal
          open={Boolean(reportStudy)}
          onClose={() => setReportStudy(null)}
          study={reportStudy}
          patientContext={{
            fullName: reportStudy.patientName,
            patientCode: reportStudy.patientCode,
            doctorName: reportStudy.doctorName,
          }}
          editable={false}
          onOpenDicomViewer={() => {
            const target = reportStudy;
            setReportStudy(null);
            setActivePacsStudy(target);
          }}
        />
      )}
    </div>
  );
};
