import { useEffect, useState } from 'react';
import type { AuthUserDto, Role } from '@/types';

export type HospitalRoleGroup =
  | 'DIRECTOR'
  | 'CLINICAL_DOCTOR'
  | 'CLS_SPECIALTY_DOCTOR'
  | 'NURSE_TECH';

export type ManagedRoleTab = 'CLINICAL_DOCTOR' | 'CLS_SPECIALTY_DOCTOR' | 'NURSE_TECH';

export type PermissionKey =
  | 'DOCTOR_QUEUE'
  | 'CLINICAL_EXAM'
  | 'MY_PATIENTS'
  | 'ORDER_CLS'
  | 'PUBLISH_RECORD'
  | 'DOCTOR_SCHEDULE'
  | 'PACS_DICOM_INPUT'
  | 'PACS_APPROVE_SIGN'
  | 'LAB_CLS_EXEC'
  | 'VIEW_CLS_RESULTS'
  | 'EDIT_CLS_RESULTS'
  | 'RECEPTION_TRIAGE'
  | 'NURSING_ORDERS'
  | 'BED_MANAGEMENT'
  | 'PHARMACY_DISPENSING'
  | 'HOSPITAL_REPORTS'
  | 'MANAGE_RBAC';

export interface PermissionDefinition {
  key: PermissionKey;
  title: string;
  description: string;
  navLabel?: string;
}

export interface RoleGroupMeta {
  id: HospitalRoleGroup;
  label: string;
  shortLabel: string;
  badgeClass: string;
  accentBg: string;
  description: string;
}

export const ROLE_GROUPS: RoleGroupMeta[] = [
  {
    id: 'DIRECTOR',
    label: 'Quản trị hệ thống',
    shortLabel: 'Quản trị HT',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    accentBg: 'bg-rose-600',
    description: 'Tài khoản nhân viên, ma trận phân quyền, khoa phòng, giường và danh mục (Giám đốc dùng cổng riêng)',
  },
  {
    id: 'CLINICAL_DOCTOR',
    label: 'BS Lâm sàng',
    shortLabel: 'BS Lâm sàng',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    accentBg: 'bg-sky-600',
    description: 'Hàng đợi khám, Khám bệnh & Kê đơn, Chỉ định CLS, Đọc phim & Nhập PACS/DICOM, Lịch trực',
  },
  {
    id: 'CLS_SPECIALTY_DOCTOR',
    label: 'BS CLS / Chuyên khoa',
    shortLabel: 'BS CLS / CK',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    accentBg: 'bg-violet-600',
    description: 'Trạm đọc phim PACS/DICOM, Đọc chéo (BS đọc khác), Duyệt & Ký số kết quả CĐHA/Nội soi',
  },
  {
    id: 'NURSE_TECH',
    label: 'Điều dưỡng',
    shortLabel: 'Điều dưỡng',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    accentBg: 'bg-emerald-600',
    description: 'Tiếp nhận & Sinh hiệu, Y lệnh cần thực hiện, Phát thuốc, Giường bệnh (thu tiền thuộc cổng Thu ngân)',
  },
];

export const PERMISSION_MAP: Record<PermissionKey, PermissionDefinition> = {
  DOCTOR_QUEUE: {
    key: 'DOCTOR_QUEUE',
    title: 'Hàng đợi khám bệnh',
    description: 'Hiển thị mục "Hàng đợi khám" trên thanh điều hướng, gọi số và tiếp nhận bệnh nhân vào phòng khám',
    navLabel: 'Hàng đợi khám',
  },
  CLINICAL_EXAM: {
    key: 'CLINICAL_EXAM',
    title: 'Khám bệnh, Chẩn đoán & Kê đơn',
    description: 'Hiển thị mục "Khám bệnh & Kê đơn", ghi nhận bệnh sử, chẩn đoán ICD-10 và kê đơn thuốc',
    navLabel: 'Khám bệnh & Kê đơn',
  },
  MY_PATIENTS: {
    key: 'MY_PATIENTS',
    title: 'Bệnh nhân của tôi (Theo dõi & Lịch sử)',
    description: 'Hiển thị mục "Bệnh nhân của tôi" để theo dõi ca đang điều trị, đã điều trị xong và xem lại hồ sơ đã khám',
    navLabel: 'Bệnh nhân của tôi',
  },
  ORDER_CLS: {
    key: 'ORDER_CLS',
    title: 'Chỉ định Cận lâm sàng (Xét nghiệm & CĐHA)',
    description: 'Tạo phiếu chỉ định chụp X-Quang, CT, MRI, Siêu âm, Nội soi và Xét nghiệm cho bệnh nhân',
  },
  PUBLISH_RECORD: {
    key: 'PUBLISH_RECORD',
    title: 'Ký xác nhận & Công bố hồ sơ bệnh án',
    description: 'Hoàn tất bệnh án điện tử, khóa chỉnh sửa và công bố kết quả khám cho bệnh nhân',
  },
  DOCTOR_SCHEDULE: {
    key: 'DOCTOR_SCHEDULE',
    title: 'Lịch làm việc & Lịch trực',
    description: 'Hiển thị mục "Lịch làm việc" trên thanh điều hướng để xem ca trực và lịch hẹn theo ngày',
    navLabel: 'Lịch làm việc',
  },
  PACS_DICOM_INPUT: {
    key: 'PACS_DICOM_INPUT',
    title: 'Đọc phim & Nhập kết quả PACS / DICOM',
    description: 'Hiển thị mục "PACS / DICOM", mở trình xem phim 3 cột, nhập mô tả hình ảnh, kết luận và chọn ảnh in',
    navLabel: 'PACS / DICOM',
  },
  PACS_APPROVE_SIGN: {
    key: 'PACS_APPROVE_SIGN',
    title: 'Duyệt, Ký số & Gửi HIS kết quả CĐHA / Nội soi',
    description: 'Khóa duyệt kết quả đọc phim PACS, ký số điện tử và đồng bộ kết quả về hệ thống HIS',
  },
  LAB_CLS_EXEC: {
    key: 'LAB_CLS_EXEC',
    title: 'Thực hiện & Trả kết quả Xét nghiệm / Chuyên khoa',
    description: 'Nhập chỉ số xét nghiệm, nội soi, thăm dò chức năng và trả phiếu kết quả về bệnh án',
  },
  VIEW_CLS_RESULTS: {
    key: 'VIEW_CLS_RESULTS',
    title: 'Xem Phiếu kết quả CLS & Phim DICOM (Chỉ đọc)',
    description: 'Xem phiếu kết quả đã trả và đối chiếu phim DICOM trong hồ sơ bệnh án',
  },
  EDIT_CLS_RESULTS: {
    key: 'EDIT_CLS_RESULTS',
    title: 'Chỉnh sửa Phiếu kết quả CLS & Phim DICOM',
    description: 'Chỉnh sửa mô tả hình ảnh, kết luận và ảnh đính kèm trên phiếu kết quả CLS / DICOM',
  },
  RECEPTION_TRIAGE: {
    key: 'RECEPTION_TRIAGE',
    title: 'Tiếp nhận & Sinh hiệu',
    description: 'Hiển thị mục "Tiếp nhận & Sinh hiệu", check-in QR BHYT, đo mạch/huyết áp/SpO2 và điều phối phòng',
    navLabel: 'Tiếp nhận & Sinh hiệu',
  },
  NURSING_ORDERS: {
    key: 'NURSING_ORDERS',
    title: 'Y lệnh cần thực hiện',
    description: 'Hiển thị mục "Y lệnh cần thực hiện", theo dõi và xác nhận hoàn thành tiêm/truyền/chăm sóc',
    navLabel: 'Y lệnh cần thực hiện',
  },
  PHARMACY_DISPENSING: {
    key: 'PHARMACY_DISPENSING',
    title: 'Phát thuốc (Quầy dược)',
    description: 'Hiển thị mục "Phát thuốc", cấp phát đơn đã được Thu ngân xác nhận thanh toán và trừ tồn kho',
    navLabel: 'Phát thuốc (Quầy dược)',
  },
  BED_MANAGEMENT: {
    key: 'BED_MANAGEMENT',
    title: 'Quản lý Giường bệnh',
    description: 'Hiển thị mục "Quản lý Giường bệnh", phân giường nội trú, chuyển giường và xuất viện',
    navLabel: 'Quản lý Giường bệnh',
  },
  HOSPITAL_REPORTS: {
    key: 'HOSPITAL_REPORTS',
    title: 'Báo cáo doanh thu, Thống kê & Danh mục',
    description: 'Hiển thị mục "Danh mục Thuốc & DV" và "Báo cáo & Doanh thu" trên cổng Quản trị',
  },
  MANAGE_RBAC: {
    key: 'MANAGE_RBAC',
    title: 'Quản lý nhân sự & Ma trận phân quyền',
    description: 'Chỉnh sửa ma trận quyền hạn và gán nhóm vai trò cho tài khoản bệnh viện',
  },
};

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = Object.values(PERMISSION_MAP);

/** 3 Ma trận phân quyền riêng cho 3 vai trò tác nghiệp (BS Lâm sàng, BS CLS/CK, Điều dưỡng) */
export const ROLE_PERMISSION_SCOPES: Record<ManagedRoleTab, PermissionKey[]> = {
  CLINICAL_DOCTOR: [
    'DOCTOR_QUEUE',
    'CLINICAL_EXAM',
    'MY_PATIENTS',
    'ORDER_CLS',
    'PACS_DICOM_INPUT',
    'VIEW_CLS_RESULTS',
    'EDIT_CLS_RESULTS',
    'PUBLISH_RECORD',
    'DOCTOR_SCHEDULE',
  ],
  CLS_SPECIALTY_DOCTOR: [
    'PACS_DICOM_INPUT',
    'PACS_APPROVE_SIGN',
    'LAB_CLS_EXEC',
    'MY_PATIENTS',
    'VIEW_CLS_RESULTS',
    'EDIT_CLS_RESULTS',
    'DOCTOR_QUEUE',
    'CLINICAL_EXAM',
    'DOCTOR_SCHEDULE',
  ],
  NURSE_TECH: [
    'RECEPTION_TRIAGE',
    'NURSING_ORDERS',
    'PHARMACY_DISPENSING',
    'BED_MANAGEMENT',
    'VIEW_CLS_RESULTS',
    'EDIT_CLS_RESULTS',
  ],
};

export const MANAGED_ROLE_TABS: ManagedRoleTab[] = [
  'CLINICAL_DOCTOR',
  'CLS_SPECIALTY_DOCTOR',
  'NURSE_TECH',
];

export type RbacMatrix = Record<PermissionKey, Record<HospitalRoleGroup, boolean>>;

export interface RbacState {
  matrix: RbacMatrix;
  /** Map userId hoặc email (lowercase) -> HospitalRoleGroup do Giám đốc BV gán */
  staffAssignments: Record<string, HospitalRoleGroup>;
}

const RBAC_STORAGE_KEY = 'antam_hospital_rbac_v5';
const RBAC_EVENT_NAME = 'antam-rbac-updated';

export const DEFAULT_RBAC_MATRIX: RbacMatrix = {
  DOCTOR_QUEUE: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: false,
  },
  CLINICAL_EXAM: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: false,
  },
  MY_PATIENTS: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: true,
    NURSE_TECH: false,
  },
  ORDER_CLS: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: true,
    NURSE_TECH: false,
  },
  PUBLISH_RECORD: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: false,
  },
  DOCTOR_SCHEDULE: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: true,
    NURSE_TECH: false,
  },
  PACS_DICOM_INPUT: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: true,
    NURSE_TECH: false,
  },
  PACS_APPROVE_SIGN: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: false,
    CLS_SPECIALTY_DOCTOR: true,
    NURSE_TECH: false,
  },
  LAB_CLS_EXEC: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: false,
    CLS_SPECIALTY_DOCTOR: true,
    NURSE_TECH: false,
  },
  VIEW_CLS_RESULTS: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: true,
    NURSE_TECH: true,
  },
  EDIT_CLS_RESULTS: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: true,
    CLS_SPECIALTY_DOCTOR: true,
    NURSE_TECH: false,
  },
  RECEPTION_TRIAGE: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: false,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: true,
  },
  NURSING_ORDERS: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: false,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: true,
  },
  BED_MANAGEMENT: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: false,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: true,
  },
  PHARMACY_DISPENSING: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: false,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: true,
  },
  HOSPITAL_REPORTS: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: false,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: false,
  },
  MANAGE_RBAC: {
    DIRECTOR: true,
    CLINICAL_DOCTOR: false,
    CLS_SPECIALTY_DOCTOR: false,
    NURSE_TECH: false,
  },
};

export function getDefaultRbacState(): RbacState {
  return {
    matrix: JSON.parse(JSON.stringify(DEFAULT_RBAC_MATRIX)) as RbacMatrix,
    staffAssignments: {},
  };
}

export function loadRbacState(): RbacState {
  try {
    const raw = localStorage.getItem(RBAC_STORAGE_KEY);
    if (!raw) return getDefaultRbacState();
    const parsed = JSON.parse(raw) as Partial<RbacState>;
    const mergedMatrix = { ...getDefaultRbacState().matrix };
    if (parsed.matrix && typeof parsed.matrix === 'object') {
      for (const perm of PERMISSION_DEFINITIONS) {
        if (parsed.matrix[perm.key]) {
          mergedMatrix[perm.key] = {
            ...mergedMatrix[perm.key],
            ...parsed.matrix[perm.key],
          };
        }
      }
    }
    return {
      matrix: mergedMatrix,
      staffAssignments:
        parsed.staffAssignments && typeof parsed.staffAssignments === 'object'
          ? parsed.staffAssignments
          : {},
    };
  } catch {
    return getDefaultRbacState();
  }
}

export function saveRbacState(next: RbacState): void {
  try {
    localStorage.setItem(RBAC_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(RBAC_EVENT_NAME));
  } catch {
    // ignore storage errors
  }
}

const CLS_SPECIALTY_KEYWORDS = [
  'chẩn đoán hình ảnh',
  'cđha',
  'nội soi',
  'siêu âm',
  'xét nghiệm',
  'cận lâm sàng',
  'thăm dò chức năng',
  'x-quang',
  'pacs',
  'giải phẫu bệnh',
];

export function inferDefaultRoleGroup(params: {
  role: Role;
  specialty?: string | null;
  departmentName?: string | null;
}): HospitalRoleGroup {
  if (params.role === 'ADMIN' || params.role === 'DIRECTOR') return 'DIRECTOR';
  if (params.role === 'NURSE') return 'NURSE_TECH';
  const combined = `${params.specialty || ''} ${params.departmentName || ''}`.toLowerCase();
  if (CLS_SPECIALTY_KEYWORDS.some((kw) => combined.includes(kw))) {
    return 'CLS_SPECIALTY_DOCTOR';
  }
  return 'CLINICAL_DOCTOR';
}

export function resolveStaffRoleGroup(
  state: RbacState,
  params: {
    userId?: string;
    email?: string;
    role: Role;
    specialty?: string | null;
    departmentName?: string | null;
  }
): HospitalRoleGroup {
  if (params.userId && state.staffAssignments[params.userId]) {
    return state.staffAssignments[params.userId];
  }
  const emailKey = params.email?.trim().toLowerCase();
  if (emailKey && state.staffAssignments[emailKey]) {
    return state.staffAssignments[emailKey];
  }
  return inferDefaultRoleGroup(params);
}

export function resolveUserRoleGroup(state: RbacState, user: AuthUserDto | null): HospitalRoleGroup {
  if (!user) return 'CLINICAL_DOCTOR';
  return resolveStaffRoleGroup(state, {
    userId: user.id,
    email: user.email,
    role: user.role,
    specialty: user.doctorProfile?.specialty,
    departmentName: user.doctorProfile?.departmentName,
  });
}

export function getRoleGroupMeta(group: HospitalRoleGroup): RoleGroupMeta {
  return ROLE_GROUPS.find((r) => r.id === group) || ROLE_GROUPS[1];
}

export function useRbac() {
  const [state, setState] = useState<RbacState>(() => loadRbacState());

  useEffect(() => {
    const sync = () => setState(loadRbacState());
    window.addEventListener(RBAC_EVENT_NAME, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(RBAC_EVENT_NAME, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const togglePermission = (perm: PermissionKey, group: HospitalRoleGroup) => {
    if (perm === 'MANAGE_RBAC' && group === 'DIRECTOR') return;
    const next: RbacState = {
      ...state,
      matrix: {
        ...state.matrix,
        [perm]: {
          ...state.matrix[perm],
          [group]: !state.matrix[perm][group],
        },
      },
    };
    setState(next);
    saveRbacState(next);
  };

  const setRolePermissionsBulk = (
    group: ManagedRoleTab,
    enabled: boolean
  ) => {
    const scope = ROLE_PERMISSION_SCOPES[group];
    const nextMatrix = { ...state.matrix };
    for (const key of scope) {
      nextMatrix[key] = {
        ...nextMatrix[key],
        [group]: enabled,
      };
    }
    const next: RbacState = { ...state, matrix: nextMatrix };
    setState(next);
    saveRbacState(next);
  };

  const assignStaffRoleGroup = (
    keys: { userId?: string; email?: string },
    group: HospitalRoleGroup
  ) => {
    const nextAssignments = { ...state.staffAssignments };
    if (keys.userId) nextAssignments[keys.userId] = group;
    if (keys.email) nextAssignments[keys.email.trim().toLowerCase()] = group;
    const next: RbacState = {
      ...state,
      staffAssignments: nextAssignments,
    };
    setState(next);
    saveRbacState(next);
  };

  const resetToDefaults = () => {
    const def = getDefaultRbacState();
    setState(def);
    saveRbacState(def);
  };

  const hasPermission = (user: AuthUserDto | null, perm: PermissionKey): boolean => {
    if (!user) return false;
    const group = resolveUserRoleGroup(state, user);
    return Boolean(state.matrix[perm]?.[group]);
  };

  return {
    rbacState: state,
    togglePermission,
    setRolePermissionsBulk,
    assignStaffRoleGroup,
    resetToDefaults,
    hasPermission,
    getUserRoleGroup: (user: AuthUserDto | null) => resolveUserRoleGroup(state, user),
  };
}
