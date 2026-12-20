import { Role } from '../types';

/**
 * Các hành động chuẩn hóa cho tầng phân quyền kết hợp RBAC + ABAC.
 */
export type AuthzAction =
  | 'appointment:read'
  | 'appointment:create'
  | 'appointment:update_status'
  | 'appointment:cancel'
  | 'medical_record:read'
  | 'medical_record:create'
  | 'medical_record:update'
  | 'medical_record:publish'
  | 'patient_history:read'
  | 'doctor_schedule:manage'
  | 'imaging_study:read'
  | 'imaging_study:create'
  | 'imaging_study:update_report'
  | 'storage_asset:read'
  | 'storage_asset:create'
  | 'bed:manage'
  | 'payment:confirm'
  | 'inpatient_billing:manage'
  | 'audit_log:read'
  | 'report:read'
  | 'admin:manage';

/**
 * Loại tài nguyên chịu sự kiểm soát của Policy Engine.
 */
export type AuthzResourceType =
  | 'APPOINTMENT'
  | 'MEDICAL_RECORD'
  | 'PATIENT_HISTORY'
  | 'DOCTOR_SCHEDULE'
  | 'IMAGING_STUDY'
  | 'STORAGE_ASSET'
  | 'BED'
  | 'PAYMENT'
  | 'AUDIT_LOG'
  | 'REPORT'
  | 'ADMIN_RESOURCE';

/**
 * Thuộc tính chủ thể (Subject Attributes) trong ABAC.
 */
export interface SubjectAttributes {
  userId: string;
  role: Role;
  email?: string;
  isActive?: boolean;
  patientId?: string | null;
  doctorId?: string | null;
  nurseId?: string | null;
  departmentId?: string | null;
}

/**
 * Thuộc tính tài nguyên (Resource Attributes) trong ABAC.
 */
export interface ResourceAttributes {
  type: AuthzResourceType;
  id?: string;
  ownerUserId?: string | null;
  patientId?: string | null;
  doctorId?: string | null;
  departmentId?: string | null;
  status?: string | null;
  /** Có quan hệ chăm sóc trực tiếp giữa bác sĩ và bệnh nhân (đã/đang có lượt khám). */
  hasCareRelationship?: boolean;
}

/**
 * Ngữ cảnh môi trường (Environment / Context Attributes) trong ABAC.
 */
export interface AuthzContext {
  /** Lý do vượt quyền khẩn cấp (Break-the-glass) dành cho Bác sĩ trong tình huống cấp cứu. */
  breakGlassReason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Kết quả đánh giá từ Policy Engine.
 */
export interface AuthzDecision {
  allowed: boolean;
  policyId: string;
  reason: string;
  breakGlass?: boolean;
  requiresAudit?: boolean;
}
