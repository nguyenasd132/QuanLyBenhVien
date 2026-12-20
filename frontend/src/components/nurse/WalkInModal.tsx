import React from 'react';
import { Button, Input, Modal, Select, Tabs, Textarea } from '@/components/ui';
import type { DoctorDto, Gender, PatientSummaryDto, SessionType } from '@/types';
import { Plus, Search } from 'lucide-react';

interface WalkInModalProps {
  doctors: DoctorDto[];
  handleCreateWalkIn: (e: React.FormEvent) => Promise<void>;
  newDob: string;
  newFullName: string;
  newGender: Gender;
  newPhone: string;
  patientResults: PatientSummaryDto[];
  patientSearch: string;
  selectedPatientId: string;
  setNewDob: React.Dispatch<React.SetStateAction<string>>;
  setNewFullName: React.Dispatch<React.SetStateAction<string>>;
  setNewGender: React.Dispatch<React.SetStateAction<Gender>>;
  setNewPhone: React.Dispatch<React.SetStateAction<string>>;
  setPatientSearch: React.Dispatch<React.SetStateAction<string>>;
  setSelectedPatientId: React.Dispatch<React.SetStateAction<string>>;
  setWalkInComplaint: React.Dispatch<React.SetStateAction<string>>;
  setWalkInDate: React.Dispatch<React.SetStateAction<string>>;
  setWalkInDoctorId: React.Dispatch<React.SetStateAction<string>>;
  setWalkInMode: React.Dispatch<React.SetStateAction<"EXISTING" | "NEW">>;
  setWalkInOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setWalkInPriority: React.Dispatch<React.SetStateAction<boolean>>;
  setWalkInSession: React.Dispatch<React.SetStateAction<SessionType>>;
  walkInComplaint: string;
  walkInDate: string;
  walkInDoctorId: string;
  walkInMode: "EXISTING" | "NEW";
  walkInOpen: boolean;
  walkInPriority: boolean;
  walkInSession: SessionType;
  walkInSubmitting: boolean;
}

/** Đăng ký bệnh nhân khám tại quầy (Walk-in), tự cấp STT. */
export const WalkInModal: React.FC<WalkInModalProps> = ({
  doctors,
  handleCreateWalkIn,
  newDob,
  newFullName,
  newGender,
  newPhone,
  patientResults,
  patientSearch,
  selectedPatientId,
  setNewDob,
  setNewFullName,
  setNewGender,
  setNewPhone,
  setPatientSearch,
  setSelectedPatientId,
  setWalkInComplaint,
  setWalkInDate,
  setWalkInDoctorId,
  setWalkInMode,
  setWalkInOpen,
  setWalkInPriority,
  setWalkInSession,
  walkInComplaint,
  walkInDate,
  walkInDoctorId,
  walkInMode,
  walkInOpen,
  walkInPriority,
  walkInSession,
  walkInSubmitting
}) => (
  <Modal
    open={walkInOpen}
    onClose={() => setWalkInOpen(false)}
    size="lg"
    title="Đăng ký Bệnh nhân Khám tại quầy (Walk-in)"
    description="Hệ thống tự động cấp Số thứ tự (STT) tiếp theo trong buổi khám."
  >
    <form onSubmit={handleCreateWalkIn} className="space-y-4">
      <Tabs
        activeId={walkInMode}
        onChange={(id) => setWalkInMode(id as 'EXISTING' | 'NEW')}
        items={[
          { id: 'EXISTING', label: 'Bệnh nhân đã có hồ sơ' },
          { id: 'NEW', label: 'Tạo hồ sơ bệnh nhân mới' },
        ]}
      />

      {walkInMode === 'EXISTING' ? (
        <div className="space-y-2.5">
          <Input
            label="Tìm bệnh nhân theo tên, mã BN hoặc SĐT"
            placeholder="Nhập từ khóa tìm kiếm..."
            value={patientSearch}
            onChange={(e) => setPatientSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Select
            label="Chọn bệnh nhân"
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            required
          >
            {patientResults.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.patientCode}] {p.fullName} — {p.phone || p.email}
              </option>
            ))}
          </Select>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Họ và tên"
            required
            placeholder="Nguyễn Văn A"
            value={newFullName}
            onChange={(e) => setNewFullName(e.target.value)}
          />
          <Input
            label="Số điện thoại"
            placeholder="090xxxxxxx"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
          />
          <Input
            label="Ngày sinh"
            type="date"
            value={newDob}
            onChange={(e) => setNewDob(e.target.value)}
          />
          <Select
            label="Giới tính"
            value={newGender}
            onChange={(e) => setNewGender(e.target.value as Gender)}
            options={[
              { value: 'MALE', label: 'Nam' },
              { value: 'FEMALE', label: 'Nữ' },
              { value: 'OTHER', label: 'Khác' },
            ]}
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-1">
          <Input
            label="Ngày khám"
            type="date"
            value={walkInDate}
            onChange={(e) => setWalkInDate(e.target.value)}
            required
          />
        </div>
        <div className="sm:col-span-2">
          <Select
            label="Bác sĩ & Chuyên khoa"
            value={walkInDoctorId}
            onChange={(e) => setWalkInDoctorId(e.target.value)}
            required
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title ? `${d.title} ` : ''}
                {d.fullName} — {d.department.name}
                {d.room ? ` (${d.room.name})` : ''}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
        <Select
          label="Buổi khám"
          value={walkInSession}
          onChange={(e) => setWalkInSession(e.target.value as SessionType)}
          options={[
            { value: 'MORNING', label: 'Buổi Sáng (07:30 - 11:30)' },
            { value: 'AFTERNOON', label: 'Buổi Chiều (13:30 - 17:00)' },
          ]}
        />
        <label className="flex items-center gap-2.5 p-3 mt-5 rounded-xl border border-rose-300 bg-rose-50/60 cursor-pointer">
          <input
            type="checkbox"
            checked={walkInPriority}
            onChange={(e) => setWalkInPriority(e.target.checked)}
            className="h-4 w-4 rounded text-rose-800 focus:ring-rose-500"
          />
          <span className="text-xs sm:text-sm font-bold text-rose-800">
            Đánh dấu Ưu tiên (Người cao tuổi / Cấp cứu / Trẻ nhỏ)
          </span>
        </label>
      </div>

      <Textarea
        label="Triệu chứng / Lý do đến khám"
        placeholder="Ví dụ: Sốt cao, ho khan 2 ngày..."
        value={walkInComplaint}
        onChange={(e) => setWalkInComplaint(e.target.value)}
      />

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="outline" onClick={() => setWalkInOpen(false)}>
          Hủy
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={walkInSubmitting}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Tiếp nhận & Cấp STT
        </Button>
      </div>
    </form>
  </Modal>
);
