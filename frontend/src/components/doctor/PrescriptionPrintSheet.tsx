import React from 'react';
import { formatDateVN } from '@/lib/format';
import type { PrescriptionDto, PrescriptionItemDto } from '@/types';

/**
 * Mẫu in ĐƠN THUỐC (TV3) cho bệnh nhân không dùng điện thoại / không có app.
 * Nhận đúng `PrescriptionDto` mà các API đơn thuốc trả về (bác sĩ, bệnh nhân, Nhà thuốc của điều dưỡng),
 * nên dùng lại được ở mọi cổng. Bọc trong `PrintableDocModal` để xem trước & in:
 *
 *   <PrintableDocModal open={open} onClose={close} title={`Đơn thuốc ${rx.prescriptionCode}`}>
 *     <PrescriptionPrintSheet prescription={rx} />
 *   </PrintableDocModal>
 */

function usageText(item: PrescriptionItemDto): string {
  return [
    item.dosage,
    item.frequency,
    item.durationDays ? `trong ${item.durationDays} ngày` : null,
    item.instructions
  ]
    .map((s) => (typeof s === 'string' ? s.trim() : s))
    .filter(Boolean)
    .join(' • ');
}

const cell = 'border border-slate-400 px-2 py-1.5 align-top';

export const PrescriptionPrintSheet: React.FC<{ prescription: PrescriptionDto }> = ({
  prescription: rx,
}) => {
  // createdAt là ISO (UTC): để formatDateVN đổi theo giờ máy, không cắt chuỗi (tránh lệch ngày).
  const issuedDate = formatDateVN(rx.createdAt);
  const warnings = rx.allergyWarnings ?? [];

  return (
    <div data-testid="prescription-print-sheet" className="text-slate-900 text-sm leading-relaxed">
      <div className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-2">
        <div>
          <p className="font-extrabold uppercase">Bệnh viện Đa khoa An Tâm</p>
          <p className="text-xs">{rx.departmentName ? `Khoa ${rx.departmentName}` : 'Khoa Khám bệnh'}</p>
        </div>
        <div className="text-right text-xs">
          <p>
            Mã đơn: <strong className="font-mono">{rx.prescriptionCode}</strong>
          </p>
          <p>Ngày kê: {issuedDate}</p>
        </div>
      </div>

      <h2 className="text-center text-xl font-extrabold uppercase tracking-wide my-4">Đơn thuốc</h2>

      <div className="grid grid-cols-2 gap-x-6 gap-y-1">
        <p>
          Họ tên bệnh nhân: <strong className="uppercase">{rx.patientName}</strong>
        </p>
        <p>
          Mã bệnh nhân: <strong className="font-mono">{rx.patientCode}</strong>
        </p>
        <p className="col-span-2">
          Chẩn đoán: <strong>{rx.diagnosis || 'Theo hồ sơ khám bệnh'}</strong>
        </p>
      </div>

      {warnings.length > 0 && (
        <div className="mt-3 border-2 border-rose-700 rounded p-2">
          <p className="font-bold uppercase text-rose-800 text-xs">Lưu ý dị ứng / chống chỉ định</p>
          <ul className="list-disc pl-5 text-xs">
            {warnings.map((w, idx) => (
              <li key={`${w.medicineId}-${idx}`}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}

      <table className="w-full border-collapse mt-4 text-xs sm:text-sm">
        <thead>
          <tr className="bg-slate-100">
            <th className={`${cell} w-10 text-center`}>STT</th>
            <th className={`${cell} text-left`}>Tên thuốc – Hàm lượng</th>
            <th className={`${cell} w-24 text-center`}>Số lượng</th>
            <th className={`${cell} text-left`}>Cách dùng</th>
          </tr>
        </thead>
        <tbody>
          {rx.items.map((item, idx) => (
            <tr key={item.id}>
              <td className={`${cell} text-center`}>{idx + 1}</td>
              <td className={cell}>
                <strong>{item.medicineName}</strong>
                {item.genericName && <span className="block text-[11px]">({item.genericName})</span>}
              </td>
              <td className={`${cell} text-center`}>
                {item.quantity} {item.unit}
              </td>
              <td className={cell}>{usageText(item) || 'Theo chỉ dẫn của bác sĩ'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {rx.notes && (
        <p className="mt-3">
          Lời dặn của bác sĩ: <em>{rx.notes}</em>
        </p>
      )}

      <div className="mt-8 grid grid-cols-2 gap-4 text-center text-xs">
        <div>
          {rx.dispensedByNurseName && (
            <>
              <p className="font-bold">Người phát thuốc</p>
              <p className="mt-12 font-semibold">{rx.dispensedByNurseName}</p>
            </>
          )}
        </div>
        <div>
          <p className="italic">Ngày {issuedDate}</p>
          <p className="font-bold">Bác sĩ điều trị</p>
          <p className="mt-12 font-semibold">{rx.doctorName}</p>
        </div>
      </div>

      <p className="mt-6 text-[11px] italic border-t border-slate-400 pt-2">
        Uống thuốc đúng liều, đúng giờ. Tái khám theo hẹn hoặc ngay khi có dấu hiệu bất thường. Mang theo
        đơn này khi tái khám.
      </p>
    </div>
  );
};
