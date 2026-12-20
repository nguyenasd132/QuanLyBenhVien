import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  BedDouble,
  CalendarClock,
  Check,
  ClipboardCheck,
  ClipboardList,
  Eye,
  HeartPulse,
  ListOrdered,
  Monitor,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import {
  getRoleGroupMeta,
  MANAGED_ROLE_TABS,
  PERMISSION_MAP,
  resolveStaffRoleGroup,
  ROLE_PERMISSION_SCOPES,
  useRbac,
  type HospitalRoleGroup,
  type ManagedRoleTab,
  type PermissionKey,
} from '@/lib/rbac';
import { useAuth } from '@/contexts/AuthContext';
import type { DoctorDto, NurseDto, Role } from '@/types';
import { Badge, Button, Card, Input, Modal, Spinner, useToast } from '@/components/ui';

interface StaffRow {
  id: string;
  userId?: string;
  fullName: string;
  email: string;
  code: string;
  departmentName: string;
  specialty?: string | null;
  systemRole: Role;
  isActive: boolean;
}

interface PreviewNavItem {
  key: PermissionKey;
  label: string;
  icon: React.ReactNode;
  summaryTitle: string;
  summaryDesc: string;
  highlights: string[];
}

function getPreviewPortalConfig(role: ManagedRoleTab): {
  portalTitle: string;
  sampleUser: string;
  navItems: PreviewNavItem[];
} {
  if (role === 'NURSE_TECH') {
    return {
      portalTitle: 'Cổng Điều dưỡng',
      sampleUser: 'ĐD. Phạm Thị Mai',
      navItems: [
        {
          key: 'RECEPTION_TRIAGE',
          label: 'Tiếp nhận & Sinh hiệu',
          icon: <ClipboardCheck className="h-4 w-4" />,
          summaryTitle: 'Bàn tiếp nhận & Đo sinh hiệu',
          summaryDesc: 'Quét QR check-in lịch hẹn, đo mạch, huyết áp, SpO2 và điều phối bệnh nhân vào phòng khám.',
          highlights: ['Quét mã QR BHYT', 'Ghi nhận sinh hiệu', 'Điều phối phòng khám'],
        },
        {
          key: 'NURSING_ORDERS',
          label: 'Y lệnh cần thực hiện',
          icon: <ClipboardList className="h-4 w-4" />,
          summaryTitle: 'Danh sách y lệnh điều dưỡng',
          summaryDesc: 'Theo dõi và xác nhận hoàn thành y lệnh tiêm, truyền dịch, chăm sóc do bác sĩ chỉ định.',
          highlights: ['Tiêm / truyền thuốc', 'Theo dõi sau tiêm', 'Xác nhận hoàn thành'],
        },
        {
          key: 'CASHIER_PHARMACY',
          label: 'Phát thuốc (Quầy dược)',
          icon: <Banknote className="h-4 w-4" />,
          summaryTitle: 'Quầy Dược',
          summaryDesc: 'Cấp phát đơn thuốc đã được Thu ngân (Phòng Tài chính Kế toán) xác nhận thanh toán, tự trừ tồn kho.',
          highlights: ['Kiểm tra đã thanh toán', 'Cấp phát thuốc', 'Trừ tồn kho'],
        },
        {
          key: 'BED_MANAGEMENT',
          label: 'Quản lý Giường bệnh',
          icon: <BedDouble className="h-4 w-4" />,
          summaryTitle: 'Sơ đồ buồng bệnh & Nội trú',
          summaryDesc: 'Phân giường bệnh nhân nội trú, chuyển khoa/giường và theo dõi công suất giường trống.',
          highlights: ['Phân giường nội trú', 'Chuyển giường', 'Xuất viện'],
        },
      ],
    };
  }

  return {
    portalTitle: 'Cổng Bác sĩ',
    sampleUser:
      role === 'CLS_SPECIALTY_DOCTOR' ? 'BS.CKII Nguyễn Minh Hoàng' : 'BS. Hoàng Minh Long',
    navItems: [
      {
        key: 'DOCTOR_QUEUE',
        label: 'Hàng đợi khám',
        icon: <ListOrdered className="h-4 w-4" />,
        summaryTitle: 'Hàng đợi bệnh nhân khám bệnh',
        summaryDesc: 'Gọi số khám theo thứ tự ưu tiên, xem sinh hiệu điều dưỡng vừa đo và bắt đầu khám.',
        highlights: ['Gọi số bệnh nhân', 'Xem sinh hiệu & dị ứng', 'Lọc theo trạng thái'],
      },
      {
        key: 'CLINICAL_EXAM',
        label: 'Khám bệnh & Kê đơn',
        icon: <Stethoscope className="h-4 w-4" />,
        summaryTitle: 'Màn hình Khám bệnh, Chỉ định CLS & Kê đơn',
        summaryDesc: 'Ghi nhận bệnh sử, chẩn đoán ICD-10, chỉ định CLS, xem Phiếu KQ (chỉ đọc) và kê đơn thuốc.',
        highlights: ['Chẩn đoán ICD-10', 'Phiếu KQ chỉ đọc', 'Kê đơn & kiểm tra dị ứng'],
      },
      {
        key: 'MY_PATIENTS',
        label: 'Bệnh nhân của tôi',
        icon: <Users className="h-4 w-4" />,
        summaryTitle: 'Quản lý Bệnh nhân của tôi',
        summaryDesc: 'Theo dõi bệnh nhân đang điều trị (chờ CLS, y lệnh, nội trú), đã điều trị xong và xem lại toàn bộ hồ sơ đã khám.',
        highlights: ['Đang điều trị / Theo dõi', 'Đã điều trị xong', 'Tra cứu lịch sử hồ sơ'],
      },
      {
        key: 'PACS_DICOM_INPUT',
        label: 'PACS / DICOM',
        icon: <ScanLine className="h-4 w-4" />,
        summaryTitle: 'Trạm đọc phim PACS / DICOM (Viettel-PACS)',
        summaryDesc: 'Xem phim đa khung 1x2, nhập mô tả hình ảnh, chọn mẫu kết quả, duyệt, ký số và gửi HIS.',
        highlights: ['Split-view 3 cột', 'Mẫu kết quả & AI', 'Duyệt • Ký số • Gửi HIS'],
      },
      {
        key: 'DOCTOR_SCHEDULE',
        label: 'Lịch làm việc',
        icon: <CalendarClock className="h-4 w-4" />,
        summaryTitle: 'Lịch trực & Ca khám theo tuần',
        summaryDesc: 'Theo dõi lịch làm việc, phòng khám được phân công và số lượng lịch hẹn đã đặt.',
        highlights: ['Lịch ca sáng/chiều', 'Phòng khám phân công', 'Theo dõi lịch hẹn'],
      },
    ],
  };
}

export const AdminPermissionsPage: React.FC = () => {
  const toast = useToast();
  const { user } = useAuth();
  const {
    rbacState,
    togglePermission,
    setRolePermissionsBulk,
    assignStaffRoleGroup,
    resetToDefaults,
  } = useRbac();

  const [loading, setLoading] = useState(true);
  const [doctors, setDoctors] = useState<DoctorDto[]>([]);
  const [nurses, setNurses] = useState<NurseDto[]>([]);
  const [search, setSearch] = useState('');

  // Active role tab among the 3 matrices: BS Lâm sàng, BS CLS/CK, Điều dưỡng
  const [activeRoleTab, setActiveRoleTab] = useState<ManagedRoleTab>('CLINICAL_DOCTOR');
  const [activePreviewNavKey, setActivePreviewNavKey] = useState<PermissionKey | null>(null);
  const [fullPreviewOpen, setFullPreviewOpen] = useState(false);

  // Per-role sub-tabs & pagination for "Danh sách nhân sự & Vai trò gán"
  const [staffRoleFilter, setStaffRoleFilter] = useState<'ALL' | HospitalRoleGroup>('ALL');
  const [staffPage, setStaffPage] = useState(1);
  const STAFF_PAGE_SIZE = 5;

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const [docs, nurs] = await Promise.all([
        adminApi.getDoctors(),
        adminApi.getNurses(),
      ]);
      setDoctors(docs);
      setNurses(nurs);
    } catch (err) {
      toast.error(
        'Không thể tải danh sách nhân sự',
        err instanceof Error ? err.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const activeScopeKeys = ROLE_PERMISSION_SCOPES[activeRoleTab];
  const activeRoleMeta = getRoleGroupMeta(activeRoleTab);
  const activeGrantedCount = useMemo(
    () => activeScopeKeys.filter((k) => rbacState.matrix[k]?.[activeRoleTab]).length,
    [activeScopeKeys, rbacState, activeRoleTab]
  );

  // Live Portal Preview computation
  const previewConfig = useMemo(() => getPreviewPortalConfig(activeRoleTab), [activeRoleTab]);
  const visiblePreviewNavs = useMemo(
    () => previewConfig.navItems.filter((item) => rbacState.matrix[item.key]?.[activeRoleTab]),
    [previewConfig, rbacState, activeRoleTab]
  );

  const selectedPreviewItem = useMemo(() => {
    if (visiblePreviewNavs.length === 0) return null;
    return (
      visiblePreviewNavs.find((item) => item.key === activePreviewNavKey) || visiblePreviewNavs[0]
    );
  }, [visiblePreviewNavs, activePreviewNavKey]);

  const staffRows = useMemo<StaffRow[]>(() => {
    const rows: StaffRow[] = [];

    if (user && user.role === 'ADMIN') {
      rows.push({
        id: `admin-${user.id}`,
        userId: user.id,
        fullName: user.fullName || 'Giám đốc Bệnh viện',
        email: user.email,
        code: 'GD-001',
        departmentName: 'Ban Giám đốc',
        specialty: 'Quản trị toàn viện',
        systemRole: 'ADMIN',
        isActive: true,
      });
    }

    for (const d of doctors) {
      rows.push({
        id: `doc-${d.id}`,
        userId: d.userId,
        fullName: `${d.title || 'BS.'} ${d.fullName}`.trim(),
        email: d.email,
        code: d.doctorCode,
        departmentName: d.department?.name || 'Chưa phân khoa',
        specialty: d.specialty,
        systemRole: 'DOCTOR',
        isActive: d.isActive !== false,
      });
    }

    for (const n of nurses) {
      rows.push({
        id: `nurse-${n.id}`,
        userId: n.userId,
        fullName: `ĐD. ${n.fullName}`,
        email: n.email,
        code: n.nurseCode,
        departmentName: n.department?.name || 'Điều dưỡng',
        specialty: n.shift,
        systemRole: 'NURSE',
        isActive: n.isActive !== false,
      });
    }

    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.departmentName.toLowerCase().includes(q) ||
        (r.specialty || '').toLowerCase().includes(q)
    );
  }, [user, doctors, nurses, search]);

  const activeCount = useMemo(
    () => staffRows.filter((r) => r.isActive).length,
    [staffRows]
  );

  const roleCounts = useMemo(() => {
    const counts: Record<'ALL' | HospitalRoleGroup, number> = {
      ALL: staffRows.length,
      DIRECTOR: 0,
      CLINICAL_DOCTOR: 0,
      CLS_SPECIALTY_DOCTOR: 0,
      NURSE_TECH: 0,
    };
    for (const row of staffRows) {
      const grp = resolveStaffRoleGroup(rbacState, {
        userId: row.userId,
        email: row.email,
        role: row.systemRole,
        specialty: row.specialty,
        departmentName: row.departmentName,
      });
      counts[grp] = (counts[grp] || 0) + 1;
    }
    return counts;
  }, [staffRows, rbacState]);

  const filteredStaffRows = useMemo(() => {
    if (staffRoleFilter === 'ALL') return staffRows;
    return staffRows.filter((row) => {
      const grp = resolveStaffRoleGroup(rbacState, {
        userId: row.userId,
        email: row.email,
        role: row.systemRole,
        specialty: row.specialty,
        departmentName: row.departmentName,
      });
      return grp === staffRoleFilter;
    });
  }, [staffRows, staffRoleFilter, rbacState]);

  const totalStaffPages = Math.max(1, Math.ceil(filteredStaffRows.length / STAFF_PAGE_SIZE));
  const safeStaffPage = Math.min(staffPage, totalStaffPages);
  const pagedStaffRows = useMemo(() => {
    const start = (safeStaffPage - 1) * STAFF_PAGE_SIZE;
    return filteredStaffRows.slice(start, start + STAFF_PAGE_SIZE);
  }, [filteredStaffRows, safeStaffPage]);

  const renderPortalPreviewFrame = (tall = false) => (
    <div
      className={`rounded-xl border border-slate-200 overflow-hidden bg-slate-100 flex flex-col ${
        tall ? 'min-h-[460px]' : 'min-h-[380px]'
      }`}
    >
      {/* Fake Browser / Portal Top Bar */}
      <div className="px-3.5 py-2 bg-[#0F2439] text-white flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <HeartPulse className="h-4 w-4 text-sky-400 shrink-0" />
          <span className="font-bold truncate">{previewConfig.portalTitle}</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-sky-200 shrink-0">
            {activeRoleMeta.shortLabel}
          </span>
        </div>
        <span className="text-[11px] text-slate-300 truncate">{previewConfig.sampleUser}</span>
      </div>

      {/* Portal Body: Sidebar + Main Content */}
      <div className="flex-1 flex min-h-0">
        {/* Live Filtered Sidebar */}
        <div className="w-[180px] sm:w-[200px] shrink-0 bg-white border-r border-slate-200 p-2.5 flex flex-col justify-between">
          <div className="space-y-1">
            <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Menu hiển thị ({visiblePreviewNavs.length})
            </div>
            {visiblePreviewNavs.length === 0 ? (
              <div className="px-2.5 py-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-[11px] text-slate-400 text-center">
                Tất cả mục đã bị ẩn
              </div>
            ) : (
              visiblePreviewNavs.map((item) => {
                const isActive = selectedPreviewItem?.key === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActivePreviewNavKey(item.key)}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors text-left ${
                      isActive
                        ? 'bg-sky-50 text-sky-700 border border-sky-200'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-3 pt-2 border-t border-slate-100 text-[10px] text-slate-400">
            Mục bị tắt quyền sẽ tự động <strong>ẩn hoàn toàn</strong> khỏi thanh điều hướng.
          </div>
        </div>

        {/* Live Main Area Preview */}
        <div className="flex-1 p-4 bg-slate-50/70 flex flex-col justify-between">
          {!selectedPreviewItem ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-4">
              <div className="h-10 w-10 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center mb-2">
                <Monitor className="h-5 w-5" />
              </div>
              <div className="text-sm font-bold text-slate-700">
                Chưa có phân hệ nào được cấp quyền
              </div>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Hãy bật ít nhất một quyền ở bảng bên trái để xem màn hình tương ứng của{' '}
                <strong>{activeRoleMeta.shortLabel}</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
                  {selectedPreviewItem.icon}
                </span>
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {selectedPreviewItem.summaryTitle}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Màn hình xem trước của {activeRoleMeta.label}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed bg-white p-3 rounded-lg border border-slate-200">
                {selectedPreviewItem.summaryDesc}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {selectedPreviewItem.highlights.map((h) => (
                  <div
                    key={h}
                    className="rounded-lg bg-white border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">{h}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 pt-2 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              Đang bật: <strong>{activeGrantedCount}/{activeScopeKeys.length}</strong> quyền
            </span>
            <span>
              Hiển thị: <strong>{visiblePreviewNavs.length}</strong> mục menu
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-rose-600" />
            Phân quyền &amp; Vai trò (RBAC)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Chọn từng vai trò bên dưới để mở ma trận phân quyền riêng và xem trước ngay màn hình của vai trò đó. Quyền nào tắt sẽ ẩn hoàn toàn khỏi thanh điều hướng.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              resetToDefaults();
              toast.success('Đã khôi phục ma trận phân quyền chuẩn của bệnh viện');
            }}
          >
            <RotateCcw className="h-4 w-4 mr-1.5" /> Khôi phục mặc định
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadStaff()}>
            <RefreshCw className="h-4 w-4 mr-1.5" /> Làm mới
          </Button>
        </div>
      </div>

      {/* 3 Role Matrix Selector Cards (BS Lâm sàng | BS CLS/CK | Điều dưỡng) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {MANAGED_ROLE_TABS.map((roleId) => {
          const meta = getRoleGroupMeta(roleId);
          const scopeKeys = ROLE_PERMISSION_SCOPES[roleId];
          const granted = scopeKeys.filter((k) => rbacState.matrix[k]?.[roleId]).length;
          const isSelected = activeRoleTab === roleId;

          return (
            <button
              key={roleId}
              type="button"
              onClick={() => {
                setActiveRoleTab(roleId);
                setActivePreviewNavKey(null);
              }}
              className={`text-left rounded-2xl p-4 border-2 transition-all ${
                isSelected
                  ? 'border-rose-500 bg-rose-50/40 shadow-md ring-1 ring-rose-200'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
                <span className="text-sm font-extrabold text-slate-900">
                  {granted}/{scopeKeys.length} quyền
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-2.5 leading-relaxed">{meta.description}</p>
              <div className="mt-3 flex items-center justify-between text-[11px] font-semibold">
                <span className={isSelected ? 'text-rose-700' : 'text-slate-400'}>
                  {isSelected ? '● Đang mở ma trận phân quyền' : 'Nhấn để mở bảng phân quyền riêng'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Dedicated Role Matrix + Live Screen Preview Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Role-Specific Permission Table */}
        <Card className="xl:col-span-7 overflow-hidden border border-slate-200 shadow-sm">
          <div className="px-5 py-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <span>Ma trận phân quyền:</span>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${activeRoleMeta.badgeClass}`}
                >
                  {activeRoleMeta.label}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Bật/tắt quyền bên dưới — mục bị tắt sẽ <strong>ẩn hoàn toàn</strong> trên màn hình của {activeRoleMeta.shortLabel}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setRolePermissionsBulk(activeRoleTab, true);
                  toast.success(`Đã bật tất cả quyền cho ${activeRoleMeta.shortLabel}`);
                }}
              >
                Bật tất cả
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setRolePermissionsBulk(activeRoleTab, false);
                  toast.info(`Đã tắt tất cả quyền cho ${activeRoleMeta.shortLabel}`);
                }}
              >
                Tắt tất cả
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0F2439] text-white text-xs">
                  <th className="py-3 px-5 font-semibold">Chức năng &amp; Mục màn hình</th>
                  <th className="py-3 px-4 text-center font-semibold w-32">Trạng thái</th>
                  <th className="py-3 px-4 text-center font-semibold w-24">Cho phép</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {activeScopeKeys.map((key) => {
                  const perm = PERMISSION_MAP[key];
                  const checked = Boolean(rbacState.matrix[key]?.[activeRoleTab]);
                  return (
                    <tr key={key} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-sm text-slate-900 flex flex-wrap items-center gap-2">
                          <span>{perm.title}</span>
                          {perm.navLabel && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                              Menu: {perm.navLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{perm.description}</p>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {checked ? (
                          <Badge variant="emerald" size="sm">
                            Đang hiển thị
                          </Badge>
                        ) : (
                          <Badge variant="slate" size="sm">
                            Đã ẩn
                          </Badge>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            togglePermission(key, activeRoleTab);
                            toast.info(
                              `${checked ? 'Đã ẩn' : 'Đã bật'} "${perm.title}" cho ${activeRoleMeta.shortLabel}`
                            );
                          }}
                          aria-label={`${perm.title} - ${activeRoleMeta.shortLabel}`}
                          className={`h-6 w-6 rounded-full inline-flex items-center justify-center transition-all cursor-pointer ${
                            checked
                              ? 'bg-rose-700 text-white shadow-sm hover:bg-rose-800'
                              : 'bg-white border-2 border-slate-300 text-transparent hover:border-rose-400'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Right: Live Interactive Screen Preview for Active Role */}
        <Card className="xl:col-span-5 overflow-hidden border border-slate-200 shadow-sm">
          <div className="px-4 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Eye className="h-4 w-4 text-rose-600" />
                Xem trước màn hình: {activeRoleMeta.shortLabel}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Cập nhật trực tiếp theo bảng phân quyền bên trái
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFullPreviewOpen(true)}
            >
              Phóng to
            </Button>
          </div>
          <div className="p-3 bg-slate-50">{renderPortalPreviewFrame(false)}</div>
        </Card>
      </div>

      {/* Danh sách nhân sự & Vai trò gán */}
      <Card className="overflow-hidden border border-slate-200 shadow-sm">
        <div className="px-5 py-3.5 bg-[#0F2439] text-white flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold">Danh sách nhân sự &amp; Vai trò gán</h2>
          <div className="flex items-center gap-3">
            <div className="relative w-56">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setStaffPage(1);
                }}
                placeholder="Tìm tên, mã, khoa..."
                className="pl-8 h-8 text-xs bg-slate-900/60 border-slate-700 text-white placeholder:text-slate-400"
              />
            </div>
            <span className="text-xs font-medium text-slate-200 shrink-0">
              {activeCount} tài khoản hoạt động
            </span>
          </div>
        </div>

        {/* Sub-tabs tách theo từng vai trò */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Tất cả' },
                { id: 'DIRECTOR', label: 'Quản trị hệ thống' },
                { id: 'CLINICAL_DOCTOR', label: 'BS Lâm sàng' },
                { id: 'CLS_SPECIALTY_DOCTOR', label: 'BS CLS / Chuyên khoa' },
                { id: 'NURSE_TECH', label: 'Điều dưỡng' },
              ] as Array<{ id: 'ALL' | HospitalRoleGroup; label: string }>
            ).map((tab) => {
              const isSelected = staffRoleFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStaffRoleFilter(tab.id);
                    setStaffPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    isSelected
                      ? 'bg-[#0F2439] text-white border-[#0F2439]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}{' '}
                  <span
                    className={`ml-1 px-1.5 py-0.5 rounded-full text-[11px] ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {roleCounts[tab.id] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
          <span className="text-xs text-slate-500">
            Trang {safeStaffPage}/{totalStaffPages} • {filteredStaffRows.length} nhân sự
          </span>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-5">Nhân sự</th>
                  <th className="py-3 px-4">Khoa / Đơn vị</th>
                  <th className="py-3 px-4">Vai trò gán (Giám đốc phân quyền)</th>
                  <th className="py-3 px-4">Quyền nổi bật</th>
                  <th className="py-3 px-5 text-right">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white text-sm">
                {pagedStaffRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      Không có nhân sự nào thuộc nhóm vai trò này.
                    </td>
                  </tr>
                ) : (
                  pagedStaffRows.map((row) => {
                  const assignedGroup = resolveStaffRoleGroup(rbacState, {
                    userId: row.userId,
                    email: row.email,
                    role: row.systemRole,
                    specialty: row.specialty,
                    departmentName: row.departmentName,
                  });
                  const groupMeta = getRoleGroupMeta(assignedGroup);
                  const canInputPacs = Boolean(
                    rbacState.matrix.PACS_DICOM_INPUT?.[assignedGroup]
                  );
                  const canEditCls = Boolean(
                    rbacState.matrix.EDIT_CLS_RESULTS?.[assignedGroup]
                  );

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900">{row.fullName}</div>
                        <div className="text-xs text-slate-500">
                          {row.email} • <span className="font-mono">{row.code}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-800">{row.departmentName}</div>
                        {row.specialty && (
                          <div className="text-xs text-slate-500">{row.specialty}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {row.systemRole === 'ADMIN' ? (
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${groupMeta.badgeClass}`}
                          >
                            {groupMeta.shortLabel}
                          </span>
                        ) : (
                          <select
                            value={assignedGroup}
                            onChange={(e) => {
                              const nextGroup = e.target.value as HospitalRoleGroup;
                              assignStaffRoleGroup(
                                { userId: row.userId, email: row.email },
                                nextGroup
                              );
                              toast.success(
                                `Đã gán vai trò "${getRoleGroupMeta(nextGroup).shortLabel}" cho ${row.fullName}`
                              );
                            }}
                            className={`h-8 px-2.5 rounded-full text-xs font-semibold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-200 ${groupMeta.badgeClass}`}
                          >
                            {row.systemRole === 'DOCTOR' ? (
                              <>
                                <option value="CLINICAL_DOCTOR">BS Lâm sàng</option>
                                <option value="CLS_SPECIALTY_DOCTOR">
                                  BS CLS / Chuyên khoa (CĐHA, Nội soi)
                                </option>
                              </>
                            ) : (
                              <>
                                <option value="NURSE_TECH">Điều dưỡng</option>
                                <option value="CLS_SPECIALTY_DOCTOR">
                                  KTV / BS CLS (Nhập PACS)
                                </option>
                              </>
                            )}
                          </select>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1">
                          {canInputPacs ? (
                            <Badge variant="violet" size="sm">
                              Đọc &amp; nhập PACS
                            </Badge>
                          ) : (
                            <Badge variant="slate" size="sm">
                              PACS chỉ đọc
                            </Badge>
                          )}
                          {canEditCls && (
                            <Badge variant="blue" size="sm">
                              Sửa KQ CLS
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                            row.isActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border border-slate-200'
                          }`}
                        >
                          {row.isActive ? 'Đang hoạt động' : 'Tạm khóa'}
                        </span>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
            {totalStaffPages > 1 && (
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-600">
                  Hiển thị {(safeStaffPage - 1) * STAFF_PAGE_SIZE + 1}–
                  {Math.min(safeStaffPage * STAFF_PAGE_SIZE, filteredStaffRows.length)} trên{' '}
                  {filteredStaffRows.length} nhân sự
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safeStaffPage <= 1}
                    onClick={() => setStaffPage((p) => Math.max(1, p - 1))}
                  >
                    Trang trước
                  </Button>
                  <span className="text-xs font-semibold text-slate-700 px-2">
                    {safeStaffPage} / {totalStaffPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safeStaffPage >= totalStaffPages}
                    onClick={() => setStaffPage((p) => Math.min(totalStaffPages, p + 1))}
                  >
                    Trang sau
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Fullscreen Portal Preview Modal */}
      <Modal
        open={fullPreviewOpen}
        onClose={() => setFullPreviewOpen(false)}
        title={`Xem trước màn hình thực tế — ${activeRoleMeta.label}`}
        size="xl"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {MANAGED_ROLE_TABS.map((roleId) => {
              const meta = getRoleGroupMeta(roleId);
              const isSelected = activeRoleTab === roleId;
              return (
                <button
                  key={roleId}
                  type="button"
                  onClick={() => {
                    setActiveRoleTab(roleId);
                    setActivePreviewNavKey(null);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                    isSelected
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
          {renderPortalPreviewFrame(true)}
        </div>
      </Modal>
    </div>
  );
};
