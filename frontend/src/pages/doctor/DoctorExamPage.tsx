import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BedDouble,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  FlaskConical,
  HeartPulse,
  History,
  Lock,
  Pill,
  Plus,
  RefreshCw,
  Save,
  ScanLine,
  Search,
  Send,
  ShieldAlert,
  Stethoscope,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { ApiError, doctorApi, imagingApi, publicApi } from '@/lib/api';
import { DicomPacsViewerModal } from '@/components/imaging/DicomPacsViewerModal';
import { ClinicalReportFormModal } from '@/components/imaging/ClinicalReportFormModal';
import {
  formatCurrencyVND,
  formatDateTimeVN,
  formatDateVN,
  formatQueueNumber,
  getSessionShortLabel,
  getTodayISODate,
} from '@/lib/format';
import type {
  AdmissionOrderDto,
  AdmissionPriority,
  AllergyWarningDto,
  AppointmentDto,
  DepartmentBedStatsDto,
  DigitalSignatureDto,
  DoctorDto,
  ImagingStudyDto,
  InvoiceDto,
  LabOrderItem,
  MedicalRecordDto,
  MedicineDto,
  NursingOrderItem,
  PatientSummaryDto,
  ScheduleAvailabilityDto,
  ServiceDto,
  SessionType,
} from '@/types';
import {
  Alert,
  AppointmentStatusBadge,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DatePickerCalendar,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea,
  TiptapEditor,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';

const ICD10_OPTIONS = [
  { code: 'J02.9', label: 'J02.9 — Viêm họng cấp, không đặc hiệu' },
  { code: 'J06.9', label: 'J06.9 — Nhiễm khuẩn đường hô hấp trên cấp' },
  { code: 'J20.9', label: 'J20.9 — Viêm phế quản cấp, không đặc hiệu' },
  { code: 'J18.9', label: 'J18.9 — Viêm phổi, không đặc hiệu' },
  { code: 'J00', label: 'J00 — Viêm mũi họng cấp (cảm lạnh thông thường)' },
  { code: 'J45.9', label: 'J45.9 — Hen phế quản, không đặc hiệu' },
  { code: 'I10', label: 'I10 — Tăng huyết áp vô căn (nguyên phát)' },
  { code: 'I25.9', label: 'I25.9 — Bệnh tim thiếu máu cục bộ mạn tính' },
  { code: 'E11.9', label: 'E11.9 — Đái tháo đường type 2' },
  { code: 'E78.5', label: 'E78.5 — Rối loạn lipid máu, không đặc hiệu' },
  { code: 'K29.7', label: 'K29.7 — Viêm dạ dày, không đặc hiệu' },
  { code: 'K21.9', label: 'K21.9 — Bệnh trào ngược dạ dày - thực quản' },
  { code: 'K59.1', label: 'K59.1 — Tiêu chảy chức năng' },
  { code: 'R51', label: 'R51 — Đau đầu' },
  { code: 'R50.9', label: 'R50.9 — Sốt, không rõ nguyên nhân' },
  { code: 'M54.5', label: 'M54.5 — Đau thắt lưng' },
  { code: 'L20.9', label: 'L20.9 — Viêm da cơ địa, không đặc hiệu' },
  { code: 'N39.0', label: 'N39.0 — Nhiễm khuẩn đường tiết niệu' },
] as const;

const RX_INSTRUCTION_OPTIONS = [
  'Uống sau khi ăn',
  'Uống trước khi ăn',
  'Uống tùy ý',
] as const;

interface RxDraftItem {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  unit: string;
  unitPrice: number;
  stockQuantity: number;
  dosePerTake: number;
  timesPerDay: number;
  quantity: number;
  dosage: string;
  frequency: string;
  durationDays: number;
  instructions: string;
}

function parseDosageParts(dosage?: string): { dosePerTake: number; timesPerDay: number } {
  if (!dosage) return { dosePerTake: 1, timesPerDay: 2 };
  const nums = dosage.match(/(\d+(?:\.\d+)?)/g);
  if (nums && nums.length >= 2) {
    const d = Number(nums[0]);
    const t = Number(nums[1]);
    return {
      dosePerTake: d > 0 ? d : 1,
      timesPerDay: t > 0 ? Math.round(t) : 2,
    };
  }
  if (nums && nums.length === 1) {
    const d = Number(nums[0]);
    return { dosePerTake: d > 0 ? d : 1, timesPerDay: 2 };
  }
  return { dosePerTake: 1, timesPerDay: 2 };
}

function formatDosageText(dosePerTake: number, timesPerDay: number, unit: string): string {
  return `${dosePerTake} ${unit} x ${timesPerDay} lần/ngày`;
}

function computeRxQuantity(dosePerTake: number, timesPerDay: number, durationDays: number): number {
  return Math.max(1, Math.ceil(dosePerTake * timesPerDay * durationDays));
}

function normalizeRxInstruction(raw?: string | null): string {
  const s = (raw || '').toLowerCase();
  if (s.includes('trước')) return 'Uống trước khi ăn';
  if (s.includes('tùy ý') || s.includes('tuỳ ý')) return 'Uống tùy ý';
  return 'Uống sau khi ăn';
}

function stripHtmlPlain(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isImagingLabOrder(order: LabOrderItem): boolean {
  if (order.category === 'IMAGING' || Boolean(order.imageUrl)) return true;
  return /x-quang|xquang|ct|mri|siêu âm|nội soi|cắt lớp|cộng hưởng/i.test(order.testName);
}

function findMatchingPacsStudy(
  order: LabOrderItem | undefined,
  studies: ImagingStudyDto[]
): ImagingStudyDto | undefined {
  if (!order || studies.length === 0) return undefined;
  if (order.imageUrl) {
    const byUrl = studies.find((s) => s.previewUrl === order.imageUrl);
    if (byUrl) return byUrl;
  }
  const lower = order.testName.toLowerCase();
  const byTitle = studies.find(
    (s) => s.title.toLowerCase().includes(lower) || lower.includes(s.title.toLowerCase())
  );
  if (byTitle) return byTitle;
  if (lower.includes('x-quang') || lower.includes('xquang')) {
    return studies.find((s) => s.modality === 'XRAY') || studies[0];
  }
  if (lower.includes('ct') || lower.includes('cắt lớp')) {
    return studies.find((s) => s.modality === 'CT') || studies[0];
  }
  if (lower.includes('mri') || lower.includes('cộng hưởng')) {
    return studies.find((s) => s.modality === 'MRI') || studies[0];
  }
  if (lower.includes('siêu âm')) {
    return studies.find((s) => s.modality === 'ULTRASOUND') || studies[0];
  }
  return studies[0];
}

export const DoctorExamPage: React.FC = () => {
  const { appointmentId } = useParams<{ appointmentId?: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const queueDateParam = searchParams.get('date') || getTodayISODate();
  const navStateApt = (location.state as { appointment?: AppointmentDto } | null)?.appointment || null;

  const [loading, setLoading] = useState<boolean>(true);
  const [queueAppointments, setQueueAppointments] = useState<AppointmentDto[]>([]);
  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentDto | null>(null);
  const [patient, setPatient] = useState<PatientSummaryDto | null>(null);
  const [pastRecords, setPastRecords] = useState<MedicalRecordDto[]>([]);

  const [servicesCatalog, setServicesCatalog] = useState<ServiceDto[]>([]);
  const [medicinesCatalog, setMedicinesCatalog] = useState<MedicineDto[]>([]);
  const [doctorsList, setDoctorsList] = useState<DoctorDto[]>([]);
  const [inpatientDepts, setInpatientDepts] = useState<DepartmentBedStatsDto[]>([]);

  // Examination form state
  const [existingRecordId, setExistingRecordId] = useState<string | null>(null);
  const [recordStatus, setRecordStatus] = useState<'DRAFT' | 'PUBLISHED' | null>(null);
  const [symptoms, setSymptoms] = useState<string>('');
  const [diagnosis, setDiagnosis] = useState<string>('');
  const [icdCode, setIcdCode] = useState<string>('');
  const [clinicalNotes, setClinicalNotes] = useState<string>('');
  const [treatmentPlan, setTreatmentPlan] = useState<string>('');
  const [examFindings, setExamFindings] = useState<string>('');
  const [imagingNotes, setImagingNotes] = useState<string>('');

  // Admission order state
  const [admissionRequired, setAdmissionRequired] = useState<boolean>(false);
  const [admissionDeptId, setAdmissionDeptId] = useState<string>('');
  const [admissionPriority, setAdmissionPriority] = useState<AdmissionPriority>('NORMAL');
  const [admissionReason, setAdmissionReason] = useState<string>('');
  const [existingAdmission, setExistingAdmission] = useState<AdmissionOrderDto | null>(null);
  const [updatingAdmission, setUpdatingAdmission] = useState<boolean>(false);

  // Lab orders & X-Ray / Orthanc PACS viewer + 5s auto-simulation countdown
  const [labOrders, setLabOrders] = useState<LabOrderItem[]>([]);
  const [selectedServiceToAdd, setSelectedServiceToAdd] = useState<string>('');
  const [dispatchingCls, setDispatchingCls] = useState<boolean>(false);
  const [simulatingClsSeconds, setSimulatingClsSeconds] = useState<number | null>(null);
  const [xrayPreview, setXrayPreview] = useState<{ url: string; caption?: string } | null>(null);
  const [pacsStudies, setPacsStudies] = useState<ImagingStudyDto[]>([]);
  const [activePacsStudy, setActivePacsStudy] = useState<ImagingStudyDto | null>(null);
  const [reportModalTarget, setReportModalTarget] = useState<{
    order?: LabOrderItem;
    study?: ImagingStudyDto;
  } | null>(null);

  // Nursing orders (preserved on record, managed in "Bệnh nhân của tôi"), follow-up date & digital signature
  const [nursingOrders, setNursingOrders] = useState<NursingOrderItem[]>([]);
  const [followUpDate, setFollowUpDate] = useState<string>('');
  const [digitalSignature, setDigitalSignature] = useState<DigitalSignatureDto | null>(null);

  // Hospital-wide Patient History Modal & Finish Exam Admission Popup
  const [historyModalOpen, setHistoryModalOpen] = useState<boolean>(false);
  const [selectedHistoryRecordId, setSelectedHistoryRecordId] = useState<string | null>(null);
  const [finishExamModalOpen, setFinishExamModalOpen] = useState<boolean>(false);

  // Prescription builder & Allergy popup/blocking
  const [rxNotes, setRxNotes] = useState<string>('');
  const [rxItems, setRxItems] = useState<RxDraftItem[]>([]);
  const [medSearch, setMedSearch] = useState<string>('');
  const [allergyWarnings, setAllergyWarnings] = useState<AllergyWarningDto[]>([]);
  const [checkingAllergy, setCheckingAllergy] = useState<boolean>(false);
  const [allergyPopupDismissedKey, setAllergyPopupDismissedKey] = useState<string>('');
  const [allergyBlockModalOpen, setAllergyBlockModalOpen] = useState<boolean>(false);

  // Result feedback
  const [createdInvoices, setCreatedInvoices] = useState<InvoiceDto[]>([]);
  const [saving, setSaving] = useState<boolean>(false);
  const [publishing, setPublishing] = useState<boolean>(false);

  // Follow-up modal
  const [followUpOpen, setFollowUpOpen] = useState<boolean>(false);
  const [fuDoctorId, setFuDoctorId] = useState<string>('');
  const [fuDate, setFuDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [fuSession, setFuSession] = useState<SessionType>('MORNING');
  const [fuComplaint, setFuComplaint] = useState<string>('Chuyển chuyên khoa khám theo chỉ định bác sĩ');
  const [fuAvailability, setFuAvailability] = useState<ScheduleAvailabilityDto[]>([]);
  const [fuSubmitting, setFuSubmitting] = useState<boolean>(false);
  const [fuIssued, setFuIssued] = useState<AppointmentDto | null>(null);

  const populateFromRecord = useCallback((rec: MedicalRecordDto) => {
    setExistingRecordId(rec.id);
    setRecordStatus(rec.status);
    const combinedSymptoms = [rec.symptoms, rec.specialtyResults?.examFindings]
      .filter((s) => Boolean(s && s.trim()))
      .join('\n');
    setSymptoms(combinedSymptoms);
    setDiagnosis(rec.diagnosis || '');
    setIcdCode(rec.icdCode || '');
    setClinicalNotes(rec.clinicalNotes || '');
    setTreatmentPlan(rec.treatmentPlan || '');
    setExamFindings('');
    setImagingNotes(rec.specialtyResults?.imagingNotes || '');
    setLabOrders(rec.specialtyResults?.labOrders || []);
    setNursingOrders(rec.specialtyResults?.nursingOrders || []);
    setFollowUpDate(rec.specialtyResults?.followUpDate || '');
    setDigitalSignature(rec.specialtyResults?.digitalSignature || null);
    const adm = rec.specialtyResults?.admission || null;
    setExistingAdmission(adm);
    setAdmissionRequired(Boolean(adm?.required));
    if (adm?.departmentId) setAdmissionDeptId(adm.departmentId);
    setAdmissionPriority(adm?.priority || 'NORMAL');
    setAdmissionReason(adm?.reason || '');
    if (rec.prescription) {
      setRxNotes(rec.prescription.notes || '');
      setRxItems(
        rec.prescription.items.map((it) => {
          const { dosePerTake, timesPerDay } = parseDosageParts(it.dosage);
          const durationDays = it.durationDays || 5;
          return {
            medicineId: it.medicineId,
            medicineCode: it.medicineCode,
            medicineName: it.medicineName,
            unit: it.unit,
            unitPrice: Number(it.unitPrice),
            stockQuantity: 999,
            dosePerTake,
            timesPerDay,
            quantity: it.quantity || computeRxQuantity(dosePerTake, timesPerDay, durationDays),
            dosage: it.dosage || formatDosageText(dosePerTake, timesPerDay, it.unit),
            frequency: it.frequency || `${timesPerDay} lần/ngày`,
            durationDays,
            instructions: normalizeRxInstruction(it.instructions),
          };
        })
      );
      setAllergyWarnings(rec.prescription.allergyWarnings || []);
    } else {
      setRxNotes('');
      setRxItems([]);
    }
  }, []);

  const resetFormForAppointment = useCallback(
    (apt: AppointmentDto, deptsList?: DepartmentBedStatsDto[]) => {
      setExistingRecordId(null);
      setRecordStatus(null);
      setSymptoms(apt.chiefComplaint || '');
      setDiagnosis('');
      setIcdCode('');
      setClinicalNotes('');
      setTreatmentPlan('');
      setExamFindings('');
      setImagingNotes('');
      setLabOrders([]);
      setNursingOrders([]);
      setFollowUpDate('');
      setDigitalSignature(null);
      setRxNotes('');
      setRxItems([]);
      setAllergyWarnings([]);
      setAllergyPopupDismissedKey('');
      setAllergyBlockModalOpen(false);
      setCreatedInvoices([]);
      setExistingAdmission(null);
      setAdmissionRequired(false);
      setAdmissionPriority('NORMAL');
      setAdmissionReason('');
      const depts = deptsList || [];
      const sameDeptHasBeds = depts.find(
        (d) => d.departmentId === apt.departmentId && d.total > 0
      );
      const firstAvailDept = depts.find((d) => d.available > 0) || depts.find((d) => d.total > 0);
      setAdmissionDeptId(
        sameDeptHasBeds?.departmentId || firstAvailDept?.departmentId || apt.departmentId || ''
      );
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [queueRes, servicesRes, medsRes, docsRes, inpatientRes] = await Promise.all([
        doctorApi.getQueue({ date: queueDateParam }),
        publicApi.getServices(),
        publicApi.getMedicines(),
        publicApi.getDoctors(),
        doctorApi.getInpatientDepartments().catch(() => [] as DepartmentBedStatsDto[]),
      ]);
      const allApts = [
        ...(queueRes.morning.appointments || []),
        ...(queueRes.afternoon.appointments || []),
      ].sort((a, b) => a.queueNumber - b.queueNumber);

      setQueueAppointments(allApts);
      setServicesCatalog(servicesRes.filter((s) => s.isActive));
      setMedicinesCatalog(medsRes.filter((m) => m.isActive));
      setDoctorsList(docsRes);
      setInpatientDepts(inpatientRes);
      if (user?.doctorProfile?.id) {
        setFuDoctorId(user.doctorProfile.id);
      } else if (docsRes.length > 0) {
        setFuDoctorId(docsRes[0].id);
      }

      let targetApt: AppointmentDto | null = null;
      if (appointmentId) {
        targetApt =
          allApts.find((a) => a.id === appointmentId) ||
          (navStateApt && navStateApt.id === appointmentId ? navStateApt : null);
      } else {
        targetApt =
          queueRes.morning.currentServing ||
          queueRes.afternoon.currentServing ||
          allApts.find((a) => a.status === 'IN_PROGRESS') ||
          allApts.find((a) => a.status === 'CHECKED_IN') ||
          allApts[0] ||
          null;
      }

      if (targetApt) {
        setSelectedAppointment(targetApt);
        const [history, studiesRes] = await Promise.all([
          doctorApi.getPatientHistory(targetApt.patientId),
          imagingApi.listStudies({ patientId: targetApt.patientId }).catch(() => [] as ImagingStudyDto[]),
        ]);
        setPacsStudies(studiesRes);
        const historyRecords =
          (history as { records?: MedicalRecordDto[]; medicalRecords?: MedicalRecordDto[] })
            .medicalRecords ??
          history.records ??
          [];
        setPatient(history.patient);
        setPastRecords(historyRecords);
        const matchedApt =
          history.appointments.find((a) => a.id === targetApt!.id) || targetApt;
        setSelectedAppointment(matchedApt);

        const existingRec = historyRecords.find((r) => r.appointmentId === targetApt!.id);
        if (existingRec) {
          populateFromRecord(existingRec);
          if (!existingRec.specialtyResults?.admission?.departmentId) {
            const sameDeptHasBeds = inpatientRes.find(
              (d) => d.departmentId === matchedApt.departmentId && d.total > 0
            );
            const firstAvailDept =
              inpatientRes.find((d) => d.available > 0) || inpatientRes.find((d) => d.total > 0);
            setAdmissionDeptId(
              sameDeptHasBeds?.departmentId ||
                firstAvailDept?.departmentId ||
                matchedApt.departmentId ||
                ''
            );
          }
        } else {
          resetFormForAppointment(matchedApt, inpatientRes);
        }
      } else if (appointmentId) {
        setSelectedAppointment(null);
      }
    } catch (err) {
      toast.error(
        'Không thể tải không gian khám bệnh',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [
    appointmentId,
    navStateApt,
    populateFromRecord,
    queueDateParam,
    resetFormForAppointment,
    toast,
    user?.doctorProfile?.id,
  ]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Real-time allergy check when prescription items change
  useEffect(() => {
    if (!patient || rxItems.length === 0) {
      setAllergyWarnings([]);
      return;
    }
    let cancelled = false;
    const runCheck = async () => {
      setCheckingAllergy(true);
      try {
        const res = await doctorApi.checkAllergies({
          patientId: patient.id,
          medicineIds: rxItems.map((i) => i.medicineId),
        });
        if (!cancelled) {
          setAllergyWarnings(res.warnings || []);
        }
      } catch {
        // ignore transient errors
      } finally {
        if (!cancelled) setCheckingAllergy(false);
      }
    };
    void runCheck();
    return () => {
      cancelled = true;
    };
  }, [patient, rxItems]);

  // Load availability inside follow-up modal
  useEffect(() => {
    if (!followUpOpen || !fuDoctorId || !fuDate) return;
    let cancelled = false;
    const fetchAvail = async () => {
      try {
        const res = await publicApi.getAvailability({
          doctorId: fuDoctorId,
          date: fuDate,
          session: fuSession,
        });
        if (!cancelled) setFuAvailability(res);
      } catch {
        if (!cancelled) setFuAvailability([]);
      }
    };
    void fetchAvail();
    return () => {
      cancelled = true;
    };
  }, [followUpOpen, fuDoctorId, fuDate, fuSession]);

  const filteredMedicines = useMemo(() => {
    const q = medSearch.trim().toLowerCase();
    if (!q) return medicinesCatalog.slice(0, 12);
    return medicinesCatalog
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          (m.genericName || '').toLowerCase().includes(q) ||
          m.code.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [medicinesCatalog, medSearch]);

  const rxTotalAmount = useMemo(
    () => rxItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0),
    [rxItems]
  );

  const labTotalAmount = useMemo(() => {
    return labOrders.reduce((sum, order) => {
      const svc = servicesCatalog.find((s) => s.id === order.serviceId);
      return sum + (svc ? Number(svc.unitPrice) : 0);
    }, 0);
  }, [labOrders, servicesCatalog]);

  const handleAddLabOrder = () => {
    if (!selectedServiceToAdd) return;
    const svc = servicesCatalog.find((s) => s.id === selectedServiceToAdd);
    if (!svc) return;
    if (labOrders.some((o) => o.serviceId === svc.id)) {
      toast.info('Dịch vụ này đã có trong danh sách chỉ định');
      return;
    }
    setLabOrders((prev) => [
      ...prev,
      {
        serviceId: svc.id,
        testName: svc.name,
        category: svc.category,
        status: 'ORDERED',
        result: '',
        normalRange: '',
        unit: '',
        notes: '',
      },
    ]);
    setSelectedServiceToAdd('');
  };

  const handleAddMedicine = (med: MedicineDto) => {
    setRxItems((prev) => {
      const existing = prev.find((i) => i.medicineId === med.id);
      if (existing) {
        const nextDays = existing.durationDays + 1;
        return prev.map((i) =>
          i.medicineId === med.id
            ? {
                ...i,
                durationDays: nextDays,
                quantity: computeRxQuantity(i.dosePerTake, i.timesPerDay, nextDays),
              }
            : i
        );
      }
      const dosePerTake = 1;
      const timesPerDay = 2;
      const durationDays = 5;
      return [
        ...prev,
        {
          medicineId: med.id,
          medicineCode: med.code,
          medicineName: med.name,
          unit: med.unit,
          unitPrice: Number(med.unitPrice),
          stockQuantity: med.stockQuantity,
          dosePerTake,
          timesPerDay,
          quantity: computeRxQuantity(dosePerTake, timesPerDay, durationDays),
          dosage: formatDosageText(dosePerTake, timesPerDay, med.unit),
          frequency: `${timesPerDay} lần/ngày`,
          durationDays,
          instructions: 'Uống sau khi ăn',
        },
      ];
    });
  };

  const highAllergyWarnings = useMemo(
    () => allergyWarnings.filter((w) => w.severity === 'HIGH'),
    [allergyWarnings]
  );

  const highAllergyKey = useMemo(
    () =>
      highAllergyWarnings
        .map((w) => w.medicineId)
        .sort()
        .join(','),
    [highAllergyWarnings]
  );

  // Live 5-second countdown while virtual Radiology/Lab Technician executes CLS & PACS orders
  useEffect(() => {
    if (simulatingClsSeconds === null) return;
    if (simulatingClsSeconds <= 0) {
      const timer = setTimeout(async () => {
        setSimulatingClsSeconds(null);
        await loadWorkspace();
        toast.success(
          'KTV Hình ảnh y học & Xét nghiệm đã trả kết quả!',
          'Phim DICOM trên Orthanc PACS và các chỉ số CLS đã được cập nhật vào hồ sơ khám.'
        );
      }, 350);
      return () => clearTimeout(timer);
    }
    const tick = setTimeout(() => {
      setSimulatingClsSeconds((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(tick);
  }, [simulatingClsSeconds, loadWorkspace, toast]);

  const handleDispatchCls = async () => {
    if (!selectedAppointment) return;
    if (labOrders.length === 0) {
      toast.warning('Chưa có dịch vụ CLS', 'Vui lòng chọn ít nhất 1 dịch vụ cận lâm sàng trước khi gửi.');
      return;
    }
    setDispatchingCls(true);
    try {
      const orderedServiceIds = labOrders
        .map((o) => o.serviceId)
        .filter((id): id is string => Boolean(id));
      const rec = await doctorApi.dispatchCls(selectedAppointment.id, {
        labOrders,
        orderedServiceIds,
        symptoms: symptoms.trim() || undefined,
        examFindings: examFindings.trim() || undefined,
        clinicalNotes: clinicalNotes.trim() || undefined,
      });
      setExistingRecordId(rec.id);
      if (rec.specialtyResults?.labOrders) {
        setLabOrders(rec.specialtyResults.labOrders);
      }
      const hasPending = (rec.specialtyResults?.labOrders || labOrders).some(
        (o) => o.status !== 'COMPLETED'
      );
      if (hasPending) {
        setSimulatingClsSeconds(5);
        toast.info(
          'Đang mô phỏng KTV Hình ảnh y học & Xét nghiệm thực hiện...',
          'Hệ thống sẽ tự động chụp/phân tích, đồng bộ Orthanc PACS và trả kết quả sau 5 giây.'
        );
      } else {
        toast.success(
          'Đã cập nhật phiếu chỉ định CLS',
          'Toàn bộ chỉ định cận lâm sàng đã có kết quả.'
        );
        await loadWorkspace();
      }
    } catch (err) {
      toast.error(
        'Gửi phiếu chỉ định CLS thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setDispatchingCls(false);
    }
  };

  const handleRemoveHighAllergyDrugs = () => {
    const blockedIds = new Set(highAllergyWarnings.map((w) => w.medicineId));
    setRxItems((prev) => prev.filter((item) => !blockedIds.has(item.medicineId)));
    setAllergyBlockModalOpen(false);
    toast.info('Đã gỡ thuốc gây dị ứng khỏi đơn thuốc');
  };

  const handleRequestFinishExam = () => {
    if (!selectedAppointment) return;
    if (!stripHtmlPlain(diagnosis)) {
      toast.warning('Thiếu chẩn đoán', 'Vui lòng nhập chẩn đoán xác định trước khi kết thúc ca khám.');
      return;
    }
    if (highAllergyWarnings.length > 0) {
      setAllergyBlockModalOpen(true);
      return;
    }
    setFinishExamModalOpen(true);
  };

  const handleSaveOrPublish = async (publish: boolean) => {
    if (!selectedAppointment) return;
    const plainDiagnosis = stripHtmlPlain(diagnosis);
    if (!plainDiagnosis) {
      toast.warning('Thiếu chẩn đoán', 'Vui lòng nhập chẩn đoán bệnh trước khi lưu.');
      return;
    }
    if (publish && highAllergyWarnings.length > 0) {
      setAllergyBlockModalOpen(true);
      return;
    }
    if (publish) setPublishing(true);
    else setSaving(true);

    try {
      const orderedServiceIds = labOrders
        .map((o) => o.serviceId)
        .filter((id): id is string => Boolean(id));

      const payload = {
        appointmentId: selectedAppointment.id,
        symptoms: symptoms.trim() || undefined,
        diagnosis: plainDiagnosis,
        icdCode: icdCode.trim() || undefined,
        clinicalNotes: clinicalNotes.trim() || undefined,
        treatmentPlan: treatmentPlan.trim() || undefined,
        specialtyResults: {
          examFindings: examFindings.trim() || undefined,
          imagingNotes: imagingNotes.trim() || undefined,
          labOrders,
          nursingOrders: nursingOrders.length > 0 ? nursingOrders : undefined,
          followUpDate: followUpDate || undefined,
        },
        admissionOrder:
          existingAdmission?.status === 'ASSIGNED'
            ? undefined
            : admissionRequired
              ? {
                  required: true,
                  departmentId: admissionDeptId || selectedAppointment.departmentId,
                  priority: admissionPriority,
                  reason: admissionReason.trim() || undefined,
                }
              : existingRecordId
                ? { required: false }
                : undefined,
        orderedServiceIds,
        prescription:
          rxItems.length > 0
            ? {
                notes: rxNotes.trim() || undefined,
                items: rxItems.map((i) => ({
                  medicineId: i.medicineId,
                  quantity: Math.max(1, Number(i.quantity)),
                  dosage: i.dosage.trim() || 'Theo chỉ định',
                  frequency: i.frequency.trim() || undefined,
                  durationDays: Number(i.durationDays) || undefined,
                  instructions: i.instructions.trim() || undefined,
                })),
              }
            : existingRecordId
              ? { items: [] }
              : undefined,
        publish,
      };

      const res = existingRecordId
        ? await doctorApi.updateRecord(existingRecordId, payload)
        : await doctorApi.createRecord(payload);

      setExistingRecordId(res.medicalRecord.id);
      setRecordStatus(res.medicalRecord.status);
      setDigitalSignature(res.medicalRecord.specialtyResults?.digitalSignature ?? null);
      setCreatedInvoices(res.invoices || []);
      if (res.allergyWarnings) {
        setAllergyWarnings(res.allergyWarnings);
      }

      toast.success(
        publish
          ? 'Đã kết thúc ca khám & gửi kết quả + hóa đơn tới bệnh nhân'
          : 'Đã lưu nháp hồ sơ bệnh án',
        publish
          ? `Tự động tạo ${res.invoices?.length || 0} hóa đơn thanh toán${admissionRequired ? ' và gửi chỉ định nhập viện' : ''}.`
          : 'Bạn có thể tiếp tục cập nhật hoặc kết thúc ca khám sau.'
      );
      if (publish) {
        setFinishExamModalOpen(false);
      }
      await loadWorkspace();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ALLERGY_BLOCKED') {
        setAllergyBlockModalOpen(true);
      } else {
        toast.error(
          'Lưu hồ sơ khám thất bại',
          err instanceof Error ? err.message : 'Vui lòng kiểm tra dữ liệu'
        );
      }
    } finally {
      setSaving(false);
      setPublishing(false);
    }
  };

  const handleUpdatePublishedAdmission = async () => {
    if (!existingRecordId || !selectedAppointment) return;
    setUpdatingAdmission(true);
    try {
      const updatedRec = await doctorApi.updateRecordAdmission(existingRecordId, {
        required: admissionRequired,
        departmentId: admissionRequired ? admissionDeptId || selectedAppointment.departmentId : null,
        priority: admissionPriority,
        reason: admissionRequired ? admissionReason.trim() || undefined : null,
      });
      populateFromRecord(updatedRec);
      toast.success(
        admissionRequired
          ? 'Đã cập nhật chỉ định nhập viện & gửi tới Điều dưỡng'
          : 'Đã hủy chỉ định nhập viện'
      );
    } catch (err) {
      toast.error(
        'Cập nhật chỉ định nhập viện thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setUpdatingAdmission(false);
    }
  };

  const handleBookFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    setFuSubmitting(true);
    try {
      const created = await doctorApi.bookFollowUp({
        patientId: patient.id,
        date: fuDate,
        session: fuSession,
        doctorId: fuDoctorId || undefined,
        chiefComplaint: fuComplaint.trim() || undefined,
      });
      setFuIssued(created);
      toast.success(
        `Đã chuyển khoa & cấp STT ${formatQueueNumber(created.queueNumber)}`,
        `${formatDateVN(created.appointmentDate)} • ${getSessionShortLabel(created.session)}`
      );
    } catch (err) {
      toast.error(
        'Đặt lịch tái khám thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setFuSubmitting(false);
    }
  };

  const sortedPastRecords = useMemo(() => {
    return [...pastRecords].sort(
      (a, b) =>
        new Date(b.publishedAt || b.createdAt || b.appointmentDate).getTime() -
        new Date(a.publishedAt || a.createdAt || a.appointmentDate).getTime()
    );
  }, [pastRecords]);

  const activeHistoryRecord = useMemo(() => {
    if (sortedPastRecords.length === 0) return null;
    return (
      sortedPastRecords.find((r) => r.id === selectedHistoryRecordId) || sortedPastRecords[0]
    );
  }, [sortedPastRecords, selectedHistoryRecordId]);

  const openPatientHistoryModal = (recordId?: string) => {
    setSelectedHistoryRecordId(recordId || sortedPastRecords[0]?.id || null);
    setHistoryModalOpen(true);
  };

  if (loading) {
    return <Spinner label="Đang tải hồ sơ khám bệnh..." />;
  }

  if (!selectedAppointment || !patient) {
    return (
      <div className="space-y-4">
        <Button
          variant="outline"
          size="sm"
          leftIcon={<ArrowLeft className="h-4 w-4" />}
          onClick={() => navigate('/doctor')}
        >
          Quay lại hàng đợi
        </Button>
        <EmptyState
          icon={<Stethoscope className="h-7 w-7" />}
          title="Chưa chọn lượt khám"
          description="Vui lòng chọn một bệnh nhân từ hàng đợi để bắt đầu khám lâm sàng và kê đơn."
          action={
            <Button variant="primary" onClick={() => navigate('/doctor')}>
              Mở hàng đợi khám
            </Button>
          }
        />
      </div>
    );
  }

  const vitals = selectedAppointment.nursingProcedure?.vitals;
  const checklist = selectedAppointment.nursingProcedure?.checklistData;

  return (
    <div className="space-y-5">
      {/* Patient Identity & Queue Switcher Card */}
      <div className="no-print bg-white rounded-2xl border border-[#C7D6EA] shadow-sm px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/doctor')}
            className="shrink-0"
          >
            Hàng đợi
          </Button>
          <div className="h-10 w-10 rounded-full bg-gradient-to-br from-[#1D5BB8] to-[#3B82F6] text-white flex items-center justify-center shrink-0 shadow-xs">
            <User className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-[#1D5BB8] text-white text-xs font-extrabold">
                {formatQueueNumber(selectedAppointment.queueNumber)}
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                {patient.fullName}
              </h2>
              <span className="text-xs font-mono text-slate-500">({patient.patientCode})</span>
              <AppointmentStatusBadge status={selectedAppointment.status} />
              {selectedAppointment.bhytApplied && (
                <Badge variant="blue" size="sm">
                  BHYT {selectedAppointment.bhytCoverageRate ?? 80}%
                </Badge>
              )}
              {recordStatus && (
                <Badge variant={recordStatus === 'PUBLISHED' ? 'emerald' : 'amber'} size="sm">
                  {recordStatus === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                </Badge>
              )}
              {recordStatus === 'PUBLISHED' && (
                <Badge variant="slate" size="sm">
                  <Lock className="h-3 w-3" /> Đã khóa
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Mã hẹn: <span className="font-mono font-semibold text-slate-700">{selectedAppointment.appointmentCode}</span> •{' '}
              {formatDateVN(selectedAppointment.appointmentDate)} •{' '}
              {getSessionShortLabel(selectedAppointment.session)}
              {selectedAppointment.timeSlot ? ` • Khung giờ ${selectedAppointment.timeSlot}` : ''}
            </p>
          </div>
        </div>

        {queueAppointments.length > 1 && (
          <div className="flex items-center gap-2 shrink-0">
            <select
              value={selectedAppointment.id}
              onChange={(e) =>
                navigate(`/doctor/exam/${e.target.value}?date=${queueDateParam}`)
              }
              className="h-9 max-w-[240px] px-3 rounded-xl border border-[#9FB5D0] hover:border-[#7B99BE] bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#1D5BB8]"
              title="Chuyển nhanh bệnh nhân trong hàng đợi"
            >
              {queueAppointments.map((a) => (
                <option key={a.id} value={a.id}>
                  {formatQueueNumber(a.queueNumber)} - {a.patientName}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Compact Sticky Clinical Action Bar (Fitts's Law + Law of Proximity) */}
      <div className="no-print sticky top-16 z-20 px-4 py-2.5 bg-white/95 backdrop-blur rounded-2xl border border-[#C7D6EA] shadow-sm flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 min-w-0">
          <span className="px-2 py-0.5 rounded-md bg-[#DCEAFB] text-[#15458E] font-extrabold shrink-0">
            {formatQueueNumber(selectedAppointment.queueNumber)} • {patient.fullName}
          </span>
          {existingAdmission?.status === 'ASSIGNED' ? (
            <Badge variant="emerald" size="sm">
              <BedDouble className="h-3.5 w-3.5 mr-1" />
              Nội trú: Phòng {existingAdmission.assignedRoomName} • Giường {existingAdmission.assignedBedNumber}
            </Badge>
          ) : existingAdmission?.status === 'PENDING' ? (
            <Badge variant="amber" size="sm">
              <BedDouble className="h-3.5 w-3.5 mr-1" />
              Đã chỉ định nhập viện (Chờ xếp giường)
            </Badge>
          ) : (
            <span className="hidden sm:inline-flex items-center gap-1.5 font-medium text-slate-600 truncate">
              <Stethoscope className="h-3.5 w-3.5 text-[#1D5BB8] shrink-0" />
              {selectedAppointment.departmentName}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<CalendarPlus className="h-4 w-4" />}
            onClick={() => {
              setFuIssued(null);
              const otherDoc = doctorsList.find(
                (d) => d.department?.id !== selectedAppointment.departmentId
              );
              if (otherDoc) setFuDoctorId(otherDoc.id);
              setFollowUpOpen(true);
            }}
          >
            Chuyển khoa
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Save className="h-4 w-4" />}
            loading={saving}
            disabled={recordStatus === 'PUBLISHED'}
            onClick={() => void handleSaveOrPublish(false)}
          >
            Lưu nháp
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<CheckCircle2 className="h-4 w-4" />}
            loading={publishing}
            onClick={handleRequestFinishExam}
          >
            Kết thúc ca khám
          </Button>
        </div>
      </div>

      {/* Allergy Banner (Always visible at top if patient has allergies) */}
      {patient.allergies && patient.allergies.length > 0 && (
        <Alert variant="error" title="Cảnh báo Tiền sử Dị ứng của Bệnh nhân">
          <div className="flex flex-wrap gap-2 mt-1">
            {patient.allergies.map((al, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 text-xs font-bold"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-rose-800" />
                {al.name}
                {al.severity ? ` (${al.severity})` : ''}
                {al.reaction ? ` — ${al.reaction}` : ''}
              </span>
            ))}
          </div>
        </Alert>
      )}

      {/* Real-time Drug Allergy Warning Alert */}
      {allergyWarnings.length > 0 && (
        <Alert
          variant={allergyWarnings.some((w) => w.severity === 'HIGH') ? 'error' : 'warning'}
          title={`CẢNH BÁO TƯƠNG TÁC / DỊ ỨNG THUỐC (${allergyWarnings.length})`}
        >
          <ul className="space-y-1 mt-1 list-disc list-inside text-xs">
            {allergyWarnings.map((w) => (
              <li
                key={w.medicineId}
                data-severity={w.severity}
                className={w.severity === 'HIGH' ? 'text-rose-800' : 'text-amber-800'}
              >
                <strong>{w.medicineName}</strong>{' '}
                [{w.severity === 'HIGH' ? 'NẶNG - Dị ứng' : 'TRUNG BÌNH - Chống chỉ định'}]:{' '}
                {w.message}
                {w.matchedAllergens.length > 0 && (
                  <span className="ml-1 font-semibold">
                    (Dị nguyên khớp: {w.matchedAllergens.join(', ')})
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {/* Consolidated Post-Sign & Billing Summary (calmer so Allergy banner stays visually dominant) */}
      {(digitalSignature || createdInvoices.length > 0) && (
        <div
          data-testid={digitalSignature ? 'doctor-digital-signature-banner' : undefined}
          className="rounded-2xl bg-emerald-50/50 border border-emerald-200 text-xs text-emerald-950 divide-y divide-emerald-200/80"
        >
          {digitalSignature && (
            <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileSignature className="h-4 w-4 text-emerald-700 shrink-0" />
                <span className="leading-snug">
                  <strong>Chứng thư Ký số Bác sĩ:</strong> {digitalSignature.signedByDoctorName} (
                  {digitalSignature.doctorCode}) • Serial:{' '}
                  <strong className="font-mono">{digitalSignature.certificateSerial}</strong> • Ký lúc{' '}
                  {formatDateTimeVN(digitalSignature.signedAt)}
                </span>
              </div>
              <Badge variant="emerald" size="sm">
                EMR đã khóa chỉnh sửa • Viện phí đã áp dụng BHYT
              </Badge>
            </div>
          )}
          {createdInvoices.length > 0 && (
            <div className="px-3.5 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900 shrink-0">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                Đã đồng bộ hóa đơn thanh toán:
              </span>
              {createdInvoices.map((inv) => (
                <span key={inv.id} className="font-semibold text-emerald-900/90">
                  {inv.invoiceCode} ({inv.invoiceType === 'HOSPITAL_FEE' ? 'Viện phí' : 'Đơn thuốc'}):{' '}
                  {formatCurrencyVND(inv.totalAmount)}
                  {inv.insuranceDiscount > 0
                    ? ` (Đã trừ BHYT ${formatCurrencyVND(inv.insuranceDiscount)})`
                    : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* LEFT COLUMN: Patient Profile, Vitals, History */}
        <div className="xl:col-span-4 space-y-5">
          {/* Patient Info Card with Avatar & Hospital-Wide History Button */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm">Thông tin Bệnh nhân</CardTitle>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                leftIcon={<Eye className="h-3.5 w-3.5" />}
                onClick={() => openPatientHistoryModal()}
              >
                Hồ sơ khám ({sortedPastRecords.length})
              </Button>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs sm:text-sm">
              {/* Patient Avatar + Identity Strip */}
              <div className="flex items-center gap-3 pb-3 border-b border-[#DCE6F5]">
                <div className="h-12 w-12 rounded-full bg-gradient-to-br from-[#1D5BB8] to-[#3B82F6] text-white flex items-center justify-center shrink-0 ring-2 ring-[#DCEAFB] shadow-xs">
                  <User className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-slate-900 truncate">
                    {patient.fullName}
                  </p>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">{patient.patientCode}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="text-slate-600 text-xs block">Ngày sinh</span>
                  <span className="font-semibold text-slate-800">
                    {formatDateVN(patient.dateOfBirth)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-600 text-xs block">Giới tính / Nhóm máu</span>
                  <span className="font-semibold text-slate-800">
                    {patient.gender === 'MALE'
                      ? 'Nam'
                      : patient.gender === 'FEMALE'
                        ? 'Nữ'
                        : 'Khác'}{' '}
                    • {patient.bloodType || 'Chưa rõ'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-600 text-xs block">Số điện thoại</span>
                  <span className="font-semibold text-slate-800">{patient.phone || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-600 text-xs block">Số thẻ BHYT</span>
                  <span className="font-semibold text-slate-800">
                    {patient.insuranceNumber || 'Không có'}
                  </span>
                </div>
              </div>
              {patient.chronicConditions && patient.chronicConditions.length > 0 && (
                <div className="pt-2 border-t border-[#C7D6EA]">
                  <span className="text-xs font-bold text-slate-600 block mb-1">
                    Bệnh nền mạn tính:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {patient.chronicConditions.map((c, idx) => (
                      <Badge key={idx} variant="amber" size="sm">
                        {c.name}
                        {c.diagnosedYear ? ` (${c.diagnosedYear})` : ''}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Vitals from Nurse */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm">Sinh hiệu Điều dưỡng đo</CardTitle>
              </div>
              {selectedAppointment.nursingProcedure && (
                <Badge variant="emerald" size="sm">
                  Đã tiếp nhận
                </Badge>
              )}
            </CardHeader>
            <CardContent className="p-4">
              {!vitals ? (
                <p className="text-xs text-slate-600">
                  Điều dưỡng chưa cập nhật chỉ số sinh hiệu cho lượt khám này.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                      <span className="text-slate-600 block">Huyết áp</span>
                      <span className="text-sm font-extrabold text-slate-900">
                        {vitals.bloodPressureSystolic ?? '--'}/
                        {vitals.bloodPressureDiastolic ?? '--'} mmHg
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                      <span className="text-slate-600 block">Nhịp tim</span>
                      <span className="text-sm font-extrabold text-slate-900">
                        {vitals.heartRate ?? '--'} bpm
                      </span>
                    </div>
                    <div
                      className={`p-2.5 rounded-xl border ${
                        typeof vitals.temperature === 'number' && vitals.temperature >= 38
                          ? 'bg-rose-100 border-rose-400 text-rose-900'
                          : 'bg-[#EDF3FB] border-[#C7D6EA]'
                      }`}
                    >
                      <span className="text-slate-600 block">Nhiệt độ</span>
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-sm font-extrabold ${
                            typeof vitals.temperature === 'number' && vitals.temperature >= 38
                              ? 'text-rose-900'
                              : 'text-slate-900'
                          }`}
                        >
                          {vitals.temperature ?? '--'} °C
                        </span>
                        {typeof vitals.temperature === 'number' && vitals.temperature >= 38 && (
                          <Badge variant="rose" size="sm">
                            Sốt cao
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                      <span className="text-slate-600 block">SpO2</span>
                      <span className="text-sm font-extrabold text-slate-900">
                        {vitals.spo2 ?? '--'} %
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                      <span className="text-slate-600 block">Chiều cao / Cân nặng</span>
                      <span className="text-sm font-extrabold text-slate-900">
                        {vitals.heightCm ?? '--'} cm / {vitals.weightKg ?? '--'} kg
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                      <span className="text-slate-600 block">BMI</span>
                      <span className="text-sm font-extrabold text-[#1D5BB8]">
                        {vitals.bmi ?? '--'}
                      </span>
                    </div>
                  </div>
                  {checklist && (
                    <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                      {checklist.bhytVerified && (
                        <Badge variant="blue" size="sm">
                          Đã kiểm BHYT
                        </Badge>
                      )}
                      {checklist.allergyScreened && (
                        <Badge variant="emerald" size="sm">
                          Đã sàng lọc dị ứng
                        </Badge>
                      )}
                    </div>
                  )}
                  {selectedAppointment.nursingProcedure?.triageNotes && (
                    <p className="text-xs text-slate-600 bg-amber-50/70 border border-amber-300 rounded-xl p-2.5">
                      <strong>Ghi chú điều dưỡng:</strong>{' '}
                      {selectedAppointment.nursingProcedure.triageNotes}
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Past Medical History (Hospital-wide, newest -> oldest, clickable) */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm">
                  Lịch sử Khám toàn viện ({sortedPastRecords.length})
                </CardTitle>
              </div>
              {sortedPastRecords.length > 0 && (
                <button
                  type="button"
                  onClick={() => openPatientHistoryModal()}
                  className="text-xs font-bold text-[#1D5BB8] hover:underline"
                >
                  Xem tất cả
                </button>
              )}
            </CardHeader>
            <CardContent className="p-4 space-y-2.5 max-h-80 overflow-y-auto scrollbar-thin">
              {sortedPastRecords.length === 0 ? (
                <p className="text-xs text-slate-600">Bệnh nhân chưa có hồ sơ khám trước đây.</p>
              ) : (
                sortedPastRecords.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => openPatientHistoryModal(rec.id)}
                    className="w-full text-left p-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] hover:bg-[#DCEAFB] hover:border-[#7B99BE] transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1D5BB8]">
                        {formatDateVN(rec.appointmentDate)} • {rec.departmentName}
                      </span>
                      {rec.icdCode && (
                        <Badge variant="slate" size="sm">
                          {rec.icdCode}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs font-bold text-slate-900 line-clamp-1">
                      {rec.diagnosis || 'Chưa có chẩn đoán'}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>BS. {rec.doctorName}</span>
                      <span className="text-[#1D5BB8] font-semibold">Xem chi tiết →</span>
                    </div>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: Exam Form, Labs, Prescription */}
        <div className="xl:col-span-8 space-y-5">
          {/* Clinical Examination */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <HeartPulse className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm sm:text-base">Khám lâm sàng & Chẩn đoán</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <TiptapEditor
                label="Triệu chứng cơ năng & Kết quả khám thực thể"
                placeholder="Mô tả triệu chứng bệnh nhân khai báo, tim đều, phổi trong, họng đỏ..."
                value={symptoms}
                onChange={setSymptoms}
                disabled={recordStatus === 'PUBLISHED'}
                minHeightClass="min-h-[120px]"
              />

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <div className="md:col-span-2">
                  <TiptapEditor
                    label="Chẩn đoán xác định *"
                    placeholder="Ví dụ: Viêm họng cấp, Tăng huyết áp..."
                    value={diagnosis}
                    onChange={setDiagnosis}
                    disabled={recordStatus === 'PUBLISHED'}
                    minHeightClass="min-h-[88px]"
                  />
                </div>
                <Select
                  label="Mã ICD-10"
                  value={icdCode}
                  disabled={recordStatus === 'PUBLISHED'}
                  onChange={(e) => setIcdCode(e.target.value)}
                >
                  <option value="">-- Chọn mã ICD-10 --</option>
                  {icdCode && !ICD10_OPTIONS.some((o) => o.code === icdCode) && (
                    <option value={icdCode}>{icdCode}</option>
                  )}
                  {ICD10_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <TiptapEditor
                label="Hướng điều trị & Lời dặn"
                placeholder="Uống thuốc đủ liều, tái khám sau 5 ngày hoặc khi sốt cao..."
                value={treatmentPlan}
                onChange={setTreatmentPlan}
                disabled={recordStatus === 'PUBLISHED'}
                minHeightClass="min-h-[100px]"
              />
            </CardContent>
          </Card>

          {/* Compact Inpatient Admission Banner if already requested/assigned */}
          {existingAdmission?.status === 'ASSIGNED' && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs sm:text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BedDouble className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>Đã xếp giường nội trú:</strong> Phòng {existingAdmission.assignedRoomName} •
                  Giường {existingAdmission.assignedBedNumber} ({existingAdmission.departmentName})
                </span>
              </div>
              <Badge variant="emerald" size="sm">
                Nội trú
              </Badge>
            </div>
          )}

          {/* Live 5-second Simulated Radiology & Lab Technician Banner */}
          {simulatingClsSeconds !== null && (
            <div className="rounded-2xl border border-indigo-300 bg-gradient-to-r from-indigo-50 via-sky-50 to-indigo-50 p-4 shadow-sm space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center animate-pulse shrink-0">
                    <ScanLine className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-indigo-950">
                      Kỹ thuật viên Hình ảnh y học & Xét nghiệm đang thực hiện chỉ định...
                    </p>
                    <p className="text-xs text-indigo-800">
                      Hệ thống đang mô phỏng quy trình chụp X-Quang/CT/MRI, đẩy DICOM lên Orthanc PACS & MinIO/S3 và tự trả kết quả sau{' '}
                      <strong>{Math.max(0, simulatingClsSeconds)} giây</strong>.
                    </p>
                  </div>
                </div>
                <Badge variant="violet" size="sm" dot pulse>
                  Tự trả kết quả: {Math.max(0, simulatingClsSeconds)}s
                </Badge>
              </div>
              <div className="w-full h-2 rounded-full bg-indigo-200/80 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-1000 ease-linear"
                  style={{ width: `${Math.min(100, ((5 - simulatingClsSeconds) / 5) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Lab Tests & Services */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm sm:text-base">
                  Chỉ định Cận lâm sàng & Dịch vụ
                </CardTitle>
                {selectedAppointment.clinicalStage === 'WAITING_CLS' && (
                  <Badge variant="amber" size="sm">
                    Chờ kết quả CLS
                  </Badge>
                )}
                {selectedAppointment.clinicalStage === 'CLS_READY' && (
                  <Badge variant="emerald" size="sm">
                    Đã có kết quả CLS
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => void loadWorkspace()}
                >
                  Tải kết quả CLS
                </Button>
                {labTotalAmount > 0 && (
                  <Badge variant="blue">Phí DV: {formatCurrencyVND(labTotalAmount)}</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              {selectedAppointment.clinicalStage === 'CLS_READY' && (
                <Alert variant="success" title="Đã có kết quả CLS">
                  Phòng Xét nghiệm & Chẩn đoán hình ảnh đã trả đầy đủ kết quả. Vui lòng xem chỉ số và phim chụp bên dưới.
                </Alert>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="flex-1">
                  <Select
                    value={selectedServiceToAdd}
                    onChange={(e) => setSelectedServiceToAdd(e.target.value)}
                  >
                    <option value="">-- Chọn xét nghiệm / dịch vụ cận lâm sàng --</option>
                    {servicesCatalog
                      .filter((s) => s.category !== 'CONSULTATION')
                      .map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          [{svc.code}] {svc.name} — {formatCurrencyVND(svc.unitPrice)}
                        </option>
                      ))}
                  </Select>
                </div>
                <Button
                  variant="secondary"
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={handleAddLabOrder}
                  disabled={!selectedServiceToAdd}
                >
                  Thêm chỉ định
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  leftIcon={<Send className="h-4 w-4" />}
                  loading={dispatchingCls}
                  disabled={labOrders.length === 0 || recordStatus === 'PUBLISHED'}
                  onClick={() => void handleDispatchCls()}
                >
                  Gửi phiếu chỉ định CLS
                </Button>
              </div>

              {labOrders.length === 0 ? (
                <p className="text-xs text-slate-600">
                  Chưa có chỉ định xét nghiệm / chẩn đoán hình ảnh.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {labOrders.map((order, idx) => {
                    const isImaging = isImagingLabOrder(order);
                    const matchedStudy = isImaging
                      ? findMatchingPacsStudy(order, pacsStudies)
                      : undefined;
                    return (
                      <div
                        key={`${order.serviceId || order.testName}-${idx}`}
                        className="p-3.5 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <ClipboardList className="h-4 w-4 text-[#1D5BB8]" />
                            <span className="text-sm font-bold text-slate-900">
                              {order.testName}
                            </span>
                            <Badge
                              variant={order.status === 'COMPLETED' ? 'emerald' : 'amber'}
                              size="sm"
                            >
                              {order.status === 'COMPLETED' ? 'Đã có kết quả' : 'Đã chỉ định'}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            {!isImaging && order.status === 'COMPLETED' && (
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                leftIcon={<FileCheck2 className="h-3.5 w-3.5" />}
                                onClick={() => setReportModalTarget({ order })}
                              >
                                Xem phiếu kết quả
                              </Button>
                            )}
                            {recordStatus !== 'PUBLISHED' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLabOrders((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                                title="Xóa chỉ định"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {order.metrics && order.metrics.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {order.metrics.map((m, mIdx) => (
                              <span
                                key={mIdx}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
                                  m.flag === 'HIGH' || m.flag === 'LOW'
                                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                                    : 'bg-white text-slate-700 border-slate-300'
                                }`}
                              >
                                {m.name}: <strong>{m.value}</strong>
                                {m.unit ? ` ${m.unit}` : ''}
                                {m.flag === 'HIGH' ? ' ↑ Cao' : m.flag === 'LOW' ? ' ↓ Thấp' : ''}
                              </span>
                            ))}
                          </div>
                        )}

                        {(order.imageUrl || matchedStudy) && (
                          <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-xl bg-white border border-[#C7D6EA]">
                            <img
                              src={matchedStudy?.previewUrl || order.imageUrl}
                              alt={order.imageCaption || order.testName}
                              className="h-16 w-20 object-cover rounded border border-slate-300 bg-slate-900"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {matchedStudy?.title ||
                                  order.imageCaption ||
                                  'Phim chụp chẩn đoán hình ảnh'}
                              </p>
                              {order.technicianName && (
                                <p className="text-[11px] text-slate-500">
                                  KTV thực hiện: {order.technicianName}
                                </p>
                              )}
                              {matchedStudy?.radiologistNote && (
                                <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                                  KQ: {stripHtmlPlain(matchedStudy.radiologistNote)}
                                </p>
                              )}
                            </div>
                            <Button
                              type="button"
                              size="xs"
                              variant="primary"
                              leftIcon={<ScanLine className="h-3.5 w-3.5" />}
                              onClick={() => {
                                if (matchedStudy) {
                                  setActivePacsStudy(matchedStudy);
                                } else if (order.imageUrl) {
                                  setXrayPreview({
                                    url: order.imageUrl,
                                    caption: order.imageCaption || order.testName,
                                  });
                                }
                              }}
                            >
                              PACS
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Follow-up Date Card with Calendar Widget */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <CalendarPlus className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm sm:text-base">Ngày tái khám dự kiến</CardTitle>
              </div>
              <span className="text-[11px] text-slate-500">
                Y lệnh theo dõi điều dưỡng được quản lý tại mục &quot;Bệnh nhân của tôi&quot;
              </span>
            </CardHeader>
            <CardContent className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-6">
                  <DatePickerCalendar
                    label="Chọn ngày tái khám"
                    value={followUpDate}
                    onChange={(iso) => {
                      setFollowUpDate(iso);
                      if (iso) setFuDate(iso);
                    }}
                    minDate={getTodayISODate()}
                    clearable
                    disabled={recordStatus === 'PUBLISHED'}
                    quickPresets={[5, 7, 14].map((days) => {
                      const d = new Date();
                      d.setDate(d.getDate() + days);
                      return { label: `+${days} ngày`, isoDate: d.toISOString().slice(0, 10) };
                    })}
                  />
                </div>
                <div className="sm:col-span-6 flex flex-wrap gap-2">
                  {[5, 7, 14].map((days) => (
                    <Button
                      key={days}
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={recordStatus === 'PUBLISHED'}
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + days);
                        const iso = d.toISOString().slice(0, 10);
                        setFollowUpDate(iso);
                        setFuDate(iso);
                      }}
                    >
                      +{days} ngày
                    </Button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Prescription Builder */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <Pill className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm sm:text-base">
                  Kê đơn thuốc & Kiểm tra Dị ứng Tự động
                </CardTitle>
              </div>
              <div className="flex items-center gap-2">
                {checkingAllergy && (
                  <span className="text-xs text-slate-600">Đang kiểm tra dị ứng...</span>
                )}
                <Badge variant="blue">Tổng đơn thuốc: {formatCurrencyVND(rxTotalAmount)}</Badge>
              </div>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              {/* Medicine Search Picker */}
              <div className="space-y-2">
                <Input
                  placeholder="Tìm thuốc theo tên thương mại, hoạt chất hoặc mã thuốc..."
                  value={medSearch}
                  onChange={(e) => setMedSearch(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto scrollbar-thin p-1">
                  {filteredMedicines.map((med) => {
                    const outOfStock = med.stockQuantity <= 0;
                    const hasAllergenMeta =
                      (med.contraindications?.allergens?.length || 0) > 0 ||
                      (med.contraindications?.conditions?.length || 0) > 0;
                    return (
                      <button
                        key={med.id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => handleAddMedicine(med)}
                        className="text-left p-2.5 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] hover:bg-[#DCEAFB] hover:border-[#9EC0EC] transition-all disabled:opacity-50"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-xs font-bold text-slate-900 line-clamp-1">
                            {med.name}
                          </span>
                          <Plus className="h-3.5 w-3.5 text-[#1D5BB8] shrink-0" />
                        </div>
                        <p className="text-[11px] text-slate-600 truncate">
                          {med.genericName || med.code} • {med.dosageForm || med.unit}
                        </p>
                        <div className="flex items-center justify-between mt-1.5 text-[11px]">
                          <span className="font-bold text-[#1D5BB8]">
                            {formatCurrencyVND(med.unitPrice)}/{med.unit}
                          </span>
                          <span
                            className={
                              outOfStock
                                ? 'px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 font-bold'
                                : 'px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold'
                            }
                          >
                            {outOfStock ? 'Hết hàng' : `Còn hàng (${med.stockQuantity})`}
                          </span>
                        </div>
                        {hasAllergenMeta && (
                          <p className="text-[10px] text-amber-800 mt-0.5 truncate">
                            Lưu ý: {med.contraindications.allergens?.join(', ')}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Added Rx Items */}
              {rxItems.length === 0 ? (
                <div className="text-center py-6 border border-dashed border-[#9EC0EC] rounded-xl bg-[#EDF3FB]">
                  <p className="text-xs text-slate-600">
                    Chọn thuốc từ danh mục phía trên để thêm vào đơn thuốc.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {rxItems.map((item) => {
                    const hasWarn = allergyWarnings.find(
                      (w) => w.medicineId === item.medicineId
                    );
                    const isHigh = hasWarn?.severity === 'HIGH';
                    return (
                      <div
                        key={item.medicineId}
                        data-testid={`rx-item-${item.medicineId}`}
                        data-severity={hasWarn?.severity ?? 'NONE'}
                        className={`p-3.5 rounded-xl border space-y-2.5 ${
                          !hasWarn
                            ? 'bg-white border-[#C7D6EA]'
                            : isHigh
                              ? 'bg-rose-50/70 border-rose-300'
                              : 'bg-amber-50/70 border-amber-300'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {item.medicineName}
                            </span>
                            <span className="text-xs text-slate-600">
                              ({formatCurrencyVND(item.unitPrice)}/{item.unit})
                            </span>
                            {hasWarn && (
                              <Badge variant={isHigh ? 'rose' : 'amber'} size="sm">
                                <AlertTriangle className="h-3 w-3 mr-1" />
                                {isHigh ? 'Dị ứng - Nặng' : 'Chống chỉ định - Trung bình'}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-xs sm:text-sm font-extrabold text-[#1D5BB8]">
                              {formatCurrencyVND(item.quantity * item.unitPrice)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRxItems((prev) =>
                                  prev.filter((i) => i.medicineId !== item.medicineId)
                                )
                              }
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 items-end">
                          <Input
                            label={`Liều (${item.unit}/lần)`}
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={item.dosePerTake}
                            onChange={(e) => {
                              const nextDose = Math.max(0.5, Number(e.target.value) || 0.5);
                              setRxItems((prev) =>
                                prev.map((i) =>
                                  i.medicineId === item.medicineId
                                    ? {
                                        ...i,
                                        dosePerTake: nextDose,
                                        dosage: formatDosageText(nextDose, i.timesPerDay, i.unit),
                                        quantity: computeRxQuantity(
                                          nextDose,
                                          i.timesPerDay,
                                          i.durationDays
                                        ),
                                      }
                                    : i
                                )
                              );
                            }}
                          />
                          <Input
                            label="Số lần / ngày"
                            type="number"
                            min={1}
                            max={12}
                            value={item.timesPerDay}
                            onChange={(e) => {
                              const nextTimes = Math.max(1, Math.round(Number(e.target.value) || 1));
                              setRxItems((prev) =>
                                prev.map((i) =>
                                  i.medicineId === item.medicineId
                                    ? {
                                        ...i,
                                        timesPerDay: nextTimes,
                                        frequency: `${nextTimes} lần/ngày`,
                                        dosage: formatDosageText(i.dosePerTake, nextTimes, i.unit),
                                        quantity: computeRxQuantity(
                                          i.dosePerTake,
                                          nextTimes,
                                          i.durationDays
                                        ),
                                      }
                                    : i
                                )
                              );
                            }}
                          />
                          <Input
                            label="Số ngày"
                            type="number"
                            min={1}
                            value={item.durationDays}
                            onChange={(e) => {
                              const nextDays = Math.max(1, Math.round(Number(e.target.value) || 1));
                              setRxItems((prev) =>
                                prev.map((i) =>
                                  i.medicineId === item.medicineId
                                    ? {
                                        ...i,
                                        durationDays: nextDays,
                                        quantity: computeRxQuantity(
                                          i.dosePerTake,
                                          i.timesPerDay,
                                          nextDays
                                        ),
                                      }
                                    : i
                                )
                              );
                            }}
                          />
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                              Tổng SL ({item.unit})
                            </label>
                            <div
                              className="h-10 px-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] flex items-center justify-between text-xs sm:text-sm font-extrabold text-[#1D5BB8]"
                              title={`Tự động tính: ${item.dosePerTake} × ${item.timesPerDay} × ${item.durationDays} ngày`}
                            >
                              <span>{item.quantity}</span>
                              <span className="text-[10px] font-semibold text-slate-500">
                                Tự tính
                              </span>
                            </div>
                          </div>
                          <Select
                            label="Cách dùng"
                            value={normalizeRxInstruction(item.instructions)}
                            onChange={(e) =>
                              setRxItems((prev) =>
                                prev.map((i) =>
                                  i.medicineId === item.medicineId
                                    ? { ...i, instructions: e.target.value }
                                    : i
                                )
                              )
                            }
                          >
                            {RX_INSTRUCTION_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Footer Save / Finish Exam */}
              <div className="pt-3 border-t border-[#C7D6EA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs sm:text-sm text-slate-600">
                  Tổng tiền thuốc dự kiến:{' '}
                  <strong className="text-[#1D5BB8] text-base">
                    {formatCurrencyVND(rxTotalAmount)}
                  </strong>
                  {labTotalAmount > 0 && (
                    <span className="ml-2 text-slate-600">
                      (+ {formatCurrencyVND(labTotalAmount)} dịch vụ CLS)
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    leftIcon={<Save className="h-4 w-4" />}
                    loading={saving}
                    disabled={recordStatus === 'PUBLISHED'}
                    onClick={() => void handleSaveOrPublish(false)}
                  >
                    Lưu nháp
                  </Button>
                  <Button
                    variant="primary"
                    leftIcon={<CheckCircle2 className="h-4 w-4" />}
                    loading={publishing}
                    onClick={handleRequestFinishExam}
                  >
                    Kết thúc ca khám
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Referral Modal (Chuyển chuyên khoa) */}
      <Modal
        open={followUpOpen}
        onClose={() => setFollowUpOpen(false)}
        title="Chuyển chuyên khoa"
        description={`Bệnh nhân: ${patient.fullName} (${patient.patientCode})`}
      >
        {fuIssued ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-700 mx-auto" />
              <p className="text-sm font-bold text-emerald-900">
                Đã chuyển chuyên khoa & cấp Số thứ tự thành công!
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
              <Button variant="primary" onClick={() => setFollowUpOpen(false)}>
                Đóng
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleBookFollowUp} className="space-y-4">
            <Select
              label="Bác sĩ & Chuyên khoa chuyển đến"
              value={fuDoctorId}
              onChange={(e) => setFuDoctorId(e.target.value)}
            >
              {doctorsList.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title ? `${doc.title} ` : ''}
                  {doc.fullName} — {doc.department.name}
                  {doc.room ? ` (${doc.room.name})` : ''}
                </option>
              ))}
            </Select>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DatePickerCalendar
                label="Ngày khám chuyên khoa"
                minDate={getTodayISODate()}
                value={fuDate}
                onChange={(iso) => setFuDate(iso)}
                required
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
                Lưu ý: Hệ thống sẽ tự động mở hoặc kiểm tra lịch của bác sĩ trong buổi đã chọn.
              </div>
            )}

            <Textarea
              label="Lý do chuyển chuyên khoa"
              value={fuComplaint}
              onChange={(e) => setFuComplaint(e.target.value)}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setFollowUpOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" variant="primary" loading={fuSubmitting}>
                Xác nhận chuyển khoa & Cấp STT
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Non-backdrop Floating Red Allergy Alert Popup */}
      {highAllergyWarnings.length > 0 && allergyPopupDismissedKey !== highAllergyKey && (
        <div
          data-testid="allergy-block-popup"
          role="alert"
          className="fixed bottom-5 right-5 z-40 max-w-md w-[calc(100vw-2.5rem)] p-4 rounded-2xl bg-rose-600 text-white shadow-2xl border-2 border-rose-200 animate-in fade-in slide-in-from-bottom-4 duration-150"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm">
              <ShieldAlert className="h-5 w-5 shrink-0 text-white" />
              <span>CẢNH BÁO DỊ ỨNG NGHIÊM TRỌNG — CHẶN KÊ ĐƠN</span>
            </div>
            <button
              type="button"
              onClick={() => setAllergyPopupDismissedKey(highAllergyKey)}
              className="p-1 rounded-lg hover:bg-rose-700 text-rose-100"
              aria-label="Ẩn popup cảnh báo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 space-y-1 text-xs text-rose-50">
            {highAllergyWarnings.map((w) => (
              <p key={w.medicineId}>
                • <strong>{w.medicineName}</strong> trùng khớp tiền sử dị ứng:{' '}
                <strong>{w.matchedAllergens.join(', ')}</strong>. Không được phép kê cho bệnh nhân!
              </p>
            ))}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="bg-white text-rose-700 border-white hover:bg-rose-50 font-bold"
              onClick={handleRemoveHighAllergyDrugs}
            >
              Gỡ thuốc dị ứng ngay
            </Button>
          </div>
        </div>
      )}

      {/* Hard-Blocking Red Modal if Doctor Attempts to Publish with HIGH-risk Allergy */}
      <Modal
        open={allergyBlockModalOpen}
        onClose={() => setAllergyBlockModalOpen(false)}
        title="CHẶN THAO TÁC: THUỐC TRÙNG KHỚP DỊ ỨNG NẶNG"
        description="Hệ thống an toàn thuốc nghiêm cấm ký số & công bố đơn thuốc chứa hoạt chất bệnh nhân dị ứng."
        size="md"
      >
        <div data-testid="allergy-hard-block-modal" className="space-y-4">
          <Alert variant="error" title="Phát hiện dị ứng mức độ NẶNG (HIGH)">
            <ul className="space-y-1 list-disc list-inside text-xs mt-1">
              {highAllergyWarnings.map((w) => (
                <li key={w.medicineId}>
                  <strong>{w.medicineName}</strong> — Dị nguyên khớp:{' '}
                  <strong>{w.matchedAllergens.join(', ') || 'Không rõ'}</strong>
                </li>
              ))}
            </ul>
          </Alert>
          <p className="text-xs text-slate-700">
            Vui lòng bấm <strong>Gỡ thuốc gây dị ứng ngay</strong> và đổi sang phác đồ thay thế an toàn (ví dụ: nhóm Macrolide như Azithromycin) trước khi ký số hoàn tất khám.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAllergyBlockModalOpen(false)}
            >
              Đóng
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleRemoveHighAllergyDrugs}
            >
              Gỡ thuốc gây dị ứng ngay
            </Button>
          </div>
        </div>
      </Modal>

      {/* Zoomable X-Ray Film Viewer Modal */}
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
      {/* Hospital-Wide Patient Medical Records Modal (mới nhất -> cũ nhất, bất kể BS khám) */}
      <Modal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        title={`Hồ sơ khám bệnh toàn viện — ${patient.fullName}`}
        description={`Mã BN: ${patient.patientCode} • Tổng cộng ${sortedPastRecords.length} lần khám (sắp xếp từ mới nhất đến cũ nhất)`}
        size="xl"
      >
        {sortedPastRecords.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Bệnh nhân chưa có lịch sử khám bệnh nào tại bệnh viện.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 max-h-[70vh]">
            {/* Left list: Select any visit (newest -> oldest) */}
            <div className="md:col-span-5 space-y-2 overflow-y-auto max-h-[65vh] pr-1 scrollbar-thin">
              {sortedPastRecords.map((rec, idx) => {
                const isSelected = activeHistoryRecord?.id === rec.id;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => setSelectedHistoryRecordId(rec.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-all space-y-1 ${
                      isSelected
                        ? 'bg-[#DCEAFB] border-[#1D5BB8] ring-1 ring-[#1D5BB8]/30 shadow-xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#1D5BB8]">
                        #{sortedPastRecords.length - idx} • {formatDateVN(rec.appointmentDate)}
                      </span>
                      <Badge variant={rec.status === 'PUBLISHED' ? 'emerald' : 'amber'} size="sm">
                        {rec.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                      </Badge>
                    </div>
                    <p className="text-xs font-bold text-slate-900 line-clamp-1">
                      {rec.diagnosis || 'Chưa có chẩn đoán'}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {rec.departmentName} • BS. {rec.doctorName}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Right detail pane */}
            <div className="md:col-span-7 overflow-y-auto max-h-[65vh] pr-1 scrollbar-thin">
              {activeHistoryRecord && (
                <div className="p-4 rounded-2xl border border-[#C7D6EA] bg-[#F8FBFF] space-y-3.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#DCE6F5]">
                    <div>
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-[#1D5BB8]" />
                        <span className="font-mono font-bold text-[#1D5BB8]">
                          {activeHistoryRecord.recordCode}
                        </span>
                        {activeHistoryRecord.icdCode && (
                          <Badge variant="blue" size="sm">
                            ICD: {activeHistoryRecord.icdCode}
                          </Badge>
                        )}
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 mt-1">
                        {activeHistoryRecord.diagnosis || 'Chưa cập nhật chẩn đoán'}
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Ngày khám: {formatDateVN(activeHistoryRecord.appointmentDate)} • Khoa:{' '}
                        <strong>{activeHistoryRecord.departmentName}</strong> • Bác sĩ:{' '}
                        <strong>{activeHistoryRecord.doctorName}</strong>
                      </p>
                    </div>
                  </div>

                  {activeHistoryRecord.symptoms && (
                    <div>
                      <p className="font-bold text-slate-700 mb-0.5">
                        Triệu chứng &amp; Khám thực thể:
                      </p>
                      <p className="text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200 whitespace-pre-line">
                        {stripHtmlPlain(activeHistoryRecord.symptoms)}
                      </p>
                    </div>
                  )}

                  {activeHistoryRecord.treatmentPlan && (
                    <div>
                      <p className="font-bold text-slate-700 mb-0.5">Hướng điều trị &amp; Lời dặn:</p>
                      <p className="text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200 whitespace-pre-line">
                        {stripHtmlPlain(activeHistoryRecord.treatmentPlan)}
                      </p>
                    </div>
                  )}

                  {activeHistoryRecord.specialtyResults?.labOrders &&
                    activeHistoryRecord.specialtyResults.labOrders.length > 0 && (
                      <div>
                        <p className="font-bold text-slate-700 mb-1">
                          Cận lâm sàng ({activeHistoryRecord.specialtyResults.labOrders.length}):
                        </p>
                        <div className="space-y-1.5">
                          {activeHistoryRecord.specialtyResults.labOrders.map((lo, lIdx) => (
                            <div
                              key={lIdx}
                              className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                            >
                              <span className="font-semibold text-slate-800">{lo.testName}</span>
                              <Badge
                                variant={lo.status === 'COMPLETED' ? 'emerald' : 'amber'}
                                size="sm"
                              >
                                {lo.status === 'COMPLETED' ? 'Đã có KQ' : 'Đã chỉ định'}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {activeHistoryRecord.prescription &&
                    activeHistoryRecord.prescription.items.length > 0 && (
                      <div>
                        <p className="font-bold text-slate-700 mb-1">
                          Đơn thuốc đã kê ({activeHistoryRecord.prescription.items.length} thuốc):
                        </p>
                        <div className="space-y-1">
                          {activeHistoryRecord.prescription.items.map((it, mIdx) => (
                            <div
                              key={mIdx}
                              className="p-2 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-1"
                            >
                              <span className="font-semibold text-slate-800">
                                {it.medicineName} ({it.quantity} {it.unit})
                              </span>
                              <span className="text-slate-500">
                                {it.dosage} • {it.instructions}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Finish Exam & Inpatient Admission Popup Modal */}
      <Modal
        open={finishExamModalOpen}
        onClose={() => setFinishExamModalOpen(false)}
        title="Kết thúc ca khám & Chỉ định nhập viện"
        description={`Bệnh nhân: ${patient.fullName} (${patient.patientCode})`}
        size="lg"
      >
        <div className="space-y-4">
          <Alert variant="info" title="Hoàn tất ca khám & Gửi kết quả">
            Khi xác nhận, hệ thống sẽ ký số bệnh án, tự động tạo hóa đơn thanh toán và gửi thông báo
            kết quả khám + hóa đơn tới tài khoản bệnh nhân.
          </Alert>

          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-slate-800">
              Hướng xử trí sau khám (Chỉ định nhập viện):
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAdmissionRequired(false)}
                className={`p-3 rounded-xl border text-left transition-all ${
                  !admissionRequired
                    ? 'bg-[#DCEAFB] border-[#1D5BB8] ring-1 ring-[#1D5BB8]/30'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-extrabold text-slate-900">
                  Điều trị ngoại trú (Về nhà)
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Bệnh nhân nhận kết quả, thanh toán hóa đơn và dùng thuốc theo đơn.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setAdmissionRequired(true)}
                className={`p-3 rounded-xl border text-left transition-all ${
                  admissionRequired
                    ? 'bg-amber-50 border-amber-500 ring-1 ring-amber-300'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                  <BedDouble className="h-4 w-4 text-amber-700" />
                  Chỉ định nhập viện nội trú
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Chuyển lệnh xếp giường bệnh tới Điều dưỡng &amp; theo dõi nội trú.
                </p>
              </button>
            </div>
          </div>

          {admissionRequired && existingAdmission?.status !== 'ASSIGNED' && (
            <div className="space-y-3 p-4 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Khoa nội trú tiếp nhận"
                  value={admissionDeptId}
                  onChange={(e) => setAdmissionDeptId(e.target.value)}
                >
                  {inpatientDepts.map((d) => (
                    <option key={d.departmentId} value={d.departmentId}>
                      {d.departmentName} —{' '}
                      {d.total > 0
                        ? `Còn ${d.available}/${d.total} giường trống`
                        : 'Chưa cấu hình giường'}
                    </option>
                  ))}
                </Select>

                <Select
                  label="Mức độ ưu tiên"
                  value={admissionPriority}
                  onChange={(e) => setAdmissionPriority(e.target.value as AdmissionPriority)}
                  options={[
                    { value: 'NORMAL', label: 'Thông thường (Theo dõi nội trú)' },
                    { value: 'URGENT', label: 'Khẩn cấp / Theo dõi sát' },
                  ]}
                />
              </div>

              <Textarea
                label="Lý do chỉ định nhập viện & Lưu ý bàn giao điều dưỡng"
                placeholder="Ví dụ: Cần truyền dịch, theo dõi sát dấu hiệu sinh tồn..."
                value={admissionReason}
                onChange={(e) => setAdmissionReason(e.target.value)}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFinishExamModalOpen(false)}
            >
              Hủy
            </Button>
            {recordStatus === 'PUBLISHED' && existingRecordId ? (
              <Button
                type="button"
                variant="primary"
                loading={updatingAdmission}
                leftIcon={<BedDouble className="h-4 w-4" />}
                onClick={async () => {
                  await handleUpdatePublishedAdmission();
                  setFinishExamModalOpen(false);
                }}
              >
                Cập nhật chỉ định nhập viện
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                loading={publishing}
                leftIcon={<Send className="h-4 w-4" />}
                onClick={() => void handleSaveOrPublish(true)}
              >
                Xác nhận kết thúc ca khám
              </Button>
            )}
          </div>
        </div>
      </Modal>

      {/* Interactive DICOM PACS Viewer (Cho phép BS Lâm sàng viết bản đọc riêng mà không ghi đè BS khác) */}
      <DicomPacsViewerModal
        open={Boolean(activePacsStudy)}
        study={activePacsStudy}
        canEditReport={recordStatus !== 'PUBLISHED'}
        defaultShowReportPanel
        historyStudies={pacsStudies}
        onStudyUpdated={(updated) => {
          setActivePacsStudy(updated);
          setPacsStudies((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
        }}
        onClose={() => setActivePacsStudy(null)}
      />

      {/* Official Hospital Clinical Report Form Modal (Luôn lấy dữ liệu study mới nhất từ pacsStudies) */}
      {patient && selectedAppointment && (() => {
        const liveStudy = reportModalTarget?.study
          ? pacsStudies.find((s) => s.id === reportModalTarget.study!.id) ||
            reportModalTarget.study
          : reportModalTarget?.order
            ? findMatchingPacsStudy(reportModalTarget.order, pacsStudies)
            : undefined;
        return (
          <ClinicalReportFormModal
            open={Boolean(reportModalTarget)}
            onClose={() => setReportModalTarget(null)}
            order={reportModalTarget?.order}
            study={liveStudy}
            patientContext={{
              fullName: patient.fullName,
              patientCode: patient.patientCode,
              gender: patient.gender,
              dateOfBirth: patient.dateOfBirth,
              address: patient.address,
              phone: patient.phone,
              doctorName: selectedAppointment.doctorName,
              departmentName: selectedAppointment.departmentName,
              diagnosis: stripHtmlPlain(diagnosis) || selectedAppointment.chiefComplaint,
              appointmentCode: selectedAppointment.appointmentCode,
            }}
            editable={false}
            onOpenDicomViewer={
              liveStudy
                ? () => setActivePacsStudy(liveStudy)
                : reportModalTarget?.order?.imageUrl
                  ? () => {
                      setXrayPreview({
                        url: reportModalTarget.order!.imageUrl!,
                        caption:
                          reportModalTarget.order!.imageCaption ||
                          reportModalTarget.order!.testName,
                      });
                    }
                  : undefined
            }
          />
        );
      })()}
    </div>
  );
};
