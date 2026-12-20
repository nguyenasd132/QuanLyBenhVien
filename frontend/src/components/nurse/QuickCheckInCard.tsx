import React from 'react';
import { Button, Card, CardContent } from '@/components/ui';
import { SearchCombobox, type SearchSuggestion } from '@/components/ui/SearchCombobox';
import { formatQueueNumber } from '@/lib/format';
import type { AppointmentDto } from '@/types';
import { Activity, CheckCircle2, X, ScanLine, UserCheck } from 'lucide-react';

interface QuickCheckInCardProps {
  appointments: AppointmentDto[];
  checkInCode: string;
  checkingInLookup: boolean;
  handleQuickCheckIn: () => Promise<void>;
  lastCheckedIn: AppointmentDto | null;
  openTriageModal: (apt: AppointmentDto) => void;
  quickCheckIn: (apt: AppointmentDto) => Promise<void>;
  quickCheckInMatches: AppointmentDto[];
  quickCheckInRef: React.RefObject<HTMLInputElement>;
  quickCheckInSuggestions: SearchSuggestion[];
  setCameraError: React.Dispatch<React.SetStateAction<string | null>>;
  setCheckInCode: React.Dispatch<React.SetStateAction<string>>;
  setLastCheckedIn: React.Dispatch<React.SetStateAction<AppointmentDto | null>>;
  setQrInput: React.Dispatch<React.SetStateAction<string>>;
  setQrModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

/** Check-in nhanh: một ô tìm kiếm có gợi ý, đặt đầu trang. */
export const QuickCheckInCard: React.FC<QuickCheckInCardProps> = ({
  appointments,
  checkInCode,
  checkingInLookup,
  handleQuickCheckIn,
  lastCheckedIn,
  openTriageModal,
  quickCheckIn,
  quickCheckInMatches,
  quickCheckInRef,
  quickCheckInSuggestions,
  setCameraError,
  setCheckInCode,
  setLastCheckedIn,
  setQrInput,
  setQrModalOpen
}) => (
  <Card>
    <CardContent className="p-4">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="h-10 w-10 rounded-xl bg-[#DCEAFB] text-[#1D5BB8] flex items-center justify-center">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="font-extrabold text-slate-900 text-sm sm:text-base">Check-in nhanh</div>
            <div className="text-xs text-slate-600">Gõ STT, mã hẹn, tên hoặc SĐT rồi Enter</div>
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <SearchCombobox
            ref={quickCheckInRef}
            value={checkInCode}
            onValueChange={(v) => {
              setCheckInCode(v);
              if (v) setLastCheckedIn(null);
            }}
            placeholder="VD: 3 · LH-20261117-001 · Nguyễn Văn A · 0901..."
            aria-label="Check-in nhanh bằng STT, mã hẹn, tên hoặc SĐT"
            suggestions={quickCheckInSuggestions}
            maxItems={8}
            shortcut="F4"
            inputClassName="h-12 text-base font-semibold"
            onSelect={(item) => {
              const apt = quickCheckInMatches.find((a) => a.id === item.id);
              if (!apt) return;
              if (apt.status === 'BOOKED') void quickCheckIn(apt);
              else {
                setCheckInCode('');
                openTriageModal(apt);
              }
            }}
            onSubmit={() => void handleQuickCheckIn()}
          />
        </div>
        <div className="flex gap-2 shrink-0">
          <Button
            type="button"
            variant="primary"
            className="h-12"
            loading={checkingInLookup}
            leftIcon={<UserCheck className="h-4 w-4" />}
            onClick={() => void handleQuickCheckIn()}
          >
            Check-in
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="h-12"
            leftIcon={<ScanLine className="h-4 w-4" />}
            onClick={() => {
              setQrInput('');
              setCameraError(null);
              setQrModalOpen(true);
            }}
          >
            Quét mã QR
          </Button>
        </div>
      </div>

      {lastCheckedIn && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 antam-nav-fade">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span className="text-sm text-emerald-900 min-w-0 flex-1">
            Vừa check-in <strong>{formatQueueNumber(lastCheckedIn.queueNumber)} · {lastCheckedIn.patientName}</strong>
            {' · '}
            {lastCheckedIn.doctorName}
            {lastCheckedIn.roomName && ` · ${lastCheckedIn.roomName}`}
          </span>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Activity className="h-4 w-4" />}
            onClick={() => {
              const fresh = appointments.find((a) => a.id === lastCheckedIn.id) ?? lastCheckedIn;
              setLastCheckedIn(null);
              openTriageModal(fresh);
            }}
          >
            Đo sinh hiệu ngay
          </Button>
          <button
            type="button"
            aria-label="Ẩn thông báo"
            onClick={() => setLastCheckedIn(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </CardContent>
  </Card>
);
