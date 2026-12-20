/**
 * Thông báo trong ứng dụng của người dùng hiện tại (mọi vai trò). Route: routes/notification.routes.ts
 */
import { Notification, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { badRequest, notFound } from '../utils/errors';
import { getQueryString } from '../utils/query';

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

/** Danh sách thông báo của người dùng + số lượng chưa đọc. */
export async function listNotifications(userId: string, query: Record<string, unknown>) {
  const unreadOnly = getQueryString(query.unreadOnly) === 'true';
  const limitRaw = getQueryString(query.limit);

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

  return {
    items: items.map(mapNotificationToDto),
    unreadCount
  };
}

/** Đánh dấu đã đọc tất cả thông báo của người dùng. */
export async function markAllNotificationsRead(userId: string) {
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

  return {
    updatedCount: result.count,
    unreadCount: 0
  };
}

/** Đánh dấu đã đọc một thông báo của chính người dùng. */
export async function markNotificationRead(userId: string, notificationId: string) {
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
    return mapNotificationToDto(existing);
  }

  const updated = await prisma.notification.update({
    where: { id: existing.id },
    data: {
      isRead: true,
      readAt: new Date()
    }
  });

  return mapNotificationToDto(updated);
}
