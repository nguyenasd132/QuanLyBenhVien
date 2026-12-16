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
  Clock,
  FileCheck2,
  FileImage,
  FileSignature,
  FlaskConical,
  HeartPulse,
  HardDrive,
  History,
  Layers,
  Lock,
  Pill,
  Plus,
  RefreshCw,
  Save,
  ScanLine,
  Search,
  Send,
  Server,
  ShieldAlert,
  Stethoscope,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { ApiError, doctorApi, imagingApi, publicApi } from '@/lib/api';
import {
  DicomPacsViewerModal,
  MODALITY_META,
} from '@/components/imaging/DicomPacsViewerModal';
import { ClinicalReportFormModal } from '@/components/imaging/ClinicalReportFormModal';
import { searchIcd10Catalog } from '@/lib/icd10';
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
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';

interface RxDraftItem {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  unit: string;
  unitPrice: number;
  stockQuantity: number;
  quantity: number;
  dosage: string;
  frequency: string;
  durationDays: number;
  instructions: string;
}

const QUICK_ICD10 = [
  { code: 'J20.9', label: 'Viêm phế quản cấp, không đặc hiệu' },
  { code: 'J02.9', label: 'Viêm họng cấp' },
  { code: 'J06.9', label: 'Nhiễm khuẩn hô hấp trên' },
  { code: 'I10', label: 'Tăng huyết áp vô căn' },
  { code: 'E11.9', label: 'Đái tháo đường type 2' },
  { code: 'K29.7', label: 'Viêm dạ dày' },
  { code: 'R51', label: 'Đau đầu' },
  { code: 'L20.9', label: 'Viêm da cơ địa' },
];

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
  const [icdQuery, setIcdQuery] = useState<string>('');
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

  // Nursing orders, follow-up date & digital signature
  const [nursingOrders, setNursingOrders] = useState<NursingOrderItem[]>([]);
  const [followUpDate, setFollowUpDate] = useState<string>('');
  const [digitalSignature, setDigitalSignature] = useState<DigitalSignatureDto | null>(null);
  const [customOrderTitle, setCustomOrderTitle] = useState<string>('');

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
  const [fuComplaint, setFuComplaint] = useState<string>('Tái khám theo hẹn bác sĩ');
  const [fuAvailability, setFuAvailability] = useState<ScheduleAvailabilityDto[]>([]);
  const [fuSubmitting, setFuSubmitting] = useState<boolean>(false);
  const [fuIssued, setFuIssued] = useState<AppointmentDto | null>(null);

  const populateFromRecord = useCallback((rec: MedicalRecordDto) => {
    setExistingRecordId(rec.id);
    setRecordStatus(rec.status);
    setSymptoms(rec.symptoms || '');
    setDiagnosis(rec.diagnosis || '');
    setIcdCode(rec.icdCode || '');
    setClinicalNotes(rec.clinicalNotes || '');
    setTreatmentPlan(rec.treatmentPlan || '');
    setExamFindings(rec.specialtyResults?.examFindings || '');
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
        rec.prescription.items.map((it) => ({
          medicineId: it.medicineId,
          medicineCode: it.medicineCode,
          medicineName: it.medicineName,
          unit: it.unit,
          unitPrice: Number(it.unitPrice),
          stockQuantity: 999,
          quantity: it.quantity,
          dosage: it.dosage,
          frequency: it.frequency || 'Sáng - Tối',
          durationDays: it.durationDays || 5,
          instructions: it.instructions || 'Uống sau ăn',
        }))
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
      setIcdQuery('');
      setClinicalNotes('');
      setTreatmentPlan('');
      setExamFindings('');
      setImagingNotes('');
      setLabOrders([]);
      setNursingOrders([]);
      setFollowUpDate('');
      setDigitalSignature(null);
      setCustomOrderTitle('');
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
        return prev.map((i) =>
          i.medicineId === med.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          medicineId: med.id,
          medicineCode: med.code,
          medicineName: med.name,
          unit: med.unit,
          unitPrice: Number(med.unitPrice),
          stockQuantity: med.stockQuantity,
          quantity: 10,
          dosage: '1 viên x 2 lần/ngày',
          frequency: 'Sáng - Tối',
          durationDays: 5,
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

  const icdMatches = useMemo(() => searchIcd10Catalog(icdQuery).slice(0, 8), [icdQuery]);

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

  const handleAddAntipyreticOrder = () => {
    const alreadyExists = nursingOrders.some((o) =>
      o.title.toLowerCase().includes('hạ sốt')
    );
    if (alreadyExists) {
      toast.info('Y lệnh hạ sốt theo dõi tại chỗ đã được đính kèm');
      return;
    }
    setNursingOrders((prev) => [
      ...prev,
      {
        id: `YL-${Date.now()}`,
        title: 'Uống 1 liều hạ sốt & Theo dõi tại chỗ 30 phút',
        medicationName: 'Paracetamol 500mg',
        dosage: '1 viên uống tại chỗ',
        monitoringMinutes: 30,
        instructions: 'Cho bệnh nhân uống nước ấm, đo lại thân nhiệt sau 30 phút trước khi bàn giao.',
        status: 'PENDING',
      },
    ]);
  };

  const handleSaveOrPublish = async (publish: boolean) => {
    if (!selectedAppointment) return;
    if (!diagnosis.trim()) {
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
        diagnosis: diagnosis.trim(),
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
        publish ? 'Đã công bố kết quả khám & gửi thông báo' : 'Đã lưu nháp hồ sơ bệnh án',
        publish
          ? `Tự động tạo ${res.invoices?.length || 0} hóa đơn thanh toán cho bệnh nhân.`
          : 'Bạn có thể tiếp tục cập nhật hoặc công bố sau.'
      );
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
        `Đã cấp lịch tái khám ${formatQueueNumber(created.queueNumber)}`,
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
      {/* Top Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#C7D6EA] shadow-card">
        <div className="flex items-start sm:items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/doctor')}
          >
            Hàng đợi
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg bg-[#1D5BB8] text-white text-xs font-extrabold">
                {formatQueueNumber(selectedAppointment.queueNumber)}
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                {patient.fullName}
              </h2>
              <span className="text-xs font-mono text-slate-600">({patient.patientCode})</span>
              <AppointmentStatusBadge status={selectedAppointment.status} />
              {selectedAppointment.bhytApplied && (
                <Badge variant="blue" size="sm">
                  BHYT {selectedAppointment.bhytCoverageRate ?? 80}%
                </Badge>
              )}
              {recordStatus && (
                <Badge variant={recordStatus === 'PUBLISHED' ? 'emerald' : 'amber'} size="sm">
                  {recordStatus === 'PUBLISHED' ? 'Đã công bố kết quả' : 'Bản nháp'}
                </Badge>
              )}
              {recordStatus === 'PUBLISHED' && (
                <Badge variant="slate" size="sm">
                  <Lock className="h-3 w-3" /> EMR đã khóa chỉnh sửa
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Mã hẹn: {selectedAppointment.appointmentCode} •{' '}
              {formatDateVN(selectedAppointment.appointmentDate)} •{' '}
              {getSessionShortLabel(selectedAppointment.session)}
              {selectedAppointment.timeSlot ? ` • Khung giờ ${selectedAppointment.timeSlot}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {queueAppointments.length > 1 && (
            <select
              value={selectedAppointment.id}
              onChange={(e) =>
                navigate(`/doctor/exam/${e.target.value}?date=${queueDateParam}`)
              }
              className="h-9 px-3 rounded-xl border border-[#9FB5D0] hover:border-[#7B99BE] bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#1D5BB8]"
            >
              {queueAppointments.map((a) => (
                <option key={a.id} value={a.id}>
                  {formatQueueNumber(a.queueNumber)} - {a.patientName} ({a.status})
                </option>
              ))}
            </select>
          )}
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<CalendarPlus className="h-4 w-4" />}
            onClick={() => {
              setFuIssued(null);
              setFollowUpOpen(true);
            }}
          >
            Hẹn tái khám / Chuyển khoa
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Save className="h-4 w-4" />}
            loading={saving}
            onClick={() => void handleSaveOrPublish(false)}
          >
            Lưu nháp
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Send className="h-4 w-4" />}
            loading={publishing}
            onClick={() => void handleSaveOrPublish(true)}
          >
            Công bố & Gửi kết quả • Ký số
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

      {/* Digital Signature Certificate & BHYT Summary */}
      {digitalSignature && (
        <div
          data-testid="doctor-digital-signature-banner"
          className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-300 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950"
        >
          <div className="flex items-center gap-2">
            <FileSignature className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>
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

      {/* Created invoices confirmation */}
      {createdInvoices.length > 0 && (
        <Alert variant="success" title="Đã đồng bộ hóa đơn thanh toán">
          <div className="flex flex-wrap gap-3 mt-1 text-xs">
            {createdInvoices.map((inv) => (
              <span key={inv.id} className="font-semibold">
                {inv.invoiceCode} ({inv.invoiceType === 'HOSPITAL_FEE' ? 'Viện phí' : 'Đơn thuốc'}):{' '}
                {formatCurrencyVND(inv.totalAmount)}
                {inv.insuranceDiscount > 0
                  ? ` (Đã trừ BHYT ${formatCurrencyVND(inv.insuranceDiscount)})`
                  : ''}
              </span>
            ))}
          </div>
        </Alert>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* LEFT COLUMN: Patient Profile, Vitals, History */}
        <div className="xl:col-span-4 space-y-5">
          {/* Patient Info Card */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm">Thông tin Bệnh nhân</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-2">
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

          {/* Past Medical History */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm">Lịch sử Khám bệnh ({pastRecords.length})</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5 max-h-80 overflow-y-auto scrollbar-thin">
              {pastRecords.length === 0 ? (
                <p className="text-xs text-slate-600">Bệnh nhân chưa có hồ sơ khám trước đây.</p>
              ) : (
                pastRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] space-y-1"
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
                    <p className="text-xs font-bold text-slate-900">{rec.diagnosis}</p>
                    <p className="text-[11px] text-slate-600">BS. {rec.doctorName}</p>
                  </div>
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
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Textarea
                  label="Triệu chứng cơ năng"
                  placeholder="Mô tả triệu chứng bệnh nhân khai báo..."
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                />
                <Textarea
                  label="Kết quả khám thực thể (Specialty Exam Findings)"
                  placeholder="Tim đều, phổi trong, họng đỏ..."
                  value={examFindings}
                  onChange={(e) => setExamFindings(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <Input
                    label="Chẩn đoán xác định"
                    required
                    placeholder="Ví dụ: Viêm họng cấp, Tăng huyết áp..."
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                  />
                </div>
                <Input
                  label="Mã ICD-10"
                  placeholder="VD: J02.9"
                  value={icdCode}
                  onChange={(e) => setIcdCode(e.target.value)}
                />
              </div>

              <div className="p-3 rounded-xl bg-[#F8FBFF] border border-[#C7D6EA] space-y-2">
                <Input
                  label="Tra cứu nhanh danh mục ICD-10 chuẩn (Tiếng Việt)"
                  placeholder="Tra cứu danh mục ICD-10 (VD: J20.9, Viêm phế quản)..."
                  value={icdQuery}
                  onChange={(e) => setIcdQuery(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                />
                {icdQuery.trim() && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {icdMatches.length === 0 ? (
                      <span className="text-xs text-slate-500">
                        Không tìm thấy mã ICD-10 khớp "{icdQuery}"
                      </span>
                    ) : (
                      icdMatches.map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => {
                            setIcdCode(item.code);
                            setDiagnosis(item.label);
                            setIcdQuery('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#DCEAFB] border border-[#9EC0EC] text-xs font-semibold text-[#15458E] transition-colors text-left"
                        >
                          <strong>{item.code}</strong> – {item.label}{' '}
                          <span className="text-[10px] text-slate-500">({item.group})</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-slate-600 mr-1">
                    Gợi ý nhanh ICD-10:
                  </span>
                  {QUICK_ICD10.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => {
                        setIcdCode(item.code);
                        if (!diagnosis.trim()) setDiagnosis(item.label);
                      }}
                      className="px-2 py-1 rounded-lg bg-[#EDF3FB] hover:bg-[#DCEAFB] border border-[#C7D6EA] text-[11px] font-semibold text-slate-700 hover:text-[#1D5BB8] transition-colors"
                    >
                      {item.code} • {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Textarea
                  label="Ghi chú lâm sàng & Chẩn đoán hình ảnh"
                  placeholder="Ghi nhận thêm về siêu âm, X-quang hoặc theo dõi..."
                  value={clinicalNotes}
                  onChange={(e) => setClinicalNotes(e.target.value)}
                />
                <Textarea
                  label="Hướng điều trị & Lời dặn"
                  placeholder="Uống thuốc đủ liều, tái khám sau 5 ngày hoặc khi sốt cao..."
                  value={treatmentPlan}
                  onChange={(e) => setTreatmentPlan(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Inpatient Admission Order */}
          <Card data-testid="doctor-admission-card">
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <BedDouble className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm sm:text-base">Chỉ định Nhập viện Nội trú</CardTitle>
              </div>
              {existingAdmission?.status === 'ASSIGNED' ? (
                <Badge variant="emerald" size="sm">
                  Đã xếp giường {existingAdmission.assignedBedNumber}
                </Badge>
              ) : existingAdmission?.status === 'PENDING' ? (
                <Badge variant="amber" size="sm">
                  Chờ điều dưỡng xếp phòng
                </Badge>
              ) : existingAdmission?.status === 'CANCELLED' ? (
                <Badge variant="slate" size="sm">
                  Đã hủy xếp phòng
                </Badge>
              ) : (
                <Badge variant="blue" size="sm">
                  Điều trị ngoại trú
                </Badge>
              )}
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              {existingAdmission?.status === 'ASSIGNED' ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs sm:text-sm text-emerald-900 space-y-1">
                  <p className="font-bold">
                    Bệnh nhân đã được xếp giường nội trú: Phòng {existingAdmission.assignedRoomName}{' '}
                    • Giường {existingAdmission.assignedBedNumber}
                  </p>
                  <p className="text-xs text-emerald-800">
                    Khoa: {existingAdmission.departmentName} • Hình thức:{' '}
                    {existingAdmission.assignmentMode === 'AUTO' ? 'Tự động' : 'Thủ công'}
                    {existingAdmission.assignedByName
                      ? ` • Người thực hiện: ${existingAdmission.assignedByName}`
                      : ''}
                  </p>
                  {existingAdmission.reason && (
                    <p className="text-xs text-emerald-800">Lý do: {existingAdmission.reason}</p>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setAdmissionRequired(false)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all ${
                        !admissionRequired
                          ? 'bg-[#1D5BB8] text-white border-[#1D5BB8] shadow-sm'
                          : 'bg-white text-slate-700 border-[#C7D6EA] hover:bg-[#EDF3FB]'
                      }`}
                    >
                      Điều trị ngoại trú (Không cần nhập viện)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdmissionRequired(true)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all ${
                        admissionRequired
                          ? 'bg-[#1D5BB8] text-white border-[#1D5BB8] shadow-sm'
                          : 'bg-white text-slate-700 border-[#C7D6EA] hover:bg-[#EDF3FB]'
                      }`}
                    >
                      Chỉ định nhập viện nội trú
                    </button>
                  </div>

                  {admissionRequired && (
                    <div className="space-y-3 p-4 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                          onChange={(e) =>
                            setAdmissionPriority(e.target.value as AdmissionPriority)
                          }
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

                      <p className="text-xs text-slate-600">
                        Điều dưỡng / Giám đốc sẽ nhận thông báo và xác nhận xếp phòng (thủ công
                        hoặc tự động) sau khi lưu bệnh án.
                      </p>
                    </div>
                  )}

                  {recordStatus === 'PUBLISHED' && existingRecordId && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={updatingAdmission}
                        leftIcon={<BedDouble className="h-4 w-4" />}
                        onClick={() => void handleUpdatePublishedAdmission()}
                      >
                        Cập nhật chỉ định nhập viện
                      </Button>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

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

          {/* Orthanc PACS & MinIO/S3 Imaging Studies for Active Patient */}
          {pacsStudies.length > 0 && (
            <Card className="border-indigo-200 bg-gradient-to-br from-white to-indigo-50/35">
              <CardHeader className="py-3 px-4 border-b border-indigo-100">
                <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                  <div className="flex items-center gap-2">
                    <Server className="h-4 w-4 text-indigo-600" />
                    <CardTitle className="text-sm sm:text-base">
                      Phim Chẩn đoán hình ảnh Orthanc PACS ({pacsStudies.length})
                    </CardTitle>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="violet" size="sm">DICOMweb WADO-RS</Badge>
                    <Badge variant="emerald" size="sm">MinIO/S3 Presigned</Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {pacsStudies.map((study) => {
                    const mMeta = MODALITY_META[study.modality];
                    return (
                      <div
                        key={study.id}
                        className="rounded-xl border border-[#C7D6EA] bg-white overflow-hidden flex flex-col"
                      >
                        <div className="relative h-28 bg-[#050914] flex items-center justify-center p-2">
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
                        <div className="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
                          <div>
                            <p className="text-[11px] font-mono font-bold text-[#1D5BB8]">
                              {study.studyCode} • {formatDateVN(study.capturedAt)}
                            </p>
                            <p className="text-xs font-bold text-slate-900 line-clamp-1">
                              {study.title}
                            </p>
                            {study.radiologistNote && (
                              <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
                                {study.radiologistNote}
                              </p>
                            )}
                            <p className="text-[10px] font-mono text-slate-500 truncate mt-1 inline-flex items-center gap-1">
                              <HardDrive className="h-3 w-3 text-emerald-600 shrink-0" />
                              {study.storageBucket}/{study.dicomObjectKey}
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              className="w-full"
                              leftIcon={<FileCheck2 className="h-3.5 w-3.5" />}
                              onClick={() => setReportModalTarget({ study })}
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
                  })}
                </div>
              </CardContent>
            </Card>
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
                  {labOrders.map((order, idx) => (
                    <div
                      key={`${order.serviceId || order.testName}-${idx}`}
                      className="p-3.5 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ClipboardList className="h-4 w-4 text-[#1D5BB8]" />
                          <span className="text-sm font-bold text-slate-900">{order.testName}</span>
                          <Badge
                            variant={order.status === 'COMPLETED' ? 'emerald' : 'amber'}
                            size="sm"
                          >
                            {order.status === 'COMPLETED' ? 'Đã có kết quả' : 'Đã chỉ định'}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          {order.status === 'COMPLETED' && (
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
                          <select
                            value={order.status}
                            onChange={(e) =>
                              setLabOrders((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? { ...it, status: e.target.value as 'ORDERED' | 'COMPLETED' }
                                    : it
                                )
                              )
                            }
                            className="h-8 px-2 rounded-lg border border-[#9FB5D0] hover:border-[#7B99BE] bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#1D5BB8]"
                          >
                            <option value="ORDERED">Đã chỉ định</option>
                            <option value="COMPLETED">Có kết quả</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setLabOrders((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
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

                      {order.imageUrl && (
                        <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-xl bg-white border border-[#C7D6EA]">
                          <img
                            src={order.imageUrl}
                            alt={order.imageCaption || order.testName}
                            className="h-16 w-20 object-cover rounded border border-slate-300 bg-slate-900"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {order.imageCaption || 'Phim chụp chẩn đoán hình ảnh'}
                            </p>
                            {order.technicianName && (
                              <p className="text-[11px] text-slate-500">
                                KTV thực hiện: {order.technicianName}
                              </p>
                            )}
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant="secondary"
                            leftIcon={<FileImage className="h-3.5 w-3.5" />}
                            onClick={() =>
                              setXrayPreview({
                                url: order.imageUrl!,
                                caption: order.imageCaption || order.testName,
                              })
                            }
                          >
                            Xem phim X-quang
                          </Button>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Input
                          placeholder="Kết quả (VD: 6.2)"
                          value={order.result || ''}
                          onChange={(e) =>
                            setLabOrders((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, result: e.target.value } : it
                              )
                            )
                          }
                        />
                        <Input
                          placeholder="Khoảng bình thường"
                          value={order.normalRange || ''}
                          onChange={(e) =>
                            setLabOrders((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, normalRange: e.target.value } : it
                              )
                            )
                          }
                        />
                        <Input
                          placeholder="Đơn vị / Ghi chú"
                          value={order.notes || ''}
                          onChange={(e) =>
                            setLabOrders((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, notes: e.target.value } : it
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <Input
                label="Kết luận hình ảnh (X-Quang / Siêu âm)"
                placeholder="Ghi chú tóm tắt chẩn đoán hình ảnh (nếu có)..."
                value={imagingNotes}
                onChange={(e) => setImagingNotes(e.target.value)}
              />
            </CardContent>
          </Card>

          {/* Outpatient Nursing Orders & Follow-up Date Card */}
          <Card>
            <CardHeader className="py-3.5">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm sm:text-base">
                  Y lệnh Điều dưỡng theo dõi tại chỗ & Hẹn tái khám
                </CardTitle>
              </div>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                disabled={recordStatus === 'PUBLISHED'}
                onClick={handleAddAntipyreticOrder}
              >
                + Y lệnh hạ sốt theo dõi tại chỗ 30 phút
              </Button>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              {nursingOrders.length > 0 && (
                <div className="space-y-2">
                  {nursingOrders.map((ord, idx) => (
                    <div
                      key={ord.id}
                      className="p-3 rounded-xl bg-amber-50/70 border border-amber-300 flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-900">
                          {ord.title}{' '}
                          {ord.monitoringMinutes ? (
                            <span className="text-[#15458E]">
                              ({ord.monitoringMinutes} phút)
                            </span>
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
                      {recordStatus !== 'PUBLISHED' && (
                        <button
                          type="button"
                          onClick={() =>
                            setNursingOrders((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1 rounded text-rose-600 hover:bg-rose-100"
                          aria-label="Xóa y lệnh"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-9">
                  <Input
                    label="Thêm y lệnh điều dưỡng khác (tùy chọn)"
                    placeholder="VD: Chườm ấm, uống bù điện giải Oresol..."
                    value={customOrderTitle}
                    onChange={(e) => setCustomOrderTitle(e.target.value)}
                    disabled={recordStatus === 'PUBLISHED'}
                  />
                </div>
                <div className="md:col-span-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={!customOrderTitle.trim() || recordStatus === 'PUBLISHED'}
                    onClick={() => {
                      if (!customOrderTitle.trim()) return;
                      setNursingOrders((prev) => [
                        ...prev,
                        {
                          id: `YL-${Date.now()}`,
                          title: customOrderTitle.trim(),
                          monitoringMinutes: 30,
                          status: 'PENDING',
                        },
                      ]);
                      setCustomOrderTitle('');
                    }}
                  >
                    Thêm y lệnh
                  </Button>
                </div>
              </div>

              <div className="pt-2 border-t border-[#C7D6EA] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-6">
                  <Input
                    label="Ngày tái khám dự kiến"
                    type="date"
                    min={getTodayISODate()}
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-6 flex flex-wrap gap-2">
                  {[5, 7].map((days) => (
                    <Button
                      key={days}
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + days);
                        const iso = d.toISOString().slice(0, 10);
                        setFollowUpDate(iso);
                        setFuDate(iso);
                        if (!treatmentPlan.includes(`sau ${days} ngày`)) {
                          setTreatmentPlan((prev) =>
                            prev.trim()
                              ? `${prev.trim()} • Tái khám sau ${days} ngày (${formatDateVN(iso)}).`
                              : `Uống thuốc đủ liều, tái khám sau ${days} ngày (${formatDateVN(iso)}).`
                          );
                        }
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

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <Input
                            label={`Số lượng (${item.unit})`}
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) =>
                              setRxItems((prev) =>
                                prev.map((i) =>
                                  i.medicineId === item.medicineId
                                    ? { ...i, quantity: Math.max(1, Number(e.target.value)) }
                                    : i
                                )
                              )
                            }
                          />
                          <Input
                            label="Liều dùng"
                            value={item.dosage}
                            onChange={(e) =>
                              setRxItems((prev) =>
                                prev.map((i) =>
                                  i.medicineId === item.medicineId
                                    ? { ...i, dosage: e.target.value }
                                    : i
                                )
                              )
                            }
                          />
                          <Input
                            label="Số ngày"
                            type="number"
                            min={1}
                            value={item.durationDays}
                            onChange={(e) =>
                              setRxItems((prev) =>
                                prev.map((i) =>
                                  i.medicineId === item.medicineId
                                    ? { ...i, durationDays: Math.max(1, Number(e.target.value)) }
                                    : i
                                )
                              )
                            }
                          />
                          <Input
                            label="Cách dùng"
                            value={item.instructions}
                            onChange={(e) =>
                              setRxItems((prev) =>
                                prev.map((i) =>
                                  i.medicineId === item.medicineId
                                    ? { ...i, instructions: e.target.value }
                                    : i
                                )
                              )
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <Textarea
                label="Lời dặn đơn thuốc"
                placeholder="Ghi chú thêm cho bệnh nhân khi dùng thuốc..."
                value={rxNotes}
                onChange={(e) => setRxNotes(e.target.value)}
              />

              {/* Footer Save / Publish */}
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
                    onClick={() => void handleSaveOrPublish(false)}
                  >
                    Lưu nháp
                  </Button>
                  <Button
                    variant="primary"
                    leftIcon={<FileCheck2 className="h-4 w-4" />}
                    loading={publishing}
                    onClick={() => void handleSaveOrPublish(true)}
                  >
                    Công bố kết quả & Tạo hóa đơn
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Follow-up / Referral Modal */}
      <Modal
        open={followUpOpen}
        onClose={() => setFollowUpOpen(false)}
        title="Đặt lịch Tái khám / Chuyển chuyên khoa"
        description={`Bệnh nhân: ${patient.fullName} (${patient.patientCode})`}
      >
        {fuIssued ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-700 mx-auto" />
              <p className="text-sm font-bold text-emerald-900">
                Đã đặt lịch tái khám & cấp Số thứ tự thành công!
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
              label="Bác sĩ khám / Chuyển khoa"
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
              <Input
                label="Ngày hẹn tái khám"
                type="date"
                min={getTodayISODate()}
                value={fuDate}
                onChange={(e) => setFuDate(e.target.value)}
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
              label="Nội dung tái khám / Lý do chuyển khoa"
              value={fuComplaint}
              onChange={(e) => setFuComplaint(e.target.value)}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setFollowUpOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" variant="primary" loading={fuSubmitting}>
                Xác nhận đặt lịch & Cấp STT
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
      {/* Interactive DICOM PACS Viewer */}
      <DicomPacsViewerModal
        open={Boolean(activePacsStudy)}
        study={activePacsStudy}
        onClose={() => setActivePacsStudy(null)}
      />

      {/* Official Hospital Clinical Report Form Modal */}
      {patient && selectedAppointment && (
        <ClinicalReportFormModal
          open={Boolean(reportModalTarget)}
          onClose={() => setReportModalTarget(null)}
          order={reportModalTarget?.order}
          study={reportModalTarget?.study}
          patientContext={{
            fullName: patient.fullName,
            patientCode: patient.patientCode,
            gender: patient.gender,
            dateOfBirth: patient.dateOfBirth,
            address: patient.address,
            phone: patient.phone,
            doctorName: selectedAppointment.doctorName,
            departmentName: selectedAppointment.departmentName,
            diagnosis: diagnosis || selectedAppointment.chiefComplaint,
            appointmentCode: selectedAppointment.appointmentCode,
          }}
          editable={recordStatus !== 'PUBLISHED'}
          onSaveReport={(updatedForm) => {
            const targetOrder = reportModalTarget?.order;
            const targetStudy = reportModalTarget?.study;
            if (targetOrder) {
              setLabOrders((prev) =>
                prev.map((item) =>
                  (targetOrder.id && item.id === targetOrder.id) ||
                  item.testName === targetOrder.testName
                    ? {
                        ...item,
                        reportForm: updatedForm,
                        result: updatedForm.conclusion || item.result,
                      }
                    : item
                )
              );
              setReportModalTarget((prev) =>
                prev && prev.order
                  ? {
                      ...prev,
                      order: {
                        ...prev.order,
                        reportForm: updatedForm,
                        result: updatedForm.conclusion || prev.order.result,
                      },
                    }
                  : prev
              );
            } else if (targetStudy) {
              setPacsStudies((prev) =>
                prev.map((s) =>
                  s.id === targetStudy.id
                    ? { ...s, radiologistNote: updatedForm.conclusion }
                    : s
                )
              );
            }
            if (updatedForm.conclusion) {
              setImagingNotes((prev) =>
                prev.trim() ? prev : `${targetOrder?.testName || targetStudy?.title || 'CĐHA'}: ${updatedForm.conclusion}`
              );
            }
            toast.success(
              'Đã lưu mô tả & kết luận phiếu CĐHA',
              'Bấm Lưu nháp hoặc Hoàn tất & Công bố hồ sơ để ghi xuống cơ sở dữ liệu.'
            );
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
                      setXrayPreview({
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
