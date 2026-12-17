import { forbidden } from '../utils/errors';
import { recordAuditEvent, recordAuthzAudit } from './audit';
import { evaluatePolicy, hasRolePermission, ROLE_PERMISSIONS } from './policies';
import {
  AuthzAction,
  AuthzContext,
  AuthzDecision,
  AuthzResourceType,
  ResourceAttributes,
  SubjectAttributes
} from './types';

export {
  evaluatePolicy,
  hasRolePermission,
  recordAuditEvent,
  recordAuthzAudit,
  ROLE_PERMISSIONS
};
export type {
  AuthzAction,
  AuthzContext,
  AuthzDecision,
  AuthzResourceType,
  ResourceAttributes,
  SubjectAttributes
};

export interface AuthorizeOptions {
  context?: AuthzContext;
  /** Ghi AuditLog khi bị từ chối hoặc khi kích hoạt Break-the-glass (mặc định: true). */
  auditOnDenyOrBreakGlass?: boolean;
}

/**
 * Đánh giá quyền RBAC + ABAC và ném lỗi 403 FORBIDDEN nếu bị từ chối.
 * Tự động ghi AuditLog khi phát hiện truy cập trái phép (ACCESS_DENIED) hoặc
 * truy cập vượt quyền khẩn cấp (BREAK_GLASS_ACCESS).
 */
export async function authorizeOrThrow(
  subject: SubjectAttributes,
  action: AuthzAction,
  resource: ResourceAttributes,
  options: AuthorizeOptions = {}
): Promise<AuthzDecision> {
  const context = options.context ?? {};
  const auditEnabled = options.auditOnDenyOrBreakGlass ?? true;
  const decision = evaluatePolicy(subject, action, resource, context);

  if (!decision.allowed) {
    if (auditEnabled && decision.requiresAudit !== false) {
      await recordAuthzAudit(subject, action, resource, decision, context);
    }
    throw forbidden(decision.reason);
  }

  if (auditEnabled && decision.breakGlass) {
    await recordAuthzAudit(subject, action, resource, decision, context);
  }

  return decision;
}
