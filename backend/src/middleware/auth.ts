import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AuthzAction, AuthzContext, hasRolePermission, recordAuditEvent } from '../authz';
import { env } from '../config/env';
import { JwtPayload, Role } from '../types';
import { forbidden, unauthorized } from '../utils/errors';

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

export function signAuthToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn']
  });
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(unauthorized('Thiếu token xác thực'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(unauthorized('Token xác thực không hợp lệ'));
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    if (!decoded || !decoded.userId || !decoded.role) {
      return next(unauthorized('Token xác thực không hợp lệ'));
    }
    req.user = decoded;
    return next();
  } catch {
    return next(unauthorized('Phiên đăng nhập đã hết hạn hoặc không hợp lệ'));
  }
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(unauthorized('Vui lòng đăng nhập để tiếp tục'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(forbidden(`Quyền truy cập yêu cầu vai trò: ${allowedRoles.join(', ')}`));
    }
    return next();
  };
}

/**
 * Middleware phân quyền theo Permission (RBAC tầng hành động).
 * Ghi AuditLog ACCESS_DENIED khi vai trò hiện tại không có quyền thực hiện action.
 */
export function requirePermission(action: AuthzAction) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(unauthorized('Vui lòng đăng nhập để tiếp tục'));
    }
    if (!hasRolePermission(req.user.role, action)) {
      void recordAuditEvent({
        userId: req.user.userId,
        action: 'ACCESS_DENIED',
        entityType: 'API_ROUTE',
        entityId: req.originalUrl,
        details: {
          policyId: 'RBAC_PERMISSION_DENY',
          requestedAction: action,
          actorRole: req.user.role,
          method: req.method,
          path: req.originalUrl,
          ipAddress: req.ip
        }
      });
      return next(forbidden(`Vai trò ${req.user.role} không có quyền thực hiện hành động ${action}`));
    }
    return next();
  };
}

/**
 * Trích xuất ngữ cảnh môi trường ABAC từ HTTP Request (gồm lý do Break-the-glass cho cấp cứu).
 */
export function extractAuthzContext(req: Request): AuthzContext {
  const rawBreakGlass = req.headers['x-break-glass-reason'];
  const breakGlassReason = Array.isArray(rawBreakGlass)
    ? rawBreakGlass[0]
    : typeof rawBreakGlass === 'string'
      ? rawBreakGlass
      : undefined;

  return {
    breakGlassReason: breakGlassReason?.trim() || undefined,
    ipAddress: req.ip || undefined,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined
  };
}
