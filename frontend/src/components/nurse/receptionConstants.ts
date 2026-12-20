/** Nhãn giai đoạn tiếp nhận hiển thị ở màn Tiếp nhận & Sinh hiệu. */
export const NURSE_STAGE_BADGES: Record<string, { label: string; variant: 'blue' | 'amber' | 'violet' | 'emerald' }> = {
  PENDING_RECEPTION: { label: 'Chờ tiếp nhận', variant: 'blue' },
  SCREENING: { label: 'Đang sàng lọc', variant: 'amber' },
  WAITING_DOCTOR: { label: 'Chờ khám', variant: 'violet' },
  WAITING_CLS: { label: 'Chờ kết quả CLS', variant: 'amber' },
  CLS_READY: { label: 'Đã có kết quả CLS', variant: 'emerald' },
  WAITING_PAYMENT_ORDERS: { label: 'Chờ thanh toán & Thực hiện y lệnh', variant: 'amber' },
  COMPLETED: { label: 'Hoàn tất', variant: 'emerald' },
};
