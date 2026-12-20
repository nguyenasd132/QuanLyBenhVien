import crypto from 'crypto';
import type { ImagingModality, Prisma, StorageAssetCategory } from '@prisma/client';
import { authorizeOrThrow } from '../authz';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import type {
  ClinicalReportFormData,
  JwtPayload,
  LabMetricItem,
  LabOrderItem,
  SpecialtyResultsData
} from '../types';
import { badRequest, notFound } from '../utils/errors';
import { parseSpecialtyResults } from './record.formatter';
import { getClsBillingMap, isClsPayable, lookupClsBilling } from './billing.service';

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

export interface UpdateImagingStudyReportInput {
  status: 'DRAFT' | 'READ_DONE' | 'APPROVED';
  templateScope?: 'TEMPLATE' | 'ORDER' | 'PERSONAL';
  templateCode?: string;
  descriptionHtml: string;
  conclusion: string;
  recommendation?: string;
  price?: number;
  selectedImages?: {
    id: string;
    url: string;
    sliceIndex: number;
    caption: string;
    capturedAt: string;
  }[];
  digitalSigned?: boolean;
  digitalSignedAt?: string;
  digitalSignedBy?: string;
  sentToHis?: boolean;
  sentToHisAt?: string;
  actionLabel?: string;
  setAsPrimary?: boolean;
  primaryDoctorUserId?: string;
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

  await authorizeOrThrow(
    { userId: user.userId, role: user.role, email: user.email, isActive: true },
    'imaging_study:read',
    {
      type: 'IMAGING_STUDY',
      id: study.id,
      patientId: study.patientId,
      ownerUserId: study.patient.userId
    }
  );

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

export async function updateImagingStudyReport(
  user: JwtPayload,
  studyId: string,
  input: UpdateImagingStudyReportInput
) {
  await authorizeOrThrow(
    { userId: user.userId, role: user.role, email: user.email, isActive: true },
    'imaging_study:update_report',
    {
      type: 'IMAGING_STUDY',
      id: studyId
    }
  );

  const existing = await prisma.imagingStudy.findUnique({
    where: { id: studyId },
    include: {
      patient: { select: { userId: true, patientCode: true, user: { select: { fullName: true } } } },
      orderedByDoctor: { select: { doctorCode: true, title: true, user: { select: { fullName: true } } } },
      storageAssets: true
    }
  });
  if (!existing) {
    throw notFound('Không tìm thấy ca chụp chẩn đoán hình ảnh trên hệ thống PACS');
  }

  const actorUser = await prisma.user.findUnique({
    where: { id: user.userId },
    select: {
      fullName: true,
      role: true,
      doctorProfile: {
        select: {
          title: true,
          specialty: true,
          department: { select: { name: true } }
        }
      }
    }
  });
  const actorTitle = actorUser?.doctorProfile?.title?.trim();
  const rawName = actorUser?.fullName || user.email || user.role;
  const actorName = actorTitle && !rawName.startsWith(actorTitle) ? `${actorTitle} ${rawName}` : rawName;
  const actorSpecialty =
    actorUser?.doctorProfile?.specialty ||
    actorUser?.doctorProfile?.department?.name ||
    'Chẩn đoán hình ảnh';

  const currentMeta =
    existing.dicomMetadata && typeof existing.dicomMetadata === 'object' && !Array.isArray(existing.dicomMetadata)
      ? ({ ...(existing.dicomMetadata as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  const prevReport =
    currentMeta.pacsReport && typeof currentMeta.pacsReport === 'object'
      ? (currentMeta.pacsReport as Record<string, unknown>)
      : {};
  const prevHistory = Array.isArray(prevReport.history)
    ? (prevReport.history as Record<string, unknown>[])
    : [];
  const prevDoctorReadings = Array.isArray(prevReport.doctorReadings)
    ? (prevReport.doctorReadings as Record<string, unknown>[])
    : [];
  const prevPrimaryId =
    typeof prevReport.primaryDoctorUserId === 'string' && prevReport.primaryDoctorUserId
      ? prevReport.primaryDoctorUserId
      : undefined;

  const nowIso = new Date().toISOString();

  // Trường hợp chỉ chọn bản đọc của một bác sĩ khác làm "Bản chính" (không ghi đè bản đọc của mình)
  const isSelectingOtherPrimary =
    Boolean(input.setAsPrimary) &&
    Boolean(input.primaryDoctorUserId) &&
    input.primaryDoctorUserId !== user.userId;

  let nextDoctorReadings: Record<string, unknown>[];
  if (isSelectingOtherPrimary) {
    nextDoctorReadings = prevDoctorReadings;
  } else {
    const currentDoctorReading = {
      doctorUserId: user.userId,
      doctorName: actorName,
      specialty: actorSpecialty,
      status: input.status,
      descriptionHtml: input.descriptionHtml,
      conclusion: input.conclusion,
      recommendation: input.recommendation ?? '',
      updatedAt: nowIso
    };
    nextDoctorReadings = [
      currentDoctorReading,
      ...prevDoctorReadings.filter(
        (item) => String(item.doctorUserId || '') !== user.userId
      )
    ].slice(0, 20);
  }

  // Xác định bản chính (bản đưa cho bệnh nhân xem)
  let nextPrimaryId: string;
  if (input.setAsPrimary) {
    nextPrimaryId = input.primaryDoctorUserId || user.userId;
  } else if (prevPrimaryId && nextDoctorReadings.some((r) => String(r.doctorUserId) === prevPrimaryId)) {
    nextPrimaryId = prevPrimaryId;
  } else {
    nextPrimaryId = user.userId;
  }

  const primaryReading =
    nextDoctorReadings.find((r) => String(r.doctorUserId) === nextPrimaryId) ||
    nextDoctorReadings[0];

  const primaryDescHtml =
    typeof primaryReading?.descriptionHtml === 'string'
      ? primaryReading.descriptionHtml
      : input.descriptionHtml;
  const primaryConclusion =
    typeof primaryReading?.conclusion === 'string'
      ? primaryReading.conclusion
      : input.conclusion;
  const primaryRecommendation =
    typeof primaryReading?.recommendation === 'string'
      ? primaryReading.recommendation
      : (input.recommendation ?? '');
  const primaryDoctorName =
    typeof primaryReading?.doctorName === 'string' ? primaryReading.doctorName : actorName;

  const nextHistory = [
    {
      action:
        input.actionLabel ||
        (input.setAsPrimary
          ? `Chọn bản của ${primaryDoctorName} làm bản chính`
          : input.status === 'APPROVED'
            ? 'Duyệt kết quả'
            : input.status === 'READ_DONE'
              ? 'Đọc xong'
              : 'Lưu nháp (đọc)'),
      actor: actorName,
      timestamp: nowIso,
      conclusion: primaryConclusion
    },
    ...prevHistory
  ].slice(0, 30);

  const nextPacsReport = {
    status: isSelectingOtherPrimary
      ? ((primaryReading?.status as string) || (prevReport.status as string) || 'DRAFT')
      : input.status,
    templateScope: input.templateScope || (prevReport.templateScope as string) || 'TEMPLATE',
    templateCode: input.templateCode ?? (prevReport.templateCode as string) ?? '',
    descriptionHtml: primaryDescHtml,
    conclusion: primaryConclusion,
    recommendation: primaryRecommendation,
    price: typeof input.price === 'number' && Number.isFinite(input.price) ? input.price : 0,
    selectedImages: Array.isArray(input.selectedImages)
      ? input.selectedImages
      : Array.isArray(prevReport.selectedImages)
        ? prevReport.selectedImages
        : [],
    digitalSigned:
      input.digitalSigned !== undefined ? input.digitalSigned : Boolean(prevReport.digitalSigned),
    digitalSignedAt:
      input.digitalSignedAt ?? (prevReport.digitalSignedAt as string | undefined) ?? undefined,
    digitalSignedBy:
      input.digitalSignedBy ??
      (input.digitalSigned ? actorName : (prevReport.digitalSignedBy as string | undefined)),
    sentToHis: input.sentToHis !== undefined ? input.sentToHis : Boolean(prevReport.sentToHis),
    sentToHisAt:
      input.sentToHisAt ?? (input.sentToHis ? nowIso : (prevReport.sentToHisAt as string | undefined)),
    updatedAt: nowIso,
    updatedBy: primaryDoctorName,
    primaryDoctorUserId: nextPrimaryId,
    history: nextHistory,
    doctorReadings: nextDoctorReadings
  };

  const nextMeta = {
    ...currentMeta,
    pacsReport: nextPacsReport
  };

  const updated = await prisma.imagingStudy.update({
    where: { id: studyId },
    data: {
      radiologistNote: primaryConclusion?.trim() || existing.radiologistNote,
      dicomMetadata: nextMeta as unknown as Prisma.InputJsonValue
    },
    include: {
      patient: { select: { userId: true, patientCode: true, user: { select: { fullName: true } } } },
      orderedByDoctor: { select: { doctorCode: true, title: true, user: { select: { fullName: true } } } },
      storageAssets: true
    }
  });

  return {
    ...formatStudyDto(updated),
    storageAssets: updated.storageAssets.map((a) => ({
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
  await authorizeOrThrow(
    { userId: user.userId, role: user.role, email: user.email, isActive: true },
    'imaging_study:create',
    {
      type: 'IMAGING_STUDY',
      patientId: input.patientId
    }
  );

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

interface ClsTemplateContext {
  testName: string;
  category?: string;
  lower: string;
  now: Date;
  nowIso: string;
  yymmdd: string;
  seq: string;
}

/** Mẫu kết quả mô phỏng: CT cắt lớp vi tính. */
function buildCtTemplate(ctx: ClsTemplateContext): SimulatedClsTemplate {
  const { nowIso, yymmdd, seq, lower } = ctx;
  const isBrainCt = lower.includes('não') || lower.includes('sọ');
  const ctImageUrl = isBrainCt ? '/imaging/ct-brain.png' : '/imaging/real-chest-ct.jpg';
  const ctBodyPart = isBrainCt ? 'Sọ não không tiêm thuốc (Brain Axial)' : 'Lồng ngực độ phân giải cao (HRCT)';
  return {
    isImaging: true,
    modality: 'CT',
    bodyPart: ctBodyPart,
    sliceCount: 64,
    result: 'Đã hoàn tất chụp phim CT — chờ bác sĩ khám đọc phim và nhập kết luận.',
    normalRange: isBrainCt ? 'Nhu mô não bình thường' : 'Nhu mô phổi sáng đều',
    notes: 'KTV CĐHA đã hoàn tất chụp CT 64 lát và chuyển phim lên hệ thống.',
    imageUrl: ctImageUrl,
    imageCaption: isBrainCt ? 'CT Sọ não 64 lát cắt (Axial)' : 'CT Lồng ngực 64 lát cắt (HRCT)',
    metrics: [
      { name: 'Trạng thái phim chụp', value: 'Đã có phim (64 lát cắt)', flag: 'NORMAL' }
    ],
    reportForm: {
      formType: 'CT',
      formTitle: isBrainCt ? 'KẾT QUẢ CHỤP CẮT LỚP VI TÍNH (CT) SỌ NÃO' : 'KẾT QUẢ CHỤP CẮT LỚP VI TÍNH (CT) LỒNG NGỰC',
      departmentHeader: 'KHOA CHẨN ĐOÁN HÌNH ẢNH',
      receiptNumber: `DA${yymmdd}-${seq}`,
      confirmationCode: `CT${yymmdd}-${seq}`,
      machineOrRoom: 'Máy CT 64 dãy GE Revolution EVO — Khu C',
      technique: isBrainCt
        ? 'Chụp cắt lớp vi tính sọ não không tiêm thuốc cản quang, lát dày 1.25 mm.'
        : 'Chụp cắt lớp vi tính lồng ngực độ phân giải cao (HRCT) 64 lát cắt, lát dày 1.25 mm, không tiêm thuốc cản quang.',
      sections: [
        { label: 'Nhu mô phổi hai bên', value: '' },
        { label: 'Cây khí – phế quản', value: '' },
        { label: 'Các khoảng phế mạc', value: '' },
        { label: 'Trung thất & Hạch', value: '' },
        { label: 'Tim & Các mạch máu lớn', value: '' },
        { label: 'Thành ngực & Bộ xương', value: '' },
        { label: 'Ghi nhận khác', value: '' }
      ],
      conclusion: '',
      signedByDoctor: '',
      signedAt: nowIso,
      attachedImages: [{ url: ctImageUrl, caption: isBrainCt ? 'Lát cắt CT sọ não Axial' : 'Lát cắt CT lồng ngực cửa sổ phổi (B70f)' }]
    }
  };
}

/** Mẫu kết quả mô phỏng: MRI cộng hưởng từ. */
function buildMriTemplate(ctx: ClsTemplateContext): SimulatedClsTemplate {
  const { nowIso, yymmdd, seq, lower } = ctx;
  const isKneeMri = lower.includes('gối') || lower.includes('khớp');
  const mriImageUrl = isKneeMri ? '/imaging/mri-knee.jpg' : '/imaging/real-brain-mri.jpg';
  const mriBodyPart = isKneeMri ? 'Khớp gối (Sagittal PD/T2)' : 'Sọ não (Brain Axial T2-FLAIR)';
  return {
    isImaging: true,
    modality: 'MRI',
    bodyPart: mriBodyPart,
    sliceCount: 32,
    result: 'Đã hoàn tất chụp phim MRI — chờ bác sĩ khám đọc phim và nhập kết luận.',
    normalRange: isKneeMri ? 'Sụn chêm & dây chằng bình thường' : 'Nhu mô não bình thường',
    notes: 'KTV CĐHA đã hoàn tất chụp MRI 1.5T và chuyển phim lên hệ thống.',
    imageUrl: mriImageUrl,
    imageCaption: isKneeMri ? 'MRI Khớp gối 1.5 Tesla (Sagittal)' : 'MRI Sọ não 1.5 Tesla (Chuỗi xung T2 Axial)',
    metrics: [
      { name: 'Trạng thái phim chụp', value: 'Đã có phim (32 lát cắt)', flag: 'NORMAL' }
    ],
    reportForm: {
      formType: 'MRI',
      formTitle: isKneeMri ? 'KẾT QUẢ CHỤP CỘNG HƯỞNG TỪ (MRI) KHỚP GỐI' : 'KẾT QUẢ CHỤP CỘNG HƯỞNG TỪ (MRI) SỌ NÃO',
      departmentHeader: 'KHOA CHẨN ĐOÁN HÌNH ẢNH',
      receiptNumber: `DA${yymmdd}-${seq}`,
      confirmationCode: `MR${yymmdd}-${seq}`,
      machineOrRoom: 'Máy MRI 1.5 Tesla Philips Ingenia — Khu C',
      technique: isKneeMri
        ? 'Chụp cộng hưởng từ khớp gối các chuỗi xung PDW FS, T1W, T2W ba bình diện.'
        : 'Chụp cộng hưởng từ sọ não các chuỗi xung T1W, T2W, FLAIR, DWI/ADC không tiêm thuốc đối quang từ.',
      sections: [
        { label: 'Nhu mô đại não và tiểu não', value: '' },
        { label: 'Đường giữa', value: '' },
        { label: 'Hệ thống não thất & Khoang dưới nhện', value: '' },
        { label: 'Cấu trúc hố sau & Thân não', value: '' },
        { label: 'Tuyến yên & Xoang cạnh mũi', value: '' },
        { label: 'Ghi nhận khác', value: '' }
      ],
      conclusion: '',
      signedByDoctor: '',
      signedAt: nowIso,
      attachedImages: isKneeMri
        ? [{ url: '/imaging/mri-knee.jpg', caption: 'Lát cắt MRI khớp gối Sagittal' }]
        : [
            { url: '/imaging/real-brain-mri.jpg', caption: 'MRI sọ não T2W Axial' },
            { url: '/imaging/mri-brain-t1.jpg', caption: 'MRI sọ não T1W Axial' },
            { url: '/imaging/mri-brain-flair.jpg', caption: 'MRI sọ não T2-FLAIR Axial' }
          ]
    }
  };
}

/** Mẫu kết quả mô phỏng: X-quang. */
function buildXrayTemplate(ctx: ClsTemplateContext): SimulatedClsTemplate {
  const { nowIso, yymmdd, seq, lower } = ctx;
  const isKneeXray = lower.includes('gối') || lower.includes('khớp');
  const isSpineXray = lower.includes('cột sống') || lower.includes('thắt lưng');
  const isPneumoniaXray = lower.includes('viêm phổi');
  const xrayUrl = isKneeXray
    ? '/imaging/xray-knee.jpg'
    : isSpineXray
      ? '/imaging/xray-spine.jpg'
      : isPneumoniaXray
        ? '/imaging/xray-pneumonia.jpg'
        : '/imaging/real-chest-xray.jpg';
  const xrayBodyPart = isKneeXray
    ? 'Khớp gối thẳng - nghiêng'
    : isSpineXray
      ? 'Cột sống thắt lưng thẳng - nghiêng'
      : 'Lồng ngực thẳng (Chest PA)';
  return {
    isImaging: true,
    modality: 'XRAY',
    bodyPart: xrayBodyPart,
    sliceCount: 1,
    result: 'Đã hoàn tất chụp phim X-Quang — chờ bác sĩ khám đọc phim và nhập kết luận.',
    normalRange: isKneeXray || isSpineXray ? 'Cấu trúc xương khớp bình thường' : 'Nhu mô phổi sáng đều',
    notes: 'KTV CĐHA đã hoàn tất chụp X-Quang số hóa 1 phim và chuyển phim lên hệ thống.',
    imageUrl: xrayUrl,
    imageCaption: `X-Quang ${xrayBodyPart} kỹ thuật số`,
    metrics: [
      { name: 'Trạng thái phim chụp', value: 'Đã có phim X-Quang số hóa', flag: 'NORMAL' }
    ],
    reportForm: {
      formType: 'XRAY',
      formTitle: isKneeXray ? 'KẾT QUẢ X-QUANG KHỚP GỐI' : isSpineXray ? 'KẾT QUẢ X-QUANG CỘT SỐNG THẮT LƯNG' : 'KẾT QUẢ X-QUANG NGỰC THẲNG',
      departmentHeader: 'KHOA CHẨN ĐOÁN HÌNH ẢNH',
      receiptNumber: `DA${yymmdd}-${seq}`,
      confirmationCode: `RA${yymmdd}-${seq}`,
      machineOrRoom: 'Khu C — Chụp X-Quang Số Hóa 1 Phim',
      sections: [
        { label: 'Tổn thương nhu mô trong hai phổi', value: '' },
        { label: 'Cấu trúc các rốn phổi', value: '' },
        { label: 'Các khoảng phế mạc', value: '' },
        { label: 'Các cơ hoành', value: '' },
        { label: 'Tim', value: '' },
        { label: 'Các mạch máu chính', value: '' },
        { label: 'Trung thất', value: '' },
        { label: 'Bộ xương và mô mềm ngực', value: '' },
        { label: 'Ghi nhận khác', value: '' }
      ],
      conclusion: '',
      signedByDoctor: '',
      signedAt: nowIso,
      attachedImages: [{ url: xrayUrl, caption: `Phim X-Quang ${xrayBodyPart} số hóa` }]
    }
  };
}

/** Mẫu kết quả mô phỏng: Điện tim (ECG). */
function buildEcgTemplate(ctx: ClsTemplateContext): SimulatedClsTemplate {
  const { nowIso, yymmdd, seq } = ctx;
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
      signedAt: nowIso,
      attachedImages: [{ url: '/imaging/ecg-normal-12lead.jpg', caption: 'Băng ghi Điện tâm đồ 12 chuyển đạo chuẩn' }]
    }
  };
}

/** Mẫu kết quả mô phỏng: Siêu âm (hoặc chẩn đoán hình ảnh khác). */
function buildUltrasoundTemplate(ctx: ClsTemplateContext): SimulatedClsTemplate {
  const { nowIso, yymmdd, seq, lower } = ctx;
  return {
    isImaging: true,
    modality: 'ULTRASOUND',
    bodyPart: 'Ổ bụng tổng quát (Gan - Mật - Tụy - Lách - Thận - Bàng quang)',
    sliceCount: 4,
    result: 'Đã hoàn tất chụp hình siêu âm — chờ bác sĩ khám đọc và nhập kết luận.',
    normalRange: 'Cấu trúc tạng bình thường',
    notes: 'KTV phòng Siêu âm đã ghi nhận hình ảnh và chuyển lên hệ thống.',
    imageUrl: lower.includes('tim') ? '/imaging/ultrasound-heart.jpg' : '/imaging/real-ultrasound.jpg',
    imageCaption: lower.includes('tim') ? 'Siêu âm tim Doppler 4 buồng' : 'Siêu âm ổ bụng tổng quát',
    metrics: [
      { name: 'Trạng thái hình ảnh', value: 'Đã có hình siêu âm', flag: 'NORMAL' }
    ],
    reportForm: {
      formType: 'ULTRASOUND',
      formTitle: 'KẾT QUẢ SIÊU ÂM BỤNG',
      departmentHeader: 'KHOA CHẨN ĐOÁN HÌNH ẢNH',
      receiptNumber: `SA${yymmdd}-${seq}`,
      confirmationCode: `SA${yymmdd}-${seq}`,
      machineOrRoom: 'Siêu âm (Khu A) — Máy Samsung HS40',
      sections: [
        { label: 'GAN', value: '' },
        { label: 'ĐƯỜNG MẬT', value: '' },
        { label: 'TÚI MẬT', value: '' },
        { label: 'LÁCH', value: '' },
        { label: 'TỤY', value: '' },
        {
          label: 'THẬN',
          value: '',
          subItems: [
            { label: 'Thận phải', value: '' },
            { label: 'Thận trái', value: '' }
          ]
        },
        { label: 'BÀNG QUANG', value: '' },
        { label: 'CÁC BỘ PHẬN KHÁC', value: '' },
        { label: 'XOANG BỤNG', value: '' }
      ],
      conclusion: '',
      signedByDoctor: '',
      signedAt: nowIso,
      attachedImages: lower.includes('tim')
        ? [{ url: '/imaging/ultrasound-heart.jpg', caption: 'Hình ảnh siêu âm tim 4 buồng' }]
        : [
            { url: '/imaging/real-ultrasound.jpg', caption: 'Hình ảnh siêu âm ổ bụng tổng quát' },
            { url: '/imaging/ultrasound-gallbladder.png', caption: 'Mặt cắt siêu âm đường mật - túi mật' }
          ]
    }
  };
}

/** Mẫu kết quả mô phỏng: Công thức máu / huyết học. */
function buildBloodCountTemplate(ctx: ClsTemplateContext): SimulatedClsTemplate {
  const { nowIso, yymmdd, seq } = ctx;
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

/** Mẫu kết quả mô phỏng: Tổng phân tích nước tiểu. */
function buildUrinalysisTemplate(ctx: ClsTemplateContext): SimulatedClsTemplate {
  const { nowIso, yymmdd, seq } = ctx;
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

/** Mẫu kết quả mô phỏng: Sinh hóa máu hoặc xét nghiệm tổng quát (mặc định). */
function buildBiochemistryTemplate(ctx: ClsTemplateContext): SimulatedClsTemplate {
  const { nowIso, yymmdd, seq } = ctx;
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

export function buildSimulatedClsTemplate(testName: string, category?: string): SimulatedClsTemplate {
  const lower = testName.toLowerCase();
  const now = new Date();
  const nowIso = now.toISOString();
  const yymmdd = nowIso.slice(2, 10).replace(/-/g, '');
  const seq = String(Math.floor(1000 + Math.random() * 8999));
  const ctx: ClsTemplateContext = { testName, category, lower, now, nowIso, yymmdd, seq };

  if (lower.includes('ct') || lower.includes('cắt lớp')) return buildCtTemplate(ctx);
  if (lower.includes('mri') || lower.includes('cộng hưởng từ')) return buildMriTemplate(ctx);
  if (lower.includes('x-quang') || lower.includes('xquang') || lower.includes('x-ray')) return buildXrayTemplate(ctx);
  if (lower.includes('điện tim') || lower.includes('điện tâm đồ') || lower.includes('ecg')) return buildEcgTemplate(ctx);
  if (lower.includes('siêu âm') || lower.includes('ultrasound') || category === 'IMAGING') return buildUltrasoundTemplate(ctx);
  if (lower.includes('công thức máu') || lower.includes('huyết học') || lower.includes('tế bào máu')) return buildBloodCountTemplate(ctx);
  if (lower.includes('nước tiểu')) return buildUrinalysisTemplate(ctx);
  return buildBiochemistryTemplate(ctx);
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

  // Khoa CLS chỉ thực hiện các chỉ định đã thu tiền (hoặc ghi nợ nội trú)
  const billing = await getClsBillingMap(prisma, [record.appointmentId]);

  for (let i = 0; i < labOrders.length; i += 1) {
    const order = labOrders[i];
    if (order.status === 'COMPLETED') continue;
    if (!isClsPayable(lookupClsBilling(billing, record.appointmentId, order.id))) continue;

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
            radiologistNote: '',
            technicianName: 'KTV. Nguyễn Hoàng Nam',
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
