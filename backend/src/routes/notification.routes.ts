import { Notification, Prisma } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { badRequest, notFound } from '../utils/errors';
import { sendSuccess } from '../utils/response';

const router = Router();

router.use(authenticate);

function getQueryString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asPayloadObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function mapNotificationToDto(notification: Notification) {
  return {
    id: notification.id,
    userId: notification.userId,
    title: notification.title,
    message: notification.message,
    type: notification.type,
    payload: asPayloadObject(notification.payload),
    isRead: notification.isRead,
    readAt: notification.readAt ? notification.readAt.toISOString() : null,
    createdAt: notification.createdAt.toISOString()
  };
}

// [TV2-05] Lấy danh sách thông báo của người dùng hiện tại + số lượng chưa đọc
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const unreadOnly = getQueryString(req.query.unreadOnly) === 'true';
    const limitRaw = getQueryString(req.query.limit);

    let limit = 20;
    if (limitRaw !== undefined) {
      const parsed = Number(limitRaw);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw badRequest('Tham số limit phải là số nguyên dương');
      }
      limit = Math.min(parsed, 100);
    }

    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: {
          userId,
          ...(unreadOnly ? { isRead: false } : {})
        },
        orderBy: { createdAt: 'desc' },
        take: limit
      }),
      prisma.notification.count({
        where: {
          userId,
          isRead: false
        }
      })
    ]);

    return sendSuccess(
      res,
      {
        items: items.map(mapNotificationToDto),
        unreadCount
      },
      200
    );
  })
);

// [TV2-05] Đánh dấu đã đọc tất cả thông báo của người dùng hiện tại
router.patch(
  '/read-all',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const result = await prisma.notification.updateMany({
      where: {
        userId,
        isRead: false
      },
      data: {
        isRead: true,
        readAt: new Date()
      }
    });

    return sendSuccess(
      res,
      {
        updatedCount: result.count,
        unreadCount: 0
      },
      200
    );
  })
);

// [TV2-05] Đánh dấu đã đọc 1 thông báo
router.patch(
  '/:id/read',
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const notificationId = String(req.params.id);

    const existing = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId
      }
    });

    if (!existing) {
      throw notFound('Không tìm thấy thông báo');
    }

    if (existing.isRead) {
      return sendSuccess(res, mapNotificationToDto(existing), 200);
    }

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: {
        isRead: true,
        readAt: new Date()
      }
    });

    return sendSuccess(res, mapNotificationToDto(updated), 200);
  })
);

export default router;