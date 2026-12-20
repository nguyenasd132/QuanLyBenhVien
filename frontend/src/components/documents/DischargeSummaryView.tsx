import React from 'react';
import { formatDateTimeVN, formatDateVN } from '@/lib/format';
import type { DischargeSummary } from '@/lib/inpatient-api';

/** Bản in giấy ra viện kèm tóm tắt hồ sơ bệnh án. */
export const DischargeSummaryView: React.FC<{ summary: DischargeSummary }> = ({ summary: s }) => (
  <article className="bg-white text-slate-900 text-sm leading-relaxed space-y-3 print:text-[12pt]">
    <header className="flex justify-between gap-4 text-xs">
      <div>
        <p className="font-bold uppercase">{s.hospitalName}</p>
        {s.departmentName && <p>Khoa: {s.departmentName}</p>}
        <p>Số: {s.summaryCode}</p>
      </div>
      <div className="text-right">
        <p className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
        <p>Độc lập - Tự do - Hạnh phúc</p>
      </div>
    </header>
    <h2 className="text-center text-lg font-extrabold uppercase">Giấy ra viện</h2>
    {!s.signedAt && <p className="text-center text-xs font-semibold text-amber-700">BẢN NHÁP — chưa ký</p>}
    <dl className="grid grid-cols-[170px_1fr] gap-x-3 gap-y-1.5">
      <dt className="text-slate-500">Người bệnh</dt>
      <dd className="font-semibold">{s.patientName || '—'}{s.patientCode ? ` • ${s.patientCode}` : ''}</dd>
      <dt className="text-slate-500">Vào viện</dt>
      <dd>{formatDateTimeVN(s.admittedAt)}</dd>
      <dt className="text-slate-500">Ra viện</dt>
      <dd>{formatDateTimeVN(s.dischargeAt)}</dd>
      {s.admissionDiagnosis && (
        <>
          <dt className="text-slate-500">Chẩn đoán vào viện</dt>
          <dd>{s.admissionDiagnosis}</dd>
        </>
      )}
      <dt className="text-slate-500">Chẩn đoán ra viện</dt>
      <dd className="font-semibold">{s.dischargeDiagnosis}{s.icdCode ? ` (ICD-10: ${s.icdCode})` : ''}</dd>
      <dt className="text-slate-500">Tóm tắt điều trị</dt>
      <dd className="whitespace-pre-line">{s.treatmentSummary}</dd>
      {s.procedures && (
        <>
          <dt className="text-slate-500">Thủ thuật, phẫu thuật</dt>
          <dd className="whitespace-pre-line">{s.procedures}</dd>
        </>
      )}
      <dt className="text-slate-500">Kết quả điều trị</dt>
      <dd>{s.outcomeLabel}</dd>
      <dt className="text-slate-500">Tình trạng ra viện</dt>
      <dd className="whitespace-pre-line">{s.conditionAtDischarge}</dd>
      {s.followUpInstructions && (
        <>
          <dt className="text-slate-500">Lời dặn</dt>
          <dd className="whitespace-pre-line">{s.followUpInstructions}</dd>
        </>
      )}
      {s.followUpDate && (
        <>
          <dt className="text-slate-500">Hẹn tái khám</dt>
          <dd>{formatDateVN(s.followUpDate)}</dd>
        </>
      )}
    </dl>
    <footer className="pt-6 text-right text-xs">
      <p>{s.signedAt ? `Ký ngày ${formatDateVN(s.signedAt)}` : 'Chưa ký'}</p>
      <p className="font-semibold">Bác sĩ điều trị</p>
      <p className="mt-10">{s.doctorName}</p>
    </footer>
  </article>
);
