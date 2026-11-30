/**
 * TV3 — Kết quả khám & Đơn thuốc phía Bệnh nhân (`/api/patient/records`, `/api/patient/prescriptions`).
 * Bệnh nhân chỉ thấy bệnh án ĐÃ CÔNG BỐ của chính mình; bệnh án nháp và đơn thuốc kèm theo bị ẩn.
 */
import { prisma } from '../config/prisma';
import { notFound } from '../utils/errors';
import {
  formatMedicalRecord,
  formatPrescription,
  PRESCRIPTION_INCLUDE,
  RECORD_INCLUDE
} from './record.formatter';

async function getPatientIdByUserId(userId: string): Promise<string> {
  const patient = await prisma.patient.findUnique({ where: { userId }, select: { id: true } });
  if (!patient) throw notFound('Không tìm thấy hồ sơ bệnh nhân của tài khoản hiện tại');
  return patient.id;
}

/** GET /api/patient/records — danh sách kết quả khám đã công bố, mới nhất trước. */
export async function listPatientRecords(userId: string) {
  const patientId = await getPatientIdByUserId(userId);
  const records = await prisma.medicalRecord.findMany({
    where: { patientId, status: 'PUBLISHED' },
    include: RECORD_INCLUDE,
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }]
  });
  return records.map(formatMedicalRecord);
}

/** GET /api/patient/records/:id — chi tiết kết quả khám kèm sinh hiệu, CLS và đơn thuốc. */
export async function getPatientRecordDetail(userId: string, recordId: string) {
  const patientId = await getPatientIdByUserId(userId);
  const record = await prisma.medicalRecord.findFirst({
    where: { id: recordId, patientId, status: 'PUBLISHED' },
    include: RECORD_INCLUDE
  });
  if (!record) throw notFound('Không tìm thấy kết quả khám');
  return formatMedicalRecord(record);
}

/** GET /api/patient/prescriptions — đơn thuốc thuộc các bệnh án đã công bố. */
export async function listPatientPrescriptions(userId: string) {
  const patientId = await getPatientIdByUserId(userId);
  const prescriptions = await prisma.prescription.findMany({
    where: { patientId, medicalRecord: { status: 'PUBLISHED' } },
    include: PRESCRIPTION_INCLUDE,
    orderBy: { createdAt: 'desc' }
  });
  return prescriptions.map(formatPrescription);
}

/** GET /api/patient/prescriptions/:id */
export async function getPatientPrescriptionDetail(userId: string, prescriptionId: string) {
  const patientId = await getPatientIdByUserId(userId);
  const prescription = await prisma.prescription.findFirst({
    where: { id: prescriptionId, patientId, medicalRecord: { status: 'PUBLISHED' } },
    include: PRESCRIPTION_INCLUDE
  });
  if (!prescription) throw notFound('Không tìm thấy đơn thuốc');
  return formatPrescription(prescription);
}
