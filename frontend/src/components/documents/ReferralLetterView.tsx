import React from 'react';
import { fmtDateVi, type ReferralDto } from '@/lib/bhyt-api';

/** Bản in giấy chuyển tuyến (chuyển cơ sở KCB BHYT). */
export const ReferralLetterView: React.FC<{ referral: ReferralDto }> = ({ referral: r }) => (
  <article className="bg-white text-slate-900 text-sm leading-relaxed space-y-3 print:text-[12pt]">
    <header className="flex justify-between gap-4 text-xs">
      <div>
        <p className="font-bold uppercase">{r.fromFacilityName}</p>
        {r.fromFacilityCode && <p>Mã cơ sở: {r.fromFacilityCode}</p>}
        <p>Số: {r.documentNumber || r.referralCode}</p>
      </div>
      <div className="text-right">
        <p className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
        <p>Độc lập - Tự do - Hạnh phúc</p>
      </div>
    </header>
    <h2 className="text-center text-lg font-extrabold uppercase">Giấy chuyển tuyến khám bệnh, chữa bệnh BHYT</h2>
    <p className="text-center text-xs text-slate-500">
      {r.direction === 'IN' ? 'Giấy chuyển đến bệnh viện' : 'Bệnh viện chuyển đi'} • Mã {r.referralCode}
    </p>
    <dl className="grid grid-cols-[160px_1fr] gap-x-3 gap-y-1.5">
      <dt className="text-slate-500">Kính gửi</dt>
      <dd className="font-semibold">{r.toFacilityName}{r.toFacilityCode ? ` (mã ${r.toFacilityCode})` : ''}</dd>
      <dt className="text-slate-500">Người bệnh</dt>
      <dd className="font-semibold">{r.patientName || '—'}{r.patientCode ? ` • ${r.patientCode}` : ''}</dd>
      <dt className="text-slate-500">Chẩn đoán</dt>
      <dd>{r.diagnosis}{r.icdCode ? ` (ICD-10: ${r.icdCode})` : ''}</dd>
      {r.treatmentSummary && (
        <>
          <dt className="text-slate-500">Tóm tắt điều trị</dt>
          <dd className="whitespace-pre-line">{r.treatmentSummary}</dd>
        </>
      )}
      {r.reason && (
        <>
          <dt className="text-slate-500">Lý do chuyển</dt>
          <dd>{r.reason}</dd>
        </>
      )}
      {r.transportMode && (
        <>
          <dt className="text-slate-500">Phương tiện</dt>
          <dd>{r.transportMode}</dd>
        </>
      )}
      <dt className="text-slate-500">Ngày cấp</dt>
      <dd>{fmtDateVi(r.issuedAt)}</dd>
      <dt className="text-slate-500">Có giá trị đến</dt>
      <dd>
        {fmtDateVi(r.validUntil)}
        {r.isChronic ? ' (bệnh mạn tính — dùng đến hết năm)' : ''}
        {!r.isValidToday && <span className="ml-2 text-rose-600 font-semibold">Đã hết hạn</span>}
      </dd>
    </dl>
    {r.doctorName && (
      <footer className="pt-6 text-right text-xs">
        <p className="font-semibold">Bác sĩ điều trị</p>
        <p className="mt-10">{r.doctorName}</p>
      </footer>
    )}
  </article>
);
