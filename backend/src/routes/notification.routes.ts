import { Request, Response, Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import * as notificationService from '../services/notification.service';
import { sendSuccess } from '../utils/response';

const router = Router();

router.use(authenticate);

// [TV2-05] Lấy danh sách thông báo của người dùng hiện tại + số lượng chưa đọc
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await notificationService.listNotifications(req.user!.userId, req.query);
    return sendSuccess(res, data, 200);
  })
);

// [TV2-05] Đánh dấu đã đọc tất cả thông báo của người dùng hiện tại
router.patch(
  '/read-all',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await notificationService.markAllNotificationsRead(req.user!.userId);
    return sendSuccess(res, data, 200);
  })
);

// [TV2-05] Đánh dấu đã đọc 1 thông báo
router.patch(
  '/:id/read',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await notificationService.markNotificationRead(
      req.user!.userId,
      String(req.params.id)
    );
    return sendSuccess(res, data, 200);
  })
);

export default router;
