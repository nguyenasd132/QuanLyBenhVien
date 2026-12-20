import { Role } from '../types';
import {
  AuthzAction,
  AuthzContext,
  AuthzDecision,
  ResourceAttributes,
  SubjectAttributes
} from './types';

/**
 * Ma trận phân quyền tĩnh theo Vai trò (RBAC Layer).
 * Mỗi vai trò chỉ được phép thực hiện tập hành động khai báo ở đây trước khi đi qua các luật ABAC.
 */
export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<AuthzAction>> = {
  PATIENT: new Set<AuthzAction>([
    'appointment:read',
    'appointment:create',
    'appointment:cancel',
    'medical_record:read',
    'imaging_study:read',
    'storage_asset:read',
    'storage_asset:create'
  ]),
  DOCTOR: new Set<AuthzAction>([
    'appointment:read',
    'appointment:update_status',
    'medical_record:read',
    'medical_record:create',
    'medical_record:update',
    'medical_record:publish',
    'patient_history:read',
    'doctor_schedule:manage',
    'imaging_study:read',
    'imaging_study:create',
    'imaging_study:update_report',
    'storage_asset:read',
    'storage_asset:create'
  ]),
  NURSE: new Set<AuthzAction>([
    'appointment:read',
    'appointment:create',
    'appointment:update_status',
    'imaging_study:read',
    'imaging_study:create',
    'imaging_study:update_report',
    'storage_asset:read',
    'storage_asset:create',
    'bed:manage'
  ]),
  CASHIER: new Set<AuthzAction>([
    'appointment:read',
    'payment:confirm',
    'inpatient_billing:manage'
  ]),
  /**
   * Quản trị hệ thống: tài khoản nhân viên, khoa, phòng, giường (hạ tầng) và danh mục thuốc, dịch vụ.
   * Không tham gia nghiệp vụ khám chữa bệnh, không xem bệnh án, không thao tác nhập/chuyển/xuất giường.
   */
  ADMIN: new Set<AuthzAction>(['admin:manage']),
  /**
   * Giám đốc bệnh viện: bảng điều khiển, báo cáo số liệu tổng hợp, nhật ký hệ thống, xem và chỉnh lịch bác sĩ.
   * Không xem chi tiết bệnh án, không sửa nghiệp vụ hằng ngày.
   */
  DIRECTOR: new Set<AuthzAction>(['report:read', 'audit_log:read', 'doctor_schedule:manage'])
};

export function hasRolePermission(role: Role, action: AuthzAction): boolean {
  return ROLE_PERMISSIONS[role]?.has(action) ?? false;
}

const MIN_BREAK_GLASS_REASON_LEN = 10;

function normalizeBreakGlassReason(reason?: string | null): string | null {
  if (!reason) return null;
  const trimmed = reason.trim();
  return trimmed.length >= MIN_BREAK_GLASS_REASON_LEN ? trimmed : null;
}

/**
 * Policy Engine kết hợp RBAC + ABAC (Attribute-Based Access Control):
 * 1. Kiểm tra trạng thái tài khoản (Subject Attribute: isActive).
 * 2. Kiểm tra ma trận quyền theo vai trò (RBAC).
 * 3. Kiểm tra thuộc tính tài nguyên & ngữ cảnh (ABAC: Ownership, Care Relationship,
 *    Resource Status, Department Scope, Break-the-glass cho cấp cứu y tế).
 */
export function evaluatePolicy(
  subject: SubjectAttributes,
  action: AuthzAction,
  resource: ResourceAttributes,
  context: AuthzContext = {}
): AuthzDecision {
  // 1. ABAC Subject check: tài khoản bị khóa luôn bị từ chối (Deny-by-default)
  if (subject.isActive === false) {
    return {
      allowed: false,
      policyId: 'ABAC_SUBJECT_INACTIVE',
      reason: 'Tài khoản đã bị tạm khóa, không có quyền thực hiện thao tác này',
      requiresAudit: true
    };
  }

  // 2. RBAC Layer: kiểm tra vai trò có được gán permission hay không
  if (!hasRolePermission(subject.role, action)) {
    return {
      allowed: false,
      policyId: 'RBAC_ROLE_DENY',
      reason: `Vai trò ${subject.role} không có quyền thực hiện hành động ${action}`,
      requiresAudit: true
    };
  }

  // 3. ABAC Layer theo từng loại tài nguyên & ngữ cảnh nghiệp vụ
  switch (resource.type) {
    case 'APPOINTMENT':
      return evaluateAppointmentPolicy(subject, action, resource);

    case 'MEDICAL_RECORD':
      return evaluateMedicalRecordPolicy(subject, action, resource);

    case 'PATIENT_HISTORY':
      return evaluatePatientHistoryPolicy(subject, action, resource, context);

    case 'DOCTOR_SCHEDULE':
      return evaluateDoctorSchedulePolicy(subject, resource);

    case 'IMAGING_STUDY':
      return evaluateImagingStudyPolicy(subject, action, resource);

    case 'STORAGE_ASSET':
      return evaluateStorageAssetPolicy(subject, resource);

    case 'AUDIT_LOG':
    case 'REPORT': {
      const allowed = subject.role === 'DIRECTOR';
      return {
        allowed,
        policyId: allowed ? 'RBAC_DIRECTOR_ALLOW' : 'RBAC_DIRECTOR_ONLY',
        reason: allowed
          ? 'Giám đốc bệnh viện được phép xem báo cáo và nhật ký'
          : 'Chỉ Giám đốc bệnh viện (DIRECTOR) mới có quyền xem báo cáo và nhật ký hệ thống',
        requiresAudit: !allowed
      };
    }

    case 'ADMIN_RESOURCE': {
      const allowed = subject.role === 'ADMIN';
      return {
        allowed,
        policyId: allowed ? 'RBAC_ADMIN_ALLOW' : 'RBAC_ADMIN_ONLY',
        reason: allowed
          ? 'Quản trị hệ thống được phép truy cập'
          : 'Chỉ Quản trị hệ thống (ADMIN) mới có quyền thực hiện thao tác này',
        requiresAudit: !allowed
      };
    }

    default:
      return {
        allowed: true,
        policyId: 'RBAC_DEFAULT_ALLOW',
        reason: 'Được phép theo ma trận vai trò'
      };
  }
}

function evaluateAppointmentPolicy(
  subject: SubjectAttributes,
  action: AuthzAction,
  resource: ResourceAttributes
): AuthzDecision {
  if (subject.role === 'PATIENT') {
    const ownsByPatientId =
      Boolean(subject.patientId && resource.patientId) && subject.patientId === resource.patientId;
    const ownsByUserId =
      Boolean(resource.ownerUserId) && resource.ownerUserId === subject.userId;

    if (!ownsByPatientId && !ownsByUserId) {
      return {
        allowed: false,
        policyId: 'ABAC_APPOINTMENT_PATIENT_OWNERSHIP',
        reason: 'Bạn không có quyền thao tác trên lịch khám của bệnh nhân khác',
        requiresAudit: true
      };
    }

    if (action === 'appointment:cancel' && resource.status && ['COMPLETED', 'CANCELLED'].includes(resource.status)) {
      return {
        allowed: false,
        policyId: 'ABAC_APPOINTMENT_STATE_LOCKED',
        reason: `Không thể hủy lịch khám ở trạng thái ${resource.status}`,
        requiresAudit: false
      };
    }

    return {
      allowed: true,
      policyId: 'ABAC_APPOINTMENT_PATIENT_OWNER_ALLOW',
      reason: 'Bệnh nhân thao tác trên lịch khám của chính mình'
    };
  }

  if (subject.role === 'DOCTOR') {
    if (resource.doctorId && subject.doctorId && resource.doctorId !== subject.doctorId) {
      return {
        allowed: false,
        policyId: 'ABAC_APPOINTMENT_DOCTOR_ASSIGNMENT',
        reason: 'Lượt khám không thuộc bác sĩ này',
        requiresAudit: true
      };
    }
    return {
      allowed: true,
      policyId: 'ABAC_APPOINTMENT_DOCTOR_ALLOW',
      reason: 'Bác sĩ phụ trách lượt khám được phép thao tác'
    };
  }

  return {
    allowed: true,
    policyId: 'RBAC_STAFF_APPOINTMENT_ALLOW',
    reason: 'Nhân viên y tế được phép thao tác'
  };
}

function evaluateMedicalRecordPolicy(
  subject: SubjectAttributes,
  action: AuthzAction,
  resource: ResourceAttributes
): AuthzDecision {
  if (subject.role === 'PATIENT') {
    const ownsByPatientId =
      Boolean(subject.patientId && resource.patientId) && subject.patientId === resource.patientId;
    const ownsByUserId =
      Boolean(resource.ownerUserId) && resource.ownerUserId === subject.userId;

    if (!ownsByPatientId && !ownsByUserId) {
      return {
        allowed: false,
        policyId: 'ABAC_RECORD_PATIENT_OWNERSHIP',
        reason: 'Bạn không có quyền xem bệnh án của bệnh nhân khác',
        requiresAudit: true
      };
    }
    if (resource.status && resource.status !== 'PUBLISHED') {
      return {
        allowed: false,
        policyId: 'ABAC_RECORD_PATIENT_UNPUBLISHED',
        reason: 'Bệnh án chưa được bác sĩ công bố',
        requiresAudit: false
      };
    }
    return {
      allowed: true,
      policyId: 'ABAC_RECORD_PATIENT_ALLOW',
      reason: 'Bệnh nhân xem bệnh án đã công bố của chính mình'
    };
  }

  if (subject.role === 'DOCTOR') {
    const isOwnerDoctor = Boolean(subject.doctorId && resource.doctorId && subject.doctorId === resource.doctorId);

    if (action === 'medical_record:read') {
      if (isOwnerDoctor || resource.status === 'PUBLISHED') {
        return {
          allowed: true,
          policyId: isOwnerDoctor ? 'ABAC_RECORD_DOCTOR_OWNER_READ' : 'ABAC_RECORD_DOCTOR_PUBLISHED_READ',
          reason: isOwnerDoctor
            ? 'Bác sĩ xem bệnh án do mình lập'
            : 'Bác sĩ xem bệnh án đã công bố để phục vụ chẩn đoán liên chuyên khoa'
        };
      }
      return {
        allowed: false,
        policyId: 'ABAC_RECORD_DOCTOR_DRAFT_DENY',
        reason: 'Bạn không có quyền xem bệnh án nháp của bác sĩ khác',
        requiresAudit: true
      };
    }

    // create / update / publish: bắt buộc đúng bác sĩ phụ trách
    if (resource.doctorId && subject.doctorId && !isOwnerDoctor) {
      return {
        allowed: false,
        policyId: 'ABAC_RECORD_DOCTOR_WRITE_DENY',
        reason:
          action === 'medical_record:create'
            ? 'Lượt khám không thuộc bác sĩ này'
            : 'Bệnh án không thuộc bác sĩ này',
        requiresAudit: true
      };
    }

    return {
      allowed: true,
      policyId: 'ABAC_RECORD_DOCTOR_WRITE_ALLOW',
      reason: 'Bác sĩ phụ trách được phép lập/cập nhật bệnh án',
      requiresAudit: true
    };
  }

  // Giám đốc và Quản trị hệ thống không xem chi tiết bệnh án (chỉ xem số liệu tổng hợp).
  return {
    allowed: false,
    policyId: 'RBAC_RECORD_CLINICAL_ONLY',
    reason: 'Chỉ bác sĩ điều trị và chính bệnh nhân mới được xem chi tiết bệnh án',
    requiresAudit: true
  };
}

function evaluatePatientHistoryPolicy(
  subject: SubjectAttributes,
  _action: AuthzAction,
  resource: ResourceAttributes,
  context: AuthzContext
): AuthzDecision {
  if (subject.role === 'DOCTOR') {
    if (resource.hasCareRelationship) {
      return {
        allowed: true,
        policyId: 'ABAC_CARE_RELATIONSHIP_ALLOW',
        reason: 'Bác sĩ có quan hệ khám chữa bệnh với bệnh nhân'
      };
    }

    // Cơ chế Break-the-glass (vượt quyền khẩn cấp có kiểm soát trong y tế)
    const breakGlassReason = normalizeBreakGlassReason(context.breakGlassReason);
    if (breakGlassReason) {
      return {
        allowed: true,
        policyId: 'ABAC_BREAK_GLASS_EMERGENCY_ALLOW',
        reason: `Truy cập khẩn cấp (Break-the-glass): ${breakGlassReason}`,
        breakGlass: true,
        requiresAudit: true
      };
    }

    return {
      allowed: false,
      policyId: 'ABAC_CARE_RELATIONSHIP_DENY',
      reason: 'Bệnh nhân không có lượt khám với bác sĩ này',
      requiresAudit: true
    };
  }

  return {
    allowed: false,
    policyId: 'RBAC_PATIENT_HISTORY_DENY',
    reason: 'Không có quyền truy cập lịch sử khám của bệnh nhân',
    requiresAudit: true
  };
}

function evaluateDoctorSchedulePolicy(
  subject: SubjectAttributes,
  resource: ResourceAttributes
): AuthzDecision {
  if (subject.role === 'DIRECTOR') {
    return {
      allowed: true,
      policyId: 'RBAC_DIRECTOR_SCHEDULE_ALLOW',
      reason: 'Giám đốc bệnh viện được phép xem và điều chỉnh lịch làm việc bác sĩ'
    };
  }
  if (subject.role === 'DOCTOR') {
    if (resource.doctorId && subject.doctorId && resource.doctorId !== subject.doctorId) {
      return {
        allowed: false,
        policyId: 'ABAC_SCHEDULE_DOCTOR_OWNERSHIP',
        reason: 'Buổi trực không thuộc bác sĩ này',
        requiresAudit: true
      };
    }
    return {
      allowed: true,
      policyId: 'ABAC_SCHEDULE_DOCTOR_ALLOW',
      reason: 'Bác sĩ quản lý buổi trực của chính mình'
    };
  }
  return {
    allowed: false,
    policyId: 'RBAC_SCHEDULE_DENY',
    reason: 'Không có quyền quản lý lịch trực bác sĩ',
    requiresAudit: true
  };
}

function evaluateImagingStudyPolicy(
  subject: SubjectAttributes,
  action: AuthzAction,
  resource: ResourceAttributes
): AuthzDecision {
  if (subject.role === 'PATIENT') {
    if (action !== 'imaging_study:read') {
      return {
        allowed: false,
        policyId: 'RBAC_IMAGING_STAFF_ONLY',
        reason:
          action === 'imaging_study:create'
            ? 'Chỉ nhân viên y tế mới được tải phim lên hệ thống Orthanc PACS'
            : 'Chỉ nhân viên y tế mới được cập nhật kết quả đọc phim PACS',
        requiresAudit: true
      };
    }

    if (resource.ownerUserId && resource.ownerUserId !== subject.userId) {
      return {
        allowed: false,
        policyId: 'ABAC_IMAGING_PATIENT_OWNERSHIP',
        reason: 'Bạn không có quyền truy cập phim chụp chẩn đoán của bệnh nhân khác',
        requiresAudit: true
      };
    }

    return {
      allowed: true,
      policyId: 'ABAC_IMAGING_PATIENT_ALLOW',
      reason: 'Bệnh nhân xem phim chụp của chính mình'
    };
  }

  return {
    allowed: true,
    policyId: 'RBAC_IMAGING_STAFF_ALLOW',
    reason: 'Nhân viên y tế được phép thao tác phim PACS',
    requiresAudit: action !== 'imaging_study:read'
  };
}

function evaluateStorageAssetPolicy(
  subject: SubjectAttributes,
  resource: ResourceAttributes
): AuthzDecision {
  if (subject.role === 'PATIENT' && resource.ownerUserId && resource.ownerUserId !== subject.userId) {
    return {
      allowed: false,
      policyId: 'ABAC_ASSET_PATIENT_OWNERSHIP',
      reason: 'Bạn không có quyền truy cập tệp lưu trữ của bệnh nhân khác',
      requiresAudit: true
    };
  }
  return {
    allowed: true,
    policyId: 'ABAC_ASSET_ALLOW',
    reason: 'Được phép thao tác tệp lưu trữ'
  };
}
