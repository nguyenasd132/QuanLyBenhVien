import { addDays } from './date';

/** Nhãn thứ trong tuần theo getUTCDay(): 0 = Chủ nhật. */
const WEEKDAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** "2026-11-23" -> "T2". Ngày dạng YYYY-MM-DD không phụ thuộc múi giờ nên dùng UTC để tính thứ. */
export function weekdayLabel(dateStr: string): string {
  return WEEKDAY_LABELS[new Date(`${dateStr}T00:00:00.000Z`).getUTCDay()];
}

/** % thay đổi so với kỳ trước, làm tròn số nguyên. Kỳ trước = 0 thì: có số liệu => +100, không có => 0. */
export function percentChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

/** Tỷ lệ lấp đầy giường 0-100, làm tròn 1 chữ số thập phân (156/200 -> 78). */
export function occupancyRate(occupied: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((occupied / total) * 1000) / 10;
}

/* Việt Nam là UTC+7, không có giờ mùa hè nên cộng cố định +07:00 là an toàn. */

/** 00:00 giờ VN của ngày YYYY-MM-DD, dưới dạng thời điểm tuyệt đối. */
export function vnDayStart(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00+07:00`);
}

/** 00:00 giờ VN của ngày kế tiếp (cận trên loại trừ cho một ngày). */
export function vnNextDayStart(dateStr: string): Date {
  return vnDayStart(addDays(dateStr, 1));
}

/** 00:00 giờ VN của ngày mùng 1 trong tháng chứa dateStr. */
export function vnMonthStart(dateStr: string): Date {
  return new Date(`${dateStr.slice(0, 7)}-01T00:00:00+07:00`);
}

export interface VisitsComparisonPoint {
  date: string;
  label: string;
  currentWeekCount: number;
  previousWeekCount: number;
}

/**
 * 7 ngày gần nhất (kết thúc ở hôm nay) so với 7 ngày liền trước đó, ghép theo vị trí:
 * ngày d được so với d - 7 ngày. Ngày không có lượt khám tính là 0.
 */
export function buildVisitsComparison(today: string, countByDate: Map<string, number>): VisitsComparisonPoint[] {
  const points: VisitsComparisonPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(today, -i);
    const previousDate = addDays(date, -7);
    points.push({
      date,
      label: weekdayLabel(date),
      currentWeekCount: countByDate.get(date) ?? 0,
      previousWeekCount: countByDate.get(previousDate) ?? 0
    });
  }
  return points;
}
