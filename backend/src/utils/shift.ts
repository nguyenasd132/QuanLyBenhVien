/**
 * Ca trực điều dưỡng theo giờ Việt Nam (UTC+7), giống phiếu chăm sóc:
 *  MORNING 07:00–14:00 · AFTERNOON 14:00–21:00 · NIGHT 21:00–07:00 sáng hôm sau.
 * Ca đêm tính theo ngày bắt đầu ca (21:00 ngày D đến 07:00 ngày D+1 thuộc ca đêm ngày D).
 */
export const SHIFTS = ['MORNING', 'AFTERNOON', 'NIGHT'] as const;
export type ShiftCode = (typeof SHIFTS)[number];

export const SHIFT_LABELS: Record<ShiftCode, string> = {
  MORNING: 'Ca sáng (07:00 - 14:00)',
  AFTERNOON: 'Ca chiều (14:00 - 21:00)',
  NIGHT: 'Ca đêm (21:00 - 07:00)'
};

const VN_OFFSET_MS = 7 * 3600_000;

/** Ngày (YYYY-MM-DD) và giờ theo giờ Việt Nam của một thời điểm. */
export function vnParts(at: Date): { date: string; hour: number; minute: number } {
  const shifted = new Date(at.getTime() + VN_OFFSET_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes()
  };
}

/** Thời điểm UTC ứng với ngày + giờ "HH:mm" theo giờ Việt Nam. */
export function vnDateTime(date: string, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00.000+07:00`);
}

function shiftDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Ca trực chứa thời điểm `at`. */
export function shiftOf(at: Date): { shiftDate: string; shift: ShiftCode } {
  const { date, hour } = vnParts(at);
  if (hour >= 7 && hour < 14) return { shiftDate: date, shift: 'MORNING' };
  if (hour >= 14 && hour < 21) return { shiftDate: date, shift: 'AFTERNOON' };
  if (hour >= 21) return { shiftDate: date, shift: 'NIGHT' };
  return { shiftDate: shiftDays(date, -1), shift: 'NIGHT' };
}

/** Khoảng thời gian [start, end) của một ca. */
export function shiftWindow(shiftDate: string, shift: ShiftCode): { start: Date; end: Date } {
  if (shift === 'MORNING') return { start: vnDateTime(shiftDate, '07:00'), end: vnDateTime(shiftDate, '14:00') };
  if (shift === 'AFTERNOON') return { start: vnDateTime(shiftDate, '14:00'), end: vnDateTime(shiftDate, '21:00') };
  return { start: vnDateTime(shiftDate, '21:00'), end: vnDateTime(shiftDays(shiftDate, 1), '07:00') };
}

/** Ca liền trước (để chép phân công). */
export function previousShift(shiftDate: string, shift: ShiftCode): { shiftDate: string; shift: ShiftCode } {
  if (shift === 'NIGHT') return { shiftDate, shift: 'AFTERNOON' };
  if (shift === 'AFTERNOON') return { shiftDate, shift: 'MORNING' };
  return { shiftDate: shiftDays(shiftDate, -1), shift: 'NIGHT' };
}

/** Giờ dùng mặc định theo số lần/ngày khi bác sĩ không ghi giờ cụ thể. */
export function defaultScheduleTimes(timesPerDay: number): string[] {
  switch (timesPerDay) {
    case 1:
      return ['08:00'];
    case 2:
      return ['08:00', '20:00'];
    case 3:
      return ['08:00', '14:00', '20:00'];
    case 4:
      return ['06:00', '12:00', '18:00', '22:00'];
    case 6:
      return ['02:00', '06:00', '10:00', '14:00', '18:00', '22:00'];
    default: {
      const step = Math.max(1, Math.floor(24 / Math.max(1, timesPerDay)));
      return Array.from({ length: Math.min(24, Math.max(1, timesPerDay)) }, (_, i) =>
        `${String((6 + i * step) % 24).padStart(2, '0')}:00`
      ).sort();
    }
  }
}
