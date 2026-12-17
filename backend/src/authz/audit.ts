import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AuthzAction, AuthzContext, AuthzDecision, ResourceAttributes, SubjectAttributes } from './types';

export interface AuditEventInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

/**
 * Ghi nhật ký kiểm toán (AuditLog) tập trung.
 * Lỗi ghi log sẽ không làm gián đoạn luồng nghiệp vụ chính (fail-safe).
 */
export async function recordAuditEvent(
  input: AuditEventInput,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const client = tx ?? prisma;
  const entityId = input.entityId ?? 'SYSTEM';
  try {
    await client.auditLog.create({
      data: {
        actorUserId: input.userId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId,
        metadata: (input.details ?? {}) as Prisma.InputJsonValue
      }
    });
  } catch (err) {
    // Tránh làm hỏng request nếu actorUserId trong test không tồn tại ở bảng users (FK constraint)
    if (input.userId) {
      try {
        await client.auditLog.create({
          data: {
            actorUserId: null,
            action: input.action,
            entityType: input.entityType,
            entityId,
            metadata: {
              ...(input.details ?? {}),
              actorUserId: input.userId
            } as Prisma.InputJsonValue
          }
        });
        return;
      } catch {
        // Bỏ qua nếu không thể ghi DB
      }
    }
    void err;
  }
}

export async function recordAuthzAudit(
  subject: SubjectAttributes,
  action: AuthzAction,
  resource: ResourceAttributes,
  decision: AuthzDecision,
  context: AuthzContext = {}
): Promise<void> {
  const auditAction = !decision.allowed
    ? 'ACCESS_DENIED'
    : decision.breakGlass
      ? 'BREAK_GLASS_ACCESS'
      : `AUTHZ_${action.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;

  await recordAuditEvent({
    userId: subject.userId,
    action: auditAction,
    entityType: resource.type,
    entityId: resource.id ?? resource.patientId ?? null,
    details: {
      policyId: decision.policyId,
      requestedAction: action,
      allowed: decision.allowed,
      breakGlass: Boolean(decision.breakGlass),
      reason: decision.reason,
      breakGlassReason: context.breakGlassReason ?? undefined,
      actorRole: subject.role,
      actorDoctorId: subject.doctorId ?? undefined,
      actorPatientId: subject.patientId ?? undefined,
      actorDepartmentId: subject.departmentId ?? undefined,
      resourcePatientId: resource.patientId ?? undefined,
      resourceDoctorId: resource.doctorId ?? undefined,
      resourceStatus: resource.status ?? undefined,
      ipAddress: context.ipAddress ?? undefined,
      occurredAt: new Date().toISOString()
    }
  });
}
