import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AuthzAction, AuthzContext, hasRolePermission, recordAuditEvent } from '../authz';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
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

/**
 * Xác thực JWT. Token do hệ thống cấp luôn mang `tv` (tokenVersion): nếu tài khoản đã đăng xuất,
 * đổi mật khẩu hoặc bị khóa sau khi token được cấp thì token bị từ chối ngay, không đợi hết hạn.
 */
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(unauthorized('Thiếu token xác thực'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(unauthorized('Token xác thực không hợp lệ'));
  }

  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
  } catch {
    return next(unauthorized('Phiên đăng nhập đã hết hạn hoặc không hợp lệ'));
  }
  if (!decoded || !decoded.userId || !decoded.role) {
    return next(unauthorized('Token xác thực không hợp lệ'));
  }

  if (typeof decoded.tv !== 'number') {
    // Token không có tokenVersion chỉ được chấp nhận ngoài môi trường production (script/test nội bộ).
    if (env.NODE_ENV === 'production') {
      return next(unauthorized('Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại'));
    }
    req.user = decoded;
    return next();
  }

  prisma.user
    .findUnique({ where: { id: decoded.userId }, select: { tokenVersion: true, isActive: true } })
    .then((account) => {
      if (!account || account.tokenVersion !== decoded.tv) {
        return next(unauthorized('Phiên đăng nhập đã bị thu hồi, vui lòng đăng nhập lại'));
      }
      if (!account.isActive) {
        return next(unauthorized('Tài khoản đã bị tạm khóa'));
      }
      req.user = decoded;
      return next();
    })
    .catch(next);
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
