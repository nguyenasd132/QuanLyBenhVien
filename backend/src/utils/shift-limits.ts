import { badRequest } from './errors';

/**
 * Giới hạn số bệnh nhân mỗi buổi khám của một bác sĩ (Giám đốc đặt trong "Lịch bác sĩ").
 * null = không giới hạn ở đầu đó. Áp dụng cho "Số lượt tối đa" (maxPatients) của từng buổi trực.
 */
export interface DoctorShiftLimits {
  minPatientsPerShift: number | null;
  maxPatientsPerShift: number | null;
}

/** Số lượt mặc định của buổi mới khi người dùng không nhập. */
export const DEFAULT_SHIFT_CAPACITY = 20;

/** Kéo một giá trị vào trong khoảng giới hạn của bác sĩ. */
export function clampToShiftLimits(value: number, limits: DoctorShiftLimits): number {
  let v = value;
  if (limits.maxPatientsPerShift != null) v = Math.min(v, limits.maxPatientsPerShift);
  if (limits.minPatientsPerShift != null) v = Math.max(v, limits.minPatientsPerShift);
  return v;
}

/** Số lượt mặc định cho buổi mới: 20, kéo vào khoảng giới hạn của bác sĩ. */
export function defaultShiftCapacity(limits: DoctorShiftLimits): number {
  return clampToShiftLimits(DEFAULT_SHIFT_CAPACITY, limits);
}

export function describeShiftLimits(limits: DoctorShiftLimits): string {
  const { minPatientsPerShift: min, maxPatientsPerShift: max } = limits;
  if (min != null && max != null) return `từ ${min} đến ${max} bệnh nhân`;
  if (min != null) return `ít nhất ${min} bệnh nhân`;
  if (max != null) return `tối đa ${max} bệnh nhân`;
  return 'không giới hạn';
}

/** Báo lỗi 400 nếu số lượt tối đa của buổi nằm ngoài giới hạn của bác sĩ. */
export function assertWithinShiftLimits(maxPatients: number | undefined, limits: DoctorShiftLimits): void {
  if (maxPatients === undefined) return;
  const { minPatientsPerShift: min, maxPatientsPerShift: max } = limits;
  if ((min != null && maxPatients < min) || (max != null && maxPatients > max)) {
    throw badRequest(
      `Bác sĩ này được nhận ${describeShiftLimits(limits)} mỗi buổi, không thể đặt ${maxPatients} lượt`,
      { minPatientsPerShift: min, maxPatientsPerShift: max },
      'SHIFT_LIMIT_VIOLATION'
    );
  }
}
