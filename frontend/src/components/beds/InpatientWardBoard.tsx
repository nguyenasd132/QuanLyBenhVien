import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  BedDouble,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  DoorOpen,
  Edit3,
  LayoutGrid,
  List,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  Trash2,
  UserPlus,
  Wrench,
  XCircle,
} from 'lucide-react';
import { adminApi, nurseApi } from '@/lib/api';
import { formatDateTimeVN, formatDateVN } from '@/lib/format';
import { fuzzyMatchPatient } from '@/lib/fuzzy';
import type {
  AdmissionRequestDto,
  BedDto,
  BedStatus,
  NurseBedsResponseDto,
  PatientSummaryDto,
} from '@/types';
import {
  Badge,
  BedStatusBadge,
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
  Table,
  Textarea,
  useToast,
} from '@/components/ui';

export interface InpatientWardBoardProps {
  portal: 'NURSE' | 'ADMIN';
  initialDepartmentId?: string;
  onEditRoom?: (roomId: string) => void;
  onAddBedInRoom?: (roomId: string) => void;
  onEditBed?: (bed: BedDto) => void;
  onDeleteBed?: (bed: BedDto) => void;
  onDataMutated?: () => void;
  refreshSignal?: number;
}

type ViewMode = 'FLOOR_PLAN' | 'LIST' | 'TABLE';
type AdmissionQueueTab = 'PENDING' | 'ASSIGNED' | 'ALL';

interface RoomGroup {
  roomId: string;
  roomCode: string;
  roomName: string;
  floor: string | null;
  departmentId: string;
  departmentName: string;
  beds: BedDto[];
}

interface DeptGroup {
  departmentId: string;
  departmentName: string;
  rooms: RoomGroup[];
}

function getShortSlotLabel(bedNumber: string, fallbackIndex: number): string {
  const match = bedNumber.match(/(\d+)$/);
  if (match) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > 0) {
      const mod = ((n - 1) % 10) + 1;
      return String(mod).padStart(2, '0');
    }
  }
  return String(fallbackIndex + 1).padStart(2, '0');
}

export const InpatientWardBoard: React.FC<InpatientWardBoardProps> = ({
  portal,
  initialDepartmentId,
  onEditRoom,
  onAddBedInRoom,
  onEditBed,
  onDeleteBed,
  onDataMutated,
  refreshSignal = 0,
}) => {
  const toast = useToast();

  const [data, setData] = useState<NurseBedsResponseDto | null>(null);
  const [admissionRequests, setAdmissionRequests] = useState<AdmissionRequestDto[]>([]);
  const [admissionTab, setAdmissionTab] = useState<AdmissionQueueTab>('PENDING');
  const [loading, setLoading] = useState<boolean>(true);
  const [assigningRequestId, setAssigningRequestId] = useState<string | null>(null);

  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>(
    initialDepartmentId || 'ALL'
  );
  const [statusFilter, setStatusFilter] = useState<'ALL' | BedStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('FLOOR_PLAN');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedBedId, setSelectedBedId] = useState<string | null>(null);
  const [busyBedId, setBusyBedId] = useState<string | null>(null);

  // Manual pick from admission request banner
  const [pendingManualRequest, setPendingManualRequest] = useState<AdmissionRequestDto | null>(null);

  // Manual Admission Request Assign Modal
  const [manualAssignReq, setManualAssignReq] = useState<AdmissionRequestDto | null>(null);
  const [manualAssignDeptId, setManualAssignDeptId] = useState<string>('');
  const [manualAssignBeds, setManualAssignBeds] = useState<BedDto[]>([]);
  const [manualAssignBedId, setManualAssignBedId] = useState<string>('');
  const [manualAssignNotes, setManualAssignNotes] = useState<string>('');
  const [loadingManualBeds, setLoadingManualBeds] = useState<boolean>(false);

  // Cancel Admission Request Modal
  const [cancelReq, setCancelReq] = useState<AdmissionRequestDto | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('');

  // Admit Modal (with fuzzy search + synchronized Select)
  const [admitBed, setAdmitBed] = useState<BedDto | null>(null);
  const [admitRecordId, setAdmitRecordId] = useState<string | undefined>(undefined);
  const [patientSearch, setPatientSearch] = useState<string>('');
  const [patients, setPatients] = useState<PatientSummaryDto[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [admitNotes, setAdmitNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Auto-Admit Modal (Quick auto assign without picking specific bed)
  const [autoAdmitOpen, setAutoAdmitOpen] = useState<boolean>(false);
  const [autoPatientSearch, setAutoPatientSearch] = useState<string>('');
  const [autoPatients, setAutoPatients] = useState<PatientSummaryDto[]>([]);
  const [autoSelectedPatientId, setAutoSelectedPatientId] = useState<string>('');
  const [autoDeptId, setAutoDeptId] = useState<string>('');
  const [autoNotes, setAutoNotes] = useState<string>('');

  // Transfer Modal
  const [transferBed, setTransferBed] = useState<BedDto | null>(null);
  const [targetBedId, setTargetBedId] = useState<string>('');
  const [transferNotes, setTransferNotes] = useState<string>('');
  const [availableBedsForTransfer, setAvailableBedsForTransfer] = useState<BedDto[]>([]);

  // Discharge Modal
  const [dischargeBed, setDischargeBed] = useState<BedDto | null>(null);
  const [dischargeNotes, setDischargeNotes] = useState<string>('');

  useEffect(() => {
    if (initialDepartmentId) {
      setSelectedDepartmentId(initialDepartmentId);
      setSelectedRoomId(null);
      setViewMode('FLOOR_PLAN');
    }
  }, [initialDepartmentId]);

  const api = useMemo(
    () =>
      portal === 'ADMIN'
        ? {
            getBeds: adminApi.getBedsOverview,
            searchPatients: adminApi.searchBedPatients,
            admitBed: adminApi.admitBed,
            autoAdmitBed: adminApi.autoAdmitBed,
            transferBed: adminApi.transferBed,
            dischargeBed: adminApi.dischargeBed,
            updateBedStatus: adminApi.updateBedStatus,
            getAdmissionRequests: adminApi.getAdmissionRequests,
            assignAdmissionRequest: adminApi.assignAdmissionRequest,
            cancelAdmissionRequest: adminApi.cancelAdmissionRequest,
          }
        : {
            getBeds: nurseApi.getBeds,
            searchPatients: nurseApi.getPatients,
            admitBed: nurseApi.admitBed,
            autoAdmitBed: nurseApi.autoAdmitBed,
            transferBed: nurseApi.transferBed,
            dischargeBed: nurseApi.dischargeBed,
            updateBedStatus: nurseApi.updateBedStatus,
            getAdmissionRequests: nurseApi.getAdmissionRequests,
            assignAdmissionRequest: nurseApi.assignAdmissionRequest,
            cancelAdmissionRequest: nurseApi.cancelAdmissionRequest,
          },
    [portal]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [bedsRes, reqsRes] = await Promise.all([
        api.getBeds({
          departmentId: selectedDepartmentId === 'ALL' ? undefined : selectedDepartmentId,
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          search: searchQuery.trim() || undefined,
        }),
        api.getAdmissionRequests({ status: 'ALL' }),
      ]);
      setData(bedsRes);
      setAdmissionRequests(reqsRes);
    } catch (err) {
      toast.error(
        'Không thể tải dữ liệu giường bệnh',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [api, selectedDepartmentId, statusFilter, searchQuery, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshSignal]);

  // Fetch & fuzzy-rank patients inside Admit Modal
  useEffect(() => {
    if (!admitBed) return;
    let cancelled = false;
    const fetchPatients = async () => {
      try {
        const res = await api.searchPatients(patientSearch.trim() || undefined, true);
        if (cancelled) return;
        const ranked = patientSearch.trim()
          ? res
              .map((p) => ({ p, m: fuzzyMatchPatient(p, patientSearch) }))
              .filter((x) => x.m.matched)
              .sort((a, b) => b.m.score - a.m.score)
              .map((x) => x.p)
          : res;
        setPatients(ranked);
        if (admitRecordId && ranked.some((p) => p.id === selectedPatientId)) {
          return;
        }
        if (ranked.length > 0 && (!selectedPatientId || !ranked.some((p) => p.id === selectedPatientId))) {
          setSelectedPatientId(ranked[0].id);
        }
      } catch {
        // ignore transient search errors
      }
    };
    void fetchPatients();
    return () => {
      cancelled = true;
    };
  }, [admitBed, patientSearch, api, admitRecordId, selectedPatientId]);

  // Fetch & fuzzy-rank patients inside Auto-Admit Modal
  useEffect(() => {
    if (!autoAdmitOpen) return;
    let cancelled = false;
    const fetchAutoPatients = async () => {
      try {
        const res = await api.searchPatients(autoPatientSearch.trim() || undefined, true);
        if (cancelled) return;
        const ranked = autoPatientSearch.trim()
          ? res
              .map((p) => ({ p, m: fuzzyMatchPatient(p, autoPatientSearch) }))
              .filter((x) => x.m.matched)
              .sort((a, b) => b.m.score - a.m.score)
              .map((x) => x.p)
          : res;
        setAutoPatients(ranked);
        if (
          ranked.length > 0 &&
          (!autoSelectedPatientId || !ranked.some((p) => p.id === autoSelectedPatientId))
        ) {
          setAutoSelectedPatientId(ranked[0].id);
        }
      } catch {
        // ignore
      }
    };
    void fetchAutoPatients();
    return () => {
      cancelled = true;
    };
  }, [autoAdmitOpen, autoPatientSearch, api, autoSelectedPatientId]);

  // Fetch available beds for Transfer Modal
  useEffect(() => {
    if (!transferBed) return;
    let cancelled = false;
    const fetchAvailBeds = async () => {
      try {
        const res = await api.getBeds({ status: 'AVAILABLE' });
        if (!cancelled) {
          setAvailableBedsForTransfer(res.beds);
          if (res.beds.length > 0) setTargetBedId(res.beds[0].id);
        }
      } catch {
        // ignore
      }
    };
    void fetchAvailBeds();
    return () => {
      cancelled = true;
    };
  }, [transferBed, api]);

  // Fetch available beds for Manual Admission Request Modal
  useEffect(() => {
    if (!manualAssignReq) return;
    let cancelled = false;
    const fetchManualBeds = async () => {
      setLoadingManualBeds(true);
      try {
        const res = await api.getBeds({
          departmentId: manualAssignDeptId || undefined,
          status: 'AVAILABLE',
        });
        if (!cancelled) {
          setManualAssignBeds(res.beds);
          setManualAssignBedId(res.beds[0]?.id || '');
        }
      } catch {
        if (!cancelled) setManualAssignBeds([]);
      } finally {
        if (!cancelled) setLoadingManualBeds(false);
      }
    };
    void fetchManualBeds();
    return () => {
      cancelled = true;
    };
  }, [manualAssignReq, manualAssignDeptId, api]);

  const groupedByDeptAndRoom: DeptGroup[] = useMemo(() => {
    if (!data) return [];
    const deptMap = new Map<
      string,
      {
        departmentId: string;
        departmentName: string;
        rooms: Map<string, RoomGroup>;
      }
    >();

    data.beds.forEach((bed) => {
      if (!deptMap.has(bed.departmentId)) {
        deptMap.set(bed.departmentId, {
          departmentId: bed.departmentId,
          departmentName: bed.departmentName,
          rooms: new Map(),
        });
      }
      const deptEntry = deptMap.get(bed.departmentId)!;
      if (!deptEntry.rooms.has(bed.roomId)) {
        deptEntry.rooms.set(bed.roomId, {
          roomId: bed.roomId,
          roomCode: bed.roomCode,
          roomName: bed.roomName,
          floor: bed.floor,
          departmentId: bed.departmentId,
          departmentName: bed.departmentName,
          beds: [],
        });
      }
      deptEntry.rooms.get(bed.roomId)!.beds.push(bed);
    });

    return Array.from(deptMap.values()).map((d) => ({
      ...d,
      rooms: Array.from(d.rooms.values()).sort((a, b) => a.roomCode.localeCompare(b.roomCode)),
    }));
  }, [data]);

  const allRoomsFlat: RoomGroup[] = useMemo(
    () => groupedByDeptAndRoom.flatMap((d) => d.rooms),
    [groupedByDeptAndRoom]
  );

  const activeRoom: RoomGroup | null = useMemo(() => {
    if (!selectedRoomId) return null;
    return allRoomsFlat.find((r) => r.roomId === selectedRoomId) || null;
  }, [allRoomsFlat, selectedRoomId]);

  const sameDeptRooms: RoomGroup[] = useMemo(() => {
    if (!activeRoom) return [];
    return allRoomsFlat.filter((r) => r.departmentId === activeRoom.departmentId);
  }, [allRoomsFlat, activeRoom]);

  const selectedBed: BedDto | null = useMemo(() => {
    if (!data) return null;
    if (selectedBedId) {
      const found = data.beds.find((b) => b.id === selectedBedId);
      if (found) return found;
    }
    if (activeRoom && activeRoom.beds.length > 0) {
      return activeRoom.beds[0];
    }
    return null;
  }, [data, selectedBedId, activeRoom]);

  const pendingAdmissionCount = useMemo(
    () => admissionRequests.filter((r) => r.admission.status === 'PENDING').length,
    [admissionRequests]
  );
  const urgentPendingCount = useMemo(
    () =>
      admissionRequests.filter(
        (r) => r.admission.status === 'PENDING' && r.admission.priority === 'URGENT'
      ).length,
    [admissionRequests]
  );

  const filteredAdmissionRequests = useMemo(() => {
    if (admissionTab === 'ALL') return admissionRequests;
    return admissionRequests.filter((r) => r.admission.status === admissionTab);
  }, [admissionRequests, admissionTab]);

  const deptAvailMap = useMemo(() => {
    const map = new Map<string, number>();
    data?.byDepartment.forEach((d) => map.set(d.departmentId, d.available));
    return map;
  }, [data]);

  const notifyMutated = async () => {
    await loadAll();
    onDataMutated?.();
  };

  const openAdmitModalForBed = (bed: BedDto, prefilledReq?: AdmissionRequestDto | null) => {
    const activeReq = prefilledReq ?? pendingManualRequest;
    setAdmitBed(bed);
    if (activeReq) {
      setAdmitRecordId(activeReq.recordId);
      setPatientSearch(activeReq.patientCode);
      setSelectedPatientId(activeReq.patientId);
      setAdmitNotes(activeReq.admission.reason || activeReq.diagnosis || '');
    } else {
      setAdmitRecordId(undefined);
      setPatientSearch('');
      setSelectedPatientId('');
      setAdmitNotes('');
    }
  };

  const handleOpenAutoAdmitModal = () => {
    const preferredDept =
      selectedDepartmentId !== 'ALL'
        ? selectedDepartmentId
        : data?.byDepartment.find((d) => d.available > 0)?.departmentId ||
          data?.byDepartment[0]?.departmentId ||
          '';
    setAutoDeptId(preferredDept);
    setAutoPatientSearch('');
    setAutoSelectedPatientId('');
    setAutoNotes('');
    setAutoAdmitOpen(true);
  };

  const handleAdmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admitBed || !selectedPatientId) return;
    setSubmitting(true);
    try {
      const updatedBed = await api.admitBed(admitBed.id, {
        patientId: selectedPatientId,
        notes: admitNotes.trim() || undefined,
        admissionRecordId: admitRecordId,
      });
      toast.success(
        `Đã xếp giường ${admitBed.bedNumber}`,
        `Phòng ${admitBed.roomName} • ${admitBed.departmentName}`
      );
      setAdmitBed(null);
      setAdmitRecordId(undefined);
      setAdmitNotes('');
      setPendingManualRequest(null);
      setSelectedBedId(updatedBed.id);
      await notifyMutated();
    } catch (err) {
      toast.error(
        'Tiếp nhận giường bệnh thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAutoAdmitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoSelectedPatientId || !autoDeptId) return;
    setSubmitting(true);
    try {
      const assignedBed = await api.autoAdmitBed({
        patientId: autoSelectedPatientId,
        departmentId: autoDeptId,
        notes: autoNotes.trim() || undefined,
      });
      toast.success(
        `Đã xếp tự động giường ${assignedBed.bedNumber}`,
        `${assignedBed.roomName} • ${assignedBed.departmentName}`
      );
      setAutoAdmitOpen(false);
      setViewMode('FLOOR_PLAN');
      setStatusFilter('ALL');
      setSearchQuery('');
      setSelectedDepartmentId(assignedBed.departmentId);
      setSelectedRoomId(assignedBed.roomId);
      setSelectedBedId(assignedBed.id);
      await notifyMutated();
    } catch (err) {
      toast.error(
        'Xếp phòng tự động thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAutoAssignAdmissionRequest = async (req: AdmissionRequestDto) => {
    setAssigningRequestId(req.recordId);
    try {
      const { bed } = await api.assignAdmissionRequest(req.recordId, { mode: 'AUTO' });
      toast.success(
        `Đã xếp tự động giường ${bed.bedNumber}`,
        `${req.patientName} (${req.patientCode}) • ${bed.roomName}`
      );
      setPendingManualRequest(null);
      setViewMode('FLOOR_PLAN');
      setStatusFilter('ALL');
      setSearchQuery('');
      setSelectedDepartmentId(bed.departmentId);
      setSelectedRoomId(bed.roomId);
      setSelectedBedId(bed.id);
      await notifyMutated();
    } catch (err) {
      toast.error(
        'Xếp giường tự động thất bại',
        err instanceof Error ? err.message : 'Vui lòng chọn giường thủ công hoặc thử khoa khác'
      );
    } finally {
      setAssigningRequestId(null);
    }
  };

  const handleManualAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualAssignReq || !manualAssignBedId) return;
    setSubmitting(true);
    try {
      const { bed } = await api.assignAdmissionRequest(manualAssignReq.recordId, {
        mode: 'MANUAL',
        bedId: manualAssignBedId,
        notes: manualAssignNotes.trim() || undefined,
      });
      toast.success(
        `Đã xếp giường ${bed.bedNumber}`,
        `${manualAssignReq.patientName} • ${bed.roomName}`
      );
      setManualAssignReq(null);
      setPendingManualRequest(null);
      setViewMode('FLOOR_PLAN');
      setStatusFilter('ALL');
      setSearchQuery('');
      setSelectedDepartmentId(bed.departmentId);
      setSelectedRoomId(bed.roomId);
      setSelectedBedId(bed.id);
      await notifyMutated();
    } catch (err) {
      toast.error(
        'Xếp giường thủ công thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAdmissionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelReq) return;
    setSubmitting(true);
    try {
      await api.cancelAdmissionRequest(cancelReq.recordId, {
        reason: cancelReason.trim() || undefined,
      });
      toast.info(`Đã hủy chỉ định nhập viện của ${cancelReq.patientName}`);
      setCancelReq(null);
      setCancelReason('');
      await notifyMutated();
    } catch (err) {
      toast.error(
        'Hủy chỉ định thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferBed || !targetBedId) return;
    setSubmitting(true);
    try {
      const newBed = await api.transferBed(transferBed.id, {
        targetBedId,
        notes: transferNotes.trim() || undefined,
      });
      toast.success(
        `Đã chuyển bệnh nhân từ giường ${transferBed.bedNumber}`,
        `Sang giường ${newBed.bedNumber} (${newBed.roomName})`
      );
      setTransferBed(null);
      setTransferNotes('');
      setSelectedBedId(newBed.id);
      await notifyMutated();
    } catch (err) {
      toast.error(
        'Chuyển giường thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDischarge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dischargeBed) return;
    setSubmitting(true);
    try {
      await api.dischargeBed(dischargeBed.id, {
        notes: dischargeNotes.trim() || undefined,
      });
      toast.success(`Đã xuất viện & trả giường ${dischargeBed.bedNumber}`);
      setDischargeBed(null);
      setDischargeNotes('');
      await notifyMutated();
    } catch (err) {
      toast.error(
        'Xuất viện thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMaintenance = async (bed: BedDto) => {
    const nextStatus = bed.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE';
    setBusyBedId(bed.id);
    try {
      await api.updateBedStatus(bed.id, {
        status: nextStatus,
        notes: nextStatus === 'MAINTENANCE' ? 'Đang bảo trì vệ sinh giường' : undefined,
      });
      toast.success(
        nextStatus === 'MAINTENANCE'
          ? `Giường ${bed.bedNumber} chuyển sang Bảo trì`
          : `Giường ${bed.bedNumber} đã sẵn sàng sử dụng`
      );
      await notifyMutated();
    } catch (err) {
      toast.error(
        'Cập nhật trạng thái giường thất bại',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setBusyBedId(null);
    }
  };

  const summary = data?.summary;
  const isFilteredOrSearched = statusFilter !== 'ALL' || searchQuery.trim().length > 0;
  const effectiveRenderMode: 'FLOOR_L1' | 'FLOOR_L2' | 'EXPANDED_CARDS' | 'ADMIN_TABLE' =
    portal === 'ADMIN' && viewMode === 'TABLE'
      ? 'ADMIN_TABLE'
      : viewMode === 'LIST' || isFilteredOrSearched
        ? 'EXPANDED_CARDS'
        : activeRoom
          ? 'FLOOR_L2'
          : 'FLOOR_L1';

  const renderBedCard = (bed: BedDto, compact = false) => {
    const isOccupied = bed.status === 'OCCUPIED';
    const isAvailable = bed.status === 'AVAILABLE';
    const isMaint = bed.status === 'MAINTENANCE';
    const isSelected = selectedBed?.id === bed.id;

    return (
      <div
        key={bed.id}
        data-testid={`bed-card-${bed.bedNumber}`}
        data-bed-status={bed.status}
        onClick={() => {
          setSelectedBedId(bed.id);
          if (pendingManualRequest && isAvailable) {
            openAdmitModalForBed(bed, pendingManualRequest);
          }
        }}
        className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all cursor-pointer ${
          isOccupied
            ? 'bg-[#EDF3FB] border-[#7BA7DF]'
            : isAvailable
              ? pendingManualRequest
                ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-400/50 hover:bg-emerald-50'
                : 'bg-white border-emerald-300 hover:border-emerald-500'
              : 'bg-amber-50/40 border-amber-300'
        } ${isSelected ? 'ring-2 ring-[#1D5BB8] shadow-md' : ''}`}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-sm text-slate-900">
              <BedDouble
                className={`h-4 w-4 ${
                  isOccupied
                    ? 'text-[#1D5BB8]'
                    : isAvailable
                      ? 'text-emerald-700'
                      : 'text-amber-800'
                }`}
              />
              {bed.bedNumber}
            </span>
            <BedStatusBadge status={bed.status} />
          </div>

          {isOccupied && bed.currentPatient ? (
            <div className="p-2.5 rounded-xl bg-white border border-[#C7D6EA] text-xs space-y-0.5">
              <p className="font-bold text-slate-900 truncate">{bed.currentPatient.fullName}</p>
              <p className="text-slate-600 font-mono text-xs">
                {bed.currentPatient.patientCode}
                {bed.currentPatient.phone ? ` • ${bed.currentPatient.phone}` : ''}
              </p>
              {!compact && bed.admittedAt && (
                <p className="text-xs text-slate-600">
                  Nhập viện: {formatDateTimeVN(bed.admittedAt)}
                </p>
              )}
            </div>
          ) : isAvailable ? (
            <p className="text-xs text-emerald-800 font-medium">
              {pendingManualRequest
                ? `Bấm để xếp cho ${pendingManualRequest.patientName}`
                : 'Sẵn sàng tiếp nhận bệnh nhân nội trú.'}
            </p>
          ) : (
            <p className="text-xs text-amber-800">
              {bed.notes || 'Giường đang bảo trì / vệ sinh.'}
            </p>
          )}

          {isOccupied && bed.notes && !compact && (
            <p className="text-xs text-slate-600 line-clamp-2">Ghi chú: {bed.notes}</p>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#C7D6EA]"
          onClick={(e) => e.stopPropagation()}
        >
          {isAvailable && (
            <>
              <Button
                variant="primary"
                size="xs"
                leftIcon={<UserPlus className="h-3.5 w-3.5" />}
                onClick={() => openAdmitModalForBed(bed)}
              >
                Nhập viện
              </Button>
              <Button
                variant="outline"
                size="xs"
                loading={busyBedId === bed.id}
                leftIcon={<Wrench className="h-3.5 w-3.5" />}
                onClick={() => void handleToggleMaintenance(bed)}
              >
                Bảo trì
              </Button>
            </>
          )}
          {isOccupied && (
            <>
              <Button
                variant="secondary"
                size="xs"
                leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" />}
                onClick={() => setTransferBed(bed)}
              >
                Chuyển giường
              </Button>
              <Button
                variant="outline"
                size="xs"
                leftIcon={<LogOut className="h-3.5 w-3.5 text-rose-800" />}
                onClick={() => setDischargeBed(bed)}
              >
                Xuất viện
              </Button>
            </>
          )}
          {isMaint && (
            <Button
              variant="success"
              size="xs"
              loading={busyBedId === bed.id}
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
              onClick={() => void handleToggleMaintenance(bed)}
            >
              Mở lại giường
            </Button>
          )}

          {portal === 'ADMIN' && onEditBed && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onEditBed(bed)}
              aria-label={`Sửa giường ${bed.bedNumber}`}
            >
              <Edit3 className="h-3.5 w-3.5 text-slate-700" />
            </Button>
          )}
          {portal === 'ADMIN' && !isOccupied && onDeleteBed && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onDeleteBed(bed)}
              aria-label={`Xóa giường ${bed.bedNumber}`}
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-600" />
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* 5 Summary KPIs */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Card padding="sm">
            <p className="text-xs font-semibold text-slate-600">Tổng số giường</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">{summary.total}</p>
          </Card>
          <Card padding="sm">
            <p className="text-xs font-semibold text-slate-600">Đang sử dụng</p>
            <p className="text-2xl font-extrabold text-[#1D5BB8] mt-1">{summary.occupied}</p>
          </Card>
          <Card padding="sm">
            <p className="text-xs font-semibold text-slate-600">Giường trống</p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1">{summary.available}</p>
          </Card>
          <Card padding="sm">
            <p className="text-xs font-semibold text-slate-600">Bảo trì</p>
            <p className="text-2xl font-extrabold text-amber-800 mt-1">{summary.maintenance}</p>
          </Card>
          <Card padding="sm" className="col-span-2 sm:col-span-1 bg-[#DCEAFB]/50">
            <p className="text-xs font-semibold text-[#1D5BB8]">Công suất lấp đầy</p>
            <p className="text-2xl font-extrabold text-[#1D5BB8] mt-1">
              {summary.occupancyRate}%
            </p>
          </Card>
        </div>
      )}

      {/* Doctor Admission Requests Queue */}
      <Card className="border-[#9EC0EC] overflow-hidden" data-testid="admission-requests-panel">
        <CardHeader className="bg-[#EDF3FB] py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#1D5BB8] text-white flex items-center justify-center shrink-0">
              <ClipboardCheck className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-sm sm:text-base">
                  Chỉ định nhập viện từ Bác sĩ
                </CardTitle>
                <Badge variant={pendingAdmissionCount > 0 ? 'amber' : 'emerald'} size="sm">
                  {pendingAdmissionCount} chờ xếp phòng
                </Badge>
                {urgentPendingCount > 0 && (
                  <Badge variant="rose" size="sm" dot pulse>
                    {urgentPendingCount} khẩn cấp
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Xác nhận xếp phòng tự động đúng chuyên khoa hoặc chọn giường thủ công trên sơ đồ.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'PENDING', label: `Chờ xếp phòng (${pendingAdmissionCount})` },
                { id: 'ASSIGNED', label: 'Đã xếp phòng' },
                { id: 'ALL', label: `Tất cả (${admissionRequests.length})` },
              ] as const
            ).map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setAdmissionTab(tabItem.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                  admissionTab === tabItem.id
                    ? 'bg-[#1D5BB8] border-[#1D5BB8] text-white'
                    : 'bg-white border-[#C7D6EA] text-slate-700 hover:bg-[#DCEAFB]/60'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="p-4">
          {filteredAdmissionRequests.length === 0 ? (
            <p className="text-xs text-slate-600 text-center py-2">
              {admissionTab === 'PENDING'
                ? 'Hiện không có chỉ định nhập viện nào đang chờ xếp phòng.'
                : 'Không có hồ sơ chỉ định nhập viện trong mục này.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {filteredAdmissionRequests.map((req) => {
                const isPending = req.admission.status === 'PENDING';
                const isAssigned = req.admission.status === 'ASSIGNED';
                const isUrgent = req.admission.priority === 'URGENT';
                const deptAvail = deptAvailMap.get(req.admission.departmentId);

                return (
                  <div
                    key={req.recordId}
                    data-testid={`admission-req-${req.recordCode}`}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 ${
                      isPending && isUrgent
                        ? 'bg-rose-50/50 border-rose-300'
                        : isPending
                          ? 'bg-white border-[#9EC0EC]'
                          : isAssigned
                            ? 'bg-emerald-50/40 border-emerald-300'
                            : 'bg-slate-50 border-slate-300'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isUrgent ? (
                            <Badge variant="rose" size="sm" dot pulse>
                              Khẩn cấp
                            </Badge>
                          ) : (
                            <Badge variant="blue" size="sm">
                              Thường
                            </Badge>
                          )}
                          <span className="font-bold text-sm text-slate-900">
                            {req.patientName}
                          </span>
                          <span className="font-mono text-xs text-slate-600">
                            ({req.patientCode})
                          </span>
                        </div>
                        <Badge
                          variant={isPending ? 'amber' : isAssigned ? 'emerald' : 'slate'}
                          size="sm"
                        >
                          {isPending
                            ? 'Chờ xếp phòng'
                            : isAssigned
                              ? `Đã xếp ${req.admission.assignedBedNumber || 'giường'}`
                              : 'Đã hủy'}
                        </Badge>
                      </div>

                      <p className="text-xs text-slate-800">
                        <strong>Chẩn đoán:</strong> {req.diagnosis}
                        {req.icdCode ? ` (${req.icdCode})` : ''}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span>
                          <strong>Khoa chỉ định:</strong>{' '}
                          <span className="text-[#1D5BB8] font-semibold">
                            {req.admission.departmentName || 'Nội trú'}
                          </span>
                          {deptAvail !== undefined && ` (${deptAvail} giường trống)`}
                        </span>
                        <span>
                          <strong>Bác sĩ:</strong> {req.doctorName}
                        </span>
                      </div>

                      {req.admission.reason && (
                        <p className="text-xs text-slate-600 bg-[#EDF3FB] border border-[#C7D6EA] rounded-xl px-2.5 py-1.5">
                          Lý do: {req.admission.reason}
                        </p>
                      )}

                      {isAssigned && req.admission.assignedBedNumber && (
                        <p className="text-xs text-emerald-800 font-semibold">
                          Phòng {req.admission.assignedRoomName} • Giường{' '}
                          {req.admission.assignedBedNumber} (
                          {req.admission.assignmentMode === 'AUTO' ? 'Xếp tự động' : 'Xếp thủ công'}
                          {req.admission.assignedByName
                            ? ` bởi ${req.admission.assignedByName}`
                            : ''}
                          )
                        </p>
                      )}
                    </div>

                    {isPending && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#C7D6EA]">
                        <Button
                          variant="primary"
                          size="xs"
                          loading={assigningRequestId === req.recordId}
                          leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                          onClick={() => void handleAutoAssignAdmissionRequest(req)}
                        >
                          Xếp tự động (đúng khoa)
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          leftIcon={<BedDouble className="h-3.5 w-3.5" />}
                          onClick={() => {
                            setManualAssignReq(req);
                            setManualAssignDeptId(req.admission.departmentId);
                            setManualAssignNotes(req.admission.reason || req.diagnosis || '');
                          }}
                        >
                          Chọn giường thủ công
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          leftIcon={<XCircle className="h-3.5 w-3.5 text-rose-600" />}
                          onClick={() => {
                            setCancelReq(req);
                            setCancelReason('');
                          }}
                        >
                          Hủy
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

      {/* Banner when manual picking on floor plan */}
      {pendingManualRequest && (
        <div className="p-3.5 rounded-2xl bg-[#1D5BB8] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="text-xs sm:text-sm">
            <span className="font-bold">Đang chọn giường thủ công trên sơ đồ:</span>{' '}
            <span>
              {pendingManualRequest.patientName} ({pendingManualRequest.patientCode}) →{' '}
              {pendingManualRequest.admission.departmentName}
            </span>
            <p className="text-xs text-blue-100 mt-0.5">
              Bấm vào phòng trên sơ đồ tầng, sau đó bấm trực tiếp vào bất kỳ giường trống màu xanh nào để xếp viện ngay.
            </p>
          </div>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => setPendingManualRequest(null)}
          >
            Thoát chế độ chọn
          </Button>
        </div>
      )}

      {/* Department occupancy filter chips (strictly <button>, zero <select> outside modals) */}
      {data && data.byDepartment.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedDepartmentId('ALL');
              setSelectedRoomId(null);
            }}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all ${
              selectedDepartmentId === 'ALL'
                ? 'bg-[#1D5BB8] text-white border-[#1D5BB8] shadow-sm'
                : 'bg-white text-slate-700 border-[#C7D6EA] hover:bg-[#EDF3FB]'
            }`}
          >
            Tất cả khoa ({summary?.occupied}/{summary?.total})
          </button>
          {data.byDepartment.map((dept) => {
            const isOverloaded = dept.occupancyRate >= 85;
            const active = selectedDepartmentId === dept.departmentId;
            return (
              <button
                key={dept.departmentId}
                type="button"
                onClick={() => {
                  setSelectedDepartmentId(dept.departmentId);
                  setSelectedRoomId(null);
                }}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#1D5BB8] text-white border-[#1D5BB8] shadow-sm'
                    : isOverloaded
                      ? 'bg-rose-50/70 text-rose-900 border-rose-300 hover:bg-rose-100/70'
                      : 'bg-white text-slate-700 border-[#C7D6EA] hover:bg-[#EDF3FB]'
                }`}
              >
                {dept.departmentName} ({dept.occupied}/{dept.total} • {dept.occupancyRate}%)
                {isOverloaded && (
                  <AlertTriangle
                    className={`h-3.5 w-3.5 ${active ? 'text-amber-200' : 'text-rose-600'}`}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Toolbar: Status chips + View switcher + Auto-Admit + Fuzzy Search + Refresh */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: 'Tất cả trạng thái' },
            { id: 'AVAILABLE', label: 'Giường trống' },
            { id: 'OCCUPIED', label: 'Đang sử dụng' },
            { id: 'MAINTENANCE', label: 'Bảo trì' },
          ].map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id as 'ALL' | BedStatus)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                statusFilter === st.id
                  ? 'bg-[#DCEAFB] border-[#1D5BB8] text-[#1D5BB8]'
                  : 'bg-white border-[#C7D6EA] text-slate-600 hover:bg-[#EDF3FB]'
              }`}
            >
              {st.label}
            </button>
          ))}

          <span className="h-5 w-px bg-[#C7D6EA] mx-0.5 hidden sm:inline-block" />

          <div className="inline-flex rounded-xl border border-[#C7D6EA] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('FLOOR_PLAN')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                viewMode === 'FLOOR_PLAN'
                  ? 'bg-[#1D5BB8] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Sơ đồ phòng bệnh
            </button>
            <button
              type="button"
              onClick={() => setViewMode('LIST')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                viewMode === 'LIST'
                  ? 'bg-[#1D5BB8] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Danh sách thẻ
            </button>
            {portal === 'ADMIN' && (
              <button
                type="button"
                onClick={() => setViewMode('TABLE')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  viewMode === 'TABLE'
                    ? 'bg-[#1D5BB8] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Bảng danh sách
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-64">
            <Input
              placeholder="Tìm số giường, phòng, tên BN..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
          </div>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Sparkles className="h-4 w-4" />}
            onClick={handleOpenAutoAdmitModal}
          >
            Xếp phòng tự động
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadAll()}
          >
            Làm mới
          </Button>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <Spinner label="Đang tải sơ đồ giường bệnh..." />
      ) : data && data.beds.length === 0 ? (
        <EmptyState
          icon={<BedDouble className="h-6 w-6" />}
          title="Không tìm thấy giường bệnh phù hợp"
          description="Thử thay đổi bộ lọc khoa, trạng thái giường hoặc xóa từ khóa tìm kiếm."
          action={
            isFilteredOrSearched ? (
              <Button
                variant="outline"
                onClick={() => {
                  setStatusFilter('ALL');
                  setSearchQuery('');
                }}
              >
                Xóa bộ lọc
              </Button>
            ) : undefined
          }
        />
      ) : effectiveRenderMode === 'ADMIN_TABLE' ? (
        <Table
          data={data?.beds || []}
          rowKey={(b) => b.id}
          emptyState={<EmptyState title="Chưa có giường bệnh nào" />}
          columns={[
            {
              key: 'bed',
              header: 'Số giường',
              render: (b) => <span className="font-bold text-slate-900">{b.bedNumber}</span>,
            },
            {
              key: 'room',
              header: 'Phòng / Khoa',
              render: (b) => (
                <div className="text-xs">
                  <p className="font-semibold text-slate-800">{b.roomName}</p>
                  <p className="text-slate-600">
                    {b.departmentName} {b.floor ? `• ${b.floor}` : ''}
                  </p>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              render: (b) => <BedStatusBadge status={b.status} />,
            },
            {
              key: 'patient',
              header: 'Bệnh nhân hiện tại',
              render: (b) =>
                b.currentPatient ? (
                  <div className="text-xs">
                    <p className="font-bold text-slate-900">{b.currentPatient.fullName}</p>
                    <p className="text-slate-600 font-mono">{b.currentPatient.patientCode}</p>
                  </div>
                ) : (
                  <span className="text-xs text-slate-600">Trống</span>
                ),
            },
            {
              key: 'action',
              header: '',
              render: (b) => (
                <div className="flex flex-wrap items-center gap-1.5 justify-end">
                  {b.status === 'AVAILABLE' && (
                    <Button
                      variant="primary"
                      size="xs"
                      leftIcon={<UserPlus className="h-3.5 w-3.5" />}
                      onClick={() => openAdmitModalForBed(b)}
                    >
                      Nhập viện
                    </Button>
                  )}
                  {b.status === 'OCCUPIED' && (
                    <>
                      <Button
                        variant="secondary"
                        size="xs"
                        leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" />}
                        onClick={() => setTransferBed(b)}
                      >
                        Chuyển
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        leftIcon={<LogOut className="h-3.5 w-3.5 text-rose-800" />}
                        onClick={() => setDischargeBed(b)}
                      >
                        Xuất viện
                      </Button>
                    </>
                  )}
                  {onEditBed && (
                    <Button
                      variant="outline"
                      size="xs"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => onEditBed(b)}
                    >
                      Sửa
                    </Button>
                  )}
                  {b.status !== 'OCCUPIED' && onDeleteBed && (
                    <Button variant="ghost" size="xs" onClick={() => onDeleteBed(b)}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      ) : effectiveRenderMode === 'FLOOR_L1' ? (
        /* ======================== LEVEL 1: SPACIOUS FLOOR PLAN ======================== */
        <div className="space-y-6" data-testid="ward-floor-plan">
          {groupedByDeptAndRoom.map((dept) => {
            const deptTotal = dept.rooms.reduce((s, r) => s + r.beds.length, 0);
            const deptOcc = dept.rooms.reduce(
              (s, r) => s + r.beds.filter((b) => b.status === 'OCCUPIED').length,
              0
            );
            const deptRate = deptTotal > 0 ? Math.round((deptOcc / deptTotal) * 100) : 0;

            // Group rooms by floor
            const floorMap = new Map<string, RoomGroup[]>();
            dept.rooms.forEach((rm) => {
              const fl = rm.floor || 'Khu điều trị nội trú';
              if (!floorMap.has(fl)) floorMap.set(fl, []);
              floorMap.get(fl)!.push(rm);
            });

            return (
              <Card key={dept.departmentId} className="overflow-hidden border-[#C7D6EA]">
                <CardHeader className="bg-[#EDF3FB] py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Building2 className="h-5 w-5 text-[#1D5BB8]" />
                    <div>
                      <CardTitle className="text-base">{dept.departmentName}</CardTitle>
                      <p className="text-xs text-slate-600">
                        {dept.rooms.length} phòng bệnh • Bấm vào từng phòng để mở mặt bằng chi tiết
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={deptRate >= 85 ? 'rose' : 'blue'} size="sm">
                      {deptOcc}/{deptTotal} giường ({deptRate}%)
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent
                  className="p-4 sm:p-5 space-y-6"
                  style={{
                    backgroundColor: '#F8FAFD',
                    backgroundImage: 'radial-gradient(#C7D6EA 1px, transparent 1px)',
                    backgroundSize: '18px 18px',
                  }}
                >
                  {Array.from(floorMap.entries()).map(([floorLabel, floorRooms]) => {
                    const splitIdx = Math.ceil(floorRooms.length / 2);
                    const wingA = floorRooms.slice(0, splitIdx);
                    const wingB = floorRooms.slice(splitIdx);
                    const floorAvail = floorRooms.reduce(
                      (s, r) => s + r.beds.filter((b) => b.status === 'AVAILABLE').length,
                      0
                    );

                    const renderRoomBlueprintCard = (room: RoomGroup, doorAtTop: boolean) => {
                      const occCount = room.beds.filter((b) => b.status === 'OCCUPIED').length;
                      const availCount = room.beds.filter((b) => b.status === 'AVAILABLE').length;
                      const maintCount = room.beds.filter((b) => b.status === 'MAINTENANCE').length;
                      const rate =
                        room.beds.length > 0 ? Math.round((occCount / room.beds.length) * 100) : 0;

                      return (
                        <div
                          key={room.roomId}
                          data-testid={`room-card-${room.roomCode}`}
                          onClick={() => {
                            setSelectedRoomId(room.roomId);
                            setSelectedBedId(room.beds[0]?.id || null);
                          }}
                          className="relative group rounded-2xl border border-[#C7D6EA] hover:border-[#1D5BB8] bg-white p-4 sm:p-5 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-3.5"
                        >
                          {/* Subtle door indicator edge tab */}
                          <span
                            className={`absolute left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#EDF3FB] border border-[#C7D6EA] text-xs font-semibold text-slate-600 pointer-events-none ${
                              doorAtTop ? '-top-2.5' : '-bottom-2.5'
                            }`}
                          >
                            Cửa
                          </span>

                          {/* Room header */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-lg bg-[#DCEAFB] text-[#15458E]">
                                  {room.roomCode}
                                </span>
                                {rate >= 85 && (
                                  <Badge variant="rose" size="sm">
                                    Sắp đầy
                                  </Badge>
                                )}
                              </div>
                              <p className="text-sm font-extrabold text-slate-900 mt-1.5 truncate">
                                {room.roomName}
                              </p>
                            </div>
                            <Badge variant={availCount === 0 ? 'rose' : 'blue'} size="sm">
                              {occCount}/{room.beds.length}
                            </Badge>
                          </div>

                          {/* 10-bed architectural mini-map */}
                          <div className="p-2.5 rounded-xl bg-[#F8FAFD] border border-[#DCEAFB] space-y-1.5">
                            <div className="grid grid-cols-5 gap-1.5">
                              {room.beds.map((bed, idx) => {
                                const bgClass =
                                  bed.status === 'OCCUPIED'
                                    ? 'bg-[#DCEAFB] border-[#7BA7DF] text-[#15458E]'
                                    : bed.status === 'AVAILABLE'
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                      : 'bg-amber-50 border-amber-300 text-amber-800';
                                return (
                                  <div
                                    key={bed.id}
                                    title={
                                      bed.currentPatient
                                        ? `${bed.bedNumber}: ${bed.currentPatient.fullName}`
                                        : `${bed.bedNumber}: ${bed.status}`
                                    }
                                    className={`h-7 rounded-md border flex items-center justify-center text-xs font-bold ${bgClass}`}
                                  >
                                    {getShortSlotLabel(bed.bedNumber, idx)}
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Footer counts + Admin shortcuts */}
                          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-semibold text-emerald-700">
                                {availCount} trống
                              </span>
                              <span className="text-slate-600">{occCount} đang nằm</span>
                              {maintCount > 0 && (
                                <span className="text-amber-800">{maintCount} bảo trì</span>
                              )}
                            </div>
                            <div
                              className="flex items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {portal === 'ADMIN' && onEditRoom && (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => onEditRoom(room.roomId)}
                                  aria-label={`Sửa phòng ${room.roomCode}`}
                                >
                                  <Edit3 className="h-3.5 w-3.5 text-slate-600" />
                                </Button>
                              )}
                              {portal === 'ADMIN' && onAddBedInRoom && (
                                <Button
                                  variant="outline"
                                  size="xs"
                                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                                  onClick={() => onAddBedInRoom(room.roomId)}
                                >
                                  Giường
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    };

                    return (
                      <div key={floorLabel} className="space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 bg-white px-3 py-1.5 rounded-xl border border-[#C7D6EA]">
                            <DoorOpen className="h-3.5 w-3.5 text-[#1D5BB8]" />
                            {floorLabel}
                          </span>
                          <span className="text-xs font-semibold text-slate-600">
                            {floorRooms.length} phòng • {floorAvail} giường trống
                          </span>
                        </div>

                        {/* Wing A */}
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                          {wingA.map((room) => renderRoomBlueprintCard(room, false))}
                        </div>

                        {/* Spacious Central Corridor */}
                        <div className="rounded-2xl border border-dashed border-[#9EC0EC] bg-white/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
                          <div className="flex items-center gap-2 font-bold text-[#15458E]">
                            <span className="h-2.5 w-2.5 rounded-full bg-[#1D5BB8]" />
                            Hành lang trung tâm • {floorLabel}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                            <span className="px-2.5 py-1 rounded-lg bg-[#EDF3FB] border border-[#C7D6EA] font-semibold">
                              Trạm Điều dưỡng trực
                            </span>
                            <span className="px-2.5 py-1 rounded-lg bg-[#EDF3FB] border border-[#C7D6EA] font-semibold">
                              Thang máy / Cấp cứu
                            </span>
                          </div>
                        </div>

                        {/* Wing B */}
                        {wingB.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                            {wingB.map((room) => renderRoomBlueprintCard(room, true))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : effectiveRenderMode === 'FLOOR_L2' && activeRoom ? (
        /* ======================== LEVEL 2: ROOM FLOOR PLAN (10-BED) ======================== */
        <div className="space-y-4" data-testid="room-detail-floor-plan">
          {/* Breadcrumb & Quick Room Switcher */}
          <Card padding="sm" className="bg-white">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                  onClick={() => {
                    setSelectedRoomId(null);
                    setSelectedBedId(null);
                  }}
                >
                  Sơ đồ tầng
                </Button>
                <span className="text-slate-400">/</span>
                <span className="font-bold text-sm text-slate-900">
                  {activeRoom.roomName} ({activeRoom.roomCode})
                </span>
                {activeRoom.floor && (
                  <Badge variant="blue" size="sm">
                    {activeRoom.floor}
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {sameDeptRooms.map((rm) => (
                  <button
                    key={rm.roomId}
                    type="button"
                    onClick={() => {
                      setSelectedRoomId(rm.roomId);
                      setSelectedBedId(rm.beds[0]?.id || null);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                      rm.roomId === activeRoom.roomId
                        ? 'bg-[#1D5BB8] border-[#1D5BB8] text-white'
                        : 'bg-[#EDF3FB] border-[#C7D6EA] text-slate-700 hover:bg-[#DCEAFB]'
                    }`}
                  >
                    {rm.roomCode}
                  </button>
                ))}
                {portal === 'ADMIN' && onEditRoom && (
                  <Button
                    variant="outline"
                    size="xs"
                    leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                    onClick={() => onEditRoom(activeRoom.roomId)}
                  >
                    Sửa phòng
                  </Button>
                )}
                {portal === 'ADMIN' && onAddBedInRoom && (
                  <Button
                    variant="primary"
                    size="xs"
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                    onClick={() => onAddBedInRoom(activeRoom.roomId)}
                  >
                    Thêm giường vào phòng này
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* 8-col Room Blueprint */}
            <Card className="xl:col-span-8 overflow-hidden">
              <CardHeader className="bg-[#EDF3FB] py-3.5">
                <div>
                  <CardTitle className="text-base">
                    Mặt bằng {activeRoom.roomName} • {activeRoom.departmentName}
                  </CardTitle>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {activeRoom.beds.filter((b) => b.status === 'OCCUPIED').length}/
                    {activeRoom.beds.length} giường đang có bệnh nhân • Bấm vào giường để xem chi tiết
                  </p>
                </div>
                <Badge variant="blue" size="sm">
                  {activeRoom.beds.filter((b) => b.status === 'AVAILABLE').length} trống
                </Badge>
              </CardHeader>

              <CardContent
                className="p-4 sm:p-5 space-y-4"
                style={{
                  backgroundColor: '#F8FAFD',
                  backgroundImage: 'radial-gradient(#C7D6EA 1px, transparent 1px)',
                  backgroundSize: '18px 18px',
                }}
              >
                {/* Architectural Window Strip */}
                <div className="rounded-xl border border-[#9EC0EC] bg-white/90 px-4 py-2 text-center text-xs font-semibold text-[#15458E]">
                  Cửa sổ đón sáng tự nhiên &amp; Hệ thống khí y tế đầu giường
                </div>

                {/* Top row beds */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeRoom.beds
                    .slice(0, Math.ceil(activeRoom.beds.length / 2))
                    .map((bed) => renderBedCard(bed))}
                </div>

                {/* Central Aisle inside room */}
                <div className="rounded-xl border border-dashed border-[#9EC0EC] bg-white/90 px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>Lối đi trung tâm phòng bệnh</span>
                  <span className="inline-flex items-center gap-1.5 text-[#1D5BB8]">
                    <DoorOpen className="h-4 w-4" /> Cửa ra vào hành lang
                  </span>
                </div>

                {/* Bottom row beds */}
                {activeRoom.beds.slice(Math.ceil(activeRoom.beds.length / 2)).length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {activeRoom.beds
                      .slice(Math.ceil(activeRoom.beds.length / 2))
                      .map((bed) => renderBedCard(bed))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 4-col Sticky Inspector Panel */}
            <Card className="xl:col-span-4 xl:sticky xl:top-4">
              <CardHeader className="bg-[#EDF3FB] py-3.5">
                <CardTitle className="text-sm sm:text-base">Chi tiết Giường đang chọn</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-4">
                {!selectedBed ? (
                  <p className="text-xs text-slate-600">
                    Bấm chọn một giường trên mặt bằng phòng để xem thông tin bệnh nhân và điều phối.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-lg font-extrabold text-slate-900">
                          Giường {selectedBed.bedNumber}
                        </p>
                        <p className="text-xs text-slate-600">
                          {selectedBed.roomName} • {selectedBed.departmentName}
                        </p>
                      </div>
                      <BedStatusBadge status={selectedBed.status} />
                    </div>

                    {selectedBed.status === 'OCCUPIED' && selectedBed.currentPatient ? (
                      <div className="p-3.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] space-y-1.5 text-xs">
                        <p className="text-sm font-extrabold text-slate-900">
                          {selectedBed.currentPatient.fullName}
                        </p>
                        <p className="font-mono text-[#1D5BB8] font-bold">
                          {selectedBed.currentPatient.patientCode}
                        </p>
                        {selectedBed.currentPatient.phone && (
                          <p className="text-slate-700">SĐT: {selectedBed.currentPatient.phone}</p>
                        )}
                        {selectedBed.currentPatient.dateOfBirth && (
                          <p className="text-slate-700">
                            Ngày sinh: {formatDateVN(selectedBed.currentPatient.dateOfBirth)}
                          </p>
                        )}
                        {selectedBed.admittedAt && (
                          <p className="text-slate-700">
                            Nhập viện: {formatDateTimeVN(selectedBed.admittedAt)}
                          </p>
                        )}
                        {selectedBed.notes && (
                          <p className="pt-1.5 border-t border-[#C7D6EA] text-slate-700">
                            <strong>Ghi chú:</strong> {selectedBed.notes}
                          </p>
                        )}
                      </div>
                    ) : selectedBed.status === 'AVAILABLE' ? (
                      <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-900">
                        Giường đang trống, sẵn sàng tiếp nhận bệnh nhân nhập viện mới hoặc chuyển đến.
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900">
                        {selectedBed.notes || 'Giường đang bảo trì / vệ sinh đầu giường.'}
                      </div>
                    )}

                    <div className="flex flex-col gap-2 pt-2 border-t border-[#C7D6EA]">
                      {selectedBed.status === 'AVAILABLE' && (
                        <>
                          <Button
                            variant="primary"
                            leftIcon={<UserPlus className="h-4 w-4" />}
                            onClick={() => openAdmitModalForBed(selectedBed)}
                          >
                            Nhập viện vào giường này
                          </Button>
                          <Button
                            variant="outline"
                            loading={busyBedId === selectedBed.id}
                            leftIcon={<Wrench className="h-4 w-4" />}
                            onClick={() => void handleToggleMaintenance(selectedBed)}
                          >
                            Chuyển sang Bảo trì
                          </Button>
                        </>
                      )}
                      {selectedBed.status === 'OCCUPIED' && (
                        <>
                          <Button
                            variant="secondary"
                            leftIcon={<ArrowRightLeft className="h-4 w-4" />}
                            onClick={() => setTransferBed(selectedBed)}
                          >
                            Chuyển giường khác
                          </Button>
                          <Button
                            variant="outline"
                            leftIcon={<LogOut className="h-4 w-4 text-rose-800" />}
                            onClick={() => setDischargeBed(selectedBed)}
                          >
                            Làm thủ tục Xuất viện
                          </Button>
                        </>
                      )}
                      {selectedBed.status === 'MAINTENANCE' && (
                        <Button
                          variant="success"
                          loading={busyBedId === selectedBed.id}
                          leftIcon={<CheckCircle2 className="h-4 w-4" />}
                          onClick={() => void handleToggleMaintenance(selectedBed)}
                        >
                          Mở lại giường sẵn sàng
                        </Button>
                      )}

                      {portal === 'ADMIN' && (onEditBed || onDeleteBed) && (
                        <div className="flex items-center gap-2 pt-2 border-t border-[#C7D6EA]">
                          {onEditBed && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              leftIcon={<Edit3 className="h-4 w-4" />}
                              onClick={() => onEditBed(selectedBed)}
                            >
                              Sửa thông tin giường
                            </Button>
                          )}
                          {selectedBed.status !== 'OCCUPIED' && onDeleteBed && (
                            <Button
                              variant="danger"
                              size="sm"
                              leftIcon={<Trash2 className="h-4 w-4" />}
                              onClick={() => onDeleteBed(selectedBed)}
                            >
                              Xóa
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        /* ======================== EXPANDED CARD LIST (FILTERED / SEARCHED / LIST MODE) ======================== */
        <div className="space-y-6">
          {groupedByDeptAndRoom.map((dept) => (
            <Card key={dept.departmentId} className="overflow-hidden">
              <CardHeader className="bg-[#EDF3FB] py-3.5">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-[#1D5BB8]" />
                  <CardTitle className="text-base">{dept.departmentName}</CardTitle>
                </div>
                <Badge variant="blue" size="sm">
                  {dept.rooms.reduce((s, r) => s + r.beds.length, 0)} giường hiển thị
                </Badge>
              </CardHeader>
              <CardContent className="p-4 space-y-5">
                {dept.rooms.map((room) => (
                  <div key={room.roomId} className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-600 uppercase tracking-wider">
                        <span>
                          {room.roomName} ({room.roomCode})
                        </span>
                        {room.floor && <span className="text-slate-600">• {room.floor}</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter('ALL');
                          setSearchQuery('');
                          setViewMode('FLOOR_PLAN');
                          setSelectedRoomId(room.roomId);
                          setSelectedBedId(room.beds[0]?.id || null);
                        }}
                        className="text-xs font-bold text-[#1D5BB8] hover:underline"
                      >
                        Mở mặt bằng phòng →
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {room.beds.map((bed) => renderBedCard(bed))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ======================== MODAL: ADMIT TO BED (FUZZY SEARCH + SELECT) ======================== */}
      <Modal
        open={Boolean(admitBed)}
        onClose={() => {
          setAdmitBed(null);
          setAdmitRecordId(undefined);
        }}
        title={`Tiếp nhận Bệnh nhân vào Giường ${admitBed?.bedNumber || ''}`}
        description={admitBed ? `${admitBed.roomName} • ${admitBed.departmentName}` : undefined}
        size="lg"
      >
        <form onSubmit={handleAdmit} className="space-y-4">
          <div>
            <Input
              label="Tìm bệnh nhân"
              placeholder="Nhập tên, mã BN hoặc SĐT..."
              value={patientSearch}
              onChange={(e) => setPatientSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
            <p className="text-xs text-slate-600 mt-1">
              Hỗ trợ tìm mờ không dấu, mã BN, SĐT hoặc viết tắt (VD: 8251, hoang nam, phn, hoang nma)
            </p>
          </div>

          {/* Interactive fuzzy-ranked clickable patient cards */}
          <div className="max-h-48 overflow-y-auto scrollbar-thin rounded-xl border border-[#C7D6EA] bg-[#F8FAFD] p-2 space-y-1.5">
            {patients.length === 0 ? (
              <p className="text-xs text-slate-600 text-center py-3">
                Không tìm thấy bệnh nhân chưa xếp giường khớp từ khóa.
              </p>
            ) : (
              patients.slice(0, 12).map((p) => {
                const match = patientSearch.trim() ? fuzzyMatchPatient(p, patientSearch) : null;
                const isChosen = p.id === selectedPatientId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPatientId(p.id)}
                    className={`w-full text-left px-3 py-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                      isChosen
                        ? 'bg-[#DCEAFB] border-[#1D5BB8] shadow-sm'
                        : 'bg-white border-[#C7D6EA] hover:bg-[#EDF3FB]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-[#15458E]">
                          {p.patientCode}
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {p.fullName}
                        </span>
                        {p.allergies && p.allergies.length > 0 && (
                          <Badge variant="rose" size="sm">
                            Dị ứng: {p.allergies[0].name}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 truncate">
                        {p.phone || p.email}
                        {p.insuranceNumber ? ` • BHYT: ${p.insuranceNumber}` : ''}
                      </p>
                    </div>
                    {match?.reason && (
                      <Badge variant="blue" size="sm">
                        {match.reason}
                      </Badge>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Synchronized accessible Select (also supports standard E2E selection assertions) */}
          <Select
            label="Chọn bệnh nhân nhập viện"
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            required
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.patientCode}] {p.fullName} — {p.phone || p.email}
              </option>
            ))}
          </Select>

          <Textarea
            label="Ghi chú nhập viện / Chẩn đoán theo dõi"
            placeholder="Ví dụ: Theo dõi sốt xuất huyết ngày 3..."
            value={admitNotes}
            onChange={(e) => setAdmitNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setAdmitBed(null);
                setAdmitRecordId(undefined);
              }}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={!selectedPatientId}
            >
              Xác nhận xếp giường
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================== MODAL: AUTO-ADMIT BY DEPARTMENT ======================== */}
      <Modal
        open={autoAdmitOpen}
        onClose={() => setAutoAdmitOpen(false)}
        title="Xếp phòng nội trú tự động (đúng chuyên khoa)"
        description="Hệ thống tự động chọn giường trống tốt nhất thuộc chuyên khoa chỉ định và cân bằng số giường giữa các phòng."
        size="lg"
      >
        <form onSubmit={handleAutoAdmitSubmit} className="space-y-4">
          <Input
            label="Tìm kiếm mờ bệnh nhân"
            placeholder="Nhập mã BN, tên không dấu, viết tắt hoặc SĐT..."
            value={autoPatientSearch}
            onChange={(e) => setAutoPatientSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />

          <Select
            label="Bệnh nhân nhập viện"
            value={autoSelectedPatientId}
            onChange={(e) => setAutoSelectedPatientId(e.target.value)}
            required
          >
            {autoPatients.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.patientCode}] {p.fullName} — {p.phone || p.email}
              </option>
            ))}
          </Select>

          <Select
            label="Khoa nội trú tiếp nhận"
            value={autoDeptId}
            onChange={(e) => setAutoDeptId(e.target.value)}
            required
          >
            {data?.byDepartment.map((d) => (
              <option key={d.departmentId} value={d.departmentId} disabled={d.available === 0}>
                {d.departmentName} — Còn {d.available}/{d.total} giường trống
              </option>
            ))}
          </Select>

          <Textarea
            label="Ghi chú nhập viện"
            placeholder="Ví dụ: Chỉ định nội trú theo dõi điều trị..."
            value={autoNotes}
            onChange={(e) => setAutoNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAutoAdmitOpen(false)}>
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              leftIcon={<Sparkles className="h-4 w-4" />}
              disabled={!autoSelectedPatientId || !autoDeptId}
            >
              Tự động tìm &amp; xếp giường
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================== MODAL: MANUAL ASSIGN FOR DOCTOR ADMISSION REQUEST ======================== */}
      <Modal
        open={Boolean(manualAssignReq)}
        onClose={() => setManualAssignReq(null)}
        title={`Chọn giường thủ công cho ${manualAssignReq?.patientName || ''}`}
        description={
          manualAssignReq
            ? `${manualAssignReq.patientCode} • Khoa chỉ định: ${manualAssignReq.admission.departmentName}`
            : undefined
        }
        size="lg"
      >
        {manualAssignReq && (
          <form onSubmit={handleManualAssignSubmit} className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] text-xs">
              <span>
                Hoặc bật chế độ chọn trực tiếp trên sơ đồ phòng bệnh để quan sát vị trí giường.
              </span>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => {
                  const req = manualAssignReq;
                  setPendingManualRequest(req);
                  setManualAssignReq(null);
                  setViewMode('FLOOR_PLAN');
                  setStatusFilter('ALL');
                  setSearchQuery('');
                  setSelectedDepartmentId(req.admission.departmentId);
                  setSelectedRoomId(null);
                }}
              >
                Chọn trực tiếp trên sơ đồ
              </Button>
            </div>

            <Select
              label="Khoa nội trú"
              value={manualAssignDeptId}
              onChange={(e) => setManualAssignDeptId(e.target.value)}
            >
              {data?.byDepartment.map((d) => (
                <option key={d.departmentId} value={d.departmentId}>
                  {d.departmentName} ({d.available} trống / {d.total})
                </option>
              ))}
            </Select>

            {loadingManualBeds ? (
              <Spinner label="Đang tải danh sách giường trống..." />
            ) : (
              <Select
                label="Chọn giường trống"
                value={manualAssignBedId}
                onChange={(e) => setManualAssignBedId(e.target.value)}
                required
              >
                {manualAssignBeds.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.roomName} ({b.floor || b.departmentName}) — Giường {b.bedNumber}
                  </option>
                ))}
              </Select>
            )}

            <Textarea
              label="Ghi chú xếp phòng"
              value={manualAssignNotes}
              onChange={(e) => setManualAssignNotes(e.target.value)}
            />

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setManualAssignReq(null)}>
                Hủy
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={!manualAssignBedId}
              >
                Xác nhận xếp giường
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ======================== MODAL: CANCEL DOCTOR ADMISSION REQUEST ======================== */}
      <Modal
        open={Boolean(cancelReq)}
        onClose={() => setCancelReq(null)}
        title={`Hủy chỉ định nhập viện • ${cancelReq?.patientName || ''}`}
        description={cancelReq ? `Hồ sơ ${cancelReq.recordCode}` : undefined}
      >
        <form onSubmit={handleCancelAdmissionSubmit} className="space-y-4">
          <Textarea
            label="Lý do hủy chỉ định"
            placeholder="Ví dụ: Bệnh nhân xin chuyển tuyến hoặc điều trị ngoại trú theo nguyện vọng..."
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelReq(null)}>
              Đóng
            </Button>
            <Button type="submit" variant="danger" loading={submitting}>
              Xác nhận hủy chỉ định
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================== MODAL: TRANSFER BED ======================== */}
      <Modal
        open={Boolean(transferBed)}
        onClose={() => setTransferBed(null)}
        title={`Chuyển giường cho ${transferBed?.currentPatient?.fullName || ''}`}
        description={
          transferBed
            ? `Từ giường ${transferBed.bedNumber} (${transferBed.roomName} • ${transferBed.departmentName})`
            : undefined
        }
      >
        <form onSubmit={handleTransfer} className="space-y-4">
          <Select
            label="Chọn giường đích còn trống"
            value={targetBedId}
            onChange={(e) => setTargetBedId(e.target.value)}
            required
          >
            {availableBedsForTransfer.map((b) => (
              <option key={b.id} value={b.id}>
                {b.departmentName} • {b.roomName} • Giường {b.bedNumber}
              </option>
            ))}
          </Select>
          <Textarea
            label="Lý do chuyển giường"
            placeholder="Ví dụ: Chuyển phòng theo dõi chuyên sâu..."
            value={transferNotes}
            onChange={(e) => setTransferNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTransferBed(null)}>
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={availableBedsForTransfer.length === 0}
            >
              Xác nhận chuyển giường
            </Button>
          </div>
        </form>
      </Modal>

      {/* ======================== MODAL: DISCHARGE BED ======================== */}
      <Modal
        open={Boolean(dischargeBed)}
        onClose={() => setDischargeBed(null)}
        title={`Xuất viện & Trả giường ${dischargeBed?.bedNumber || ''}`}
        description={
          dischargeBed?.currentPatient
            ? `Bệnh nhân: ${dischargeBed.currentPatient.fullName} (${dischargeBed.currentPatient.patientCode})`
            : undefined
        }
      >
        <form onSubmit={handleDischarge} className="space-y-4">
          <Textarea
            label="Ghi chú xuất viện"
            placeholder="Tình trạng ổn định, hoàn tất thủ tục ra viện..."
            value={dischargeNotes}
            onChange={(e) => setDischargeNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDischargeBed(null)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Xác nhận xuất viện
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
