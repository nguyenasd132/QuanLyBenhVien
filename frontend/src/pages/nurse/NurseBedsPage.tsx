import React from 'react';
import { InpatientWardBoard } from '@/components/beds/InpatientWardBoard';

export const NurseBedsPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
          Quản lý Giường bệnh Nội trú
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Sơ đồ 2 cấp theo tầng và mặt bằng từng phòng, xác nhận chỉ định nhập viện từ bác sĩ và
          xếp giường tự động hoặc thủ công.
        </p>
      </div>

      <InpatientWardBoard portal="NURSE" />
    </div>
  );
};
