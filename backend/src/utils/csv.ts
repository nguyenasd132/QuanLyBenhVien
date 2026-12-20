/**
 *BOM UTF-8 (\uFEFF) ở đầu để Excel mở tiếng Việt không bị lỗi font.
 *Xuống dòng CRLF theo chuẩn RFC 4180, Excel đọc ổn định.
 *Chặn "CSV/Formula injection": ô văn bản bắt đầu bằng = + - @ (hoặc tab/CR) sẽ bị Excel hiểu là công thức,
 *nên được thêm dấu nháy đơn ' phía trước.
 */

export const CSV_BOM = '\uFEFF';

export type CsvCell = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';

  let text = value;
  if (FORMULA_START.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Ghép tiêu đề + các dòng thành nội dung CSV hoàn chỉnh (đã có BOM). */
export function buildCsv(headers: string[], rows: CsvCell[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}

/** "2026-11-25" -> "25/11/2026". Không đổi nếu không đúng dạng. */
export function formatDateVi(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : dateStr;
}

/** Thời điểm tuyệt đối -> "25/11/2026 14:30" theo giờ Việt Nam (UTC+7). */
export function formatDateTimeVi(date: Date | null | undefined): string {
  if (!date) return '';
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  return `${formatDateVi(vn.slice(0, 10))} ${vn.slice(11, 16)}`;
}

/** Nhãn tiếng Việt; giá trị lạ giữ nguyên để không làm mất dữ liệu. */
export function label(map: Record<string, string>, value: string | null | undefined): string {
  if (!value) return '';
  return map[value] ?? value;
}

export const APPOINTMENT_STATUS_VI: Record<string, string> = {
  BOOKED: 'Đã đặt',
  CHECKED_IN: 'Đã tiếp nhận',
  IN_PROGRESS: 'Đang khám',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  NO_SHOW: 'Vắng mặt'
};

export const INVOICE_STATUS_VI: Record<string, string> = {
  UNPAID: 'Chưa thanh toán',
  PENDING_VERIFICATION: 'Chờ xác nhận',
  PAID: 'Đã thanh toán',
  CANCELLED: 'Đã hủy'
};

export const INVOICE_TYPE_VI: Record<string, string> = {
  HOSPITAL_FEE: 'Viện phí',
  PRESCRIPTION: 'Tiền thuốc',
  CLS_SERVICE: 'Dịch vụ CLS',
  INPATIENT_DEPOSIT: 'Tạm ứng nội trú',
  INPATIENT_SETTLEMENT: 'Quyết toán ra viện'
};

export const BED_STATUS_VI: Record<string, string> = {
  AVAILABLE: 'Trống',
  OCCUPIED: 'Đang sử dụng',
  MAINTENANCE: 'Bảo trì'
};

export const SESSION_VI: Record<string, string> = { MORNING: 'Sáng', AFTERNOON: 'Chiều' };

export const GENDER_VI: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' };

export const BOOKING_TYPE_VI: Record<string, string> = {
  ONLINE: 'Đặt online',
  WALK_IN: 'Đến trực tiếp',
  FOLLOW_UP: 'Tái khám'
};
