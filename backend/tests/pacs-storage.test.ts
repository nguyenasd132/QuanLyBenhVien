import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { signAuthToken } from '../src/middleware/auth';
import {
  buildSimulatedClsTemplate,
  createImagingStudy,
  executeSimulatedClsCompletion,
  generateMinioPresignedUrl,
  getClusterStatus,
  getImagingStudyViewer,
  listImagingStudies
} from '../src/services/pacs-storage.service';

describe('Orthanc PACS & MinIO/S3 Storage Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('AWS S3 / MinIO Signature V4 Presigned URL', () => {
    it('generates a valid AWS4-HMAC-SHA256 presigned GET URL with TTL and signature', () => {
      const url = generateMinioPresignedUrl(
        'antam-medical',
        'dicom/2026/12/pacs-20261204-002-ct.dcm',
        900
      );

      const parsed = new URL(url);
      expect(parsed.pathname).toBe('/antam-medical/dicom/2026/12/pacs-20261204-002-ct.dcm');
      expect(parsed.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
      expect(parsed.searchParams.get('X-Amz-Expires')).toBe('900');
      expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
      expect(parsed.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
      expect(parsed.searchParams.get('X-Amz-Credential')).toContain('/us-east-1/s3/aws4_request');
    });
  });

  describe('pacs-storage.service unit tests', () => {
    it('blocks PATIENT role from uploading new imaging studies (403 FORBIDDEN)', async () => {
      await expect(
        createImagingStudy(
          { userId: 'u-patient-1', email: 'bn@antam.vn', role: 'PATIENT' },
          {
            patientId: 'pat-1',
            modality: 'XRAY',
            bodyPart: 'Ngực thẳng (PA)',
            title: 'X-Quang tim phổi thẳng'
          }
        )
      ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    });

    it('creates ImagingStudy and linked StorageAsset atomically in $transaction', async () => {
      vi.spyOn(prisma.patient, 'findUnique').mockResolvedValue({
        id: 'pat-1',
        patientCode: 'BN-2026-001',
        user: { fullName: 'Lê Minh Anh' }
      } as never);

      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline-unit-test'));

      const createdStudyMock = {
        id: 'study-ct-01',
        studyCode: 'PACS-20261213-AB12',
        studyInstanceUid: '1.2.840.113619.2.55.3.20261213.4521',
        orthancStudyId: 'orthanc-ct-a1b2c3d4',
        medicalRecordId: 'mr-1',
        appointmentId: null,
        patientId: 'pat-1',
        modality: 'CT' as const,
        bodyPart: 'Lồng ngực độ phân giải cao (HRCT)',
        title: 'CT Lồng ngực 64 lát cắt không tiêm cản quang',
        sliceCount: 64,
        radiologistNote: 'Nhu mô phổi hai bên thông khí đều.',
        technicianName: 'KTV Nguyễn Hoàng Nam',
        storageBucket: 'antam-medical',
        dicomObjectKey: 'dicom/2026/12/pacs-20261213-ab12.dcm',
        previewUrl: '/ct-chest-slice.svg',
        dicomMetadata: { kvp: 120, mas: 145, sliceThicknessMm: 1.25 },
        capturedAt: new Date('2026-12-13T08:30:00.000Z'),
        patient: { patientCode: 'BN-2026-001', user: { fullName: 'Lê Minh Anh' } },
        orderedByDoctor: {
          doctorCode: 'BS-001',
          title: 'BS.CKII',
          user: { fullName: 'Trần Hoàng Long' }
        }
      };

      const txStudyCreate = vi.fn().mockResolvedValue(createdStudyMock);
      const txAssetCreate = vi.fn().mockResolvedValue({ id: 'asset-1' });

      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        if (typeof fn === 'function') {
          return fn({
            imagingStudy: { create: txStudyCreate },
            storageAsset: { create: txAssetCreate }
          });
        }
        return [];
      }) as never);

      const dto = await createImagingStudy(
        { userId: 'u-nurse-1', email: 'mai.nurse@antam.vn', role: 'NURSE' },
        {
          patientId: 'pat-1',
          medicalRecordId: 'mr-1',
          modality: 'CT',
          bodyPart: 'Lồng ngực độ phân giải cao (HRCT)',
          title: 'CT Lồng ngực 64 lát cắt không tiêm cản quang',
          sliceCount: 64,
          radiologistNote: 'Nhu mô phổi hai bên thông khí đều.',
          technicianName: 'KTV Nguyễn Hoàng Nam'
        }
      );

      expect(txStudyCreate).toHaveBeenCalledTimes(1);
      expect(txAssetCreate).toHaveBeenCalledTimes(1);
      expect(dto.modality).toBe('CT');
      expect(dto.sliceCount).toBe(64);
      expect(dto.dicomWebUrl).toContain('/dicom-web/studies/');
      expect(dto.presignedDownloadUrl).toContain('X-Amz-Signature=');
    });

    it('enforces patient ownership on getImagingStudyViewer (403 for other patient, allows own & doctor)', async () => {
      const mockStudy = {
        id: 'study-mri-01',
        studyCode: 'PACS-20261204-003',
        studyInstanceUid: '1.2.840.113619.2.55.3.20261204.3003',
        orthancStudyId: 'orthanc-mri-789',
        medicalRecordId: null,
        appointmentId: null,
        patientId: 'pat-owner',
        modality: 'MRI' as const,
        bodyPart: 'Sọ não (Brain T2-FLAIR)',
        title: 'MRI Sọ não 1.5 Tesla',
        sliceCount: 32,
        radiologistNote: 'Không thấy tổn thương choán chỗ nội sọ.',
        technicianName: 'KTV Lê Quang Vinh',
        storageBucket: 'antam-medical',
        dicomObjectKey: 'dicom/2026/12/pacs-20261204-003-mri.dcm',
        previewUrl: '/mri-brain-t2.svg',
        dicomMetadata: { fieldStrengthTesla: 1.5, sequence: 'T2W_FLAIR_AXIAL' },
        capturedAt: new Date('2026-12-04T09:15:00.000Z'),
        patient: {
          userId: 'u-patient-owner',
          patientCode: 'BN-2026-003',
          user: { fullName: 'Trần Văn Hùng' }
        },
        orderedByDoctor: null,
        storageAssets: [
          {
            id: 'asset-mri-1',
            bucket: 'antam-medical',
            objectKey: 'dicom/2026/12/pacs-20261204-003-mri.dcm',
            originalName: 'PACS-20261204-003-mri.dcm',
            mimeType: 'application/dicom',
            sizeBytes: 51200000,
            category: 'DICOM_STUDY',
            checksumSha256: 'abc123',
            createdAt: new Date('2026-12-04T09:15:00.000Z')
          }
        ]
      };

      vi.spyOn(prisma.imagingStudy, 'findUnique').mockResolvedValue(mockStudy as never);

      await expect(
        getImagingStudyViewer(
          { userId: 'u-other-patient', email: 'other@antam.vn', role: 'PATIENT' },
          'study-mri-01'
        )
      ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

      const ownerResult = await getImagingStudyViewer(
        { userId: 'u-patient-owner', email: 'hung@antam.vn', role: 'PATIENT' },
        'study-mri-01'
      );
      expect(ownerResult.studyCode).toBe('PACS-20261204-003');
      expect(ownerResult.storageAssets).toHaveLength(1);
      expect(ownerResult.storageAssets[0].presignedUrl).toContain('X-Amz-Signature=');

      const doctorResult = await getImagingStudyViewer(
        { userId: 'u-doctor-1', email: 'long.doctor@antam.vn', role: 'DOCTOR' },
        'study-mri-01'
      );
      expect(doctorResult.modality).toBe('MRI');
    });

    it('aggregates Orthanc PACS modality counts and MinIO bucket metrics in getClusterStatus', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline-unit-test'));
      vi.spyOn(prisma.imagingStudy, 'groupBy').mockResolvedValue([
        { modality: 'XRAY', _count: { id: 1 }, _sum: { sliceCount: 2 } },
        { modality: 'CT', _count: { id: 1 }, _sum: { sliceCount: 64 } },
        { modality: 'MRI', _count: { id: 1 }, _sum: { sliceCount: 32 } }
      ] as never);
      vi.spyOn(prisma.storageAsset, 'groupBy').mockResolvedValue([
        { category: 'DICOM_STUDY', _count: { id: 3 }, _sum: { sizeBytes: 150000000 } },
        { category: 'E_INVOICE_PDF', _count: { id: 1 }, _sum: { sizeBytes: 245000 } },
        { category: 'BHYT_CARD_IMAGE', _count: { id: 1 }, _sum: { sizeBytes: 620000 } }
      ] as never);

      const status = await getClusterStatus();
      expect(status.orthanc.totalStudies).toBe(3);
      expect(status.orthanc.totalSlices).toBe(98);
      expect(status.orthanc.byModality.CT).toBe(1);
      expect(status.orthanc.byModality.MRI).toBe(1);
      expect(status.minio.totalAssets).toBe(5);
      expect(status.minio.totalSizeBytes).toBe(150865000);
      expect(status.minio.bucket).toBe('antam-medical');
    });

    it('scopes listImagingStudies to owning patient automatically when role is PATIENT', async () => {
      vi.spyOn(prisma.patient, 'findUnique').mockResolvedValue({ id: 'pat-1' } as never);
      const findManySpy = vi.spyOn(prisma.imagingStudy, 'findMany').mockResolvedValue([] as never);

      await listImagingStudies(
        { userId: 'u-pat-1', email: 'minhanh@antam.vn', role: 'PATIENT' },
        { patientId: 'pat-other-attempt' }
      );

      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ patientId: 'pat-1' })
        })
      );
    });
  });

  describe('HTTP Route RBAC (/api/imaging)', () => {
    it('rejects unauthenticated access to /api/imaging/studies with 401', async () => {
      const res = await request(app).get('/api/imaging/studies');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('blocks PATIENT from /api/imaging/cluster-status and POST /api/imaging/studies with 403', async () => {
      const patientToken = signAuthToken({
        userId: '00000000-0000-0000-0000-000000000099',
        email: 'patient@antam.vn',
        role: 'PATIENT'
      });

      const statusRes = await request(app)
        .get('/api/imaging/cluster-status')
        .set('Authorization', `Bearer ${patientToken}`);
      expect(statusRes.status).toBe(403);

      const postRes = await request(app)
        .post('/api/imaging/studies')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          patientId: 'pat-1',
          modality: 'XRAY',
          bodyPart: 'Ngực thẳng',
          title: 'X-Quang ngực'
        });
      expect(postRes.status).toBe(403);
    });
  });

  describe('Auto-simulated 5s Radiology & Lab Technician workflow', () => {
    it('maps X-Ray, CT, MRI, and Ultrasound orders to real diagnostic scan paths and official report forms', () => {
      const xray = buildSimulatedClsTemplate('Chụp X-Quang ngực thẳng');
      expect(xray.imageUrl).toBe('/imaging/real-chest-xray.jpg');
      expect(xray.reportForm.formType).toBe('XRAY');
      expect(xray.reportForm.sections?.length).toBeGreaterThanOrEqual(8);

      const ct = buildSimulatedClsTemplate('Chụp CT Lồng ngực 64 lát cắt');
      expect(ct.imageUrl).toBe('/imaging/real-chest-ct.jpg');
      expect(ct.reportForm.formType).toBe('CT');
      expect(ct.reportForm.sections?.length).toBeGreaterThanOrEqual(6);

      const mri = buildSimulatedClsTemplate('Chụp Cộng hưởng từ MRI 1.5T sọ não');
      expect(mri.imageUrl).toBe('/imaging/real-brain-mri.jpg');
      expect(mri.reportForm.formType).toBe('MRI');

      const us = buildSimulatedClsTemplate('Siêu âm ổ bụng tổng quát');
      expect(us.imageUrl).toBe('/imaging/real-ultrasound.jpg');
      expect(us.reportForm.formType).toBe('ULTRASOUND');

      const ecg = buildSimulatedClsTemplate('Điện tâm đồ (ECG 12 chuyển đạo)');
      expect(ecg.reportForm.formType).toBe('ECG');

      const lab = buildSimulatedClsTemplate('Xét nghiệm công thức máu toàn phần');
      expect(lab.reportForm.formType).toBe('LAB');
      expect(lab.reportForm.isoStandard).toContain('15189');
      expect(lab.reportForm.labRows?.length).toBeGreaterThanOrEqual(10);
    });

    it('auto-completes pending CLS & creates Orthanc PACS + MinIO/S3 records + doctor notification', async () => {
      vi.spyOn(prisma.medicalRecord, 'findUnique').mockResolvedValue({
        id: 'rec-auto-1',
        recordCode: 'BA-20261213-001',
        appointmentId: 'apt-auto-1',
        patientId: 'pat-1',
        doctorId: 'doc-1',
        specialtyResults: {
          labOrders: [
            { id: 'lo-1', testName: 'Chụp CT Lồng ngực 64 lát cắt (HRCT)', category: 'IMAGING', status: 'ORDERED' },
            { id: 'lo-2', testName: 'Xét nghiệm công thức máu toàn phần', category: 'LAB_TEST', status: 'ORDERED' }
          ]
        },
        appointment: { id: 'apt-auto-1', appointmentCode: 'LH-20261213-001' },
        patient: { id: 'pat-1', patientCode: 'BN-08250', user: { fullName: 'Lê Minh Anh' } },
        doctor: { id: 'doc-1', userId: 'u-doc-1', user: { fullName: 'ThS.BS Hoàng Minh Long' } }
      } as never);

      const studyCreate = vi.fn().mockResolvedValue({ id: 'study-auto-ct' });
      const assetCreate = vi.fn().mockResolvedValue({ id: 'asset-auto-ct' });
      const recUpdate = vi.fn().mockResolvedValue({});
      const aptUpdate = vi.fn().mockResolvedValue({});
      const notifCreate = vi.fn().mockResolvedValue({});

      vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: unknown) => {
        if (typeof fn === 'function') {
          return fn({
            imagingStudy: { create: studyCreate },
            storageAsset: { create: assetCreate },
            medicalRecord: { update: recUpdate },
            appointment: { update: aptUpdate },
            notification: { create: notifCreate }
          });
        }
        return [];
      }) as never);

      const res = await executeSimulatedClsCompletion('rec-auto-1');
      expect(res.completedCount).toBe(2);
      expect(res.createdStudiesCount).toBe(1);
      expect(studyCreate).toHaveBeenCalledTimes(1);
      expect(assetCreate).toHaveBeenCalledTimes(1);
      expect(recUpdate).toHaveBeenCalledTimes(1);
      expect(aptUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ data: { clinicalStage: 'CLS_READY' } })
      );
      expect(notifCreate).toHaveBeenCalledTimes(1);
    });
  });
});
