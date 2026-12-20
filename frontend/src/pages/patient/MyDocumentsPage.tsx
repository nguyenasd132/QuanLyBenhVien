import React, { useEffect, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { bhytApi, fmtDateVi, type ReferralDto } from '@/lib/bhyt-api';
import { inpatientApi, type DischargeSummary } from '@/lib/inpatient-api';
import { formatDateVN } from '@/lib/format';
import { DischargeSummaryView } from '@/components/documents/DischargeSummaryView';
import { ReferralLetterView } from '@/components/documents/ReferralLetterView';
import { PrintableDocModal } from '@/components/documents/PrintableDocModal';
import { Badge, Card, EmptyState, Spinner, useToast } from '@/components/ui';

/** Bệnh nhân — giấy ra viện và giấy chuyển tuyến của tôi. */
export const MyDocumentsPage: React.FC = () => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [discharges, setDischarges] = useState<DischargeSummary[]>([]);
  const [referrals, setReferrals] = useState<ReferralDto[]>([]);
  const [viewDischarge, setViewDischarge] = useState<DischargeSummary | null>(null);
  const [viewReferral, setViewReferral] = useState<ReferralDto | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [d, r] = await Promise.all([inpatientApi.myDischargeSummaries(), bhytApi.myReferrals()]);
        setDischarges(d);
        setReferrals(r);
      } catch (e) {
        toast.error('Không tải được giấy tờ', e instanceof Error ? e.message : undefined);
      } finally {
        setLoading(false);
      }
    })();
  }, [toast]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <FolderOpen className="h-6 w-6 text-[#1D5BB8]" />
          Giấy tờ của tôi
        </h1>
        <p className="text-sm text-slate-500">Giấy ra viện và giấy chuyển tuyến BHYT. Bấm vào từng giấy để xem và in.</p>
      </div>
      {loading ? (
        <Spinner label="Đang tải..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card padding="md" className="space-y-2">
            <h2 className="font-bold text-slate-900">Giấy ra viện ({discharges.length})</h2>
            {discharges.length === 0 ? (
              <EmptyState title="Chưa có giấy ra viện" description="Giấy hiện ở đây sau khi bác sĩ ký." />
            ) : (
              discharges.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setViewDischarge(d)}
                  className="w-full text-left rounded-xl border border-slate-200 p-3 text-sm hover:border-[#9EC0EC]"
                >
                  <p className="font-semibold">{d.dischargeDiagnosis}</p>
                  <p className="text-xs text-slate-500">
                    {d.departmentName} • ra viện {formatDateVN(d.dischargeAt)} • {d.outcomeLabel}
                    {d.followUpDate ? ` • tái khám ${formatDateVN(d.followUpDate)}` : ''}
                  </p>
                </button>
              ))
            )}
          </Card>
          <Card padding="md" className="space-y-2">
            <h2 className="font-bold text-slate-900">Giấy chuyển tuyến ({referrals.length})</h2>
            {referrals.length === 0 ? (
              <EmptyState title="Chưa có giấy chuyển tuyến" />
            ) : (
              referrals.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setViewReferral(r)}
                  className="w-full text-left rounded-xl border border-slate-200 p-3 text-sm hover:border-[#9EC0EC]"
                >
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">
                      {r.direction === 'OUT' ? `Chuyển đến ${r.toFacilityName}` : `Từ ${r.fromFacilityName}`}
                    </span>
                    <Badge size="sm" variant={r.isValidToday ? 'emerald' : 'slate'}>
                      {r.isValidToday ? `Còn hạn đến ${fmtDateVi(r.validUntil)}` : 'Hết hạn'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    {r.diagnosis} • cấp {fmtDateVi(r.issuedAt)}
                  </p>
                </button>
              ))
            )}
          </Card>
        </div>
      )}
      {viewDischarge && (
        <PrintableDocModal open onClose={() => setViewDischarge(null)} title={`Giấy ra viện ${viewDischarge.summaryCode}`}>
          <DischargeSummaryView summary={viewDischarge} />
        </PrintableDocModal>
      )}
      {viewReferral && (
        <PrintableDocModal open onClose={() => setViewReferral(null)} title={`Giấy chuyển tuyến ${viewReferral.referralCode}`}>
          <ReferralLetterView referral={viewReferral} />
        </PrintableDocModal>
      )}
    </div>
  );
};
