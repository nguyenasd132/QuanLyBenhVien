import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { normalizeVi } from '@/lib/fuzzy';
import { matchesQuery, SearchCombobox, type SearchSuggestion } from '@/components/ui/SearchCombobox';
import {
  Activity,
  DoorOpen,
  UserRound,
  AlertTriangle,
  Calendar,
  MapPin,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UserPlus,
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
  Badge,
  Button,
  Card,
  Spinner,
  useToast,
} from '@/components/ui';
import { ClinicDirectionModal } from '@/components/nurse/ClinicDirectionModal';
import { WalkInModal } from '@/components/nurse/WalkInModal';
import { TriageModal } from '@/components/nurse/TriageModal';
import { QrCheckInModal } from '@/components/nurse/QrCheckInModal';
import { ClinicLoadBoard } from '@/components/nurse/ClinicLoadBoard';
import { QuickCheckInCard } from '@/components/nurse/QuickCheckInCard';
import { ReceptionPatientList } from '@/components/nurse/ReceptionPatientList';
import { NURSE_STAGE_BADGES } from '@/components/nurse/receptionConstants';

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

const DEFAULT_CHECKLIST_ITEMS = [
  'Đã đối chiếu CCCD / Giấy tờ tùy thân',
  'Đã kiểm tra thẻ BHYT / Quyền lợi bảo hiểm',
  'Đã sàng lọc tiền sử dị ứng & bệnh nền',
  'Đã hướng dẫn số thứ tự & phòng khám',
];

const NURSE_STATION_KEY = 'antam.nurse.station';
const ALL_STATIONS = 'ALL';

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
  /** Vừa check-in xong: hiện ngay dưới ô để bấm Đo sinh hiệu tiếp */
  const [lastCheckedIn, setLastCheckedIn] = useState<AppointmentDto | null>(null);
  const quickCheckInRef = useRef<HTMLInputElement>(null);
  // F4: nhảy vào ô Check-in nhanh từ bất cứ đâu trên trang
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F4') {
        e.preventDefault();
        quickCheckInRef.current?.focus();
        quickCheckInRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [checkInDoctorId, setCheckInDoctorId] = useState<string>('');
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
  const [viewMode, setViewMode] = useState<'BOARD' | 'LIST'>('BOARD');
  /** Phòng điều dưỡng đang trực ('ALL' = bàn sàng lọc chung). Lưu trên máy để chỉ chọn một lần mỗi ca. */
  const [station, setStation] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(NURSE_STATION_KEY);
    } catch {
      return null;
    }
  });
  const chooseStation = (value: string | null) => {
    setStation(value);
    setPatientPage(1);
    try {
      if (value) window.localStorage.setItem(NURSE_STATION_KEY, value);
      else window.localStorage.removeItem(NURSE_STATION_KEY);
    } catch {
      /* bỏ qua khi trình duyệt chặn localStorage */
    }
  };
  const [roomQuery, setRoomQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 300);
  const [searchParams, setSearchParams] = useSearchParams();
  // Mở từ Tìm nhanh (Ctrl + K): ?search=<mã BN>. Chưa chọn phòng thì mở xem tất cả phòng.
  useEffect(() => {
    const q = searchParams.get('search');
    if (q === null) return;
    setSearchQuery(q);
    setStatusFilter('ALL');
    setPatientPage(1);
    if (!station) chooseStation(ALL_STATIONS);
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, setSearchParams]);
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
          search: debouncedSearch || undefined,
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
  }, [selectedDate, sessionFilter, statusFilter, debouncedSearch, checkInDoctorId, toast]);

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

  /** Check-in một lượt đã xác định (chọn từ gợi ý hoặc tìm theo mã hẹn) */
  const quickCheckIn = async (apt: AppointmentDto) => {
    setCheckingInLookup(true);
    try {
      const updated = await nurseApi.checkInById(apt.id);
      toast.success(
        `Đã check-in ${formatQueueNumber(updated.queueNumber)}`,
        `${updated.patientName} • ${updated.doctorName}`
      );
      setLastCheckedIn(updated);
      setCheckInCode('');
      await loadData();
    } catch (err) {
      toast.error('Check-in thất bại', err instanceof Error ? err.message : 'Vui lòng thử lại');
    } finally {
      setCheckingInLookup(false);
      quickCheckInRef.current?.focus();
    }
  };

  /** Enter khi chưa chọn gợi ý: một kết quả thì check-in luôn, mã hẹn đầy đủ thì tra trên máy chủ */
  const handleQuickCheckIn = async () => {
    const q = checkInCode.trim();
    if (!q) {
      toast.warning('Nhập STT, mã hẹn, tên hoặc SĐT để check-in');
      return;
    }
    const waiting = quickCheckInMatches.filter((a) => a.status === 'BOOKED');
    if (waiting.length === 1) {
      await quickCheckIn(waiting[0]);
      return;
    }
    if (waiting.length > 1) {
      toast.info(`Có ${waiting.length} người khớp "${q}"`, 'Dùng ↑ ↓ để chọn đúng người rồi nhấn Enter.');
      return;
    }
    if (!/[a-z]/i.test(q)) {
      toast.warning(`Không có lượt chờ check-in nào có STT ${q}`, 'Kiểm tra lại phòng đang trực hoặc ngày khám.');
      return;
    }
    setCheckingInLookup(true);
    try {
      const updated = await nurseApi.checkInLookup({ appointmentCode: q });
      toast.success(
        `Đã check-in thành công ${formatQueueNumber(updated.queueNumber)}`,
        `Bệnh nhân ${updated.patientName} • ${updated.doctorName}`
      );
      setLastCheckedIn(updated);
      setCheckInCode('');
      await loadData();
    } catch (err) {
      toast.error('Check-in thất bại', err instanceof Error ? err.message : 'Không tìm thấy lịch hẹn phù hợp');
    } finally {
      setCheckingInLookup(false);
      quickCheckInRef.current?.focus();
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

  /** Danh sách phòng khám để điều dưỡng chọn nơi trực */
  const stationRooms = useMemo(() => {
    const map = new Map<
      string,
      { roomName: string; floor: string | null; departments: Set<string>; doctors: string[]; active: number }
    >();
    const ensure = (roomName: string, floor: string | null) => {
      let r = map.get(roomName);
      if (!r) {
        r = { roomName, floor, departments: new Set(), doctors: [], active: 0 };
        map.set(roomName, r);
      }
      return r;
    };
    if (clinicsLoad.length > 0) {
      clinicsLoad.forEach((c) => {
        if (!c.roomName) return;
        const r = ensure(c.roomName, c.floor);
        r.departments.add(c.departmentName);
        r.doctors.push(`${c.doctorTitle ? `${c.doctorTitle} ` : ''}${c.doctorName}`);
      });
    } else {
      doctors.forEach((d) => {
        if (!d.room?.name) return;
        const r = ensure(d.room.name, null);
        r.departments.add(d.department.name);
        r.doctors.push(`${d.title ? `${d.title} ` : ''}${d.fullName}`);
      });
    }
    appointments.forEach((a) => {
      if (a.roomName && a.status !== 'COMPLETED' && a.status !== 'CANCELLED') ensure(a.roomName, null).active += 1;
    });
    return Array.from(map.values())
      .map((r) => ({ ...r, departments: Array.from(r.departments) }))
      .sort((a, b) => a.roomName.localeCompare(b.roomName, 'vi', { numeric: true }));
  }, [clinicsLoad, doctors, appointments]);
  const filteredStationRooms = useMemo(() => {
    const q = normalizeVi(roomQuery);
    if (!q) return stationRooms;
    return stationRooms.filter((r) =>
      normalizeVi(`${r.roomName} ${r.departments.join(' ')} ${r.doctors.join(' ')} tang ${r.floor ?? ''}`).includes(q)
    );
  }, [stationRooms, roomQuery]);

  const stationAppointments = useMemo(
    () =>
      !station || station === ALL_STATIONS ? appointments : appointments.filter((a) => a.roomName === station),
    [appointments, station]
  );
  /** Gợi ý thả xuống: lượt khám của phòng đang trực khớp từ khóa */
  const receptionSuggestions = useMemo<SearchSuggestion[]>(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    const statusTag: Record<string, { label: string; tone: 'blue' | 'amber' | 'emerald' | 'violet' | 'slate' }> = {
      BOOKED: { label: 'Chờ check-in', tone: 'blue' },
      CHECKED_IN: { label: 'Đã check-in', tone: 'amber' },
      IN_PROGRESS: { label: 'Đang khám', tone: 'violet' },
      COMPLETED: { label: 'Đã khám xong', tone: 'emerald' },
      CANCELLED: { label: 'Đã hủy', tone: 'slate' },
    };
    return stationAppointments
      .filter((a) => matchesQuery(q, a.patientName, a.patientCode, a.patientPhone, a.appointmentCode, a.queueNumber))
      .map((a) => ({
        id: `${a.id}|${a.appointmentCode}`,
        title: `STT ${a.queueNumber} · ${a.patientName}`,
        subtitle: [a.appointmentCode, a.patientCode, a.patientPhone, a.roomName].filter(Boolean).join(' · '),
        tags: statusTag[a.status] ? [statusTag[a.status]] : undefined,
        icon: <UserRound />,
      }));
  }, [stationAppointments, searchQuery]);

  /** Lượt khám khớp ô Check-in nhanh: gõ số là tìm theo STT, gõ chữ là tìm theo tên, mã hẹn, SĐT */
  const quickCheckInMatches = useMemo(() => {
    const q = checkInCode.trim();
    if (!q) return [] as AppointmentDto[];
    const pool = stationAppointments.filter((a) => a.status !== 'CANCELLED' && a.status !== 'COMPLETED');
    const list = /^\d+$/.test(q)
      ? pool.filter((a) => String(a.queueNumber).startsWith(q) || (a.patientPhone ?? '').includes(q))
      : pool.filter((a) => matchesQuery(q, a.patientName, a.patientCode, a.patientPhone, a.appointmentCode));
    // Người chờ check-in lên trước, rồi theo STT
    return list.sort(
      (a, b) =>
        Number(b.status === 'BOOKED') - Number(a.status === 'BOOKED') ||
        (/^\d+$/.test(q) ? Number(b.queueNumber === Number(q)) - Number(a.queueNumber === Number(q)) : 0) ||
        a.queueNumber - b.queueNumber
    );
  }, [stationAppointments, checkInCode]);

  const quickCheckInSuggestions = useMemo<SearchSuggestion[]>(
    () =>
      quickCheckInMatches.map((a) => ({
        id: a.id,
        title: `${formatQueueNumber(a.queueNumber)} · ${a.patientName}`,
        subtitle: [a.appointmentCode, a.patientPhone, a.doctorName, a.roomName, a.session === 'MORNING' ? 'Sáng' : 'Chiều']
          .filter(Boolean)
          .join(' · '),
        tags:
          a.status === 'BOOKED'
            ? [{ label: 'Enter để check-in', tone: 'blue' as const }]
            : [{ label: 'Đã check-in · đo sinh hiệu', tone: 'emerald' as const }],
        icon: a.status === 'BOOKED' ? <UserCheck /> : <Activity />,
      })),
    [quickCheckInMatches]
  );

  const sortedAppointments = useMemo(() => {
    return [...stationAppointments].sort((a, b) => {
      if (a.isPriority !== b.isPriority) return a.isPriority ? -1 : 1;
      return a.queueNumber - b.queueNumber;
    });
  }, [stationAppointments]);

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
      total: stationAppointments.length,
      booked: stationAppointments.filter((a) => a.status === 'BOOKED').length,
      checkedIn: stationAppointments.filter((a) => a.status === 'CHECKED_IN').length,
      triaged: stationAppointments.filter((a) => a.hasNursingProcedure).length,
    };
  }, [stationAppointments]);

  /** Bảng luồng người bệnh theo giai đoạn tiếp nhận (ngoại trú) */
  const lanes = useMemo(() => {
    const inClinic = (a: AppointmentDto) =>
      a.status === 'IN_PROGRESS' ||
      ['WAITING_CLS', 'CLS_READY', 'WAITING_PAYMENT_ORDERS'].includes(a.clinicalStage ?? '');
    const defs: Array<{ id: string; title: string; hint: string; match: (a: AppointmentDto) => boolean }> = [
      { id: 'BOOKED', title: 'Chờ check-in', hint: 'Đã đặt lịch, chưa đến quầy', match: (a) => a.status === 'BOOKED' },
      {
        id: 'TRIAGE',
        title: 'Chờ đo sinh hiệu',
        hint: 'Đã check-in, chưa đo',
        match: (a) => a.status === 'CHECKED_IN' && !a.hasNursingProcedure && !inClinic(a),
      },
      {
        id: 'WAITING',
        title: 'Chờ khám',
        hint: 'Đã đo, chờ gọi vào phòng',
        match: (a) => a.status === 'CHECKED_IN' && a.hasNursingProcedure && !inClinic(a),
      },
      {
        id: 'CLINIC',
        title: 'Đang khám / CLS',
        hint: 'Đang khám, làm cận lâm sàng, chờ y lệnh',
        match: (a) => a.status !== 'COMPLETED' && a.status !== 'CANCELLED' && a.status !== 'BOOKED' && inClinic(a),
      },
    ];
    return defs.map((d) => ({ ...d, items: sortedAppointments.filter(d.match) }));
  }, [sortedAppointments]);

  const completedCount = useMemo(
    () => sortedAppointments.filter((a) => a.status === 'COMPLETED').length,
    [sortedAppointments]
  );

  const renderLaneCard = (apt: AppointmentDto) => {
    const fever =
      typeof apt.nursingProcedure?.vitals?.temperature === 'number' &&
      apt.nursingProcedure.vitals.temperature >= 38;
    const allergies = apt.patientAllergies ?? [];
    return (
      <div
        key={apt.id}
        className={`bg-white rounded-xl border shadow-card p-3 space-y-2 ${
          apt.isPriority ? 'border-rose-300' : 'border-[#C7D6EA]'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div className="h-10 w-10 rounded-lg bg-[#DCEAFB] text-[#1D5BB8] border border-[#9EC0EC] flex flex-col items-center justify-center shrink-0">
            <span className="text-[9px] font-bold uppercase opacity-75">STT</span>
            <span className="text-xs font-extrabold leading-none">{formatQueueNumber(apt.queueNumber)}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-sm text-slate-900 truncate">{apt.patientName}</div>
            <div className="text-[11px] text-slate-600 truncate">
              {/* Ghi rõ buổi để phân biệt 2 lịch cùng STT ở buổi sáng và buổi chiều */}
              {getSessionShortLabel(apt.session)} · {apt.patientCode} · {apt.doctorName}
              {apt.roomName ? ` · ${apt.roomName}` : ''}
            </div>
          </div>
        </div>
        {(apt.isPriority || fever || allergies.length > 0 || sentDirectionIds[apt.id]) && (
          <div className="flex flex-wrap gap-1.5">
            {apt.isPriority && (
              <Badge variant="rose" size="sm">
                <Sparkles className="h-3 w-3" /> Ưu tiên
              </Badge>
            )}
            {fever && (
              <Badge variant="amber" size="sm">
                <AlertTriangle className="h-3 w-3" /> Sốt {apt.nursingProcedure?.vitals.temperature}°C
              </Badge>
            )}
            {allergies.length > 0 && (
              <Badge variant="rose" size="sm">
                <ShieldAlert className="h-3 w-3" /> Dị ứng {allergies.map((a) => a.name).join(', ')}
              </Badge>
            )}
            {sentDirectionIds[apt.id] && (
              <Badge variant="emerald" size="sm">
                Đã gửi hướng dẫn
              </Badge>
            )}
          </div>
        )}
        {apt.clinicalStage && NURSE_STAGE_BADGES[apt.clinicalStage] && apt.status !== 'BOOKED' && (
          <Badge variant={NURSE_STAGE_BADGES[apt.clinicalStage].variant} size="sm">
            {NURSE_STAGE_BADGES[apt.clinicalStage].label}
          </Badge>
        )}
        {apt.nursingProcedure && (
          <div className="text-[11px] text-slate-700 bg-[#EDF3FB] border border-[#C7D6EA] rounded-lg px-2 py-1.5">
            HA {apt.nursingProcedure.vitals.bloodPressureSystolic ?? '--'}/
            {apt.nursingProcedure.vitals.bloodPressureDiastolic ?? '--'} · Mạch{' '}
            {apt.nursingProcedure.vitals.heartRate ?? '--'} · {apt.nursingProcedure.vitals.temperature ?? '--'}°C ·
            SpO2 {apt.nursingProcedure.vitals.spo2 ?? '--'}%
            {apt.nursingProcedure.vitals.bmi !== undefined ? ` · BMI: ${apt.nursingProcedure.vitals.bmi}` : ''}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {apt.status === 'BOOKED' && (
            <Button
              variant="primary"
              size="xs"
              leftIcon={<UserCheck className="h-3.5 w-3.5" />}
              loading={busyId === apt.id}
              onClick={() => void handleCheckInRow(apt)}
            >
              Check-in
            </Button>
          )}
          <Button
            variant={apt.hasNursingProcedure ? 'outline' : 'secondary'}
            size="xs"
            leftIcon={<Activity className="h-3.5 w-3.5" />}
            onClick={() => openTriageModal(apt)}
          >
            {apt.hasNursingProcedure ? 'Sửa sinh hiệu' : 'Đo sinh hiệu & BHYT'}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            leftIcon={<Send className="h-3.5 w-3.5" />}
            onClick={() => setDirectionApt(apt)}
            aria-label={`Gửi hướng dẫn phòng khám cho ${apt.patientName}`}
          >
            Hướng dẫn phòng
          </Button>
        </div>
      </div>
    );
  };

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
          {station && (
            <div className="flex items-center gap-2 bg-[#DCEAFB] border border-[#9EC0EC] rounded-xl pl-3 pr-1 h-10">
              <MapPin className="h-4 w-4 text-[#1D5BB8]" />
              <span className="text-xs sm:text-sm font-semibold text-[#15458E]">
                {station === ALL_STATIONS ? 'Tất cả phòng' : station}
              </span>
              <button
                type="button"
                onClick={() => chooseStation(null)}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold text-[#1D5BB8] hover:bg-white"
              >
                Đổi phòng
              </button>
            </div>
          )}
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

      {!station ? (
        <Card padding="lg" aria-label="Chọn phòng trực">
          <div className="flex flex-col gap-1 mb-4">
            <h3 className="text-lg font-extrabold text-slate-900">Chọn phòng bạn đang trực</h3>
            <p className="text-sm text-slate-600">
              Danh sách tiếp nhận và đo sinh hiệu chỉ hiện người bệnh của phòng này. Hệ thống nhớ lựa chọn trên máy,
              bạn có thể đổi bất cứ lúc nào.
            </p>
          </div>
          {stationRooms.length > 6 && (
            <div className="mb-3 max-w-sm">
              <SearchCombobox
                placeholder="Tìm phòng, khoa, bác sĩ, tầng..."
                value={roomQuery}
                onValueChange={setRoomQuery}
                suggestions={
                  roomQuery.trim()
                    ? filteredStationRooms.map((r) => ({
                        id: r.roomName,
                        title: r.roomName,
                        subtitle: [r.departments.join(', '), r.floor ? `Tầng ${r.floor}` : '', r.doctors.join(', ')]
                          .filter(Boolean)
                          .join(' · '),
                        tags: [{ label: `${r.active} chờ`, tone: r.active > 0 ? ('blue' as const) : ('slate' as const) }],
                        icon: <DoorOpen />,
                      }))
                    : []
                }
                onSelect={(item) => chooseStation(item.id)}
                onSubmit={() => filteredStationRooms[0] && chooseStation(filteredStationRooms[0].roomName)}
                autoFocus
              />
            </div>
          )}
          {loading ? (
            <Spinner label="Đang tải danh sách phòng khám..." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => chooseStation(ALL_STATIONS)}
                className="text-left rounded-2xl border-2 border-dashed border-[#9EC0EC] bg-[#EDF3FB] hover:bg-[#DCEAFB] hover:border-[#1D5BB8] p-4 transition-colors"
              >
                <div className="font-bold text-slate-900">Tất cả phòng</div>
                <div className="text-xs text-slate-600 mt-0.5">Bàn sàng lọc chung ở sảnh tiếp đón</div>
                <div className="text-xs font-semibold text-[#1D5BB8] mt-2">
                  {appointments.filter((a) => a.status !== 'COMPLETED' && a.status !== 'CANCELLED').length} người bệnh
                  trong ngày
                </div>
              </button>
              {filteredStationRooms.length === 0 && (
                <p className="text-sm text-slate-600 self-center px-2">Không có phòng khớp "{roomQuery.trim()}".</p>
              )}
              {filteredStationRooms.map((r) => (
                <button
                  key={r.roomName}
                  type="button"
                  onClick={() => chooseStation(r.roomName)}
                  className="text-left rounded-2xl border border-[#C7D6EA] bg-white shadow-card hover:shadow-card-hover hover:border-[#8DB2E2] p-4 transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-slate-900">{r.roomName}</div>
                    <Badge variant={r.active > 0 ? 'blue' : 'slate'} size="sm">
                      {r.active} chờ
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {r.departments.join(', ')}
                    {r.floor ? ` · Tầng ${r.floor}` : ''}
                  </div>
                  {r.doctors.length > 0 && (
                    <div className="text-xs text-slate-700 mt-2 truncate">{r.doctors.join(', ')}</div>
                  )}
                </button>
              ))}
            </div>
          )}
        </Card>
      ) : (
      <>
      {/* Check-in nhanh: đặt đầu trang, một ô duy nhất có gợi ý */}
      <QuickCheckInCard
        appointments={appointments}
        checkInCode={checkInCode}
        checkingInLookup={checkingInLookup}
        handleQuickCheckIn={handleQuickCheckIn}
        lastCheckedIn={lastCheckedIn}
        openTriageModal={openTriageModal}
        quickCheckIn={quickCheckIn}
        quickCheckInMatches={quickCheckInMatches}
        quickCheckInRef={quickCheckInRef}
        quickCheckInSuggestions={quickCheckInSuggestions}
        setCameraError={setCameraError}
        setCheckInCode={setCheckInCode}
        setLastCheckedIn={setLastCheckedIn}
        setQrInput={setQrInput}
        setQrModalOpen={setQrModalOpen}
      />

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
      <ReceptionPatientList
        busyId={busyId}
        completedCount={completedCount}
        handleCheckInRow={handleCheckInRow}
        lanes={lanes}
        loading={loading}
        openTriageModal={openTriageModal}
        pagedAppointments={pagedAppointments}
        PATIENT_PAGE_SIZE={PATIENT_PAGE_SIZE}
        receptionSuggestions={receptionSuggestions}
        renderLaneCard={renderLaneCard}
        safePatientPage={safePatientPage}
        searchQuery={searchQuery}
        sentDirectionIds={sentDirectionIds}
        sessionFilter={sessionFilter}
        setDirectionApt={setDirectionApt}
        setPatientPage={setPatientPage}
        setSearchQuery={setSearchQuery}
        setSessionFilter={setSessionFilter}
        setStatusFilter={setStatusFilter}
        setViewMode={setViewMode}
        setWalkInOpen={setWalkInOpen}
        sortedAppointments={sortedAppointments}
        statusFilter={statusFilter}
        totalPatientPages={totalPatientPages}
        viewMode={viewMode}
      />

      {/* Live Clinic Load Board */}
      {clinicsLoad.length > 0 && (
        <ClinicLoadBoard
          clinicsLoad={clinicsLoad}
          selectedDate={selectedDate}
        />
      )}
      </>
      )}

      {/* Modal Gửi hướng dẫn phòng khám cho bệnh nhân */}
      <ClinicDirectionModal
        directionApt={directionApt}
        setDirectionApt={setDirectionApt}
        setSentDirectionIds={setSentDirectionIds}
        toast={toast}
      />

      {/* Walk-in Registration Modal */}
      <WalkInModal
        doctors={doctors}
        handleCreateWalkIn={handleCreateWalkIn}
        newDob={newDob}
        newFullName={newFullName}
        newGender={newGender}
        newPhone={newPhone}
        patientResults={patientResults}
        patientSearch={patientSearch}
        selectedPatientId={selectedPatientId}
        setNewDob={setNewDob}
        setNewFullName={setNewFullName}
        setNewGender={setNewGender}
        setNewPhone={setNewPhone}
        setPatientSearch={setPatientSearch}
        setSelectedPatientId={setSelectedPatientId}
        setWalkInComplaint={setWalkInComplaint}
        setWalkInDate={setWalkInDate}
        setWalkInDoctorId={setWalkInDoctorId}
        setWalkInMode={setWalkInMode}
        setWalkInOpen={setWalkInOpen}
        setWalkInPriority={setWalkInPriority}
        setWalkInSession={setWalkInSession}
        walkInComplaint={walkInComplaint}
        walkInDate={walkInDate}
        walkInDoctorId={walkInDoctorId}
        walkInMode={walkInMode}
        walkInOpen={walkInOpen}
        walkInPriority={walkInPriority}
        walkInSession={walkInSession}
        walkInSubmitting={walkInSubmitting}
      />

      {/* Triage Vitals & BHYT Checklist Modal */}
      <TriageModal
        allergyDropdownOpen={allergyDropdownOpen}
        bloodGlucose={bloodGlucose}
        checklist={checklist}
        chiefComplaint={chiefComplaint}
        computedBmi={computedBmi}
        consciousness={consciousness}
        filteredRoutingOptions={filteredRoutingOptions}
        handleSaveTriage={handleSaveTriage}
        matchedAllergens={matchedAllergens}
        medicalHistoryTags={medicalHistoryTags}
        newAllergyName={newAllergyName}
        newAllergyReaction={newAllergyReaction}
        painScore={painScore}
        routingDepartmentFilter={routingDepartmentFilter}
        routingDepartments={routingDepartments}
        routingOptions={routingOptions}
        savingTriage={savingTriage}
        setAllergyDropdownOpen={setAllergyDropdownOpen}
        setBloodGlucose={setBloodGlucose}
        setChecklist={setChecklist}
        setChiefComplaint={setChiefComplaint}
        setConsciousness={setConsciousness}
        setMedicalHistoryTags={setMedicalHistoryTags}
        setNewAllergyName={setNewAllergyName}
        setNewAllergyReaction={setNewAllergyReaction}
        setPainScore={setPainScore}
        setRoutingDepartmentFilter={setRoutingDepartmentFilter}
        setTargetDoctorId={setTargetDoctorId}
        setTriageAllergies={setTriageAllergies}
        setTriageApt={setTriageApt}
        setTriageNotes={setTriageNotes}
        setTriagePriority={setTriagePriority}
        setVitals={setVitals}
        targetDoctorId={targetDoctorId}
        triageAllergies={triageAllergies}
        triageApt={triageApt}
        triageNotes={triageNotes}
        triagePriority={triagePriority}
        vitals={vitals}
      />

      {/* QR Code Scanner Modal */}
      <QrCheckInModal
        cameraActive={cameraActive}
        cameraError={cameraError}
        handleQrCheckInSubmit={handleQrCheckInSubmit}
        handleStartCameraScanner={handleStartCameraScanner}
        qrInput={qrInput}
        qrModalOpen={qrModalOpen}
        qrScanning={qrScanning}
        setQrInput={setQrInput}
        setQrModalOpen={setQrModalOpen}
        stopCameraScanner={stopCameraScanner}
        videoRef={videoRef}
      />
    </div>
  );
};
