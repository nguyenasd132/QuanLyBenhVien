import React from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui';
import { formatDateVN } from '@/lib/format';
import type { MedicalRecordDto } from '@/types';
import { History } from 'lucide-react';

interface PastVisitsCardProps {
  openPatientHistoryModal: (recordId?: string) => void;
  sortedPastRecords: MedicalRecordDto[];
}

/** Lịch sử khám toàn viện (mới nhất -> cũ nhất), bấm để xem chi tiết. */
export const PastVisitsCard: React.FC<PastVisitsCardProps> = ({
  openPatientHistoryModal,
  sortedPastRecords
}) => (
  <Card>
    <CardHeader className="py-3.5">
      <div className="flex items-center gap-2">
        <History className="h-4 w-4 text-[#1D5BB8]" />
        <CardTitle className="text-sm">
          Lịch sử Khám toàn viện ({sortedPastRecords.length})
        </CardTitle>
      </div>
      {sortedPastRecords.length > 0 && (
        <button
          type="button"
          onClick={() => openPatientHistoryModal()}
          className="text-xs font-bold text-[#1D5BB8] hover:underline"
        >
          Xem tất cả
        </button>
      )}
    </CardHeader>
    <CardContent className="p-4 space-y-2.5 max-h-80 overflow-y-auto scrollbar-thin">
      {sortedPastRecords.length === 0 ? (
        <p className="text-xs text-slate-600">Bệnh nhân chưa có hồ sơ khám trước đây.</p>
      ) : (
        sortedPastRecords.map((rec) => (
          <button
            key={rec.id}
            type="button"
            onClick={() => openPatientHistoryModal(rec.id)}
            className="w-full text-left p-3 rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] hover:bg-[#DCEAFB] hover:border-[#7B99BE] transition-colors space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1D5BB8]">
                {formatDateVN(rec.appointmentDate)} • {rec.departmentName}
              </span>
              {rec.icdCode && (
                <Badge variant="slate" size="sm">
                  {rec.icdCode}
                </Badge>
              )}
            </div>
            <p className="text-xs font-bold text-slate-900 line-clamp-1">
              {rec.diagnosis || 'Chưa có chẩn đoán'}
            </p>
            <div className="flex items-center justify-between text-[11px] text-slate-600">
              <span>BS. {rec.doctorName}</span>
              <span className="text-[#1D5BB8] font-semibold">Xem chi tiết →</span>
            </div>
          </button>
        ))
      )}
    </CardContent>
  </Card>
);
