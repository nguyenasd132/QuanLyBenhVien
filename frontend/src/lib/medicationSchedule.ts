import type { EInvoiceDto, MedicationReminderSlot, PrescriptionDto } from '@/types';

function normText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function buildMedicationSchedulePreview(
  rx: PrescriptionDto,
  startDateIso?: string
): MedicationReminderSlot[] {
  const start = startDateIso || new Date().toISOString().slice(0, 10);
  const startDate = new Date(`${start}T00:00:00`);
  const slots: MedicationReminderSlot[] = [];

  for (const item of rx.items) {
    const durationDays = Math.max(1, Number(item.durationDays || 5));
    const endDateObj = new Date(startDate);
    endDateObj.setDate(startDate.getDate() + Math.max(0, durationDays - 1));
    const endDate = endDateObj.toISOString().slice(0, 10);

    const hay = normText(`${item.frequency || ''} ${item.dosage || ''}`);
    const daily: { timeOfDay: string; sessionLabel: 'Sáng' | 'Trưa' | 'Tối' }[] = [];
    if (hay.includes('sang')) daily.push({ timeOfDay: '07:30', sessionLabel: 'Sáng' });
    if (hay.includes('trua')) daily.push({ timeOfDay: '12:00', sessionLabel: 'Trưa' });
    if (hay.includes('toi') || hay.includes('chieu')) {
      daily.push({ timeOfDay: '19:30', sessionLabel: 'Tối' });
    }
    if (daily.length === 0) {
      if (hay.includes('3 lan') || hay.includes('x 3')) {
        daily.push(
          { timeOfDay: '07:30', sessionLabel: 'Sáng' },
          { timeOfDay: '12:00', sessionLabel: 'Trưa' },
          { timeOfDay: '19:30', sessionLabel: 'Tối' }
        );
      } else if (hay.includes('1 lan') || hay.includes('x 1')) {
        daily.push({ timeOfDay: '08:00', sessionLabel: 'Sáng' });
      } else {
        daily.push(
          { timeOfDay: '07:30', sessionLabel: 'Sáng' },
          { timeOfDay: '19:30', sessionLabel: 'Tối' }
        );
      }
    }

    for (const d of daily) {
      slots.push({
        id: `${item.medicineId}-${d.timeOfDay}`,
        medicineName: item.medicineName,
        dosage: item.dosage,
        frequencyLabel: item.frequency || `${daily.length} lần/ngày`,
        timeOfDay: d.timeOfDay,
        sessionLabel: d.sessionLabel,
        durationDays,
        startDate: start,
        endDate,
        instructions: item.instructions || 'Uống theo hướng dẫn bác sĩ'
      });
    }
  }

  return slots.sort((a, b) => a.timeOfDay.localeCompare(b.timeOfDay));
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function buildPrescriptionHtml(
  rx: PrescriptionDto,
  patientName: string,
  patientCode: string,
  slots: MedicationReminderSlot[]
): string {
  const rows = rx.items
    .map(
      (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${it.medicineName}</strong><br/><small>${it.genericName || ''}</small></td>
        <td>${it.quantity} ${it.unit}</td>
        <td>${it.dosage} ${it.frequency ? `• ${it.frequency}` : ''} ${it.instructions ? `<br/><small>${it.instructions}</small>` : ''}</td>
      </tr>`
    )
    .join('');

  const reminderRows = slots
    .map((s) => `<li><strong>${s.timeOfDay} (${s.sessionLabel})</strong>: ${s.medicineName} — ${s.dosage} (${s.durationDays} ngày)</li>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><title>Đơn thuốc ${rx.prescriptionCode}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:760px;margin:24px auto;color:#0f172a;line-height:1.5}
h1{color:#1d5bb8;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin:16px 0}
th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:14px}th{background:#edf3fb}</style>
</head><body>
<h1>ĐƠN THUỐC ĐIỆN TỬ • BỆNH VIỆN ĐA KHOA AN TÂM</h1>
<p>Mã đơn thuốc: <strong>${rx.prescriptionCode}</strong> • Bệnh nhân: <strong>${patientName} (${patientCode})</strong></p>
<p>Chẩn đoán: <strong>${rx.diagnosis || 'Theo hồ sơ khám'}</strong> • Bác sĩ kê đơn: <strong>${rx.doctorName}</strong></p>
<table><thead><tr><th>#</th><th>Tên thuốc</th><th>SL</th><th>Cách dùng & Liều lượng</th></tr></thead><tbody>${rows}</tbody></table>
<p>Lời dặn bác sĩ: ${rx.notes || 'Uống thuốc đúng giờ theo chỉ dẫn'}</p>
<h3>Lịch nhắc uống thuốc tự động</h3><ul>${reminderRows}</ul>
</body></html>`;
}

export function buildEInvoiceHtml(inv: EInvoiceDto): string {
  const rows = inv.items
    .map(
      (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${it.description}</td>
        <td>${it.quantity}</td>
        <td>${it.unitPrice.toLocaleString('vi-VN')} đ</td>
        <td>${it.lineTotal.toLocaleString('vi-VN')} đ</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><title>Hóa đơn điện tử ${inv.eInvoiceNumber}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:780px;margin:24px auto;color:#0f172a;line-height:1.5}
h1{color:#1d5bb8;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin:16px 0}
th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;font-size:14px}th{background:#edf3fb}
.summary{margin-top:12px;text-align:right}</style>
</head><body>
<h1>HÓA ĐƠN ĐIỆN TỬ (BẢN THỂ HIỆN)</h1>
<p><strong>${inv.hospitalName}</strong> • MST: ${inv.taxCode} • ${inv.hospitalAddress}</p>
<p>Số HĐĐT: <strong>${inv.eInvoiceNumber}</strong> (Mã hóa đơn: ${inv.invoiceCode}) • Mã tra cứu: <strong>${inv.verificationCode}</strong></p>
<p>Người mua: <strong>${inv.buyerName} (${inv.buyerCode})</strong> • Ngày phát hành: ${new Date(inv.issuedAt).toLocaleString('vi-VN')}</p>
<table><thead><tr><th>#</th><th>Nội dung dịch vụ / thuốc</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>${rows}</tbody></table>
<div class="summary">
<p>Tổng chi phí: <strong>${inv.subtotal.toLocaleString('vi-VN')} đ</strong></p>
<p>Quỹ BHYT chi trả: <strong>-${inv.insuranceDiscount.toLocaleString('vi-VN')} đ</strong></p>
<p style="font-size:18px;color:#1d5bb8">Thực thanh toán: <strong>${inv.totalAmount.toLocaleString('vi-VN')} đ</strong></p>
</div></body></html>`;
}
