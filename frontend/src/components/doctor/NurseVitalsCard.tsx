import React from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui';
import type { AppointmentDto } from '@/types';
import { Activity } from 'lucide-react';
import type { ChecklistData, VitalsData } from '@/types';

interface NurseVitalsCardProps {
  checklist: ChecklistData | undefined;
  selectedAppointment: AppointmentDto;
  vitals: VitalsData | undefined;
}

/** Sinh hiệu do điều dưỡng đo (Triage), kèm lịch sử các lần đo. */
export const NurseVitalsCard: React.FC<NurseVitalsCardProps> = ({
  checklist,
  selectedAppointment,
  vitals
}) => (
  <Card>
    <CardHeader className="py-3.5">
      <div className="flex items-center gap-2">
        <Activity className="h-4 w-4 text-[#1D5BB8]" />
        <CardTitle className="text-sm">Sinh hiệu Điều dưỡng đo</CardTitle>
      </div>
      {selectedAppointment.nursingProcedure && (
        <Badge variant="emerald" size="sm">
          Đã tiếp nhận
        </Badge>
      )}
    </CardHeader>
    <CardContent className="p-4">
      {!vitals ? (
        <p className="text-xs text-slate-600">
          Điều dưỡng chưa cập nhật chỉ số sinh hiệu cho lượt khám này.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
              <span className="text-slate-600 block">Huyết áp</span>
              <span className="text-sm font-extrabold text-slate-900">
                {vitals.bloodPressureSystolic ?? '--'}/
                {vitals.bloodPressureDiastolic ?? '--'} mmHg
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
              <span className="text-slate-600 block">Nhịp tim</span>
              <span className="text-sm font-extrabold text-slate-900">
                {vitals.heartRate ?? '--'} bpm
              </span>
            </div>
            <div
              className={`p-2.5 rounded-xl border ${
                typeof vitals.temperature === 'number' && vitals.temperature >= 38
                  ? 'bg-rose-100 border-rose-400 text-rose-900'
                  : 'bg-[#EDF3FB] border-[#C7D6EA]'
              }`}
            >
              <span className="text-slate-600 block">Nhiệt độ</span>
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-sm font-extrabold ${
                    typeof vitals.temperature === 'number' && vitals.temperature >= 38
                      ? 'text-rose-900'
                      : 'text-slate-900'
                  }`}
                >
                  {vitals.temperature ?? '--'} °C
                </span>
                {typeof vitals.temperature === 'number' && vitals.temperature >= 38 && (
                  <Badge variant="rose" size="sm">
                    Sốt cao
                  </Badge>
                )}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
              <span className="text-slate-600 block">SpO2</span>
              <span className="text-sm font-extrabold text-slate-900">
                {vitals.spo2 ?? '--'} %
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
              <span className="text-slate-600 block">Chiều cao / Cân nặng</span>
              <span className="text-sm font-extrabold text-slate-900">
                {vitals.heightCm ?? '--'} cm / {vitals.weightKg ?? '--'} kg
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
              <span className="text-slate-600 block">BMI</span>
              <span className="text-sm font-extrabold text-[#1D5BB8]">
                {vitals.bmi ?? '--'}
              </span>
            </div>
          </div>
          {checklist && (
            <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
              {checklist.bhytVerified && (
                <Badge variant="blue" size="sm">
                  Đã kiểm BHYT
                </Badge>
              )}
              {checklist.allergyScreened && (
                <Badge variant="emerald" size="sm">
                  Đã sàng lọc dị ứng
                </Badge>
              )}
            </div>
          )}
          {selectedAppointment.nursingProcedure?.triageNotes && (
            <p className="text-xs text-slate-600 bg-amber-50/70 border border-amber-300 rounded-xl p-2.5">
              <strong>Ghi chú điều dưỡng:</strong>{' '}
              {selectedAppointment.nursingProcedure.triageNotes}
            </p>
          )}
        </div>
      )}
    </CardContent>
  </Card>
);
