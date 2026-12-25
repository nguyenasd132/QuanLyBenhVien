import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BedDouble,
  CalendarPlus,
  CheckCircle2,
  Eye,
  FileSignature,
  HeartPulse,
  Lock,
  Printer,
  Save,
  ScanLine,
  ShieldAlert,
  Stethoscope,
  User,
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
  invoiceTypeLabel,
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
  MedicalOrderDto,
  MedicineDto,
  NursingOrderItem,
  PatientSummaryDto,
  PrescriptionDto,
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
  Spinner,
  TiptapEditor,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { stripHtmlPlain } from '@/lib/text';
import { BedsideOrdersCard } from '@/components/doctor/BedsideOrdersCard';
import { PatientHistoryModal } from '@/components/doctor/PatientHistoryModal';
import { ReferralModal } from '@/components/doctor/ReferralModal';
import { AllergyAlertPopup } from '@/components/doctor/AllergyAlertPopup';
import { AllergyBlockModal } from '@/components/doctor/AllergyBlockModal';
import { XrayPreviewModal } from '@/components/doctor/XrayPreviewModal';
import { FinishExamModal } from '@/components/doctor/FinishExamModal';
import { NurseVitalsCard } from '@/components/doctor/NurseVitalsCard';
import { PastVisitsCard } from '@/components/doctor/PastVisitsCard';
import { LabOrdersCard } from '@/components/doctor/LabOrdersCard';
import { PrescriptionCard } from '@/components/doctor/PrescriptionCard';
import { PrescriptionPrintSheet } from '@/components/doctor/PrescriptionPrintSheet';
import { PrintableDocModal } from '@/components/documents/PrintableDocModal';
import { Icd10SearchField } from '@/components/doctor/Icd10SearchField';
import { type RxDraftItem, parseDosageParts, formatDosageText, computeRxQuantity, normalizeRxInstruction, findMatchingPacsStudy } from '@/components/doctor/examHelpers';

/** Chẩn đoán tạm mà backend ghi khi gửi CLS trước khi có chẩn đoán (record.service dispatchClsOrders) */
const CLS_PENDING_DIAGNOSIS = 'Đang chờ kết quả cận lâm sàng';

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
  // Bản sao id hồ sơ cho các lần lưu nháp tự động chạy nối tiếp (state có thể chưa kịp cập nhật)
  const existingRecordIdRef = useRef<string | null>(null);
  useEffect(() => {
    existingRecordIdRef.current = existingRecordId;
  }, [existingRecordId]);
  const [recordStatus, setRecordStatus] = useState<'DRAFT' | 'PUBLISHED' | null>(null);
  // Đơn thuốc của bệnh án đang mở — để in cho bệnh nhân không dùng app sau khi công bố
  const [savedPrescription, setSavedPrescription] = useState<PrescriptionDto | null>(null);
  const [printRxOpen, setPrintRxOpen] = useState<boolean>(false);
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
  // Y lệnh đã ký của lượt khám (chỉ xem) và cờ đã tải xong nháp từ máy chủ
  const [signedRecordOrders, setSignedRecordOrders] = useState<MedicalOrderDto[]>([]);
  const [recordOrdersLoaded, setRecordOrdersLoaded] = useState(false);

  /** Tải y lệnh của hồ sơ: nháp đưa vào danh sách sửa (giữ id), đã ký thì chỉ hiển thị */
  const loadRecordOrders = useCallback(async (recordId: string, patientId: string) => {
    setRecordOrdersLoaded(false);
    try {
      const res = await doctorApi.getPatientOrders(patientId);
      const mine = res.orders.filter((o) => o.medicalRecordId === recordId);
      setNursingOrders(
        mine
          .filter((o) => o.status === 'DRAFT')
          .map((o) => ({
            id: o.id,
            title: o.title,
            medicationName: o.medicationName,
            dosage: o.dose,
            monitoringMinutes: o.monitoringMinutes,
            instructions: o.instructions,
            status: 'PENDING' as const,
          }))
      );
      setSignedRecordOrders(mine.filter((o) => o.status !== 'DRAFT'));
      setRecordOrdersLoaded(true);
    } catch {
      setSignedRecordOrders([]);
    }
  }, []);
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
    setSavedPrescription(rec.prescription ?? null);
    const combinedSymptoms = [rec.symptoms, rec.specialtyResults?.examFindings]
      .filter((s) => Boolean(s && s.trim()))
      .join('\n');
    setSymptoms(combinedSymptoms);
    // Chẩn đoán tạm do hệ thống ghi khi gửi CLS lúc bác sĩ chưa nhập chẩn đoán → để trống cho bác sĩ nhập
    setDiagnosis(rec.diagnosis && rec.diagnosis !== CLS_PENDING_DIAGNOSIS ? rec.diagnosis : '');
    setIcdCode(rec.icdCode || '');
    setClinicalNotes(rec.clinicalNotes || '');
    setTreatmentPlan(rec.treatmentPlan || '');
    setExamFindings('');
    setImagingNotes(rec.specialtyResults?.imagingNotes || '');
    setLabOrders(rec.specialtyResults?.labOrders || []);
    setNursingOrders([]);
    setSignedRecordOrders([]);
    void loadRecordOrders(rec.id, rec.patientId);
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
  }, [loadRecordOrders]);

  const resetFormForAppointment = useCallback(
    (apt: AppointmentDto, deptsList?: DepartmentBedStatsDto[]) => {
      setExistingRecordId(null);
      setRecordStatus(null);
      setSavedPrescription(null);
      setSymptoms(apt.chiefComplaint || '');
      setDiagnosis('');
      setIcdCode('');
      setClinicalNotes('');
      setTreatmentPlan('');
      setExamFindings('');
      setImagingNotes('');
      setLabOrders([]);
      setNursingOrders([]);
      setSignedRecordOrders([]);
      setRecordOrdersLoaded(true);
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

  // Thêm / xóa chỉ định CLS → tự lưu nháp hồ sơ (chưa lập hóa đơn, chưa gửi khoa CLS cho tới khi bấm "Gửi phiếu")
  const labAutosaveRef = useRef(false);
  const draftSaveChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const setLabOrdersWithAutosave: React.Dispatch<React.SetStateAction<LabOrderItem[]>> = (value) => {
    labAutosaveRef.current = true;
    setLabOrders(value);
  };

  const handleAddLabOrder = () => {
    if (!selectedServiceToAdd) return;
    const svc = servicesCatalog.find((s) => s.id === selectedServiceToAdd);
    if (!svc) return;
    if (labOrders.some((o) => o.serviceId === svc.id)) {
      toast.info('Dịch vụ này đã có trong danh sách chỉ định');
      return;
    }
    labAutosaveRef.current = true;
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
      // Lưu nháp toàn bộ hồ sơ đang nhập (chẩn đoán, ICD, hướng điều trị, đơn thuốc...) trước khi gửi CLS,
      // để khi BN quay lại với kết quả, bác sĩ mở hồ sơ vẫn còn nguyên dữ liệu.
      // Chờ các lần tự lưu chỉ định CLS đang chạy xong để không tạo trùng hồ sơ
      await draftSaveChainRef.current;
      if (recordStatus !== 'PUBLISHED') {
        const draftPayload = buildRecordPayload(
          selectedAppointment,
          stripHtmlPlain(diagnosis) || CLS_PENDING_DIAGNOSIS,
          false
        );
        const draft = existingRecordIdRef.current
          ? await doctorApi.updateRecord(existingRecordIdRef.current, draftPayload)
          : await doctorApi.createRecord(draftPayload);
        existingRecordIdRef.current = draft.medicalRecord.id;
        setExistingRecordId(draft.medicalRecord.id);
        setRecordStatus(draft.medicalRecord.status);
      }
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
        // Thu tiền CLS trước: khoa CLS chỉ thực hiện sau khi bệnh nhân thanh toán tại quầy thu ngân / VietQR
        toast.info(
          'Đã gửi phiếu chỉ định CLS',
          'Bệnh nhân cần thanh toán hóa đơn dịch vụ CLS (thu ngân hoặc VietQR). Khoa CLS thực hiện và trả kết quả sau khi đã thu tiền.'
        );
        await loadWorkspace();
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

  /** Toàn bộ dữ liệu đang nhập trên form → payload lưu/kết thúc hồ sơ (dùng chung cho Lưu nháp, Kết thúc ca khám, Gửi CLS) */
  const buildRecordPayload = (apt: AppointmentDto, diagnosisText: string, publish: boolean) => {
    const orderedServiceIds = labOrders
      .map((o) => o.serviceId)
      .filter((id): id is string => Boolean(id));
    return {
      appointmentId: apt.id,
      symptoms: symptoms.trim() || undefined,
      diagnosis: diagnosisText,
      icdCode: icdCode.trim() || undefined,
      clinicalNotes: clinicalNotes.trim() || undefined,
      treatmentPlan: treatmentPlan.trim() || undefined,
      specialtyResults: {
        examFindings: examFindings.trim() || undefined,
        imagingNotes: imagingNotes.trim() || undefined,
        labOrders,
        // Gửi cả danh sách rỗng khi đã tải nháp (để xóa nháp bị bỏ); chưa tải được thì không đụng tới
        nursingOrders: nursingOrders.length > 0 || recordOrdersLoaded ? nursingOrders : undefined,
        followUpDate: followUpDate || undefined,
      },
      admissionOrder:
        existingAdmission?.status === 'ASSIGNED'
          ? undefined
          : admissionRequired
            ? {
                required: true,
                departmentId: admissionDeptId || apt.departmentId,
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
  };

  /** Lưu nháp im lặng (không thông báo thành công), xếp hàng để không tạo trùng hồ sơ khi bấm liên tục */
  const saveDraftSilently = () => {
    const apt = selectedAppointment;
    if (!apt || recordStatus === 'PUBLISHED') return;
    const payload = buildRecordPayload(apt, stripHtmlPlain(diagnosis) || CLS_PENDING_DIAGNOSIS, false);
    draftSaveChainRef.current = draftSaveChainRef.current.then(async () => {
      try {
        const res = existingRecordIdRef.current
          ? await doctorApi.updateRecord(existingRecordIdRef.current, payload)
          : await doctorApi.createRecord(payload);
        existingRecordIdRef.current = res.medicalRecord.id;
        setExistingRecordId(res.medicalRecord.id);
        setRecordStatus(res.medicalRecord.status);
      } catch (err) {
        toast.warning(
          'Chưa tự lưu được chỉ định CLS',
          err instanceof Error ? err.message : 'Bấm "Lưu nháp" để lưu lại'
        );
      }
    });
  };

  useEffect(() => {
    if (!labAutosaveRef.current) return;
    labAutosaveRef.current = false;
    saveDraftSilently();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labOrders]);

  const handleSaveOrPublish = async (publish: boolean) => {
    if (!selectedAppointment) return;
    // Lưu nháp được khi chưa có chẩn đoán (ghi tạm "Đang chờ kết quả CLS"); kết thúc ca khám thì bắt buộc
    const plainDiagnosis = stripHtmlPlain(diagnosis) || (publish ? '' : CLS_PENDING_DIAGNOSIS);
    if (!plainDiagnosis) {
      toast.warning('Thiếu chẩn đoán', 'Vui lòng nhập chẩn đoán bệnh trước khi kết thúc ca khám.');
      return;
    }
    if (publish && highAllergyWarnings.length > 0) {
      setAllergyBlockModalOpen(true);
      return;
    }
    if (publish) setPublishing(true);
    else setSaving(true);

    try {
      const payload = buildRecordPayload(selectedAppointment, plainDiagnosis, publish);

      const res = existingRecordId
        ? await doctorApi.updateRecord(existingRecordId, payload)
        : await doctorApi.createRecord(payload);

      setExistingRecordId(res.medicalRecord.id);
      setRecordStatus(res.medicalRecord.status);
      setSavedPrescription(res.medicalRecord.prescription ?? null);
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
              {recordStatus === 'PUBLISHED' && savedPrescription && savedPrescription.items.length > 0 && (
                <Button
                  variant="outline"
                  size="xs"
                  data-testid="print-prescription-btn"
                  leftIcon={<Printer className="h-3.5 w-3.5" />}
                  onClick={() => setPrintRxOpen(true)}
                >
                  In đơn thuốc
                </Button>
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
                  {inv.invoiceCode} ({invoiceTypeLabel(inv.invoiceType)}):{' '}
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
          <NurseVitalsCard
            checklist={checklist}
            selectedAppointment={selectedAppointment}
            vitals={vitals}
          />

          {/* Past Medical History (Hospital-wide, newest -> oldest, clickable) */}
          <PastVisitsCard
            openPatientHistoryModal={openPatientHistoryModal}
            sortedPastRecords={sortedPastRecords}
          />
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
                <Icd10SearchField
                  value={icdCode}
                  disabled={recordStatus === 'PUBLISHED'}
                  onChange={(code, item) => {
                    setIcdCode(code);
                    // Chẩn đoán còn trống thì điền sẵn tên bệnh theo mã vừa chọn
                    if (item && !stripHtmlPlain(diagnosis)) setDiagnosis(item.label);
                  }}
                />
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
          <LabOrdersCard
            dispatchingCls={dispatchingCls}
            handleAddLabOrder={handleAddLabOrder}
            handleDispatchCls={handleDispatchCls}
            labOrders={labOrders}
            labTotalAmount={labTotalAmount}
            loadWorkspace={loadWorkspace}
            pacsStudies={pacsStudies}
            recordStatus={recordStatus}
            selectedAppointment={selectedAppointment}
            selectedServiceToAdd={selectedServiceToAdd}
            servicesCatalog={servicesCatalog}
            setActivePacsStudy={setActivePacsStudy}
            setLabOrders={setLabOrdersWithAutosave}
            setReportModalTarget={setReportModalTarget}
            setSelectedServiceToAdd={setSelectedServiceToAdd}
            setXrayPreview={setXrayPreview}
          />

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

          {/* Y lệnh tại chỗ cho người bệnh (điều dưỡng phòng thủ thuật / lưu theo dõi thực hiện) */}
          <BedsideOrdersCard
            items={nursingOrders}
            setItems={setNursingOrders}
            signedOrders={signedRecordOrders}
            locked={recordStatus === 'PUBLISHED'}
          />

          {/* Prescription Builder */}
          <PrescriptionCard
            allergyWarnings={allergyWarnings}
            checkingAllergy={checkingAllergy}
            filteredMedicines={filteredMedicines}
            handleAddMedicine={handleAddMedicine}
            handleRequestFinishExam={handleRequestFinishExam}
            handleSaveOrPublish={handleSaveOrPublish}
            labTotalAmount={labTotalAmount}
            medSearch={medSearch}
            publishing={publishing}
            recordStatus={recordStatus}
            rxItems={rxItems}
            rxTotalAmount={rxTotalAmount}
            saving={saving}
            setMedSearch={setMedSearch}
            setRxItems={setRxItems}
          />
        </div>
      </div>

      {/* Referral Modal (Chuyển chuyên khoa) */}
      <ReferralModal
        doctorsList={doctorsList}
        followUpOpen={followUpOpen}
        fuAvailability={fuAvailability}
        fuComplaint={fuComplaint}
        fuDate={fuDate}
        fuDoctorId={fuDoctorId}
        fuIssued={fuIssued}
        fuSession={fuSession}
        fuSubmitting={fuSubmitting}
        handleBookFollowUp={handleBookFollowUp}
        patient={patient}
        setFollowUpOpen={setFollowUpOpen}
        setFuComplaint={setFuComplaint}
        setFuDate={setFuDate}
        setFuDoctorId={setFuDoctorId}
        setFuSession={setFuSession}
      />

      {/* Non-backdrop Floating Red Allergy Alert Popup */}
      {highAllergyWarnings.length > 0 && allergyPopupDismissedKey !== highAllergyKey && (
        <AllergyAlertPopup
          handleRemoveHighAllergyDrugs={handleRemoveHighAllergyDrugs}
          highAllergyKey={highAllergyKey}
          highAllergyWarnings={highAllergyWarnings}
          setAllergyPopupDismissedKey={setAllergyPopupDismissedKey}
        />
      )}

      {/* Hard-Blocking Red Modal if Doctor Attempts to Publish with HIGH-risk Allergy */}
      <AllergyBlockModal
        allergyBlockModalOpen={allergyBlockModalOpen}
        handleRemoveHighAllergyDrugs={handleRemoveHighAllergyDrugs}
        highAllergyWarnings={highAllergyWarnings}
        setAllergyBlockModalOpen={setAllergyBlockModalOpen}
      />

      {/* Zoomable X-Ray Film Viewer Modal */}
      <XrayPreviewModal
        setXrayPreview={setXrayPreview}
        xrayPreview={xrayPreview}
      />
      {/* Hospital-Wide Patient Medical Records Modal (mới nhất -> cũ nhất, bất kể BS khám) */}
      <PatientHistoryModal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        patientName={patient.fullName}
        patientCode={patient.patientCode}
        records={sortedPastRecords}
        activeRecord={activeHistoryRecord}
        onSelectRecord={setSelectedHistoryRecordId}
      />

      {/* Finish Exam & Inpatient Admission Popup Modal */}
      <FinishExamModal
        admissionDeptId={admissionDeptId}
        admissionPriority={admissionPriority}
        admissionReason={admissionReason}
        admissionRequired={admissionRequired}
        existingAdmission={existingAdmission}
        existingRecordId={existingRecordId}
        finishExamModalOpen={finishExamModalOpen}
        handleSaveOrPublish={handleSaveOrPublish}
        handleUpdatePublishedAdmission={handleUpdatePublishedAdmission}
        inpatientDepts={inpatientDepts}
        patient={patient}
        publishing={publishing}
        recordStatus={recordStatus}
        setAdmissionDeptId={setAdmissionDeptId}
        setAdmissionPriority={setAdmissionPriority}
        setAdmissionReason={setAdmissionReason}
        setAdmissionRequired={setAdmissionRequired}
        setFinishExamModalOpen={setFinishExamModalOpen}
        updatingAdmission={updatingAdmission}
      />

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

      {savedPrescription && (
        <PrintableDocModal
          open={printRxOpen}
          onClose={() => setPrintRxOpen(false)}
          title={`Đơn thuốc ${savedPrescription.prescriptionCode}`}
        >
          <PrescriptionPrintSheet prescription={savedPrescription} />
        </PrintableDocModal>
      )}
    </div>
  );
};
