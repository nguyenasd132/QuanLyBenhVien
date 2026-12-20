import React from 'react';
import { Alert, Button, Modal, Select, Textarea } from '@/components/ui';
import type { AdmissionOrderDto, AdmissionPriority, DepartmentBedStatsDto, PatientSummaryDto } from '@/types';
import { BedDouble, Send } from 'lucide-react';

interface FinishExamModalProps {
  admissionDeptId: string;
  admissionPriority: AdmissionPriority;
  admissionReason: string;
  admissionRequired: boolean;
  existingAdmission: AdmissionOrderDto | null;
  existingRecordId: string | null;
  finishExamModalOpen: boolean;
  handleSaveOrPublish: (publish: boolean) => Promise<void>;
  handleUpdatePublishedAdmission: () => Promise<void>;
  inpatientDepts: DepartmentBedStatsDto[];
  patient: PatientSummaryDto;
  publishing: boolean;
  recordStatus: "DRAFT" | "PUBLISHED" | null;
  setAdmissionDeptId: React.Dispatch<React.SetStateAction<string>>;
  setAdmissionPriority: React.Dispatch<React.SetStateAction<AdmissionPriority>>;
  setAdmissionReason: React.Dispatch<React.SetStateAction<string>>;
  setAdmissionRequired: React.Dispatch<React.SetStateAction<boolean>>;
  setFinishExamModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  updatingAdmission: boolean;
}

/** Kết thúc ca khám, gửi kết quả và chỉ định nhập viện nếu cần. */
export const FinishExamModal: React.FC<FinishExamModalProps> = ({
  admissionDeptId,
  admissionPriority,
  admissionReason,
  admissionRequired,
  existingAdmission,
  existingRecordId,
  finishExamModalOpen,
  handleSaveOrPublish,
  handleUpdatePublishedAdmission,
  inpatientDepts,
  patient,
  publishing,
  recordStatus,
  setAdmissionDeptId,
  setAdmissionPriority,
  setAdmissionReason,
  setAdmissionRequired,
  setFinishExamModalOpen,
  updatingAdmission
}) => (
  <Modal
    open={finishExamModalOpen}
    onClose={() => setFinishExamModalOpen(false)}
    title="Kết thúc ca khám & Chỉ định nhập viện"
    description={`Bệnh nhân: ${patient.fullName} (${patient.patientCode})`}
    size="lg"
  >
    <div className="space-y-4">
      <Alert variant="info" title="Hoàn tất ca khám & Gửi kết quả">
        Khi xác nhận, hệ thống sẽ ký số bệnh án, tự động tạo hóa đơn thanh toán và gửi thông báo
        kết quả khám + hóa đơn tới tài khoản bệnh nhân.
      </Alert>

      <div className="space-y-2.5">
        <label className="block text-xs font-bold text-slate-800">
          Hướng xử trí sau khám (Chỉ định nhập viện):
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setAdmissionRequired(false)}
            className={`p-3 rounded-xl border text-left transition-all ${
              !admissionRequired
                ? 'bg-[#DCEAFB] border-[#1D5BB8] ring-1 ring-[#1D5BB8]/30'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="text-xs font-extrabold text-slate-900">
              Điều trị ngoại trú (Về nhà)
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Bệnh nhân nhận kết quả, thanh toán hóa đơn và dùng thuốc theo đơn.
            </p>
          </button>
          <button
            type="button"
            onClick={() => setAdmissionRequired(true)}
            className={`p-3 rounded-xl border text-left transition-all ${
              admissionRequired
                ? 'bg-amber-50 border-amber-500 ring-1 ring-amber-300'
                : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
              <BedDouble className="h-4 w-4 text-amber-700" />
              Chỉ định nhập viện nội trú
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Chuyển lệnh xếp giường bệnh tới Điều dưỡng &amp; theo dõi nội trú.
            </p>
          </button>
        </div>
      </div>

      {admissionRequired && existingAdmission?.status !== 'ASSIGNED' && (
        <div className="space-y-3 p-4 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Khoa nội trú tiếp nhận"
              value={admissionDeptId}
              onChange={(e) => setAdmissionDeptId(e.target.value)}
            >
              {inpatientDepts.map((d) => (
                <option key={d.departmentId} value={d.departmentId}>
                  {d.departmentName} —{' '}
                  {d.total > 0
                    ? `Còn ${d.available}/${d.total} giường trống`
                    : 'Chưa cấu hình giường'}
                </option>
              ))}
            </Select>

            <Select
              label="Mức độ ưu tiên"
              value={admissionPriority}
              onChange={(e) => setAdmissionPriority(e.target.value as AdmissionPriority)}
              options={[
                { value: 'NORMAL', label: 'Thông thường (Theo dõi nội trú)' },
                { value: 'URGENT', label: 'Khẩn cấp / Theo dõi sát' },
              ]}
            />
          </div>

          <Textarea
            label="Lý do chỉ định nhập viện & Lưu ý bàn giao điều dưỡng"
            placeholder="Ví dụ: Cần truyền dịch, theo dõi sát dấu hiệu sinh tồn..."
            value={admissionReason}
            onChange={(e) => setAdmissionReason(e.target.value)}
          />
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <Button
          type="button"
          variant="outline"
          onClick={() => setFinishExamModalOpen(false)}
        >
          Hủy
        </Button>
        {recordStatus === 'PUBLISHED' && existingRecordId ? (
          <Button
            type="button"
            variant="primary"
            loading={updatingAdmission}
            leftIcon={<BedDouble className="h-4 w-4" />}
            onClick={async () => {
              await handleUpdatePublishedAdmission();
              setFinishExamModalOpen(false);
            }}
          >
            Cập nhật chỉ định nhập viện
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            loading={publishing}
            leftIcon={<Send className="h-4 w-4" />}
            onClick={() => void handleSaveOrPublish(true)}
          >
            Xác nhận kết thúc ca khám
          </Button>
        )}
      </div>
    </div>
  </Modal>
);
