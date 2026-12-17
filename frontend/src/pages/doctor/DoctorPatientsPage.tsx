import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  BedDouble,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  FileText,
  FlaskConical,
  HardDrive,
  Layers,
  Pill,
  Plus,
  RefreshCw,
  Save,
  ScanLine,
  Search,
  Server,
  Stethoscope,
  Trash2,
  Users,
} from 'lucide-react';
import { doctorApi, imagingApi, publicApi } from '@/lib/api';
import {
  formatDateTimeVN,
  formatDateVN,
  formatQueueNumber,
  getSessionShortLabel,
  getTodayISODate,
} from '@/lib/format';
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
  DatePickerCalendar,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import type {
  AppointmentDto,
  ImagingStudyDto,
  MedicalRecordDto,
  NursingOrderItem,
  PatientSummaryDto,
  ScheduleAvailabilityDto,
  SessionType,
} from '@/types';

type TabKey = 'IN_TREATMENT' | 'COMPLETED';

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
  const { user } = useAuth();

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

  // Nursing Orders modal (for IN_TREATMENT patients)
  const [nursingModal, setNursingModal] = useState<{
    loading: boolean;
    saving: boolean;
    patientName: string;
    patientCode: string;
    appointmentId: string | null;
    defaultDiagnosis: string;
    record: MedicalRecordDto | null;
    orders: NursingOrderItem[];
    newTitle: string;
    newMinutes: number;
    newInstructions: string;
  } | null>(null);

  // Follow-up Appointment modal (for COMPLETED patients)
  const [followUpTarget, setFollowUpTarget] = useState<MyPatientCase | null>(null);
  const [historyPacsModality, setHistoryPacsModality] = useState<'ALL' | 'XRAY' | 'CT' | 'MRI' | 'ULTRASOUND'>('ALL');
  const [historyPacsPage, setHistoryPacsPage] = useState(1);
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
  const [previewHistoryImage, setPreviewHistoryImage] = useState<{ url: string; caption: string } | null>(null);
  const HISTORY_PACS_PAGE_SIZE = 4;
  const [fuDate, setFuDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [fuSession, setFuSession] = useState<SessionType>('MORNING');
  const [fuComplaint, setFuComplaint] = useState<string>('Tái khám theo hẹn bác sĩ');
  const [fuAvailability, setFuAvailability] = useState<ScheduleAvailabilityDto[]>([]);
  const [fuSubmitting, setFuSubmitting] = useState<boolean>(false);
  const [fuIssued, setFuIssued] = useState<AppointmentDto | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [res, studiesRes] = await Promise.all([
        doctorApi.getMyPatients(),
        imagingApi.listStudies().catch(() => [] as ImagingStudyDto[]),
      ]);
      const patientItems = (res.items || []).map((item) =>
        item.inpatientBed ? { ...item, careStage: 'IN_TREATMENT' as const } : item
      );
      setItems(patientItems);
      const inTreatment = patientItems.filter((i) => i.careStage === 'IN_TREATMENT').length;
      const completed = patientItems.filter((i) => i.careStage === 'COMPLETED').length;
      setCounts({ total: patientItems.length, inTreatment, completed });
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

  useEffect(() => {
    if (!followUpTarget || !user?.doctorProfile?.id || !fuDate) return;
    let cancelled = false;
    publicApi
      .getAvailability({
        doctorId: user.doctorProfile.id,
        date: fuDate,
        session: fuSession,
      })
      .then((res) => {
        if (!cancelled) setFuAvailability(res);
      })
      .catch(() => {
        if (!cancelled) setFuAvailability([]);
      });
    return () => {
      cancelled = true;
    };
  }, [followUpTarget, user?.doctorProfile?.id, fuDate, fuSession]);

  const filteredItems = useMemo(() => {
    const list = items.filter((i) => i.careStage === activeTab);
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
    setReportStudy((prev) => (prev && prev.id === updated.id ? updated : prev));
    setHistoryModal((prev) =>
      prev
        ? {
            ...prev,
            studies: prev.studies.map((s) => (s.id === updated.id ? updated : s)),
          }
        : null
    );
  };

  const handleOpenNursingOrders = async (item: MyPatientCase) => {
    setNursingModal({
      loading: true,
      saving: false,
      patientName: item.patientName,
      patientCode: item.patientCode,
      appointmentId: item.appointmentId,
      defaultDiagnosis: stripHtml(item.diagnosis) || 'Đang theo dõi điều trị',
      record: null,
      orders: [],
      newTitle: '',
      newMinutes: 30,
      newInstructions: '',
    });
    try {
      if (!item.recordId) {
        setNursingModal((prev) => (prev ? { ...prev, loading: false } : null));
        return;
      }
      const res = await doctorApi.getPatientHistory(item.patientId);
      const recs = res.records || res.medicalRecords || [];
      const targetRec = recs.find((r) => r.id === item.recordId) || recs[0] || null;
      setNursingModal((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              record: targetRec,
              orders: targetRec?.specialtyResults?.nursingOrders || [],
            }
          : null
      );
    } catch (err) {
      toast.error(
        'Không thể tải y lệnh điều dưỡng',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
      setNursingModal(null);
    }
  };

  const handleSaveNursingOrders = async () => {
    if (!nursingModal) return;
    setNursingModal((prev) => (prev ? { ...prev, saving: true } : null));
    try {
      if (nursingModal.record) {
        const rec = nursingModal.record;
        await doctorApi.updateRecord(rec.id, {
          diagnosis: stripHtml(rec.diagnosis) || 'Theo dõi điều trị',
          specialtyResults: {
            ...(rec.specialtyResults || {}),
            nursingOrders: nursingModal.orders,
          },
        });
      } else if (nursingModal.appointmentId) {
        await doctorApi.createRecord({
          appointmentId: nursingModal.appointmentId,
          diagnosis: nursingModal.defaultDiagnosis || 'Đang theo dõi điều trị',
          specialtyResults: {
            nursingOrders: nursingModal.orders,
          },
          publish: false,
        });
      } else {
        toast.error('Không tìm thấy lượt khám để lưu y lệnh');
        setNursingModal((prev) => (prev ? { ...prev, saving: false } : null));
        return;
      }
      toast.success('Đã lưu y lệnh điều dưỡng theo dõi tại chỗ');
      setNursingModal(null);
      await loadData();
    } catch (err) {
      toast.error(
        'Không thể lưu y lệnh điều dưỡng',
        err instanceof Error ? err.message : 'Hồ sơ đã công bố không thể chỉnh sửa hoặc đã có lỗi.'
      );
      setNursingModal((prev) => (prev ? { ...prev, saving: false } : null));
    }
  };

  const handleBookFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpTarget) return;
    setFuSubmitting(true);
    try {
      const created = await doctorApi.bookFollowUp({
        patientId: followUpTarget.patientId,
        date: fuDate,
        session: fuSession,
        doctorId: user?.doctorProfile?.id || undefined,
        chiefComplaint: fuComplaint.trim() || undefined,
      });
      setFuIssued(created);
      toast.success(
        `Đã hẹn tái khám ${formatQueueNumber(created.queueNumber)}`,
        `${formatDateVN(created.appointmentDate)} • ${getSessionShortLabel(created.session)}`
      );
      await loadData();
    } catch (err) {
      toast.error(
        'Đặt lịch tái khám thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setFuSubmitting(false);
    }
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

      {/* KPI Cards — chỉ giữ 2 nhóm chính: Đang điều trị & Đã điều trị xong */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
          <p className="text-[11px] text-slate-500 mt-0.5">Chờ CLS, y lệnh điều dưỡng hoặc nội trú</p>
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
          <p className="text-[11px] text-slate-500 mt-0.5">Hồ sơ đã hoàn tất • Hỗ trợ hẹn tái khám</p>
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
              placeholder="Tìm tên BN, mã BN, chẩn đoán..."
              className="pl-9"
            />
          </div>
        </div>
      </Card>

      {/* Patient Records Table */}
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
                          {stripHtml(item.diagnosis) || (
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
                        <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                          {item.careStage === 'IN_TREATMENT' && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleOpenNursingOrders(item)}
                            >
                              <ClipboardList className="h-3.5 w-3.5 mr-1" /> Y lệnh ĐD
                            </Button>
                          )}
                          {item.careStage === 'COMPLETED' && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setFuIssued(null);
                                setFuComplaint('Tái khám theo hẹn bác sĩ');
                                setFollowUpTarget(item);
                              }}
                            >
                              <CalendarPlus className="h-3.5 w-3.5 mr-1" /> Hẹn tái khám
                            </Button>
                          )}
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

      {/* Patient Clinical History + Orthanc PACS Gallery Modal */}
      <Modal
        open={Boolean(historyModal)}
        onClose={() => {
          setHistoryModal(null);
          setHistoryPacsModality('ALL');
          setHistoryPacsPage(1);
          setExpandedRecordId(null);
        }}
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
            {/* Patient's Orthanc PACS Studies (hỗ trợ nhiều phim / nhiều lần khám với lọc & phân trang) */}
            {historyModal && historyModal.studies.length > 0 && (() => {
              const filteredStudies =
                historyPacsModality === 'ALL'
                  ? historyModal.studies
                  : historyModal.studies.filter((s) => s.modality === historyPacsModality);
              const totalPacsPages = Math.max(1, Math.ceil(filteredStudies.length / HISTORY_PACS_PAGE_SIZE));
              const safePacsPage = Math.min(historyPacsPage, totalPacsPages);
              const pagedStudies = filteredStudies.slice(
                (safePacsPage - 1) * HISTORY_PACS_PAGE_SIZE,
                safePacsPage * HISTORY_PACS_PAGE_SIZE
              );
              const modalityCounts: Record<'ALL' | 'XRAY' | 'CT' | 'MRI' | 'ULTRASOUND', number> = {
                ALL: historyModal.studies.length,
                XRAY: historyModal.studies.filter((s) => s.modality === 'XRAY').length,
                CT: historyModal.studies.filter((s) => s.modality === 'CT').length,
                MRI: historyModal.studies.filter((s) => s.modality === 'MRI').length,
                ULTRASOUND: historyModal.studies.filter((s) => s.modality === 'ULTRASOUND').length,
              };
              return (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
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
                  {/* Lọc theo loại phim khi bệnh nhân có nhiều lần chụp */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'ALL', label: 'Tất cả' },
                          { id: 'XRAY', label: 'X-Quang' },
                          { id: 'CT', label: 'CT' },
                          { id: 'MRI', label: 'MRI' },
                          { id: 'ULTRASOUND', label: 'Siêu âm' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setHistoryPacsModality(m.id);
                            setHistoryPacsPage(1);
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                            historyPacsModality === m.id
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {m.label} ({modalityCounts[m.id]})
                        </button>
                      ))}
                    </div>
                    {totalPacsPages > 1 && (
                      <div className="flex items-center gap-1.5 text-xs">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={safePacsPage <= 1}
                          onClick={() => setHistoryPacsPage((p) => Math.max(1, p - 1))}
                        >
                          Trước
                        </Button>
                        <span className="font-semibold text-slate-600 px-1">
                          {safePacsPage}/{totalPacsPages}
                        </span>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={safePacsPage >= totalPacsPages}
                          onClick={() => setHistoryPacsPage((p) => Math.min(totalPacsPages, p + 1))}
                        >
                          Sau
                        </Button>
                      </div>
                    )}
                  </div>
                  {pagedStudies.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      Không có phim {historyPacsModality} nào trong lịch sử bệnh nhân này.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {pagedStudies.map((study) => renderPacsStudyCard(study))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Thư viện ảnh CLS đính kèm qua nhiều lần khám */}
            {historyModal && (() => {
              const visitImages: Array<{ url: string; caption: string; date: string; testName: string }> = [];
              for (const rec of historyModal.records) {
                const visitDate = formatDateVN(rec.publishedAt || rec.createdAt);
                for (const lab of rec.specialtyResults?.labOrders || []) {
                  if (lab.reportForm?.attachedImages?.length) {
                    for (const img of lab.reportForm.attachedImages) {
                      if (img.url) {
                        visitImages.push({
                          url: img.url,
                          caption: img.caption || lab.testName,
                          date: visitDate,
                          testName: lab.testName,
                        });
                      }
                    }
                  } else if (lab.imageUrl) {
                    visitImages.push({
                      url: lab.imageUrl,
                      caption: lab.imageCaption || lab.testName,
                      date: visitDate,
                      testName: lab.testName,
                    });
                  }
                }
              }
              if (visitImages.length === 0) return null;
              return (
                <div className="space-y-2">
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <ScanLine className="h-4 w-4 text-sky-600" />
                    Thư viện hình ảnh CLS qua các lần khám ({visitImages.length} ảnh)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {visitImages.map((img, idx) => (
                      <button
                        key={`${img.url}-${idx}`}
                        type="button"
                        onClick={() => setPreviewHistoryImage({ url: img.url, caption: `${img.testName} (${img.date}) — ${img.caption}` })}
                        className="group rounded-xl border border-slate-200 bg-white overflow-hidden text-left hover:border-sky-400 hover:shadow-sm transition-all"
                      >
                        <div className="h-24 bg-slate-950 overflow-hidden">
                          <img
                            src={img.url}
                            alt={img.caption}
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                          />
                        </div>
                        <div className="p-2">
                          <p className="text-[11px] font-bold text-slate-800 line-clamp-1">{img.testName}</p>
                          <p className="text-[10px] text-slate-500">{img.date}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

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
                historyModal?.records.map((rec) => {
                  const isExpanded = expandedRecordId === rec.id;
                  const labOrders = rec.specialtyResults?.labOrders || [];
                  const rxItems = rec.prescription?.items || [];
                  return (
                    <Card key={rec.id} className="border-slate-200">
                      <CardContent className="p-4 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-sm text-slate-900">
                            {rec.diagnosis || 'Chưa có chẩn đoán'}{' '}
                            {rec.icdCode && (
                              <span className="font-mono text-xs text-sky-700">({rec.icdCode})</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant={rec.status === 'PUBLISHED' ? 'emerald' : 'amber'} size="sm">
                              {rec.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                            </Badge>
                            <Button
                              type="button"
                              size="xs"
                              variant={isExpanded ? 'secondary' : 'outline'}
                              onClick={() => setExpandedRecordId(isExpanded ? null : rec.id)}
                            >
                              {isExpanded ? 'Thu gọn' : 'Xem chi tiết hồ sơ'}
                            </Button>
                          </div>
                        </div>
                        <div className="text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                          <span>
                            Mã HS: <span className="font-mono font-semibold text-slate-700">{rec.recordCode}</span>
                          </span>
                          <span>• Ngày khám: {formatDateTimeVN(rec.publishedAt || rec.createdAt)}</span>
                          {rec.doctorName && <span>• BS: {rec.doctorTitle ? `${rec.doctorTitle} ` : ''}{rec.doctorName}</span>}
                          {rec.departmentName && <span>• Khoa: {rec.departmentName}</span>}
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

                        {isExpanded && (
                          <div className="pt-3 mt-2 border-t border-slate-200 space-y-3">
                            {/* Sinh hiệu lúc khám */}
                            {rec.vitals && (
                              <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-3">
                                <p className="font-bold text-sky-900 mb-1.5">Chỉ số sinh hiệu lúc khám</p>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-700">
                                  {(rec.vitals.bloodPressureSystolic || rec.vitals.bloodPressureDiastolic) && (
                                    <div>
                                      HA: <strong>{rec.vitals.bloodPressureSystolic ?? '--'}/{rec.vitals.bloodPressureDiastolic ?? '--'} mmHg</strong>
                                    </div>
                                  )}
                                  {rec.vitals.heartRate && <div>Mạch: <strong>{rec.vitals.heartRate} bpm</strong></div>}
                                  {rec.vitals.temperature && <div>Nhiệt độ: <strong>{rec.vitals.temperature}°C</strong></div>}
                                  {rec.vitals.spo2 && <div>SpO2: <strong>{rec.vitals.spo2}%</strong></div>}
                                  {rec.vitals.respiratoryRate && <div>Nhịp thở: <strong>{rec.vitals.respiratoryRate} l/p</strong></div>}
                                  {rec.vitals.heightCm && <div>Chiều cao: <strong>{rec.vitals.heightCm} cm</strong></div>}
                                  {rec.vitals.weightKg && <div>Cân nặng: <strong>{rec.vitals.weightKg} kg</strong></div>}
                                  {rec.vitals.bmi && <div>BMI: <strong>{rec.vitals.bmi}</strong></div>}
                                </div>
                              </div>
                            )}

                            {/* Khám lâm sàng & Ghi chú bác sĩ */}
                            {(rec.specialtyResults?.examFindings || rec.clinicalNotes || rec.specialtyResults?.followUpDate) && (
                              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                                {rec.specialtyResults?.examFindings && (
                                  <div>
                                    <span className="font-semibold text-slate-800">Khám bộ phận / Lâm sàng: </span>
                                    <span className="text-slate-700">{stripHtml(rec.specialtyResults.examFindings)}</span>
                                  </div>
                                )}
                                {rec.clinicalNotes && (
                                  <div>
                                    <span className="font-semibold text-slate-800">Dặn dò bác sĩ: </span>
                                    <span className="text-slate-700">{stripHtml(rec.clinicalNotes)}</span>
                                  </div>
                                )}
                                {rec.specialtyResults?.followUpDate && (
                                  <div>
                                    <span className="font-semibold text-slate-800">Ngày hẹn tái khám: </span>
                                    <span className="font-bold text-indigo-700">{formatDateVN(rec.specialtyResults.followUpDate)}</span>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Kết quả Cận lâm sàng */}
                            {labOrders.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="font-bold text-slate-800">Kết quả Cận lâm sàng ({labOrders.length})</p>
                                <div className="space-y-1.5">
                                  {labOrders.map((lab) => (
                                    <div
                                      key={lab.id}
                                      className="rounded-lg border border-slate-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <p className="font-semibold text-slate-900">{lab.testName}</p>
                                        {lab.result && <p className="text-slate-600 mt-0.5">{lab.result}</p>}
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0">
                                        {lab.imageUrl && (
                                          <button
                                            type="button"
                                            onClick={() => setPreviewHistoryImage({ url: lab.imageUrl!, caption: lab.imageCaption || lab.testName })}
                                            className="h-10 w-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-950"
                                            title="Xem ảnh CLS"
                                          >
                                            <img src={lab.imageUrl} alt={lab.testName} className="h-full w-full object-cover" />
                                          </button>
                                        )}
                                        <Badge variant={lab.status === 'COMPLETED' ? 'emerald' : 'amber'} size="sm">
                                          {lab.status === 'COMPLETED' ? 'Đã có KQ' : 'Đang chờ'}
                                        </Badge>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Đơn thuốc đã kê */}
                            {rxItems.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="font-bold text-slate-800">
                                  Đơn thuốc đã kê ({rec.prescription?.prescriptionCode} — {rxItems.length} thuốc)
                                </p>
                                <div className="overflow-x-auto rounded-lg border border-slate-200">
                                  <table className="w-full text-left border-collapse text-[11px]">
                                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                      <tr>
                                        <th className="py-1.5 px-2.5">Tên thuốc</th>
                                        <th className="py-1.5 px-2">SL</th>
                                        <th className="py-1.5 px-2">Liều dùng / Cách dùng</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 bg-white">
                                      {rxItems.map((med, idx) => (
                                        <tr key={med.id || idx}>
                                          <td className="py-1.5 px-2.5 font-semibold text-slate-900">{med.medicineName}</td>
                                          <td className="py-1.5 px-2">{med.quantity} {med.unit}</td>
                                          <td className="py-1.5 px-2 text-slate-600">
                                            {[med.dosage, med.frequency, med.durationDays ? `${med.durationDays} ngày` : ''].filter(Boolean).join(' • ')}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Lightbox xem nhanh ảnh CLS trong lịch sử */}
      <Modal
        open={Boolean(previewHistoryImage)}
        onClose={() => setPreviewHistoryImage(null)}
        title={previewHistoryImage?.caption || 'Hình ảnh Cận lâm sàng'}
        size="lg"
      >
        {previewHistoryImage && (
          <div className="space-y-3">
            <div className="rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center max-h-[68vh]">
              <img
                src={previewHistoryImage.url}
                alt={previewHistoryImage.caption}
                className="max-h-[68vh] w-auto object-contain"
              />
            </div>
            <div className="flex justify-end">
              <a
                href={previewHistoryImage.url}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D5BB8] text-white text-xs font-semibold hover:bg-[#15458E]"
              >
                Tải ảnh về máy
              </a>
            </div>
          </div>
        )}
      </Modal>

      {/* Nursing Orders Management Modal (Y lệnh Điều dưỡng theo dõi tại chỗ) */}
      <Modal
        open={Boolean(nursingModal)}
        onClose={() => setNursingModal(null)}
        title={
          nursingModal
            ? `Y lệnh Điều dưỡng theo dõi — ${nursingModal.patientName}`
            : 'Y lệnh Điều dưỡng theo dõi'
        }
        description={
          nursingModal
            ? `Mã BN: ${nursingModal.patientCode}${nursingModal.record ? ` • Mã HS: ${nursingModal.record.recordCode}` : ''}`
            : undefined
        }
        size="lg"
      >
        {nursingModal?.loading ? (
          <div className="py-10 flex items-center justify-center">
            <Spinner />
          </div>
        ) : nursingModal ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#1D5BB8]" />
                Danh sách y lệnh ({nursingModal.orders.length})
              </span>
              {nursingModal.record?.status !== 'PUBLISHED' && (
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    if (
                      nursingModal.orders.some((o) =>
                        o.title.toLowerCase().includes('hạ sốt')
                      )
                    ) {
                      toast.info('Y lệnh hạ sốt theo dõi tại chỗ đã có sẵn');
                      return;
                    }
                    setNursingModal((prev) =>
                      prev
                        ? {
                            ...prev,
                            orders: [
                              ...prev.orders,
                              {
                                id: `YL-${Date.now()}`,
                                title: 'Uống 1 liều hạ sốt & Theo dõi tại chỗ 30 phút',
                                medicationName: 'Paracetamol 500mg',
                                dosage: '1 viên uống tại chỗ',
                                monitoringMinutes: 30,
                                instructions:
                                  'Cho bệnh nhân uống nước ấm, đo lại thân nhiệt sau 30 phút trước khi bàn giao.',
                                status: 'PENDING',
                              },
                            ],
                          }
                        : null
                    );
                  }}
                >
                  + Y lệnh hạ sốt theo dõi tại chỗ 30 phút
                </Button>
              )}
            </div>

            {nursingModal.orders.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                Chưa có y lệnh điều dưỡng nào cho hồ sơ này.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {nursingModal.orders.map((ord, idx) => (
                  <div
                    key={ord.id}
                    className="p-3 rounded-xl bg-amber-50/70 border border-amber-300 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-slate-900">
                        {ord.title}{' '}
                        {ord.monitoringMinutes ? (
                          <span className="text-[#15458E]">({ord.monitoringMinutes} phút)</span>
                        ) : null}
                      </p>
                      {ord.medicationName && (
                        <p className="text-slate-700">
                          Thuốc: <strong>{ord.medicationName}</strong>{' '}
                          {ord.dosage ? `— ${ord.dosage}` : ''}
                        </p>
                      )}
                      {ord.instructions && <p className="text-slate-600">{ord.instructions}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge
                        variant={ord.status === 'COMPLETED' ? 'emerald' : 'amber'}
                        size="sm"
                      >
                        {ord.status === 'COMPLETED' ? 'Đã thực hiện' : 'Chờ ĐD'}
                      </Badge>
                      {nursingModal.record?.status !== 'PUBLISHED' && (
                        <button
                          type="button"
                          onClick={() =>
                            setNursingModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    orders: prev.orders.filter((_, i) => i !== idx),
                                  }
                                : null
                            )
                          }
                          className="p-1 rounded text-rose-600 hover:bg-rose-100"
                          title="Xóa y lệnh"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {nursingModal.record?.status !== 'PUBLISHED' ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <p className="text-xs font-bold text-slate-800">Thêm y lệnh điều dưỡng mới</p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-9">
                    <Input
                      placeholder="VD: Chườm ấm, truyền dịch, theo dõi huyết áp..."
                      value={nursingModal.newTitle}
                      onChange={(e) =>
                        setNursingModal((prev) =>
                          prev ? { ...prev, newTitle: e.target.value } : null
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      type="number"
                      min={5}
                      value={nursingModal.newMinutes}
                      onChange={(e) =>
                        setNursingModal((prev) =>
                          prev
                            ? { ...prev, newMinutes: Math.max(5, Number(e.target.value) || 30) }
                            : null
                        )
                      }
                      placeholder="Phút"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Hướng dẫn chi tiết cho điều dưỡng (tùy chọn)..."
                    value={nursingModal.newInstructions}
                    onChange={(e) =>
                      setNursingModal((prev) =>
                        prev ? { ...prev, newInstructions: e.target.value } : null
                      )
                    }
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!nursingModal.newTitle.trim()}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                    onClick={() => {
                      if (!nursingModal.newTitle.trim()) return;
                      setNursingModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              orders: [
                                ...prev.orders,
                                {
                                  id: `YL-${Date.now()}`,
                                  title: prev.newTitle.trim(),
                                  monitoringMinutes: prev.newMinutes,
                                  instructions: prev.newInstructions.trim() || undefined,
                                  status: 'PENDING',
                                },
                              ],
                              newTitle: '',
                              newInstructions: '',
                            }
                          : null
                      );
                    }}
                  >
                    Thêm
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">
                Hồ sơ đã công bố — chỉ xem danh sách y lệnh đã ban hành.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <Button type="button" variant="outline" onClick={() => setNursingModal(null)}>
                Đóng
              </Button>
              {nursingModal.record?.status !== 'PUBLISHED' && (
                <Button
                  type="button"
                  variant="primary"
                  loading={nursingModal.saving}
                  leftIcon={<Save className="h-4 w-4" />}
                  onClick={() => void handleSaveNursingOrders()}
                >
                  Lưu y lệnh điều dưỡng
                </Button>
              )}
            </div>
          </div>
        ) : null}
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

      {/* Follow-up Appointment Modal (Hẹn tái khám cho bệnh nhân đã điều trị xong) */}
      <Modal
        open={Boolean(followUpTarget)}
        onClose={() => setFollowUpTarget(null)}
        title="Hẹn tái khám cho bệnh nhân"
        description={
          followUpTarget
            ? `Bệnh nhân: ${followUpTarget.patientName} (${followUpTarget.patientCode})`
            : undefined
        }
      >
        {fuIssued ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-700 mx-auto" />
              <p className="text-sm font-bold text-emerald-900">
                Đã hẹn tái khám &amp; cấp Số thứ tự thành công!
              </p>
              <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-white border border-emerald-300">
                <span className="text-2xl font-extrabold text-[#1D5BB8]">
                  {formatQueueNumber(fuIssued.queueNumber)}
                </span>
                <div className="text-left text-xs text-slate-600">
                  <p className="font-bold text-slate-900">{fuIssued.doctorName}</p>
                  <p>
                    {formatDateVN(fuIssued.appointmentDate)} •{' '}
                    {getSessionShortLabel(fuIssued.session)} ({fuIssued.estimatedTime})
                  </p>
                  <p>Mã hẹn: {fuIssued.appointmentCode}</p>
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => setFollowUpTarget(null)}>
                Đóng
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleBookFollowUp} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DatePickerCalendar
                label="Ngày hẹn tái khám"
                minDate={getTodayISODate()}
                value={fuDate}
                onChange={(iso) => setFuDate(iso)}
                required
                quickPresets={[5, 7, 14].map((days) => {
                  const d = new Date();
                  d.setDate(d.getDate() + days);
                  return { label: `+${days} ngày`, isoDate: d.toISOString().slice(0, 10) };
                })}
              />
              <Select
                label="Buổi khám"
                value={fuSession}
                onChange={(e) => setFuSession(e.target.value as SessionType)}
                options={[
                  { value: 'MORNING', label: 'Buổi Sáng (07:30 - 11:30)' },
                  { value: 'AFTERNOON', label: 'Buổi Chiều (13:30 - 17:00)' },
                ]}
              />
            </div>

            {fuAvailability.length > 0 ? (
              <div className="p-3 rounded-xl bg-[#DCEAFB] border border-[#9EC0EC] text-xs text-[#15458E]">
                Còn <strong>{fuAvailability[0].remainingSlots}</strong>/{fuAvailability[0].maxPatients}{' '}
                lượt • STT dự kiến tiếp theo:{' '}
                <strong>{formatQueueNumber(fuAvailability[0].nextQueueNumber)}</strong> (khoảng{' '}
                {fuAvailability[0].estimatedTime})
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-800">
                Lưu ý: Hệ thống sẽ tự động mở hoặc kiểm tra lịch khám trong buổi đã chọn.
              </div>
            )}

            <Textarea
              label="Nội dung / Dặn dò tái khám"
              value={fuComplaint}
              onChange={(e) => setFuComplaint(e.target.value)}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFollowUpTarget(null)}>
                Hủy
              </Button>
              <Button type="submit" variant="primary" loading={fuSubmitting}>
                Xác nhận hẹn tái khám &amp; Cấp STT
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Official Clinical Report Modal (Read-only — luôn lấy bản study mới nhất) */}
      {reportStudy && (() => {
        const liveReportStudy =
          pacsStudies.find((s) => s.id === reportStudy.id) || reportStudy;
        return (
          <ClinicalReportFormModal
            open={Boolean(reportStudy)}
            onClose={() => setReportStudy(null)}
            study={liveReportStudy}
            patientContext={{
              fullName: liveReportStudy.patientName,
              patientCode: liveReportStudy.patientCode,
              doctorName: liveReportStudy.doctorName,
            }}
            editable={false}
            onOpenDicomViewer={() => {
              const target = liveReportStudy;
              setReportStudy(null);
              setActivePacsStudy(target);
            }}
          />
        );
      })()}
    </div>
  );
};
