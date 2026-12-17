import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  HeartPulse,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Printer,
} from 'lucide-react';
import { apiClient, nurseApi, publicApi } from '@/lib/api';
import {
  formatDateVN,
  formatQueueNumber,
  getSessionShortLabel,
  getTodayISODate,
} from '@/lib/format';
import type {
  AllergyItem,
  AppointmentDto,
  AppointmentStatus,
  ChecklistData,
  ClinicLoadDto,
  DoctorDto,
  Gender,
  PatientSummaryDto,
  SessionType,
  VitalsData,
} from '@/types';
import {
  Alert,
  AppointmentStatusBadge,
  Badge,
  BookingTypeBadge,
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
  TiptapEditor,
  useToast,
} from '@/components/ui';

const COMMON_ALLERGENS: Array<{ name: string; group: string }> = [
  { name: 'Penicillin', group: 'Kháng sinh Beta-lactam' },
  { name: 'Amoxicillin', group: 'Kháng sinh Beta-lactam' },
  { name: 'Ampicillin', group: 'Kháng sinh Beta-lactam' },
  { name: 'Cephalosporin / Cefalexin', group: 'Kháng sinh Cephalosporin' },
  { name: 'Ceftriaxone', group: 'Kháng sinh Cephalosporin' },
  { name: 'Sulfonamide (Sulfa / Co-trimoxazole)', group: 'Kháng sinh Sulfamid' },
  { name: 'Azithromycin / Erythromycin', group: 'Kháng sinh Macrolid' },
  { name: 'Ciprofloxacin / Levofloxacin', group: 'Kháng sinh Quinolon' },
  { name: 'Aspirin', group: 'NSAID / Giảm đau' },
  { name: 'Ibuprofen', group: 'NSAID / Giảm đau' },
  { name: 'Diclofenac', group: 'NSAID / Giảm đau' },
  { name: 'Paracetamol (Acetaminophen)', group: 'Giảm đau / Hạ sốt' },
  { name: 'Codein / Tramadol', group: 'Giảm đau Opioid' },
  { name: 'Lidocain / Thuốc gây tê', group: 'Gây tê cục bộ' },
  { name: 'Thuốc cản quang chứa Iod', group: 'CĐHA / CT cản quang' },
  { name: 'Hải sản giáp xác (Tôm, Cua)', group: 'Dị ứng thực phẩm' },
  { name: 'Đậu phộng / Hạt cây', group: 'Dị ứng thực phẩm' },
  { name: 'Latex (Cao su găng tay)', group: 'Dị ứng vật tư y tế' },
];

const SPECIAL_HISTORY_TAGS = [
  'Tăng huyết áp',
  'Đái tháo đường',
  'Bệnh tim mạch',
  'Hen phế quản / COPD',
  'Đang mang thai / Cho con bú',
  'Người cao tuổi (>75t)',
];

const DEFAULT_CHECKLIST_ITEMS = [
  'Đã đối chiếu CCCD / Giấy tờ tùy thân',
  'Đã kiểm tra thẻ BHYT / Quyền lợi bảo hiểm',
  'Đã sàng lọc tiền sử dị ứng & bệnh nền',
  'Đã hướng dẫn số thứ tự & phòng khám',
];

const NURSE_STAGE_BADGES: Record<string, { label: string; variant: 'blue' | 'amber' | 'violet' | 'emerald' }> = {
  PENDING_RECEPTION: { label: 'Chờ tiếp nhận', variant: 'blue' },
  SCREENING: { label: 'Đang sàng lọc', variant: 'amber' },
  WAITING_DOCTOR: { label: 'Chờ khám', variant: 'violet' },
  WAITING_CLS: { label: 'Chờ kết quả CLS', variant: 'amber' },
  CLS_READY: { label: 'Đã có kết quả CLS', variant: 'emerald' },
  WAITING_PAYMENT_ORDERS: { label: 'Chờ thanh toán & Thực hiện y lệnh', variant: 'amber' },
  COMPLETED: { label: 'Hoàn tất', variant: 'emerald' },
};

export const NurseReceptionPage: React.FC = () => {
  const toast = useToast();

  const [selectedDate, setSelectedDate] = useState<string>(getTodayISODate());
  const [sessionFilter, setSessionFilter] = useState<'ALL' | SessionType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AppointmentStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [doctors, setDoctors] = useState<DoctorDto[]>([]);
  const [clinicsLoad, setClinicsLoad] = useState<ClinicLoadDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Quick check-in by code or STT
  const [checkInCode, setCheckInCode] = useState<string>('');
  const [checkInStt, setCheckInStt] = useState<string>('');
  const [checkInDoctorId, setCheckInDoctorId] = useState<string>('');
  const [checkInSession, setCheckInSession] = useState<SessionType>('MORNING');
  const [checkingInLookup, setCheckingInLookup] = useState<boolean>(false);

  // QR Scanner Modal
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [qrInput, setQrInput] = useState<string>('');
  const [qrScanning, setQrScanning] = useState<boolean>(false);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Walk-in Modal
  const [walkInOpen, setWalkInOpen] = useState<boolean>(false);
  const [walkInMode, setWalkInMode] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [patientSearch, setPatientSearch] = useState<string>('');
  const [patientResults, setPatientResults] = useState<PatientSummaryDto[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [newFullName, setNewFullName] = useState<string>('');
  const [newPhone, setNewPhone] = useState<string>('');
  const [newDob, setNewDob] = useState<string>('');
  const [newGender, setNewGender] = useState<Gender>('MALE');
  const [walkInDoctorId, setWalkInDoctorId] = useState<string>('');
  const [walkInDate, setWalkInDate] = useState<string>(getTodayISODate());
  const [walkInSession, setWalkInSession] = useState<SessionType>('MORNING');
  const [walkInPriority, setWalkInPriority] = useState<boolean>(false);
  const [walkInComplaint, setWalkInComplaint] = useState<string>('');
  const [walkInSubmitting, setWalkInSubmitting] = useState<boolean>(false);

  // Triage Vitals & Checklist Modal
  const [triageApt, setTriageApt] = useState<AppointmentDto | null>(null);
  const [vitals, setVitals] = useState<VitalsData>({
    bloodPressureSystolic: 120,
    bloodPressureDiastolic: 80,
    heartRate: 76,
    temperature: 36.8,
    spo2: 98,
    respiratoryRate: 18,
    heightCm: 165,
    weightKg: 60,
  });
  const [checklist, setChecklist] = useState<ChecklistData>({
    bhytVerified: true,
    identityVerified: true,
    allergyScreened: true,
    consentSigned: true,
    items: DEFAULT_CHECKLIST_ITEMS.map((label) => ({ label, checked: true })),
  });
  const [triageNotes, setTriageNotes] = useState<string>('');
  const [triageAllergies, setTriageAllergies] = useState<AllergyItem[]>([]);
  const [newAllergyName, setNewAllergyName] = useState<string>('');
  const [newAllergyReaction, setNewAllergyReaction] = useState<string>('');
  const [allergyDropdownOpen, setAllergyDropdownOpen] = useState<boolean>(false);
  const [targetDoctorId, setTargetDoctorId] = useState<string>('');
  const [routingDepartmentFilter, setRoutingDepartmentFilter] = useState<string>('ALL');
  const [savingTriage, setSavingTriage] = useState<boolean>(false);

  // Additional real-world nursing triage fields
  const [triagePriority, setTriagePriority] = useState<'ROUTINE' | 'PRIORITY' | 'EMERGENCY'>('ROUTINE');
  const [chiefComplaint, setChiefComplaint] = useState<string>('');
  const [painScore, setPainScore] = useState<number>(0);
  const [consciousness, setConsciousness] = useState<'ALERT' | 'VOICE' | 'PAIN' | 'UNRESPONSIVE'>('ALERT');
  const [bloodGlucose, setBloodGlucose] = useState<string>('');
  const [medicalHistoryTags, setMedicalHistoryTags] = useState<string[]>([]);

  // Patient list pagination (max 10 per page) & Clinic Direction modal
  const [patientPage, setPatientPage] = useState<number>(1);
  const PATIENT_PAGE_SIZE = 10;
  const [directionApt, setDirectionApt] = useState<AppointmentDto | null>(null);
  const [sentDirectionIds, setSentDirectionIds] = useState<Record<string, boolean>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [apts, docs, clinics] = await Promise.all([
        nurseApi.getAppointments({
          date: selectedDate,
          session: sessionFilter === 'ALL' ? undefined : sessionFilter,
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          search: searchQuery.trim() || undefined,
        }),
        publicApi.getDoctors(),
        nurseApi
          .getClinicsLoad({
            date: selectedDate,
            session: sessionFilter === 'ALL' ? undefined : sessionFilter,
          })
          .catch(() => [] as ClinicLoadDto[]),
      ]);
      setAppointments(apts);
      setDoctors(docs);
      setClinicsLoad(clinics);
      if (docs.length > 0 && !checkInDoctorId) {
        setCheckInDoctorId(docs[0].id);
        setWalkInDoctorId(docs[0].id);
      }
    } catch (err) {
      toast.error(
        'Không thể tải danh sách tiếp nhận',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedDate, sessionFilter, statusFilter, searchQuery, checkInDoctorId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Search existing patients inside walk-in modal
  useEffect(() => {
    if (!walkInOpen || walkInMode !== 'EXISTING') return;
    let cancelled = false;
    const fetchPatients = async () => {
      try {
        const res = await nurseApi.getPatients(patientSearch.trim() || undefined);
        if (!cancelled) {
          setPatientResults(res);
          if (res.length > 0 && !selectedPatientId) {
            setSelectedPatientId(res[0].id);
          }
        }
      } catch {
        // ignore
      }
    };
    void fetchPatients();
    return () => {
      cancelled = true;
    };
  }, [walkInOpen, walkInMode, patientSearch, selectedPatientId]);

  const computedBmi = useMemo(() => {
    const h = Number(vitals.heightCm);
    const w = Number(vitals.weightKg);
    if (!h || !w || h <= 0) return undefined;
    const hm = h / 100;
    return Number((w / (hm * hm)).toFixed(1));
  }, [vitals.heightCm, vitals.weightKg]);

  const handleQuickCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInCode.trim() && !checkInStt.trim()) {
      toast.warning('Nhập mã hẹn hoặc STT để check-in');
      return;
    }
    setCheckingInLookup(true);
    try {
      const updated = await nurseApi.checkInLookup(
        checkInCode.trim()
          ? { appointmentCode: checkInCode.trim() }
          : {
              queueNumber: Number(checkInStt),
              doctorId: checkInDoctorId,
              date: selectedDate,
              session: checkInSession,
            }
      );
      toast.success(
        `Đã check-in thành công ${formatQueueNumber(updated.queueNumber)}`,
        `Bệnh nhân ${updated.patientName} • ${updated.doctorName}`
      );
      setCheckInCode('');
      setCheckInStt('');
      await loadData();
    } catch (err) {
      toast.error(
        'Check-in thất bại',
        err instanceof Error ? err.message : 'Không tìm thấy lịch hẹn phù hợp'
      );
    } finally {
      setCheckingInLookup(false);
    }
  };

  const handleCheckInRow = async (apt: AppointmentDto) => {
    setBusyId(apt.id);
    try {
      await nurseApi.checkInById(apt.id);
      toast.success(
        `Đã check-in ${formatQueueNumber(apt.queueNumber)}`,
        `${apt.patientName} (${apt.patientCode})`
      );
      await loadData();
    } catch (err) {
      toast.error(
        'Không thể check-in',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (walkInMode === 'EXISTING' && !selectedPatientId) {
      toast.warning('Vui lòng chọn bệnh nhân');
      return;
    }
    if (walkInMode === 'NEW' && !newFullName.trim()) {
      toast.warning('Vui lòng nhập họ tên bệnh nhân');
      return;
    }
    setWalkInSubmitting(true);
    try {
      const created =
        walkInMode === 'EXISTING'
          ? await nurseApi.createWalkIn({
              patientId: selectedPatientId,
              doctorId: walkInDoctorId,
              date: walkInDate,
              session: walkInSession,
              isPriority: walkInPriority,
              chiefComplaint: walkInComplaint.trim() || undefined,
            })
          : await apiClient.post<AppointmentDto>('/nurse/appointments/walk-in', {
              newPatient: {
                fullName: newFullName.trim(),
                phone: newPhone.trim() || undefined,
                dateOfBirth: newDob || undefined,
                gender: newGender,
              },
              doctorId: walkInDoctorId,
              date: walkInDate,
              session: walkInSession,
              isPriority: walkInPriority,
              chiefComplaint: walkInComplaint.trim() || undefined,
              autoCheckIn: true,
            });
      toast.success(
        `Đã tiếp nhận Walk-in • Cấp STT ${formatQueueNumber(created.queueNumber)}`,
        `${created.patientName} • ${created.doctorName} (${created.estimatedTime})`
      );
      setWalkInOpen(false);
      setNewFullName('');
      setNewPhone('');
      setWalkInComplaint('');
      setWalkInPriority(false);
      await loadData();
    } catch (err) {
      toast.error(
        'Tiếp nhận Walk-in thất bại',
        err instanceof Error ? err.message : 'Vui lòng kiểm tra lịch bác sĩ'
      );
    } finally {
      setWalkInSubmitting(false);
    }
  };

  const stopCameraScanner = useCallback(() => {
    setCameraActive(false);
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!qrModalOpen) {
      stopCameraScanner();
    }
  }, [qrModalOpen, stopCameraScanner]);

  const handleQrCheckInSubmit = async (rawQr?: string) => {
    const val = (rawQr ?? qrInput).trim();
    if (!val) {
      toast.warning('Nhập hoặc quét mã QR / mã hồ sơ');
      return;
    }
    let extractedCode = val;
    if (val.startsWith('{')) {
      try {
        const parsed = JSON.parse(val) as { code?: string; appointmentCode?: string };
        extractedCode = parsed.appointmentCode || parsed.code || val;
      } catch {
        extractedCode = val;
      }
    }
    extractedCode = extractedCode.replace(/^#/, '').trim();
    setQrScanning(true);
    try {
      const updated = await nurseApi.checkInLookup({ appointmentCode: extractedCode });
      toast.success(
        `Đã quét QR & tiếp nhận (${formatQueueNumber(updated.queueNumber)})`,
        `BN ${updated.patientName} — Trạng thái: Đang sàng lọc`
      );
      setQrModalOpen(false);
      setQrInput('');
      await loadData();
      openTriageModal(updated);
    } catch (err) {
      toast.error(
        'Không tìm thấy hồ sơ từ mã QR',
        err instanceof Error ? err.message : 'Vui lòng kiểm tra lại mã hồ sơ'
      );
    } finally {
      setQrScanning(false);
    }
  };

  const handleStartCameraScanner = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Trình duyệt không hỗ trợ camera. Hãy nhập hoặc dán mã QR bên dưới.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const BarcodeDetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
        };
      }).BarcodeDetector;
      if (BarcodeDetectorCtor && videoRef.current) {
        const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
        const scanTick = async () => {
          if (!videoRef.current || !videoRef.current.srcObject) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0 && barcodes[0].rawValue) {
              stopCameraScanner();
              setQrInput(barcodes[0].rawValue);
              await handleQrCheckInSubmit(barcodes[0].rawValue);
              return;
            }
          } catch {
            // continue polling frames
          }
          requestAnimationFrame(() => {
            void scanTick();
          });
        };
        requestAnimationFrame(() => {
          void scanTick();
        });
      }
    } catch {
      setCameraError('Không thể truy cập camera hoặc bị từ chối quyền. Dùng ô nhập mã QR mô phỏng bên dưới.');
      setCameraActive(false);
    }
  };

  const openTriageModal = (apt: AppointmentDto) => {
    setTriageApt(apt);
    setTriageAllergies(apt.patientAllergies || []);
    setNewAllergyName('');
    setNewAllergyReaction('');
    setAllergyDropdownOpen(false);
    setTargetDoctorId(apt.doctorId);
    setRoutingDepartmentFilter('ALL');
    setTriagePriority(apt.isPriority ? 'PRIORITY' : 'ROUTINE');
    setChiefComplaint(apt.chiefComplaint || '');
    setPainScore(0);
    setConsciousness('ALERT');
    setBloodGlucose('');
    setMedicalHistoryTags([]);
    if (apt.nursingProcedure) {
      setVitals({
        bloodPressureSystolic: apt.nursingProcedure.vitals.bloodPressureSystolic ?? 120,
        bloodPressureDiastolic: apt.nursingProcedure.vitals.bloodPressureDiastolic ?? 80,
        heartRate: apt.nursingProcedure.vitals.heartRate ?? 76,
        temperature: apt.nursingProcedure.vitals.temperature ?? 36.8,
        spo2: apt.nursingProcedure.vitals.spo2 ?? 98,
        respiratoryRate: apt.nursingProcedure.vitals.respiratoryRate ?? 18,
        heightCm: apt.nursingProcedure.vitals.heightCm ?? 165,
        weightKg: apt.nursingProcedure.vitals.weightKg ?? 60,
      });
      setChecklist({
        bhytVerified: apt.nursingProcedure.checklistData.bhytVerified ?? true,
        identityVerified: apt.nursingProcedure.checklistData.identityVerified ?? true,
        allergyScreened: apt.nursingProcedure.checklistData.allergyScreened ?? true,
        consentSigned: apt.nursingProcedure.checklistData.consentSigned ?? true,
        items:
          apt.nursingProcedure.checklistData.items &&
          apt.nursingProcedure.checklistData.items.length > 0
            ? apt.nursingProcedure.checklistData.items
            : DEFAULT_CHECKLIST_ITEMS.map((label) => ({ label, checked: true })),
      });
      setTriageNotes(apt.nursingProcedure.triageNotes || '');
    } else {
      setVitals({
        bloodPressureSystolic: 120,
        bloodPressureDiastolic: 80,
        heartRate: 76,
        temperature: 36.8,
        spo2: 98,
        respiratoryRate: 18,
        heightCm: 165,
        weightKg: 60,
      });
      setChecklist({
        bhytVerified: true,
        identityVerified: true,
        allergyScreened: true,
        consentSigned: true,
        items: DEFAULT_CHECKLIST_ITEMS.map((label) => ({ label, checked: true })),
      });
      setTriageNotes('');
    }
  };

  const handleSaveTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!triageApt) return;
    setSavingTriage(true);
    try {
      const doctorChanged = Boolean(targetDoctorId && targetDoctorId !== triageApt.doctorId);
      const priorityLabel =
        triagePriority === 'EMERGENCY'
          ? 'Cấp cứu (Đỏ)'
          : triagePriority === 'PRIORITY'
            ? 'Ưu tiên (Vàng)'
            : 'Thường quy (Xanh)';
      const consciousnessLabel =
        consciousness === 'ALERT'
          ? 'Tỉnh táo (A)'
          : consciousness === 'VOICE'
            ? 'Đáp ứng lời nói (V)'
            : consciousness === 'PAIN'
              ? 'Đáp ứng đau (P)'
              : 'Hôn mê (U)';
      const triageMetaParts = [
        `Phân loại: ${priorityLabel}`,
        chiefComplaint.trim() ? `Lý do khám: ${chiefComplaint.trim()}` : '',
        `Ý thức: ${consciousnessLabel}`,
        `Điểm đau VAS: ${painScore}/10`,
        bloodGlucose.trim() ? `Đường huyết mao mạch: ${bloodGlucose.trim()} mmol/L` : '',
        medicalHistoryTags.length > 0 ? `Bệnh nền/Đặc biệt: ${medicalHistoryTags.join(', ')}` : '',
      ].filter(Boolean);
      const plainTriageNote = triageNotes.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const combinedTriageNotes = [
        triageMetaParts.join(' • '),
        plainTriageNote ? `Ghi chú ĐD: ${plainTriageNote}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const saved = await nurseApi.saveProcedure({
        appointmentId: triageApt.id,
        vitals: {
          ...vitals,
          bmi: computedBmi,
        },
        checklistData: checklist,
        triageNotes: combinedTriageNotes || undefined,
        allergies: triageAllergies,
        targetDoctorId: doctorChanged ? targetDoctorId : undefined,
      });
      if (saved.routedAppointment) {
        toast.success(
          'Đã lưu sinh hiệu & Chuyển phòng khám',
          `BN ${triageApt.patientName} chuyển sang ${
            saved.routedAppointment.roomName || 'Phòng khám'
          } – ${saved.routedAppointment.doctorName} (Vị trí chờ: số ${
            saved.routedAppointment.waitingPosition
          })`
        );
      } else {
        toast.success(
          'Đã lưu chỉ số sinh hiệu & thủ tục BHYT',
          `Bệnh nhân ${triageApt.patientName} (${formatQueueNumber(triageApt.queueNumber)})`
        );
      }
      setTriageApt(null);
      await loadData();
    } catch (err) {
      toast.error(
        'Lưu sinh hiệu thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSavingTriage(false);
    }
  };

  const sortedAppointments = useMemo(() => {
    return [...appointments].sort((a, b) => {
      if (a.isPriority !== b.isPriority) return a.isPriority ? -1 : 1;
      return a.queueNumber - b.queueNumber;
    });
  }, [appointments]);

  const totalPatientPages = Math.max(1, Math.ceil(sortedAppointments.length / PATIENT_PAGE_SIZE));
  const safePatientPage = Math.min(patientPage, totalPatientPages);
  const pagedAppointments = useMemo(() => {
    const start = (safePatientPage - 1) * PATIENT_PAGE_SIZE;
    return sortedAppointments.slice(start, start + PATIENT_PAGE_SIZE);
  }, [sortedAppointments, safePatientPage]);

  const routingOptions = useMemo(() => {
    return clinicsLoad.length > 0
      ? clinicsLoad.map((c) => ({
          doctorId: c.doctorId,
          departmentName: c.departmentName,
          label: `${c.roomName || 'Phòng khám'} – ${
            c.doctorTitle ? `${c.doctorTitle} ` : ''
          }${c.doctorName} (${c.departmentName} • đang có ${c.waitingCount} người chờ)`,
        }))
      : doctors.map((d) => ({
          doctorId: d.id,
          departmentName: d.department.name,
          label: `${d.room?.name || 'Phòng khám'} – ${
            d.title ? `${d.title} ` : ''
          }${d.fullName} (${d.department.name})`,
        }));
  }, [clinicsLoad, doctors]);

  const routingDepartments = useMemo(() => {
    const set = new Set<string>();
    routingOptions.forEach((opt) => {
      if (opt.departmentName) set.add(opt.departmentName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [routingOptions]);

  const filteredRoutingOptions = useMemo(() => {
    if (routingDepartmentFilter === 'ALL') return routingOptions;
    return routingOptions.filter((opt) => opt.departmentName === routingDepartmentFilter);
  }, [routingOptions, routingDepartmentFilter]);

  const matchedAllergens = useMemo(() => {
    const q = newAllergyName.trim().toLowerCase();
    if (!q) return COMMON_ALLERGENS.slice(0, 8);
    return COMMON_ALLERGENS.filter(
      (item) =>
        item.name.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [newAllergyName]);

  const counts = useMemo(() => {
    return {
      total: appointments.length,
      booked: appointments.filter((a) => a.status === 'BOOKED').length,
      checkedIn: appointments.filter((a) => a.status === 'CHECKED_IN').length,
      triaged: appointments.filter((a) => a.hasNursingProcedure).length,
    };
  }, [appointments]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Tiếp nhận Bệnh nhân & Đo sinh hiệu
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Check-in lịch hẹn online, tiếp nhận bệnh nhân Walk-in (tự động cấp STT) và ghi nhận
            sinh hiệu ban đầu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-white border border-[#9FB5D0] hover:border-[#7B99BE] rounded-xl px-3 h-10">
            <Calendar className="h-4 w-4 text-[#1D5BB8]" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="text-xs sm:text-sm font-semibold text-slate-800 bg-transparent focus:outline-none"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadData()}
          >
            Làm mới
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<UserPlus className="h-4 w-4" />}
            onClick={() => {
              setWalkInDate(selectedDate);
              setWalkInOpen(true);
            }}
          >
            Đăng ký Walk-in
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card padding="sm">
          <p className="text-xs font-semibold text-slate-600">Tổng lượt ngày {formatDateVN(selectedDate)}</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{counts.total}</p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-semibold text-slate-600">Chờ check-in</p>
          <p className="text-2xl font-extrabold text-[#1D5BB8] mt-1">{counts.booked}</p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-semibold text-slate-600">Đã check-in chờ khám</p>
          <p className="text-2xl font-extrabold text-amber-800 mt-1">{counts.checkedIn}</p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-semibold text-slate-600">Đã đo sinh hiệu</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{counts.triaged}</p>
        </Card>
      </div>

      {/* Filter Bar & Danh sách bệnh nhân (đưa lên trên, tối đa 10 người/trang) */}
      <div className="space-y-3">
        <Card padding="sm" className="border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Tabs
                activeId={sessionFilter}
                onChange={(id) => {
                  setSessionFilter(id as 'ALL' | SessionType);
                  setPatientPage(1);
                }}
                items={[
                  { id: 'ALL', label: 'Cả ngày' },
                  { id: 'MORNING', label: 'Buổi Sáng' },
                  { id: 'AFTERNOON', label: 'Buổi Chiều' },
                ]}
              />
              <div className="w-48">
                <Select
                  aria-label="Lọc theo trạng thái tiếp nhận"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'ALL' | AppointmentStatus);
                    setPatientPage(1);
                  }}
                  options={[
                    { value: 'ALL', label: 'Tất cả trạng thái' },
                    { value: 'BOOKED', label: 'Đã đặt lịch' },
                    { value: 'CHECKED_IN', label: 'Đã check-in' },
                    { value: 'IN_PROGRESS', label: 'Đang khám' },
                    { value: 'COMPLETED', label: 'Hoàn thành' },
                  ]}
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 w-full lg:w-auto">
              <div className="w-full sm:w-72">
                <Input
                  placeholder="Tìm bệnh nhân, mã hẹn, SĐT..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPatientPage(1);
                  }}
                  leftIcon={<Search className="h-4 w-4" />}
                />
              </div>
              <span className="text-xs font-semibold text-slate-600 shrink-0 hidden sm:inline">
                Trang {safePatientPage}/{totalPatientPages} ({sortedAppointments.length} BN)
              </span>
            </div>
          </div>
        </Card>

        {/* Appointments List (max 10 per page) */}
        {loading ? (
          <Spinner label="Đang tải danh sách tiếp nhận..." />
        ) : sortedAppointments.length === 0 ? (
          <EmptyState
            title="Chưa có lịch hẹn nào"
            description="Không tìm thấy lượt khám phù hợp bộ lọc hiện tại."
            action={
              <Button variant="primary" onClick={() => setWalkInOpen(true)}>
                Tiếp nhận Walk-in mới
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {pagedAppointments.map((apt) => (
              <Card key={apt.id} className="overflow-hidden">
                <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="h-12 w-12 rounded-xl bg-[#DCEAFB] text-[#1D5BB8] border border-[#9EC0EC] flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] font-bold uppercase opacity-75">STT</span>
                      <span className="text-sm font-extrabold leading-none">
                        {formatQueueNumber(apt.queueNumber)}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm sm:text-base">
                          {apt.patientName}
                        </span>
                        <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                          {apt.patientCode}
                        </span>
                        <AppointmentStatusBadge status={apt.status} />
                        {apt.isPriority && (
                          <Badge variant="rose" size="sm">
                            <Sparkles className="h-3 w-3 mr-1" />
                            Ưu tiên
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1">
                        <span>Mã hẹn: {apt.appointmentCode}</span>
                        <span>
                          {apt.doctorName} ({apt.departmentName}
                          {apt.roomName ? ` • ${apt.roomName}` : ''})
                        </span>
                        <span>
                          {getSessionShortLabel(apt.session)} •{' '}
                          {apt.timeSlot ? `Khung giờ ${apt.timeSlot}` : apt.estimatedTime}
                        </span>
                        {apt.patientPhone && <span>SĐT: {apt.patientPhone}</span>}
                        <BookingTypeBadge type={apt.bookingType} />
                        {apt.clinicalStage && NURSE_STAGE_BADGES[apt.clinicalStage] && (
                          <Badge
                            variant={NURSE_STAGE_BADGES[apt.clinicalStage].variant}
                            size="sm"
                          >
                            {NURSE_STAGE_BADGES[apt.clinicalStage].label}
                          </Badge>
                        )}
                        {sentDirectionIds[apt.id] && (
                          <Badge variant="emerald" size="sm">
                            Đã gửi hướng dẫn phòng
                          </Badge>
                        )}
                      </div>

                      {/* Cảnh báo lâm sàng nổi bật (Von Restorff Effect) */}
                      {((typeof apt.nursingProcedure?.vitals?.temperature === 'number' &&
                        apt.nursingProcedure.vitals.temperature >= 38) ||
                        (apt.patientAllergies && apt.patientAllergies.length > 0)) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-xs">
                          <ShieldAlert className="h-3.5 w-3.5 text-rose-700 shrink-0" />
                          {typeof apt.nursingProcedure?.vitals?.temperature === 'number' &&
                            apt.nursingProcedure.vitals.temperature >= 38 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-100 text-orange-900 border border-orange-300 font-bold">
                                <AlertTriangle className="h-3 w-3" />
                                Sốt {apt.nursingProcedure.vitals.temperature}°C
                              </span>
                            )}
                          {apt.patientAllergies && apt.patientAllergies.length > 0 && (
                            <span className="font-bold text-rose-800">
                              Dị ứng: {apt.patientAllergies.map((a) => a.name).join(', ')}
                            </span>
                          )}
                        </div>
                      )}

                      {apt.nursingProcedure && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] bg-emerald-50/70 text-emerald-800 border border-emerald-300 px-3 py-1.5 rounded-xl">
                          <HeartPulse className="h-3.5 w-3.5 text-emerald-700" />
                          <span>
                            HA: {apt.nursingProcedure.vitals.bloodPressureSystolic ?? '--'}/
                            {apt.nursingProcedure.vitals.bloodPressureDiastolic ?? '--'} mmHg • Mạch:{' '}
                            {apt.nursingProcedure.vitals.heartRate ?? '--'} bpm • Nhiệt độ:{' '}
                            {apt.nursingProcedure.vitals.temperature ?? '--'}°C • SpO2:{' '}
                            {apt.nursingProcedure.vitals.spo2 ?? '--'}%
                            {apt.nursingProcedure.vitals.bmi !== undefined
                              ? ` • BMI: ${apt.nursingProcedure.vitals.bmi}`
                              : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
                    {apt.status === 'BOOKED' && (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<UserCheck className="h-4 w-4" />}
                        loading={busyId === apt.id}
                        onClick={() => void handleCheckInRow(apt)}
                      >
                        Check-in
                      </Button>
                    )}
                    <Button
                      variant={apt.hasNursingProcedure ? 'outline' : 'secondary'}
                      size="sm"
                      leftIcon={<Activity className="h-4 w-4" />}
                      onClick={() => openTriageModal(apt)}
                    >
                      {apt.hasNursingProcedure ? 'Sửa sinh hiệu' : 'Đo sinh hiệu & BHYT'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Send className="h-4 w-4" />}
                      onClick={() => setDirectionApt(apt)}
                    >
                      Gửi hướng dẫn phòng khám
                    </Button>
                  </div>
                </div>
              </Card>
            ))}

            {totalPatientPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 px-1">
                <span className="text-xs text-slate-600">
                  Hiển thị {(safePatientPage - 1) * PATIENT_PAGE_SIZE + 1}–
                  {Math.min(safePatientPage * PATIENT_PAGE_SIZE, sortedAppointments.length)} trên{' '}
                  {sortedAppointments.length} bệnh nhân (tối đa 10 người/trang)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePatientPage <= 1}
                    onClick={() => setPatientPage((p) => Math.max(1, p - 1))}
                  >
                    Trang trước
                  </Button>
                  {Array.from({ length: totalPatientPages }, (_, idx) => idx + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setPatientPage(pageNum)}
                      className={`h-8 min-w-8 px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                        pageNum === safePatientPage
                          ? 'bg-[#1D5BB8] text-white border-[#1D5BB8]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {pageNum}
                    </button>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePatientPage >= totalPatientPages}
                    onClick={() => setPatientPage((p) => Math.min(totalPatientPages, p + 1))}
                  >
                    Trang sau
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick Check-in by Appointment Code or STT */}
      <Card>
        <CardHeader className="py-3.5 bg-[#EDF3FB]">
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-[#1D5BB8]" />
              <CardTitle className="text-sm sm:text-base">
                Check-in nhanh bằng Mã hẹn hoặc Số thứ tự (STT)
              </CardTitle>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<ScanLine className="h-4 w-4" />}
              onClick={() => {
                setQrInput('');
                setCameraError(null);
                setQrModalOpen(true);
              }}
            >
              Quét mã QR
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          <form
            onSubmit={handleQuickCheckIn}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-4">
              <Input
                label="Mã lịch hẹn (ưu tiên nếu nhập)"
                placeholder="VD: LH-20261117-001"
                value={checkInCode}
                onChange={(e) => setCheckInCode(e.target.value)}
              />
            </div>
            <div className="md:col-span-2">
              <Input
                label="Hoặc STT"
                type="number"
                min={1}
                placeholder="VD: 3"
                value={checkInStt}
                onChange={(e) => setCheckInStt(e.target.value)}
              />
            </div>
            <div className="md:col-span-3">
              <Select
                label="Bác sĩ (khi tìm theo STT)"
                value={checkInDoctorId}
                onChange={(e) => setCheckInDoctorId(e.target.value)}
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName} ({d.department.name})
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select
                label="Buổi"
                value={checkInSession}
                onChange={(e) => setCheckInSession(e.target.value as SessionType)}
                options={[
                  { value: 'MORNING', label: 'Buổi Sáng' },
                  { value: 'AFTERNOON', label: 'Buổi Chiều' },
                ]}
              />
            </div>
            <div className="md:col-span-1">
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                loading={checkingInLookup}
                leftIcon={<UserCheck className="h-4 w-4" />}
              >
                OK
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Live Clinic Load Board */}
      {clinicsLoad.length > 0 && (
        <Card>
          <CardHeader className="py-3 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#1D5BB8]" />
                <CardTitle className="text-sm sm:text-base">
                  Bảng tải Phòng khám trực tiếp ({formatDateVN(selectedDate)})
                </CardTitle>
              </div>
              <span className="text-xs text-slate-500">
                Chọn phòng ít tải khi phân luồng sau sàng lọc
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {clinicsLoad.map((clinic) => {
                const loadVariant =
                  clinic.loadStatus === 'HIGH'
                    ? 'rose'
                    : clinic.loadStatus === 'MEDIUM'
                    ? 'amber'
                    : 'emerald';
                return (
                  <div
                    key={clinic.doctorId}
                    className="p-3 rounded-xl border border-[#C7D6EA] bg-[#F8FBFF] flex flex-col justify-between gap-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#15458E] truncate">
                          {clinic.roomName || 'Phòng khám'}
                        </p>
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {clinic.doctorTitle ? `${clinic.doctorTitle} ` : ''}
                          {clinic.doctorName}
                        </p>
                      </div>
                      <Badge variant={loadVariant} size="sm">
                        {clinic.waitingCount} chờ
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span className="truncate">{clinic.departmentName}</span>
                      <span>Đang khám: {clinic.inProgressCount}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Modal Gửi hướng dẫn phòng khám cho bệnh nhân */}
      <Modal
        open={Boolean(directionApt)}
        onClose={() => setDirectionApt(null)}
        size="md"
        title="Phiếu Hướng dẫn vào Phòng khám"
        description={
          directionApt
            ? `Bệnh nhân: ${directionApt.patientName} (${directionApt.patientCode})`
            : undefined
        }
      >
        {directionApt && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#9EC0EC] bg-[#EDF3FB] p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">Số thứ tự (STT)</span>
                <span className="text-lg font-extrabold text-[#1D5BB8]">
                  {formatQueueNumber(directionApt.queueNumber)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">Phòng khám</span>
                <span className="font-bold text-slate-900">
                  {directionApt.roomName || 'Phòng khám chuyên khoa'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">Chuyên khoa</span>
                <span className="font-semibold text-slate-800">{directionApt.departmentName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">Bác sĩ tiếp nhận</span>
                <span className="font-semibold text-slate-800">{directionApt.doctorName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">Khung giờ dự kiến</span>
                <span className="font-semibold text-slate-800">
                  {getSessionShortLabel(directionApt.session)} •{' '}
                  {directionApt.timeSlot || directionApt.estimatedTime}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">Hướng dẫn di chuyển &amp; Chuẩn bị:</p>
              <p>
                • Quý khách vui lòng di chuyển đến{' '}
                <strong>{directionApt.roomName || 'phòng khám được phân luồng'}</strong> (Khoa{' '}
                <strong>{directionApt.departmentName}</strong>) và ngồi chờ tại khu vực ghế trước cửa phòng.
              </p>
              <p>
                • Theo dõi màn hình gọi số thứ tự{' '}
                <strong>{formatQueueNumber(directionApt.queueNumber)}</strong>. Khi bác sĩ gọi tên, vui lòng mang theo giấy tờ tùy thân và sổ khám (nếu có).
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                leftIcon={<Printer className="h-4 w-4" />}
                onClick={() => window.print()}
              >
                In phiếu hướng dẫn
              </Button>
              <Button
                type="button"
                variant="primary"
                leftIcon={<Send className="h-4 w-4" />}
                onClick={() => {
                  setSentDirectionIds((prev) => ({ ...prev, [directionApt.id]: true }));
                  toast.success(
                    'Đã gửi hướng dẫn tới phòng khám',
                    `Đã gửi thông báo chỉ dẫn ${directionApt.roomName || 'phòng khám'} (${directionApt.doctorName}) cho BN ${directionApt.patientName}.`
                  );
                  setDirectionApt(null);
                }}
              >
                Gửi thông báo cho bệnh nhân
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Walk-in Registration Modal */}
      <Modal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        size="lg"
        title="Đăng ký Bệnh nhân Khám tại quầy (Walk-in)"
        description="Hệ thống tự động cấp Số thứ tự (STT) tiếp theo trong buổi khám."
      >
        <form onSubmit={handleCreateWalkIn} className="space-y-4">
          <Tabs
            activeId={walkInMode}
            onChange={(id) => setWalkInMode(id as 'EXISTING' | 'NEW')}
            items={[
              { id: 'EXISTING', label: 'Bệnh nhân đã có hồ sơ' },
              { id: 'NEW', label: 'Tạo hồ sơ bệnh nhân mới' },
            ]}
          />

          {walkInMode === 'EXISTING' ? (
            <div className="space-y-2.5">
              <Input
                label="Tìm bệnh nhân theo tên, mã BN hoặc SĐT"
                placeholder="Nhập từ khóa tìm kiếm..."
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
              <Select
                label="Chọn bệnh nhân"
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                required
              >
                {patientResults.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.patientCode}] {p.fullName} — {p.phone || p.email}
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Họ và tên"
                required
                placeholder="Nguyễn Văn A"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
              />
              <Input
                label="Số điện thoại"
                placeholder="090xxxxxxx"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
              />
              <Input
                label="Ngày sinh"
                type="date"
                value={newDob}
                onChange={(e) => setNewDob(e.target.value)}
              />
              <Select
                label="Giới tính"
                value={newGender}
                onChange={(e) => setNewGender(e.target.value as Gender)}
                options={[
                  { value: 'MALE', label: 'Nam' },
                  { value: 'FEMALE', label: 'Nữ' },
                  { value: 'OTHER', label: 'Khác' },
                ]}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <Input
                label="Ngày khám"
                type="date"
                value={walkInDate}
                onChange={(e) => setWalkInDate(e.target.value)}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <Select
                label="Bác sĩ & Chuyên khoa"
                value={walkInDoctorId}
                onChange={(e) => setWalkInDoctorId(e.target.value)}
                required
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title ? `${d.title} ` : ''}
                    {d.fullName} — {d.department.name}
                    {d.room ? ` (${d.room.name})` : ''}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <Select
              label="Buổi khám"
              value={walkInSession}
              onChange={(e) => setWalkInSession(e.target.value as SessionType)}
              options={[
                { value: 'MORNING', label: 'Buổi Sáng (07:30 - 11:30)' },
                { value: 'AFTERNOON', label: 'Buổi Chiều (13:30 - 17:00)' },
              ]}
            />
            <label className="flex items-center gap-2.5 p-3 mt-5 rounded-xl border border-rose-300 bg-rose-50/60 cursor-pointer">
              <input
                type="checkbox"
                checked={walkInPriority}
                onChange={(e) => setWalkInPriority(e.target.checked)}
                className="h-4 w-4 rounded text-rose-800 focus:ring-rose-500"
              />
              <span className="text-xs sm:text-sm font-bold text-rose-800">
                Đánh dấu Ưu tiên (Người cao tuổi / Cấp cứu / Trẻ nhỏ)
              </span>
            </label>
          </div>

          <Textarea
            label="Triệu chứng / Lý do đến khám"
            placeholder="Ví dụ: Sốt cao, ho khan 2 ngày..."
            value={walkInComplaint}
            onChange={(e) => setWalkInComplaint(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setWalkInOpen(false)}>
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={walkInSubmitting}
              leftIcon={<Plus className="h-4 w-4" />}
            >
              Tiếp nhận & Cấp STT
            </Button>
          </div>
        </form>
      </Modal>

      {/* Triage Vitals & BHYT Checklist Modal */}
      <Modal
        open={Boolean(triageApt)}
        onClose={() => setTriageApt(null)}
        size="lg"
        title="Đo Sinh hiệu (Triage Vitals) & Kiểm tra Thủ tục BHYT"
        description={
          triageApt
            ? `${formatQueueNumber(triageApt.queueNumber)} • ${triageApt.patientName} (${triageApt.patientCode})`
            : undefined
        }
      >
        <form onSubmit={handleSaveTriage} className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-[#1D5BB8]" />
                Chỉ số Sinh hiệu ban đầu
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                {typeof vitals.temperature === 'number' && vitals.temperature >= 38 && (
                  <Badge variant="rose" data-testid="triage-fever-warning">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Cảnh báo sốt ({vitals.temperature}°C)
                  </Badge>
                )}
                {computedBmi !== undefined && (
                  <Badge variant="blue">BMI ước tính: {computedBmi}</Badge>
                )}
              </div>
            </div>
            {typeof vitals.temperature === 'number' && vitals.temperature >= 38 && (
              <Alert variant="error" className="mb-3">
                <strong>Cảnh báo sốt cao ({vitals.temperature}°C):</strong> Nhiệt độ đạt ngưỡng ≥ 38.0°C — hệ thống tự động gắn nhãn cảnh báo chuyển bác sĩ khám.
              </Alert>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Input
                label="Huyết áp tâm thu (mmHg)"
                type="number"
                value={vitals.bloodPressureSystolic ?? ''}
                onChange={(e) =>
                  setVitals((v) => ({
                    ...v,
                    bloodPressureSystolic: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
              />
              <Input
                label="Huyết áp tâm trương (mmHg)"
                type="number"
                value={vitals.bloodPressureDiastolic ?? ''}
                onChange={(e) =>
                  setVitals((v) => ({
                    ...v,
                    bloodPressureDiastolic: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
              />
              <Input
                label="Nhịp tim (lần/phút)"
                type="number"
                value={vitals.heartRate ?? ''}
                onChange={(e) =>
                  setVitals((v) => ({
                    ...v,
                    heartRate: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
              />
              <Input
                label="Nhiệt độ (°C)"
                type="number"
                step="0.1"
                value={vitals.temperature ?? ''}
                onChange={(e) =>
                  setVitals((v) => ({
                    ...v,
                    temperature: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
                className={
                  typeof vitals.temperature === 'number' && vitals.temperature >= 38
                    ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-200 font-bold text-rose-900'
                    : undefined
                }
              />
              <Input
                label="SpO2 (%)"
                type="number"
                max={100}
                value={vitals.spo2 ?? ''}
                onChange={(e) =>
                  setVitals((v) => ({
                    ...v,
                    spo2: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
              />
              <Input
                label="Nhịp thở (lần/phút)"
                type="number"
                value={vitals.respiratoryRate ?? ''}
                onChange={(e) =>
                  setVitals((v) => ({
                    ...v,
                    respiratoryRate: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
              />
              <Input
                label="Chiều cao (cm)"
                type="number"
                value={vitals.heightCm ?? ''}
                onChange={(e) =>
                  setVitals((v) => ({
                    ...v,
                    heightCm: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
              />
              <Input
                label="Cân nặng (kg)"
                type="number"
                step="0.1"
                value={vitals.weightKg ?? ''}
                onChange={(e) =>
                  setVitals((v) => ({
                    ...v,
                    weightKg: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
              />
            </div>
          </div>

          {/* Allergy Editor */}
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-rose-900 flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                Ghi chú Tiền sử Dị ứng thuốc / hoạt chất
              </h4>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  const hasPenicillin = triageAllergies.some((a) =>
                    a.name.toLowerCase().includes('penicillin')
                  );
                  if (!hasPenicillin) {
                    setTriageAllergies((prev) => [
                      ...prev,
                      {
                        name: 'Penicillin',
                        severity: 'SEVERE',
                        reaction: 'Dị ứng kháng sinh nhóm Penicillin',
                      },
                    ]);
                  }
                }}
              >
                + Dị ứng kháng sinh nhóm Penicillin
              </Button>
            </div>

            {triageAllergies.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {triageAllergies.map((a, idx) => (
                  <span
                    key={`${a.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-xs font-bold"
                  >
                    {a.name}
                    {a.reaction ? ` (${a.reaction})` : ''}
                    <button
                      type="button"
                      onClick={() =>
                        setTriageAllergies((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-rose-700 hover:text-rose-950"
                      aria-label={`Xóa dị ứng ${a.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-5 relative">
                <Input
                  placeholder="Tìm / nhập tên hoạt chất, thuốc dị ứng..."
                  value={newAllergyName}
                  onFocus={() => setAllergyDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setAllergyDropdownOpen(false), 180)}
                  onChange={(e) => {
                    setNewAllergyName(e.target.value);
                    setAllergyDropdownOpen(true);
                  }}
                />
                {allergyDropdownOpen && matchedAllergens.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                    {matchedAllergens.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setNewAllergyName(item.name);
                          setAllergyDropdownOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-rose-50 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-semibold text-slate-900">{item.name}</span>
                        <span className="text-[10px] text-slate-500 shrink-0">{item.group}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="sm:col-span-5">
                <Input
                  placeholder="Biểu hiện (VD: Nổi mẩn, khó thở)"
                  value={newAllergyReaction}
                  onChange={(e) => setNewAllergyReaction(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    if (!newAllergyName.trim()) return;
                    setTriageAllergies((prev) => [
                      ...prev,
                      {
                        name: newAllergyName.trim(),
                        severity: 'SEVERE',
                        reaction: newAllergyReaction.trim() || undefined,
                      },
                    ]);
                    setNewAllergyName('');
                    setNewAllergyReaction('');
                  }}
                >
                  Thêm dị ứng
                </Button>
              </div>
            </div>
          </div>

          {/* Bổ sung nghiệp vụ sàng lọc điều dưỡng thực tế (Triage / AVPU / VAS / Đường huyết / Bệnh nền) */}
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-3">
            <h4 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-amber-700" />
              Sàng lọc lâm sàng &amp; Phân loại ưu tiên (Nghiệp vụ Điều dưỡng)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Select
                label="Mức độ phân loại (Triage)"
                value={triagePriority}
                onChange={(e) => setTriagePriority(e.target.value as 'ROUTINE' | 'PRIORITY' | 'EMERGENCY')}
              >
                <option value="ROUTINE">Xanh — Khám thường quy</option>
                <option value="PRIORITY">Vàng — Ưu tiên (cao tuổi, thai phụ, đau nhiều)</option>
                <option value="EMERGENCY">Đỏ — Cấp cứu / Cần khám ngay</option>
              </Select>
              <Select
                label="Tri giác / Ý thức (AVPU)"
                value={consciousness}
                onChange={(e) =>
                  setConsciousness(e.target.value as 'ALERT' | 'VOICE' | 'PAIN' | 'UNRESPONSIVE')
                }
              >
                <option value="ALERT">Tỉnh táo, tiếp xúc tốt (A)</option>
                <option value="VOICE">Đáp ứng với lời nói (V)</option>
                <option value="PAIN">Đáp ứng với kích thích đau (P)</option>
                <option value="UNRESPONSIVE">Lơ mơ / Hôn mê (U)</option>
              </Select>
              <Input
                label="Đường huyết mao mạch (mmol/L)"
                placeholder="VD: 5.6 (tùy chọn)"
                value={bloodGlucose}
                onChange={(e) => setBloodGlucose(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
              <div className="sm:col-span-7">
                <Input
                  label="Lý do đến khám chính (Chief Complaint)"
                  placeholder="VD: Đau đầu chóng mặt 2 ngày, ho khan..."
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Thang điểm đau VAS: <strong className="text-amber-800">{painScore}/10</strong>
                </label>
                <input
                  type="range"
                  min={0}
                  max={10}
                  value={painScore}
                  onChange={(e) => setPainScore(Number(e.target.value))}
                  className="w-full accent-amber-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>0 (Không đau)</span>
                  <span>5 (Đau vừa)</span>
                  <span>10 (Rất đau)</span>
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5">
                Tiền sử bệnh nền / Tình trạng đặc biệt:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SPECIAL_HISTORY_TAGS.map((tag) => {
                  const active = medicalHistoryTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setMedicalHistoryTags((prev) =>
                          prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ClipboardCheck className="h-4 w-4 text-[#1D5BB8]" />
              Bảng kiểm Thủ tục Hành chính & BHYT
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { key: 'identityVerified' as const, label: 'Đã đối chiếu CCCD / Giấy tờ' },
                { key: 'bhytVerified' as const, label: 'Đã kiểm tra thẻ BHYT hợp lệ' },
                { key: 'allergyScreened' as const, label: 'Đã sàng lọc tiền sử dị ứng' },
                { key: 'consentSigned' as const, label: 'Bệnh nhân đã đồng ý thực hiện khám' },
              ].map((chk) => (
                <label
                  key={chk.key}
                  className="flex items-center gap-2.5 p-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checklist[chk.key])}
                    onChange={(e) =>
                      setChecklist((c) => ({ ...c, [chk.key]: e.target.checked }))
                    }
                    className="h-4 w-4 rounded text-[#1D5BB8]"
                  />
                  <span className="text-xs sm:text-sm font-semibold text-slate-700">
                    {chk.label}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Clinic Routing Selector */}
          <div className="p-3.5 rounded-xl border border-[#9EC0EC] bg-[#EDF3FB] space-y-2.5">
            <h4 className="text-sm font-bold text-[#15458E] flex items-center gap-1.5">
              <MapPin className="h-4 w-4" />
              Phân luồng Phòng khám &amp; Bác sĩ tiếp nhận
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-4">
                <Select
                  label="Lọc theo chuyên khoa"
                  value={routingDepartmentFilter}
                  onChange={(e) => {
                    const nextDept = e.target.value;
                    setRoutingDepartmentFilter(nextDept);
                    const nextList =
                      nextDept === 'ALL'
                        ? routingOptions
                        : routingOptions.filter((opt) => opt.departmentName === nextDept);
                    if (nextList.length > 0 && !nextList.some((o) => o.doctorId === targetDoctorId)) {
                      setTargetDoctorId(nextList[0].doctorId);
                    }
                  }}
                >
                  <option value="ALL">Tất cả chuyên khoa ({routingOptions.length})</option>
                  {routingDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-8">
                <Select
                  label="Chọn phòng khám điều phối"
                  value={targetDoctorId}
                  onChange={(e) => setTargetDoctorId(e.target.value)}
                >
                  {filteredRoutingOptions.map((opt) => (
                    <option key={opt.doctorId} value={opt.doctorId}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          <TiptapEditor
            label="Ghi chú phân loại ban đầu (Triage Notes)"
            placeholder="Ví dụ: Bệnh nhân hơi mệt, cần ưu tiên vào phòng khám sớm..."
            value={triageNotes}
            onChange={(html) => setTriageNotes(html)}
            minHeightClass="min-h-[110px]"
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setTriageApt(null)}>
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={savingTriage}
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
            >
              {targetDoctorId && triageApt && targetDoctorId !== triageApt.doctorId
                ? 'Lưu & Chuyển phòng khám'
                : 'Lưu sinh hiệu & Thủ tục'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* QR Code Scanner Modal */}
      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Quét mã QR Check-in Bệnh nhân"
        description="Quét từ camera hoặc nhập/dán mã QR (Mã hồ sơ / Số phiếu) để tiếp nhận & chuyển sang Đang sàng lọc."
        size="md"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#15458E] flex items-center gap-1.5">
                <Camera className="h-4 w-4" /> Quét bằng Camera thiết bị
              </span>
              {!cameraActive ? (
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => void handleStartCameraScanner()}
                >
                  Bật Camera quét QR
                </Button>
              ) : (
                <Button type="button" size="xs" variant="outline" onClick={stopCameraScanner}>
                  Tắt Camera
                </Button>
              )}
            </div>
            {cameraActive && (
              <div className="rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center">
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
              </div>
            )}
            {cameraError && <Alert variant="warning">{cameraError}</Alert>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleQrCheckInSubmit();
            }}
            className="space-y-3"
          >
            <Input
              label="Mã QR / Mã hồ sơ (hoặc mô phỏng quét mã)"
              placeholder="VD: HS-20261206-012"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setQrModalOpen(false)}>
                Đóng
              </Button>
              <Button type="submit" variant="primary" loading={qrScanning}>
                Xác thực QR & Tiếp nhận
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
};
