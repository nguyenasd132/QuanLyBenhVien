import crypto from 'crypto';
import type { ImagingModality, Prisma, StorageAssetCategory } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import type {
  ClinicalReportFormData,
  JwtPayload,
  LabMetricItem,
  LabOrderItem,
  SpecialtyResultsData
} from '../types';
import { badRequest, forbidden, notFound } from '../utils/errors';
import { parseSpecialtyResults } from './record.formatter';

export interface CreateImagingStudyInput {
  patientId: string;
  medicalRecordId?: string;
  appointmentId?: string;
  orderedByDoctorId?: string;
  modality: ImagingModality;
  bodyPart: string;
  title: string;
  sliceCount?: number;
  radiologistNote?: string;
  technicianName?: string;
  fileName?: string;
  fileBase64?: string;
  previewUrl?: string;
  dicomMetadata?: Record<string, unknown>;
}

export interface RegisterStorageAssetInput {
  originalName: string;
  mimeType: string;
  sizeBytes?: number;
  category: StorageAssetCategory;
  patientId?: string;
  imagingStudyId?: string;
  invoiceId?: string;
  fileBase64?: string;
  metadata?: Record<string, unknown>;
}

export function defaultPreviewByModality(modality: ImagingModality): string {
  switch (modality) {
    case 'CT':
      return '/imaging/real-chest-ct.jpg';
    case 'MRI':
      return '/imaging/real-brain-mri.jpg';
    case 'ULTRASOUND':
      return '/imaging/real-ultrasound.jpg';
    case 'XRAY':
    default:
      return '/imaging/real-chest-xray.jpg';
  }
}

function defaultDicomMetaByModality(modality: ImagingModality): Record<string, unknown> {
  if (modality === 'CT') {
    return {
      aet: env.ORTHANC_AET,
      manufacturer: 'GE Revolution EVO 64-Slice',
      kvp: 120,
      mas: 145,
      sliceThicknessMm: 1.25,
      windowCenter: -600,
      windowWidth: 1500
    };
  }
  if (modality === 'MRI') {
    return {
      aet: env.ORTHANC_AET,
      manufacturer: 'Philips Ingenia 1.5T',
      fieldStrengthTesla: 1.5,
      sequence: 'T2W_FLAIR_AXIAL',
      trMs: 9000,
      teMs: 110,
      sliceThicknessMm: 4.0,
      windowCenter: 450,
      windowWidth: 900
    };
  }
  return {
    aet: env.ORTHANC_AET,
    manufacturer: 'Siemens Healthineers Ysio Max',
    kvp: 118,
    mas: 2.4,
    windowCenter: 2048,
    windowWidth: 4096
  };
}

/**
 * Generates an AWS S3 / MinIO Signature V4 Presigned GET URL without external SDK overhead.
 */
export function generateMinioPresignedUrl(
  bucket: string,
  objectKey: string,
  expiresSeconds = 900
): string {
  const baseUrl = env.MINIO_PUBLIC_URL.replace(/\/$/, '');
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'us-east-1';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const credential = `${env.MINIO_ACCESS_KEY}/${credentialScope}`;

  const cleanKey = objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeURIComponent(bucket)}/${cleanKey
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;

  const parsedHost = new URL(baseUrl).host;
  const queryParams = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': credential,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresSeconds),
    'X-Amz-SignedHeaders': 'host'
  });
  queryParams.sort();
  const canonicalQuerystring = queryParams.toString();

  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQuerystring,
    `host:${parsedHost}\n`,
    'host',
    'UNSIGNED-PAYLOAD'
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex')
  ].join('\n');

  const kDate = crypto.createHmac('sha256', `AWS4${env.MINIO_SECRET_KEY}`).update(dateStamp).digest();
  const kRegion = crypto.createHmac('sha256', kDate).update(region).digest();
  const kService = crypto.createHmac('sha256', kRegion).update(service).digest();
  const kSigning = crypto.createHmac('sha256', kService).update('aws4_request').digest();
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return `${baseUrl}${canonicalUri}?${canonicalQuerystring}&X-Amz-Signature=${signature}`;
}

async function probeOrthancPacs(): Promise<{
  reachable: boolean;
  name: string;
  version: string;
  dicomAet: string;
}> {
  try {
    const auth = Buffer.from(`${env.ORTHANC_USER}:${env.ORTHANC_PASSWORD}`).toString('base64');
    const res = await fetch(`${env.ORTHANC_URL.replace(/\/$/, '')}/system`, {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(1200)
    });
    if (res.ok) {
      const data = (await res.json()) as { Name?: string; Version?: string; DicomAet?: string };
      return {
        reachable: true,
        name: data.Name || 'An Tam Hospital PACS',
        version: data.Version || '1.12.x',
        dicomAet: data.DicomAet || env.ORTHANC_AET
      };
    }
  } catch {
    // Graceful fallback when running outside full Docker stack
  }
  return {
    reachable: false,
    name: 'An Tam Hospital PACS',
    version: 'Orthanc 1.12 (DICOMweb Ready)',
    dicomAet: env.ORTHANC_AET
  };
}

async function probeMinioHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${env.MINIO_ENDPOINT.replace(/\/$/, '')}/minio/health/live`, {
      signal: AbortSignal.timeout(1200)
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function tryPushDicomToOrthanc(rawBuffer: Buffer): Promise<string | null> {
  try {
    const auth = Buffer.from(`${env.ORTHANC_USER}:${env.ORTHANC_PASSWORD}`).toString('base64');
    const res = await fetch(`${env.ORTHANC_URL.replace(/\/$/, '')}/instances`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/dicom'
      },
      body: new Uint8Array(rawBuffer),
      signal: AbortSignal.timeout(2500)
    });
    if (res.ok) {
      const json = (await res.json()) as { ParentStudy?: string; ID?: string };
      return json.ParentStudy || json.ID || null;
    }
  } catch {
    // Fallback to deterministic Orthanc study reference
  }
  return null;
}

export async function getClusterStatus() {
  const [orthancInfo, minioLive, studyCounts, assetStats] = await Promise.all([
    probeOrthancPacs(),
    probeMinioHealth(),
    prisma.imagingStudy.groupBy({
      by: ['modality'],
      _count: { id: true },
      _sum: { sliceCount: true }
    }),
    prisma.storageAsset.groupBy({
      by: ['category'],
      _count: { id: true },
      _sum: { sizeBytes: true }
    })
  ]);

  const byModality = {
    XRAY: 0,
    CT: 0,
    MRI: 0,
    ULTRASOUND: 0
  };
  let totalStudies = 0;
  let totalSlices = 0;
  for (const row of studyCounts) {
    byModality[row.modality] = row._count.id;
    totalStudies += row._count.id;
    totalSlices += row._sum.sliceCount || 0;
  }

  let totalAssets = 0;
  let totalSizeBytes = 0;
  const byCategory: Record<string, { count: number; sizeBytes: number }> = {};
  for (const row of assetStats) {
    const size = row._sum.sizeBytes || 0;
    byCategory[row.category] = { count: row._count.id, sizeBytes: size };
    totalAssets += row._count.id;
    totalSizeBytes += size;
  }

  return {
    orthanc: {
      status: orthancInfo.reachable ? 'ONLINE' : 'STANDBY_HYBRID',
      name: orthancInfo.name,
      version: orthancInfo.version,
      dicomAet: orthancInfo.dicomAet,
      dicomPort: 4242,
      dicomWebEndpoint: `${env.ORTHANC_URL}/dicom-web`,
      totalStudies,
      totalSlices,
      byModality
    },
    minio: {
      status: minioLive ? 'ONLINE' : 'STANDBY_HYBRID',
      endpoint: env.MINIO_PUBLIC_URL,
      bucket: env.MINIO_BUCKET,
      presignedTtlSeconds: 900,
      totalAssets,
      totalSizeBytes,
      byCategory
    }
  };
}

function formatStudyDto(study: {
  id: string;
  studyCode: string;
  studyInstanceUid: string;
  orthancStudyId: string | null;
  medicalRecordId: string | null;
  appointmentId: string | null;
  patientId: string;
  modality: ImagingModality;
  bodyPart: string;
  title: string;
  sliceCount: number;
  radiologistNote: string | null;
  technicianName: string | null;
  storageBucket: string;
  dicomObjectKey: string;
  previewUrl: string;
  dicomMetadata: Prisma.JsonValue;
  capturedAt: Date;
  patient?: { patientCode: string; user: { fullName: string } };
  orderedByDoctor?: { doctorCode: string; title: string | null; user: { fullName: string } } | null;
}) {
  return {
    id: study.id,
    studyCode: study.studyCode,
    studyInstanceUid: study.studyInstanceUid,
    orthancStudyId: study.orthancStudyId,
    dicomWebUrl: `${env.ORTHANC_URL.replace(/\/$/, '')}/dicom-web/studies/${study.studyInstanceUid}`,
    medicalRecordId: study.medicalRecordId,
    appointmentId: study.appointmentId,
    patientId: study.patientId,
    patientCode: study.patient?.patientCode || '',
    patientName: study.patient?.user.fullName || '',
    doctorName: study.orderedByDoctor
      ? `${study.orderedByDoctor.title ? `${study.orderedByDoctor.title} ` : ''}${study.orderedByDoctor.user.fullName}`
      : null,
    modality: study.modality,
    bodyPart: study.bodyPart,
    title: study.title,
    sliceCount: study.sliceCount,
    radiologistNote: study.radiologistNote,
    technicianName: study.technicianName,
    storageBucket: study.storageBucket,
    dicomObjectKey: study.dicomObjectKey,
    presignedDownloadUrl: generateMinioPresignedUrl(study.storageBucket, study.dicomObjectKey, 900),
    previewUrl: study.previewUrl,
    dicomMetadata: (study.dicomMetadata || {}) as Record<string, unknown>,
    capturedAt: study.capturedAt.toISOString()
  };
}

export async function listImagingStudies(
  user: JwtPayload,
  filters: {
    patientId?: string;
    medicalRecordId?: string;
    modality?: ImagingModality;
    search?: string;
  }
) {
  const where: Prisma.ImagingStudyWhereInput = {};

  if (user.role === 'PATIENT') {
    const patient = await prisma.patient.findUnique({ where: { userId: user.userId } });
    if (!patient) return [];
    where.patientId = patient.id;
  } else if (filters.patientId) {
    where.patientId = filters.patientId;
  }

  if (filters.medicalRecordId) where.medicalRecordId = filters.medicalRecordId;
  if (filters.modality) where.modality = filters.modality;
  if (filters.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { studyCode: { contains: q, mode: 'insensitive' } },
      { title: { contains: q, mode: 'insensitive' } },
      { bodyPart: { contains: q, mode: 'insensitive' } },
      { studyInstanceUid: { contains: q, mode: 'insensitive' } },
      { patient: { user: { fullName: { contains: q, mode: 'insensitive' } } } }
    ];
  }

  const rows = await prisma.imagingStudy.findMany({
    where,
    include: {
      patient: { select: { patientCode: true, user: { select: { fullName: true } } } },
      orderedByDoctor: { select: { doctorCode: true, title: true, user: { select: { fullName: true } } } }
    },
    orderBy: { capturedAt: 'desc' },
    take: 50
  });

  return rows.map(formatStudyDto);
}

export async function getImagingStudyViewer(user: JwtPayload, studyId: string) {
  const study = await prisma.imagingStudy.findUnique({
    where: { id: studyId },
    include: {
      patient: { select: { userId: true, patientCode: true, user: { select: { fullName: true } } } },
      orderedByDoctor: { select: { doctorCode: true, title: true, user: { select: { fullName: true } } } },
      storageAssets: true
    }
  });
  if (!study) throw notFound('Không tìm thấy ca chụp chẩn đoán hình ảnh trên hệ thống PACS');

  if (user.role === 'PATIENT' && study.patient.userId !== user.userId) {
    throw forbidden('Bạn không có quyền truy cập phim chụp chẩn đoán của bệnh nhân khác');
  }

  return {
    ...formatStudyDto(study),
    storageAssets: study.storageAssets.map((a) => ({
      id: a.id,
      bucket: a.bucket,
      objectKey: a.objectKey,
      originalName: a.originalName,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      category: a.category,
      checksumSha256: a.checksumSha256,
      presignedUrl: generateMinioPresignedUrl(a.bucket, a.objectKey, 900),
      createdAt: a.createdAt.toISOString()
    }))
  };
}

export async function createImagingStudy(user: JwtPayload, input: CreateImagingStudyInput) {
  if (!['NURSE', 'DOCTOR', 'ADMIN'].includes(user.role)) {
    throw forbidden('Chỉ nhân viên y tế mới được tải phim lên hệ thống Orthanc PACS');
  }

  const patient = await prisma.patient.findUnique({
    where: { id: input.patientId },
    include: { user: { select: { fullName: true } } }
  });
  if (!patient) throw badRequest('Không tìm thấy hồ sơ bệnh nhân hợp lệ');

  const now = new Date();
  const stamp = now.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const studyCode = `PACS-${stamp}-${rand}`;
  const studyInstanceUid = `1.2.840.113619.2.55.3.${stamp}.${Math.floor(1000 + Math.random() * 9000)}`;

  const rawBuffer = input.fileBase64
    ? Buffer.from(input.fileBase64.replace(/^data:[^;]+;base64,/, ''), 'base64')
    : Buffer.from(`DICOM_STUDY:${studyInstanceUid}:${input.modality}:${input.bodyPart}`);
  const checksumSha256 = crypto.createHash('sha256').update(rawBuffer).digest('hex');

  const orthancLiveId = await tryPushDicomToOrthanc(rawBuffer);
  const orthancStudyId =
    orthancLiveId || `orthanc-${input.modality.toLowerCase()}-${crypto.randomBytes(4).toString('hex')}`;

  const safeExt = input.fileName?.toLowerCase().endsWith('.dcm') ? '.dcm' : '.dcm';
  const dicomObjectKey = `dicom/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${studyCode.toLowerCase()}${safeExt}`;
  const sliceCount = Math.max(1, input.sliceCount || (input.modality === 'CT' ? 64 : input.modality === 'MRI' ? 32 : 1));
  const previewUrl = input.previewUrl?.trim() || defaultPreviewByModality(input.modality);
  const dicomMetadata = {
    ...defaultDicomMetaByModality(input.modality),
    ...(input.dicomMetadata || {})
  };

  const created = await prisma.$transaction(async (tx) => {
    const study = await tx.imagingStudy.create({
      data: {
        studyCode,
        studyInstanceUid,
        orthancStudyId,
        medicalRecordId: input.medicalRecordId || null,
        appointmentId: input.appointmentId || null,
        patientId: input.patientId,
        orderedByDoctorId: input.orderedByDoctorId || null,
        modality: input.modality,
        bodyPart: input.bodyPart.trim(),
        title: input.title.trim(),
        sliceCount,
        radiologistNote: input.radiologistNote?.trim() || null,
        technicianName: input.technicianName?.trim() || 'KTV Chẩn đoán hình ảnh',
        storageBucket: env.MINIO_BUCKET,
        dicomObjectKey,
        previewUrl,
        dicomMetadata: dicomMetadata as Prisma.InputJsonValue
      },
      include: {
        patient: { select: { patientCode: true, user: { select: { fullName: true } } } },
        orderedByDoctor: { select: { doctorCode: true, title: true, user: { select: { fullName: true } } } }
      }
    });

    await tx.storageAsset.create({
      data: {
        bucket: env.MINIO_BUCKET,
        objectKey: dicomObjectKey,
        originalName: input.fileName?.trim() || `${studyCode}.dcm`,
        mimeType: 'application/dicom',
        sizeBytes: Math.max(rawBuffer.length, sliceCount * 1536 * 1024),
        category: 'DICOM_STUDY',
        checksumSha256,
        patientId: input.patientId,
        imagingStudyId: study.id,
        uploadedByUserId: user.userId,
        metadata: {
          orthancStudyId,
          studyInstanceUid,
          modality: input.modality,
          sliceCount
        }
      }
    });

    return study;
  });

  return formatStudyDto(created);
}

export async function listStorageAssets(
  user: JwtPayload,
  filters: { category?: StorageAssetCategory; patientId?: string }
) {
  const where: Prisma.StorageAssetWhereInput = {};
  if (user.role === 'PATIENT') {
    const patient = await prisma.patient.findUnique({ where: { userId: user.userId } });
    if (!patient) return [];
    where.patientId = patient.id;
  } else if (filters.patientId) {
    where.patientId = filters.patientId;
  }
  if (filters.category) where.category = filters.category;

  const rows = await prisma.storageAsset.findMany({
    where,
    include: {
      patient: { select: { patientCode: true, user: { select: { fullName: true } } } }
    },
    orderBy: { createdAt: 'desc' },
    take: 50
  });

  return rows.map((a) => ({
    id: a.id,
    bucket: a.bucket,
    objectKey: a.objectKey,
    originalName: a.originalName,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    category: a.category,
    checksumSha256: a.checksumSha256,
    patientCode: a.patient?.patientCode || null,
    patientName: a.patient?.user.fullName || null,
    presignedUrl: generateMinioPresignedUrl(a.bucket, a.objectKey, 900),
    metadata: (a.metadata || {}) as Record<string, unknown>,
    createdAt: a.createdAt.toISOString()
  }));
}

export async function registerStorageAsset(user: JwtPayload, input: RegisterStorageAssetInput) {
  const now = new Date();
  const folderMap: Record<StorageAssetCategory, string> = {
    DICOM_STUDY: 'dicom',
    E_INVOICE_PDF: 'einvoices',
    BHYT_CARD_IMAGE: 'bhyt',
    MEDICAL_REPORT: 'reports',
    BACKUP_ARCHIVE: 'backups'
  };
  const safeName = input.originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniqueSuffix = crypto.randomBytes(3).toString('hex');
  const objectKey = `${folderMap[input.category]}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${uniqueSuffix}-${safeName}`;
  const rawBuffer = input.fileBase64
    ? Buffer.from(input.fileBase64.replace(/^data:[^;]+;base64,/, ''), 'base64')
    : Buffer.from(`${input.category}:${objectKey}`);
  const checksumSha256 = crypto.createHash('sha256').update(rawBuffer).digest('hex');

  const asset = await prisma.storageAsset.create({
    data: {
      bucket: env.MINIO_BUCKET,
      objectKey,
      originalName: input.originalName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes || rawBuffer.length,
      category: input.category,
      checksumSha256,
      patientId: input.patientId || null,
      imagingStudyId: input.imagingStudyId || null,
      invoiceId: input.invoiceId || null,
      uploadedByUserId: user.userId,
      metadata: (input.metadata || {}) as Prisma.InputJsonValue
    }
  });

  return {
    ...asset,
    presignedUrl: generateMinioPresignedUrl(asset.bucket, asset.objectKey, 900),
    createdAt: asset.createdAt.toISOString()
  };
}

// ---------------------------------------------------------------------------
// Tự động mô phỏng Kỹ thuật viên Hình ảnh y học & Xét nghiệm trả kết quả sau 5 giây
// ---------------------------------------------------------------------------

interface SimulatedClsTemplate {
  isImaging: boolean;
  modality?: ImagingModality;
  bodyPart?: string;
  sliceCount?: number;
  result: string;
  normalRange?: string;
  unit?: string;
  notes: string;
  imageUrl?: string;
  imageCaption?: string;
  metrics?: LabMetricItem[];
  reportForm: ClinicalReportFormData;
}

export function buildSimulatedClsTemplate(testName: string, category?: string): SimulatedClsTemplate {
  const lower = testName.toLowerCase();
  const now = new Date();
  const nowIso = now.toISOString();
  const yymmdd = nowIso.slice(2, 10).replace(/-/g, '');
  const seq = String(Math.floor(1000 + Math.random() * 8999));

  if (lower.includes('ct') || lower.includes('cắt lớp')) {
    const conclusion =
      'Dày nhẹ thành phế quản phân thùy đáy phổi phải, vài nốt kính mờ rải rác kích thước nhỏ (d < 5 mm). Không tràn dịch màng phổi, trung thất bình thường.';
    return {
      isImaging: true,
      modality: 'CT',
      bodyPart: 'Lồng ngực độ phân giải cao (HRCT)',
      sliceCount: 64,
      result: conclusion,
      normalRange: 'Nhu mô phổi sáng đều',
      notes: 'Hệ thống tự động mô phỏng KTV Hình ảnh y học chụp CT 64 lát & xuất phiếu kết quả chuẩn Orthanc PACS.',
      imageUrl: '/imaging/real-chest-ct.jpg',
      imageCaption: 'CT Lồng ngực 64 lát cắt (HRCT) — Orthanc PACS',
      metrics: [
        { name: 'Nhu mô phổi 2 bên', value: 'Dày nhẹ thành phế quản', flag: 'HIGH' },
        { name: 'Màng phổi & Trung thất', value: 'Không tràn dịch, bình thường', flag: 'NORMAL' }
      ],
      reportForm: {
        formType: 'CT',
        formTitle: 'KẾT QUẢ CHỤP CẮT LỚP VI TÍNH (CT) LỒNG NGỰC',
        departmentHeader: 'KHOA CHẨN ĐOÁN HÌNH ẢNH',
        receiptNumber: `DA${yymmdd}-${seq}`,
        confirmationCode: `CT${yymmdd}-${seq}`,
        machineOrRoom: 'Máy CT 64 dãy GE Revolution EVO — Khu C',
        technique: 'Chụp cắt lớp vi tính lồng ngực độ phân giải cao (HRCT) 64 lát cắt, lát dày 1.25 mm, không tiêm thuốc cản quang.',
        sections: [
          { label: 'Nhu mô phổi hai bên', value: 'Thông khí tương đối đều, dày nhẹ thành phế quản phân thùy đáy phổi phải, vài nốt kính mờ nhỏ (d < 5 mm), chưa thấy khối u hay đông đặc.' },
          { label: 'Cây khí – phế quản', value: 'Khí quản và các phế quản gốc thông thoáng, không hẹp lòng.' },
          { label: 'Các khoảng phế mạc', value: 'Không tràn dịch, không tràn khí màng phổi hai bên.' },
          { label: 'Trung thất & Hạch', value: 'Trung thất cân đối, không thấy hạch trung thất hay rốn phổi kích thước bệnh lý.' },
          { label: 'Tim & Các mạch máu lớn', value: 'Bóng tim kích thước trong giới hạn bình thường; quai động mạch chủ không giãn, không bóc tách.' },
          { label: 'Thành ngực & Bộ xương', value: 'Mô mềm thành ngực và khung xương sườn – cột sống ngực không thấy tổn thương hủy xương.' },
          { label: 'Ghi nhận khác', value: 'Không có.' }
        ],
        conclusion,
        signedByDoctor: 'BS.CKI. Lê Hải Đăng',
        signedAt: nowIso,
        attachedImages: [{ url: '/imaging/real-chest-ct.jpg', caption: 'Lát cắt CT lồng ngực cửa sổ phổi (B70f)' }]
      }
    };
  }

  if (lower.includes('mri') || lower.includes('cộng hưởng từ')) {
    const conclusion = 'Cộng hưởng từ (MRI 1.5T) sọ não hiện chưa ghi nhận bất thường nhu mô hay mạch máu nội sọ.';
    return {
      isImaging: true,
      modality: 'MRI',
      bodyPart: 'Sọ não (Brain Axial T2-FLAIR)',
      sliceCount: 32,
      result: conclusion,
      normalRange: 'Nhu mô não bình thường',
      notes: 'Hệ thống tự động mô phỏng KTV Hình ảnh y học chụp MRI 1.5T & xuất phiếu kết quả chuẩn Orthanc PACS.',
      imageUrl: '/imaging/real-brain-mri.jpg',
      imageCaption: 'MRI Sọ não 1.5 Tesla (Chuỗi xung T2 Axial) — Orthanc PACS',
      metrics: [
        { name: 'Nhu mô não & Đường giữa', value: 'Đối xứng, không lệch', flag: 'NORMAL' },
        { name: 'Hệ thống não thất', value: 'Bình thường, không giãn', flag: 'NORMAL' }
      ],
      reportForm: {
        formType: 'MRI',
        formTitle: 'KẾT QUẢ CHỤP CỘNG HƯỞNG TỪ (MRI) SỌ NÃO',
        departmentHeader: 'KHOA CHẨN ĐOÁN HÌNH ẢNH',
        receiptNumber: `DA${yymmdd}-${seq}`,
        confirmationCode: `MR${yymmdd}-${seq}`,
        machineOrRoom: 'Máy MRI 1.5 Tesla Philips Ingenia — Khu C',
        technique: 'Chụp cộng hưởng từ sọ não các chuỗi xung T1W, T2W, FLAIR, DWI/ADC không tiêm thuốc đối quang từ.',
        sections: [
          { label: 'Nhu mô đại não và tiểu não', value: 'Tín hiệu chất xám và chất trắng hai bán cầu đồng nhất, phân biệt rõ; không thấy ổ hạn chế khuếch tán trên DWI hay xuất huyết.' },
          { label: 'Đường giữa', value: 'Cân đối, không bị di lệch.' },
          { label: 'Hệ thống não thất & Khoang dưới nhện', value: 'Kích thước bình thường, đối xứng hai bên, không giãn não thất.' },
          { label: 'Cấu trúc hố sau & Thân não', value: 'Cuống não, cầu não, hành não và góc cầu tiểu não bình thường.' },
          { label: 'Tuyến yên & Xoang cạnh mũi', value: 'Tuyến yên không to; các xoang cạnh mũi và xương chũm thông khí tốt.' },
          { label: 'Ghi nhận khác', value: 'Không có.' }
        ],
        conclusion,
        signedByDoctor: 'BS.CKII. Phạm Quốc Khánh',
        signedAt: nowIso,
        attachedImages: [{ url: '/imaging/real-brain-mri.jpg', caption: 'Lát cắt MRI sọ não chuỗi xung T2W Axial' }]
      }
    };
  }

  if (lower.includes('x-quang') || lower.includes('xquang') || lower.includes('x-ray')) {
    const conclusion = 'Dày nhẹ thành phế quản cạnh rốn phổi hai bên, chưa thấy tổn thương đông đặc nhu mô hay tràn dịch màng phổi.';
    return {
      isImaging: true,
      modality: 'XRAY',
      bodyPart: 'Lồng ngực thẳng (Chest PA)',
      sliceCount: 1,
      result: conclusion,
      normalRange: 'Nhu mô phổi sáng đều',
      notes: 'Hệ thống tự động mô phỏng KTV Hình ảnh y học chụp X-Quang số hóa 1 phim & xuất phiếu chuẩn Orthanc PACS.',
      imageUrl: '/imaging/real-chest-xray.jpg',
      imageCaption: 'X-Quang tim phổi thẳng kỹ thuật số (PA) — Orthanc PACS',
      metrics: [
        { name: 'Nhu mô phổi & Phế quản', value: 'Dày nhẹ thành phế quản 2 bên', flag: 'HIGH' },
        { name: 'Bóng tim & Màng phổi', value: 'Bình thường, góc sườn hoành sáng', flag: 'NORMAL' }
      ],
      reportForm: {
        formType: 'XRAY',
        formTitle: 'KẾT QUẢ X-QUANG NGỰC THẲNG',
        departmentHeader: 'KHOA CHẨN ĐOÁN HÌNH ẢNH',
        receiptNumber: `DA${yymmdd}-${seq}`,
        confirmationCode: `RA${yymmdd}-${seq}`,
        machineOrRoom: 'Khu C — Chụp X-Quang Số Hóa 1 Phim',
        sections: [
          { label: 'Tổn thương nhu mô trong hai phổi', value: 'Dày nhẹ thành phế quản cạnh rốn phổi hai bên; không thấy đám mờ đông đặc.' },
          { label: 'Cấu trúc các rốn phổi', value: 'Tăng đậm nhẹ nhánh phế huyết quản hai rốn phổi.' },
          { label: 'Các khoảng phế mạc', value: 'Bình thường, góc sườn hoành hai bên sáng nhọn.' },
          { label: 'Các cơ hoành', value: 'Bình thường.' },
          { label: 'Tim', value: 'Không to (chỉ số tim/ngực < 0.5).' },
          { label: 'Các mạch máu chính', value: 'Quai động mạch chủ bình thường.' },
          { label: 'Trung thất', value: 'Không mở rộng.' },
          { label: 'Bộ xương và mô mềm ngực', value: 'Bình thường.' },
          { label: 'Ghi nhận khác', value: 'Không có.' }
        ],
        conclusion,
        signedByDoctor: 'BS.CKI. Võ Minh Quân',
        signedAt: nowIso,
        attachedImages: [{ url: '/imaging/real-chest-xray.jpg', caption: 'Phim X-Quang ngực thẳng số hóa (PA)' }]
      }
    };
  }

  if (lower.includes('điện tim') || lower.includes('điện tâm đồ') || lower.includes('ecg')) {
    const conclusion = 'NHỊP XOANG ĐỀU 78 LẦN/PHÚT • TRỤC TRUNG GIAN • CHƯA THẤY RỐI LOẠN TÁI CỰC THẤT';
    return {
      isImaging: false,
      result: conclusion,
      normalRange: 'Nhịp xoang 60 - 100 lần/phút',
      notes: 'Hệ thống thăm dò chức năng đã hoàn tất đo ECG 12 chuyển đạo và bác sĩ chuyên khoa đã ký duyệt.',
      metrics: [
        { name: 'Tần số tim (HeartRate)', value: '78', unit: 'bpm', normalRange: '60 - 100', flag: 'NORMAL' },
        { name: 'Khoảng PR', value: '142', unit: 'ms', normalRange: '120 - 200', flag: 'NORMAL' },
        { name: 'Phức bộ QRS', value: '94', unit: 'ms', normalRange: '80 - 110', flag: 'NORMAL' },
        { name: 'QT / QTc', value: '386 / 418', unit: 'ms', normalRange: '< 450', flag: 'NORMAL' }
      ],
      reportForm: {
        formType: 'ECG',
        formTitle: 'KẾT QUẢ ĐO ĐIỆN TIM',
        departmentHeader: 'KHOA THĂM DÒ CHỨC NĂNG — TIM MẠCH',
        receiptNumber: `DF${yymmdd}-${seq}`,
        confirmationCode: `DF${yymmdd}-${seq}`,
        machineOrRoom: 'Phòng Đo Điện Tim 12 chuyển đạo — Tầng 3',
        technique: 'Điện tim thường 12 chuyển đạo chuẩn (ECG 25 mm/s, 10 mm/mV, filter 35 Hz).',
        sections: [
          { label: 'Tần số tim (HeartRate)', value: '78 bpm (Nhịp xoang đều)' },
          { label: 'Khoảng PR / QRS', value: 'PR = 142 ms • QRS = 94 ms' },
          { label: 'Khoảng QT / QTc', value: '386 / 418 ms' },
          { label: 'Trục điện tim & Đoạn ST-T', value: 'Trục trung gian (+58°); đoạn ST đẳng điện, sóng T dương bình thường.' }
        ],
        conclusion,
        signedByDoctor: 'ThS.BS. Trần Quốc Bảo',
        signedAt: nowIso
      }
    };
  }

  if (lower.includes('siêu âm') || lower.includes('ultrasound') || category === 'IMAGING') {
    const conclusion = 'Chưa thấy bất thường trên siêu âm ổ bụng tổng quát.';
    return {
      isImaging: true,
      modality: 'ULTRASOUND',
      bodyPart: 'Ổ bụng tổng quát (Gan - Mật - Tụy - Lách - Thận - Bàng quang)',
      sliceCount: 4,
      result: conclusion,
      normalRange: 'Cấu trúc tạng bình thường',
      notes: 'Hệ thống tự động mô phỏng phòng Siêu âm hoàn tất khảo sát và xuất phiếu kết quả chuẩn.',
      imageUrl: '/imaging/real-ultrasound.jpg',
      imageCaption: 'Siêu âm ổ bụng tổng quát — Orthanc PACS',
      metrics: [
        { name: 'Nhu mô gan & Đường mật', value: 'Đồng nhất, không giãn', flag: 'NORMAL' },
        { name: 'Túi mật & Hai thận', value: 'Không sỏi, không ứ nước', flag: 'NORMAL' }
      ],
      reportForm: {
        formType: 'ULTRASOUND',
        formTitle: 'KẾT QUẢ SIÊU ÂM BỤNG',
        departmentHeader: 'KHOA CHẨN ĐOÁN HÌNH ẢNH',
        receiptNumber: `SA${yymmdd}-${seq}`,
        confirmationCode: `SA${yymmdd}-${seq}`,
        machineOrRoom: 'Siêu âm (Khu A) — Máy Samsung HS40',
        sections: [
          { label: 'GAN', value: 'Không to, đồng nhất, bờ đều. Các tĩnh mạch trên gan và tĩnh mạch cửa bình thường.' },
          { label: 'ĐƯỜNG MẬT', value: 'Trong và ngoài gan không giãn. Không sỏi.' },
          { label: 'TÚI MẬT', value: 'Vách đều, không dày, lòng không có gì lạ.' },
          { label: 'LÁCH', value: 'Không to, đồng nhất.' },
          { label: 'TỤY', value: 'Không to, đồng nhất.' },
          {
            label: 'THẬN',
            value: '',
            subItems: [
              { label: 'Thận phải', value: 'Cấu trúc và kích thước bình thường. Phân biệt vỏ - tủy rõ, không ứ nước, không sỏi. Niệu quản phải không giãn.' },
              { label: 'Thận trái', value: 'Cấu trúc và kích thước bình thường. Phân biệt vỏ - tủy rõ, không ứ nước, không sỏi. Niệu quản trái không giãn.' }
            ]
          },
          { label: 'BÀNG QUANG', value: 'Thành đều, lòng phản âm trống.' },
          { label: 'CÁC BỘ PHẬN KHÁC', value: 'Các mạch máu lớn và khoang sau phúc mạc không thấy gì lạ. Dịch màng phổi (-).' },
          { label: 'XOANG BỤNG', value: 'Dịch bụng (-).' }
        ],
        conclusion,
        signedByDoctor: 'BS.CKII. Phạm Thị Lan Anh',
        signedAt: nowIso,
        attachedImages: [{ url: '/imaging/real-ultrasound.jpg', caption: 'Hình ảnh siêu âm gan – đường mật bình thường' }]
      }
    };
  }

  if (lower.includes('công thức máu') || lower.includes('huyết học') || lower.includes('tế bào máu')) {
    return {
      isImaging: false,
      result: 'WBC: 11.8 G/L (* Tăng nhẹ), NEU%: 76.2% (*), RBC: 4.52 T/L, Hb: 136.0 g/L, PLT: 245 G/L',
      normalRange: 'WBC: 4.0 - 10.0 G/L',
      unit: 'G/L',
      notes: 'Tăng nhẹ bạch cầu đa nhân trung tính, phù hợp đáp ứng viêm đường hô hấp cấp.',
      metrics: [
        { name: 'WBC (Bạch cầu)', value: '11.8', unit: 'G/L', normalRange: '4.0 - 10.0', flag: 'HIGH' },
        { name: 'NEU %', value: '76.2', unit: '% N', normalRange: '45 - 75%', flag: 'HIGH' },
        { name: 'RBC (Hồng cầu)', value: '4.52', unit: 'T/L', normalRange: '3.8 - 5.5', flag: 'NORMAL' },
        { name: 'Hb (Hemoglobin)', value: '136.0', unit: 'g/L', normalRange: '120 - 175', flag: 'NORMAL' },
        { name: 'PLT (Tiểu cầu)', value: '245', unit: 'G/L', normalRange: '150 - 450', flag: 'NORMAL' }
      ],
      reportForm: {
        formType: 'LAB',
        formTitle: 'KẾT QUẢ XÉT NGHIỆM',
        formSubtitle: 'Laboratory Report',
        departmentHeader: 'KHOA XÉT NGHIỆM — ĐẠT CHUẨN ISO 15189:2022',
        receiptNumber: `DH${yymmdd}-${seq}`,
        confirmationCode: `${yymmdd}-${seq}`,
        sampleId: `${yymmdd}-${seq}`,
        specimen: 'Máu toàn phần chống đông EDTA (Blood)',
        specimenQuality: 'Đạt (Passed)',
        isoStandard: 'ISO 15189 : 2022',
        labRows: [
          { group: 'XN HUYẾT HỌC (HAEMATOLOGY) — Tổng phân tích tế bào máu bằng máy đếm laser (CBC)', testName: 'WBC', result: '11.80', unit: '10^9/L', refRange: '4.0 - 10.0 G/L', procedureCode: '01-HH-ISO/QTKT-XN**', flag: 'HIGH' },
          { testName: '- NEU %', result: '76.2', unit: '% N', refRange: '45 - 75 % N', flag: 'HIGH', indent: true },
          { testName: '- NEU #', result: '8.99', unit: 'G/L', refRange: '1.8 - 7.5 G/L', flag: 'HIGH', indent: true },
          { testName: '- LYM %', result: '16.8', unit: '% L', refRange: '20 - 35 % L', flag: 'LOW', indent: true },
          { testName: '- LYM #', result: '1.98', unit: 'G/L', refRange: '0.8 - 3.5 G/L', flag: 'NORMAL', indent: true },
          { testName: '- MONO %', result: '5.4', unit: '% M', refRange: '4 - 10 % M', flag: 'NORMAL', indent: true },
          { testName: '- EOS %', result: '1.2', unit: '% E', refRange: '1 - 8 % E', flag: 'NORMAL', indent: true },
          { testName: '- BASO %', result: '0.4', unit: '% B', refRange: '0 - 2 % B', flag: 'NORMAL', indent: true },
          { testName: 'RBC', result: '4.52', unit: '10^12/L', refRange: '3.8 - 5.5 T/L', procedureCode: '06-HH-ISO/QTKT-XN**', flag: 'NORMAL' },
          { testName: 'Hb', result: '136.0', unit: 'g/L', refRange: '120 - 175 g/L', procedureCode: '03-HH-ISO/QTKT-XN**', flag: 'NORMAL' },
          { testName: 'HCT', result: '0.412', unit: 'L/L', refRange: '0.35 - 0.53 L/L', flag: 'NORMAL', indent: true },
          { testName: 'MCV', result: '88.4', unit: 'fL', refRange: '78 - 100 fL', flag: 'NORMAL', indent: true },
          { testName: 'MCH', result: '29.2', unit: 'pG', refRange: '26.7 - 30.7 pG', flag: 'NORMAL', indent: true },
          { testName: 'MCHC', result: '330', unit: 'g/L', refRange: '320 - 350 g/L', flag: 'NORMAL', indent: true },
          { testName: 'PLT', result: '245', unit: '10^9/L', refRange: '150 - 450 G/L', procedureCode: '04-HH-ISO/QTKT-XN**', flag: 'NORMAL' }
        ],
        conclusion: 'Bạch cầu tăng nhẹ ưu thế Neutrophil (WBC 11.80 G/L, NEU 76.2%); dòng hồng cầu và tiểu cầu trong giới hạn bình thường.',
        signedByDoctor: 'CN. Lê Hoàng Yến',
        departmentHead: 'PGS.TS.BS. Trần Ngọc Minh',
        signedAt: nowIso
      }
    };
  }

  if (lower.includes('nước tiểu')) {
    return {
      isImaging: false,
      result: 'Nước tiểu 10 thông số bình thường (GLU âm tính, PRO âm tính, NIT âm tính, LEU âm tính, BLOOD âm tính)',
      normalRange: 'Âm tính / Bình thường',
      notes: 'Tổng phân tích nước tiểu 10 thông số bằng máy tự động không ghi nhận dấu hiệu nhiễm khuẩn tiết niệu.',
      metrics: [
        { name: 'GLU / PRO / NIT', value: 'Âm tính', flag: 'NORMAL' },
        { name: 'SG / pH', value: '1.020 / 6.5', flag: 'NORMAL' },
        { name: 'LEU / BLOOD', value: 'Âm tính', flag: 'NORMAL' }
      ],
      reportForm: {
        formType: 'LAB',
        formTitle: 'KẾT QUẢ XÉT NGHIỆM',
        formSubtitle: 'Laboratory Report',
        departmentHeader: 'KHOA XÉT NGHIỆM — ĐẠT CHUẨN ISO 15189:2022',
        receiptNumber: `DH${yymmdd}-${seq}`,
        confirmationCode: `${yymmdd}-${seq}`,
        sampleId: `${yymmdd}-${seq}`,
        specimen: 'Nước tiểu giữa dòng (Urine)',
        specimenQuality: 'Đạt (Passed)',
        isoStandard: 'ISO 15189 : 2022',
        labRows: [
          { group: 'XN SH NƯỚC TIỂU (URINALYSIS) — Nước tiểu 10 thông số (máy)', testName: 'COLOR (Màu sắc)', result: 'Vàng nhạt / Pale Yellow', refRange: 'Vàng nhạt', procedureCode: 'SH/QTKT-119', flag: 'NORMAL' },
          { testName: 'CLARITY (Độ trong)', result: 'Trong / Clear', refRange: 'Trong', flag: 'NORMAL', indent: true },
          { testName: 'GLU (Glucose)', result: 'Âm tính / Negative', unit: 'mmol/L', refRange: '< 1.7 mmol/L', flag: 'NORMAL', indent: true },
          { testName: 'BIL (Bilirubin)', result: 'Âm tính / Negative', unit: 'umol/L', refRange: '< 3.4 umol/L', flag: 'NORMAL', indent: true },
          { testName: 'KET (Ketone)', result: 'Âm tính / Negative', unit: 'mmol/L', refRange: '< 0.5 mmol/L', flag: 'NORMAL', indent: true },
          { testName: 'SG (Tỷ trọng)', result: '1.020', refRange: '1.010 - 1.025', flag: 'NORMAL', indent: true },
          { testName: 'pH', result: '6.5', refRange: '4.8 - 7.5', flag: 'NORMAL', indent: true },
          { testName: 'PRO (Protein)', result: 'Âm tính / Negative', unit: 'g/L', refRange: '< 0.1 g/L', flag: 'NORMAL', indent: true },
          { testName: 'NIT (Nitrite)', result: 'Âm tính / Negative', refRange: 'Âm tính', flag: 'NORMAL', indent: true },
          { testName: 'LEU (Bạch cầu)', result: 'Âm tính / Negative', unit: 'uL', refRange: '< 10 /uL', flag: 'NORMAL', indent: true },
          { testName: 'BLOOD (Hồng cầu)', result: 'Âm tính / Negative', unit: 'Ery/uL', refRange: '< 5 Ery/uL', flag: 'NORMAL', indent: true }
        ],
        conclusion: 'Tổng phân tích nước tiểu 10 thông số trong giới hạn bình thường.',
        signedByDoctor: 'CN. Vũ Minh Đức',
        departmentHead: 'PGS.TS.BS. Trần Ngọc Minh',
        signedAt: nowIso
      }
    };
  }

  // Sinh hóa máu hoặc xét nghiệm tổng quát
  return {
    isImaging: false,
    result: 'Glucose: 4.9 mmol/L, Ure: 5.3 mmol/L, Creatinine: 78.5 µmol/L (eGFR 106), AST: 18 U/L, ALT: 20 U/L',
    normalRange: 'Trong giới hạn bình thường',
    unit: 'mmol/L',
    notes: 'Các chỉ số sinh hóa đường huyết, chức năng gan, thận và bộ mỡ máu trong giới hạn bình thường.',
    metrics: [
      { name: 'Glucose đói', value: '4.9', unit: 'mmol/L', normalRange: '3.9 - 5.5', flag: 'NORMAL' },
      { name: 'Creatinine / eGFR', value: '78.5 / 106', unit: 'umol/L', normalRange: '58 - 96', flag: 'NORMAL' },
      { name: 'AST / ALT', value: '18 / 20', unit: 'U/L', normalRange: '< 35', flag: 'NORMAL' },
      { name: 'Cholesterol / LDL-C', value: '4.8 / 2.95', unit: 'mmol/L', normalRange: '< 5.2 / < 3.4', flag: 'NORMAL' }
    ],
    reportForm: {
      formType: 'LAB',
      formTitle: 'KẾT QUẢ XÉT NGHIỆM',
      formSubtitle: 'Laboratory Report',
      departmentHeader: 'KHOA XÉT NGHIỆM — ĐẠT CHUẨN ISO 15189:2022',
      receiptNumber: `DH${yymmdd}-${seq}`,
      confirmationCode: `${yymmdd}-${seq}`,
      sampleId: `${yymmdd}-${seq}`,
      specimen: 'Huyết thanh / Máu (Blood)',
      specimenQuality: 'Đạt (Passed)',
      isoStandard: 'ISO 15189 : 2022',
      labRows: [
        { group: 'XN SINH HÓA (BIOCHEMISTRY)', testName: 'Định lượng Glucose [Máu] (Đường máu lúc đói)', result: '4.9', unit: 'mmol/L', refRange: '3.9 - 5.5 mmol/L', procedureCode: '14-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: 'Ure', result: '5.3', unit: 'mmol/L', refRange: '1.7 - 8.3 mmol/L', procedureCode: '18-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: 'Creatinine', result: '78.5', unit: 'umol/L', refRange: 'Nam: 74-114; Nữ: 58-96', procedureCode: '02-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: '. eGFR (CKD-EPI 2021)', result: '106', unit: 'mL/phút', refRange: '>= 90 mL/ph/1.73m2', flag: 'NORMAL', indent: true },
        { testName: 'Định lượng Acid Uric [Máu]', result: '295', unit: 'umol/L', refRange: 'Nam: 208-428; Nữ: 154-357', procedureCode: '03-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: 'Cholesterol toàn phần', result: '4.8', unit: 'mmol/L', refRange: '3.9 - 5.2 mmol/L', procedureCode: '04-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: 'HDL Cholesterol', result: '1.35', unit: 'mmol/L', refRange: '> 0.9 mmol/L', procedureCode: '05-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: 'LDL Cholesterol', result: '2.95', unit: 'mmol/L', refRange: '< 3.4 mmol/L', procedureCode: '16-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: 'Triglyceride', result: '1.42', unit: 'mmol/L', refRange: '0.46 - 1.88 mmol/L', procedureCode: '17-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: 'Đo hoạt độ AST (SGOT)', result: '18', unit: 'U/L', refRange: 'Nam < 40; Nữ < 31 U/L', procedureCode: '06-SH/QTKT-XN**', flag: 'NORMAL' },
        { testName: 'Đo hoạt độ ALT (SGPT)', result: '20', unit: 'U/L', refRange: 'Nam < 41; Nữ < 31 U/L', procedureCode: '07-SH/QTKT-XN**', flag: 'NORMAL' }
      ],
      conclusion: 'Các chỉ số sinh hóa đường huyết, chức năng gan – thận và bilan lipid máu trong giới hạn sinh lý bình thường.',
      signedByDoctor: 'CN. Nguyễn Văn Hải',
      departmentHead: 'PGS.TS.BS. Trần Ngọc Minh',
      signedAt: nowIso
    }
  };
}

/**
 * Thực thi mô phỏng Kỹ thuật viên Hình ảnh y học & Xét nghiệm tự động trả kết quả,
 * đồng thời tạo bản ghi Orthanc PACS (imaging_studies) + MinIO/S3 (storage_assets) cho các chỉ định CĐHA.
 */
export async function executeSimulatedClsCompletion(recordId: string): Promise<{
  completedCount: number;
  createdStudiesCount: number;
}> {
  const record = await prisma.medicalRecord.findUnique({
    where: { id: recordId },
    include: {
      appointment: { select: { id: true, appointmentCode: true } },
      patient: { select: { id: true, patientCode: true, user: { select: { fullName: true } } } },
      doctor: { select: { id: true, userId: true, user: { select: { fullName: true } } } }
    }
  });
  if (!record) return { completedCount: 0, createdStudiesCount: 0 };

  const spec: SpecialtyResultsData = parseSpecialtyResults(record.specialtyResults);
  const labOrders: LabOrderItem[] = [...(spec.labOrders ?? [])];
  if (labOrders.length === 0) return { completedCount: 0, createdStudiesCount: 0 };

  const now = new Date();
  const nowIso = now.toISOString();
  const stamp = nowIso.slice(0, 10).replace(/-/g, '');
  let completedCount = 0;
  let createdStudiesCount = 0;
  const imagingSummaries: string[] = [];

  for (let i = 0; i < labOrders.length; i += 1) {
    const order = labOrders[i];
    if (order.status === 'COMPLETED') continue;

    const tpl = buildSimulatedClsTemplate(order.testName, order.category);
    labOrders[i] = {
      ...order,
      id: order.id || `${record.id}-cls-${i + 1}`,
      status: 'COMPLETED',
      result: order.result || tpl.result,
      normalRange: order.normalRange || tpl.normalRange,
      unit: order.unit || tpl.unit,
      notes: tpl.notes,
      imageUrl: tpl.imageUrl || order.imageUrl,
      imageCaption: tpl.imageCaption || order.imageCaption,
      metrics: tpl.metrics || order.metrics,
      reportForm: tpl.reportForm,
      technicianName: tpl.isImaging
        ? 'KTV. Nguyễn Hoàng Nam (CĐHA tự động • Orthanc PACS)'
        : 'CN. Vũ Minh Đức (XN tự động)',
      completedAt: nowIso
    };
    completedCount += 1;

    if (tpl.isImaging && tpl.modality) {
      imagingSummaries.push(`${order.testName}: ${tpl.result}`);
      const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
      const studyCode = `PACS-${stamp}-${rand}`;
      const studyInstanceUid = `1.2.840.113619.2.55.3.${stamp}.${Math.floor(1000 + Math.random() * 9000)}`;
      const orthancStudyId = `orthanc-${tpl.modality.toLowerCase()}-${crypto.randomBytes(4).toString('hex')}`;
      const dicomObjectKey = `dicom/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${studyCode.toLowerCase()}.dcm`;
      const sliceCount = tpl.sliceCount || 1;
      const checksumSha256 = crypto
        .createHash('sha256')
        .update(`AUTO_PACS:${studyInstanceUid}:${order.testName}`)
        .digest('hex');

      await prisma.$transaction(async (tx) => {
        const study = await tx.imagingStudy.create({
          data: {
            studyCode,
            studyInstanceUid,
            orthancStudyId,
            medicalRecordId: record.id,
            appointmentId: record.appointmentId,
            patientId: record.patientId,
            orderedByDoctorId: record.doctorId,
            modality: tpl.modality!,
            bodyPart: tpl.bodyPart || order.testName,
            title: order.testName,
            sliceCount,
            radiologistNote: tpl.result,
            technicianName: 'KTV. Nguyễn Hoàng Nam (CĐHA tự động)',
            storageBucket: env.MINIO_BUCKET,
            dicomObjectKey,
            previewUrl: tpl.imageUrl || defaultPreviewByModality(tpl.modality!),
            dicomMetadata: defaultDicomMetaByModality(tpl.modality!) as Prisma.InputJsonValue
          }
        });

        await tx.storageAsset.create({
          data: {
            bucket: env.MINIO_BUCKET,
            objectKey: dicomObjectKey,
            originalName: `${studyCode}.dcm`,
            mimeType: 'application/dicom',
            sizeBytes: Math.max(14_800_000, sliceCount * 1_536 * 1024),
            category: 'DICOM_STUDY',
            checksumSha256,
            patientId: record.patientId,
            imagingStudyId: study.id,
            uploadedByUserId: record.doctor.userId,
            metadata: {
              orthancStudyId,
              studyInstanceUid,
              modality: tpl.modality,
              sliceCount,
              autoSimulated: true
            }
          }
        });
      });
      createdStudiesCount += 1;
    }
  }

  if (completedCount === 0) return { completedCount: 0, createdStudiesCount: 0 };

  const updatedSpecialty: SpecialtyResultsData = {
    ...spec,
    labOrders,
    imagingNotes:
      imagingSummaries.length > 0
        ? [spec.imagingNotes, ...imagingSummaries].filter(Boolean).join(' | ')
        : spec.imagingNotes
  };

  await prisma.$transaction(async (tx) => {
    await tx.medicalRecord.update({
      where: { id: record.id },
      data: { specialtyResults: updatedSpecialty as unknown as Prisma.InputJsonValue }
    });
    await tx.appointment.update({
      where: { id: record.appointmentId },
      data: { clinicalStage: 'CLS_READY' }
    });
    await tx.notification.create({
      data: {
        userId: record.doctor.userId,
        type: 'EXAM_RESULT',
        title: `Đã có kết quả CĐHA & XN tự động • ${record.patient.user.fullName}`,
        message: `Kỹ thuật viên Hình ảnh y học & Xét nghiệm đã hoàn tất ${completedCount} chỉ định CLS (${createdStudiesCount} ca phim DICOM trên Orthanc PACS) cho BN ${record.patient.user.fullName} (${record.patient.patientCode}).`,
        payload: {
          kind: 'CLS_READY',
          medicalRecordId: record.id,
          recordCode: record.recordCode,
          appointmentId: record.appointmentId,
          allCompleted: true,
          autoSimulated: true
        }
      }
    });
  });

  return { completedCount, createdStudiesCount };
}

const pendingAutoTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function scheduleSimulatedClsCompletion(recordId: string, delayMs = 5000): void {
  const prev = pendingAutoTimers.get(recordId);
  if (prev) clearTimeout(prev);

  const timer = setTimeout(() => {
    pendingAutoTimers.delete(recordId);
    void executeSimulatedClsCompletion(recordId).catch((err) => {
      console.error('[AutoCLS-5s] Simulation failed for record', recordId, err);
    });
  }, delayMs);

  // Prevent timer from keeping Node process alive during graceful shutdown
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  pendingAutoTimers.set(recordId, timer);
}
