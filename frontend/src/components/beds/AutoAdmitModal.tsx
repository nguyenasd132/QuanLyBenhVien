import React from 'react';
import { Button, Input, Modal, Select, Textarea } from '@/components/ui';
import type { NurseBedsResponseDto, PatientSummaryDto } from '@/types';
import { Search, Sparkles } from 'lucide-react';

interface AutoAdmitModalProps {
  autoAdmitOpen: boolean;
  autoDeptId: string;
  autoNotes: string;
  autoPatients: PatientSummaryDto[];
  autoPatientSearch: string;
  autoSelectedPatientId: string;
  data: NurseBedsResponseDto | null;
  handleAutoAdmitSubmit: (e: React.FormEvent) => Promise<void>;
  setAutoAdmitOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setAutoDeptId: React.Dispatch<React.SetStateAction<string>>;
  setAutoNotes: React.Dispatch<React.SetStateAction<string>>;
  setAutoPatientSearch: React.Dispatch<React.SetStateAction<string>>;
  setAutoSelectedPatientId: React.Dispatch<React.SetStateAction<string>>;
  submitting: boolean;
}

/** Tự động tìm và xếp giường trống theo khoa. */
export const AutoAdmitModal: React.FC<AutoAdmitModalProps> = ({
  autoAdmitOpen,
  autoDeptId,
  autoNotes,
  autoPatients,
  autoPatientSearch,
  autoSelectedPatientId,
  data,
  handleAutoAdmitSubmit,
  setAutoAdmitOpen,
  setAutoDeptId,
  setAutoNotes,
  setAutoPatientSearch,
  setAutoSelectedPatientId,
  submitting
}) => (
  <Modal
    open={autoAdmitOpen}
    onClose={() => setAutoAdmitOpen(false)}
    title="Xếp phòng nội trú tự động (đúng chuyên khoa)"
    description="Hệ thống tự động chọn giường trống tốt nhất thuộc chuyên khoa chỉ định và cân bằng số giường giữa các phòng."
    size="lg"
  >
    <form onSubmit={handleAutoAdmitSubmit} className="space-y-4">
      <Input
        label="Tìm kiếm mờ bệnh nhân"
        placeholder="Nhập mã BN, tên không dấu, viết tắt hoặc SĐT..."
        value={autoPatientSearch}
        onChange={(e) => setAutoPatientSearch(e.target.value)}
        leftIcon={<Search className="h-4 w-4" />}
      />
  
      <Select
        label="Bệnh nhân nhập viện"
        value={autoSelectedPatientId}
        onChange={(e) => setAutoSelectedPatientId(e.target.value)}
        required
      >
        {autoPatients.map((p) => (
          <option key={p.id} value={p.id}>
            [{p.patientCode}] {p.fullName} — {p.phone || p.email}
          </option>
        ))}
      </Select>
  
      <Select
        label="Khoa nội trú tiếp nhận"
        value={autoDeptId}
        onChange={(e) => setAutoDeptId(e.target.value)}
        required
      >
        {data?.byDepartment.map((d) => (
          <option key={d.departmentId} value={d.departmentId} disabled={d.available === 0}>
            {d.departmentName} — Còn {d.available}/{d.total} giường trống
          </option>
        ))}
      </Select>
  
      <Textarea
        label="Ghi chú nhập viện"
        placeholder="Ví dụ: Chỉ định nội trú theo dõi điều trị..."
        value={autoNotes}
        onChange={(e) => setAutoNotes(e.target.value)}
      />
  
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => setAutoAdmitOpen(false)}>
          Hủy
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={submitting}
          leftIcon={<Sparkles className="h-4 w-4" />}
          disabled={!autoSelectedPatientId || !autoDeptId}
        >
          Tự động tìm &amp; xếp giường
        </Button>
      </div>
    </form>
  </Modal>
);
