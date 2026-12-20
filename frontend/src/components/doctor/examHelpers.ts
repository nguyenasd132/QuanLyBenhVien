/**
 * Hàm tiện ích và hằng số dùng chung cho màn Khám bệnh & Kê đơn (DoctorExamPage và các thẻ con).
 */
import type { ImagingStudyDto, LabOrderItem } from '@/types';

export const RX_INSTRUCTION_OPTIONS = [
  'Uống sau khi ăn',
  'Uống trước khi ăn',
  'Uống tùy ý',
] as const;

export interface RxDraftItem {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  unit: string;
  unitPrice: number;
  stockQuantity: number;
  dosePerTake: number;
  timesPerDay: number;
  quantity: number;
  dosage: string;
  frequency: string;
  durationDays: number;
  instructions: string;
}

export function parseDosageParts(dosage?: string): { dosePerTake: number; timesPerDay: number } {
  if (!dosage) return { dosePerTake: 1, timesPerDay: 2 };
  const nums = dosage.match(/(\d+(?:\.\d+)?)/g);
  if (nums && nums.length >= 2) {
    const d = Number(nums[0]);
    const t = Number(nums[1]);
    return {
      dosePerTake: d > 0 ? d : 1,
      timesPerDay: t > 0 ? Math.round(t) : 2,
    };
  }
  if (nums && nums.length === 1) {
    const d = Number(nums[0]);
    return { dosePerTake: d > 0 ? d : 1, timesPerDay: 2 };
  }
  return { dosePerTake: 1, timesPerDay: 2 };
}

export function formatDosageText(dosePerTake: number, timesPerDay: number, unit: string): string {
  return `${dosePerTake} ${unit} x ${timesPerDay} lần/ngày`;
}

export function computeRxQuantity(dosePerTake: number, timesPerDay: number, durationDays: number): number {
  return Math.max(1, Math.ceil(dosePerTake * timesPerDay * durationDays));
}

export function normalizeRxInstruction(raw?: string | null): string {
  const s = (raw || '').toLowerCase();
  if (s.includes('trước')) return 'Uống trước khi ăn';
  if (s.includes('tùy ý') || s.includes('tuỳ ý')) return 'Uống tùy ý';
  return 'Uống sau khi ăn';
}

export function isImagingLabOrder(order: LabOrderItem): boolean {
  if (order.category === 'IMAGING' || Boolean(order.imageUrl)) return true;
  return /x-quang|xquang|ct|mri|siêu âm|nội soi|cắt lớp|cộng hưởng/i.test(order.testName);
}

export function findMatchingPacsStudy(
  order: LabOrderItem | undefined,
  studies: ImagingStudyDto[]
): ImagingStudyDto | undefined {
  if (!order || studies.length === 0) return undefined;
  if (order.imageUrl) {
    const byUrl = studies.find((s) => s.previewUrl === order.imageUrl);
    if (byUrl) return byUrl;
  }
  const lower = order.testName.toLowerCase();
  const byTitle = studies.find(
    (s) => s.title.toLowerCase().includes(lower) || lower.includes(s.title.toLowerCase())
  );
  if (byTitle) return byTitle;
  if (lower.includes('x-quang') || lower.includes('xquang')) {
    return studies.find((s) => s.modality === 'XRAY') || studies[0];
  }
  if (lower.includes('ct') || lower.includes('cắt lớp')) {
    return studies.find((s) => s.modality === 'CT') || studies[0];
  }
  if (lower.includes('mri') || lower.includes('cộng hưởng')) {
    return studies.find((s) => s.modality === 'MRI') || studies[0];
  }
  if (lower.includes('siêu âm')) {
    return studies.find((s) => s.modality === 'ULTRASOUND') || studies[0];
  }
  return studies[0];
}
