import React from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui';
import { formatDateVN } from '@/lib/format';
import type { ClinicLoadDto } from '@/types';
import { MapPin } from 'lucide-react';

interface ClinicLoadBoardProps {
  clinicsLoad: ClinicLoadDto[];
  selectedDate: string;
}

/** Bảng tải các phòng khám theo thời gian thực. */
export const ClinicLoadBoard: React.FC<ClinicLoadBoardProps> = ({
  clinicsLoad,
  selectedDate
}) => (
  <Card>
    <CardHeader className="py-3 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-[#1D5BB8]" />
          <CardTitle className="text-sm sm:text-base">
            Bảng tải Phòng khám trực tiếp ({formatDateVN(selectedDate)})
          </CardTitle>
        </div>
        <span className="text-xs text-slate-500">
          Chọn phòng ít tải khi phân luồng sau sàng lọc
        </span>
      </div>
    </CardHeader>
    <CardContent className="p-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {clinicsLoad.map((clinic) => {
          const loadVariant =
            clinic.loadStatus === 'HIGH'
              ? 'rose'
              : clinic.loadStatus === 'MEDIUM'
              ? 'amber'
              : 'emerald';
          return (
            <div
              key={clinic.doctorId}
              className="p-3 rounded-xl border border-[#C7D6EA] bg-[#F8FBFF] flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#15458E] truncate">
                    {clinic.roomName || 'Phòng khám'}
                  </p>
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {clinic.doctorTitle ? `${clinic.doctorTitle} ` : ''}
                    {clinic.doctorName}
                  </p>
                </div>
                <Badge variant={loadVariant} size="sm">
                  {clinic.waitingCount} chờ
                </Badge>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span className="truncate">{clinic.departmentName}</span>
                <span>Đang khám: {clinic.inProgressCount}</span>
              </div>
            </div>
          );
        })}
      </div>
    </CardContent>
  </Card>
);
