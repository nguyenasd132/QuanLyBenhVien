import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import * as pacsStorageService from '../services/pacs-storage.service';
import { sendSuccess } from '../utils/response';

const router = Router();
router.use(authenticate);

const createStudySchema = z.object({
  patientId: z.string().min(1),
  medicalRecordId: z.string().optional(),
  appointmentId: z.string().optional(),
  orderedByDoctorId: z.string().optional(),
  modality: z.enum(['XRAY', 'CT', 'MRI', 'ULTRASOUND']),
  bodyPart: z.string().min(2),
  title: z.string().min(2),
  sliceCount: z.number().int().min(1).max(2048).optional(),
  radiologistNote: z.string().optional(),
  technicianName: z.string().optional(),
  fileName: z.string().optional(),
  fileBase64: z.string().optional(),
  previewUrl: z.string().optional(),
  dicomMetadata: z.record(z.unknown()).optional()
});

const updateStudyReportSchema = z.object({
  status: z.enum(['DRAFT', 'READ_DONE', 'APPROVED']),
  templateScope: z.enum(['TEMPLATE', 'ORDER', 'PERSONAL']).optional(),
  templateCode: z.string().optional(),
  descriptionHtml: z.string(),
  conclusion: z.string(),
  recommendation: z.string().optional(),
  price: z.number().min(0).optional(),
  selectedImages: z
    .array(
      z.object({
        id: z.string(),
        url: z.string(),
        sliceIndex: z.number().int().min(1),
        caption: z.string(),
        capturedAt: z.string()
      })
    )
    .optional(),
  digitalSigned: z.boolean().optional(),
  digitalSignedAt: z.string().optional(),
  digitalSignedBy: z.string().optional(),
  sentToHis: z.boolean().optional(),
  sentToHisAt: z.string().optional(),
  actionLabel: z.string().optional(),
  setAsPrimary: z.boolean().optional(),
  primaryDoctorUserId: z.string().optional()
});

const registerAssetSchema = z.object({
  originalName: z.string().min(1),
  mimeType: z.string().min(3),
  sizeBytes: z.number().int().positive().optional(),
  category: z.enum([
    'DICOM_STUDY',
    'E_INVOICE_PDF',
    'BHYT_CARD_IMAGE',
    'MEDICAL_REPORT',
    'BACKUP_ARCHIVE'
  ]),
  patientId: z.string().optional(),
  imagingStudyId: z.string().optional(),
  invoiceId: z.string().optional(),
  fileBase64: z.string().optional(),
  metadata: z.record(z.unknown()).optional()
});

// Trạng thái cụm Orthanc PACS & MinIO/S3 (Nhân viên y tế & Quản trị)
router.get(
  '/cluster-status',
  requireRole('ADMIN', 'DOCTOR', 'NURSE'),
  asyncHandler(async (_req: Request, res: Response) => {
    const data = await pacsStorageService.getClusterStatus();
    return sendSuccess(res, data);
  })
);

// Danh sách ca chụp PACS (Phân quyền chặt theo vai trò)
router.get(
  '/studies',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await pacsStorageService.listImagingStudies(req.user!, {
      patientId: typeof req.query.patientId === 'string' ? req.query.patientId : undefined,
      medicalRecordId: typeof req.query.medicalRecordId === 'string' ? req.query.medicalRecordId : undefined,
      modality:
        typeof req.query.modality === 'string' &&
        ['XRAY', 'CT', 'MRI', 'ULTRASOUND'].includes(req.query.modality)
          ? (req.query.modality as 'XRAY' | 'CT' | 'MRI' | 'ULTRASOUND')
          : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined
    });
    return sendSuccess(res, data);
  })
);

// Chi tiết ca chụp & Presigned URL cho Trình xem phim DICOM PACS
router.get(
  '/studies/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await pacsStorageService.getImagingStudyViewer(req.user!, req.params.id);
    return sendSuccess(res, data);
  })
);

// Cập nhật kết quả đọc phim PACS (Lưu đọc / Đọc xong / Duyệt / Ký số / Gửi HIS)
router.patch(
  '/studies/:id/report',
  requireRole('NURSE', 'DOCTOR', 'ADMIN'),
  validateBody(updateStudyReportSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await pacsStorageService.updateImagingStudyReport(req.user!, req.params.id, req.body);
    return sendSuccess(res, data);
  })
);

// Tải phim mới lên Orthanc PACS & MinIO/S3
router.post(
  '/studies',
  requireRole('NURSE', 'DOCTOR', 'ADMIN'),
  validateBody(createStudySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await pacsStorageService.createImagingStudy(req.user!, req.body);
    return sendSuccess(res, data, 201);
  })
);

// Danh sách đối tượng lưu trữ trên MinIO/S3
router.get(
  '/assets',
  asyncHandler(async (req: Request, res: Response) => {
    const data = await pacsStorageService.listStorageAssets(req.user!, {
      category:
        typeof req.query.category === 'string' &&
        ['DICOM_STUDY', 'E_INVOICE_PDF', 'BHYT_CARD_IMAGE', 'MEDICAL_REPORT', 'BACKUP_ARCHIVE'].includes(
          req.query.category
        )
          ? (req.query.category as
              | 'DICOM_STUDY'
              | 'E_INVOICE_PDF'
              | 'BHYT_CARD_IMAGE'
              | 'MEDICAL_REPORT'
              | 'BACKUP_ARCHIVE')
          : undefined,
      patientId: typeof req.query.patientId === 'string' ? req.query.patientId : undefined
    });
    return sendSuccess(res, data);
  })
);

// Ghi nhận tệp tải lên MinIO/S3 (PDF hóa đơn điện tử, ảnh thẻ BHYT, báo cáo)
router.post(
  '/assets',
  validateBody(registerAssetSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await pacsStorageService.registerStorageAsset(req.user!, req.body);
    return sendSuccess(res, data, 201);
  })
);

export default router;
