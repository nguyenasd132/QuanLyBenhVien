import React from 'react';
import { Button, Modal, Select, Spinner, Textarea } from '@/components/ui';
import type { AdmissionRequestDto, BedDto, BedStatus, NurseBedsResponseDto } from '@/types';
import type { ViewMode } from '@/components/beds/wardTypes';

interface AssignAdmissionModalProps {
  data: NurseBedsResponseDto | null;
  handleManualAssignSubmit: (e: React.FormEvent) => Promise<void>;
  loadingManualBeds: boolean;
  manualAssignBedId: string;
  manualAssignBeds: BedDto[];
  manualAssignDeptId: string;
  manualAssignNotes: string;
  manualAssignReq: AdmissionRequestDto | null;
  setManualAssignBedId: React.Dispatch<React.SetStateAction<string>>;
  setManualAssignDeptId: React.Dispatch<React.SetStateAction<string>>;
  setManualAssignNotes: React.Dispatch<React.SetStateAction<string>>;
  setManualAssignReq: React.Dispatch<React.SetStateAction<AdmissionRequestDto | null>>;
  setPendingManualRequest: React.Dispatch<React.SetStateAction<AdmissionRequestDto | null>>;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  setSelectedDepartmentId: React.Dispatch<React.SetStateAction<string>>;
  setSelectedRoomId: React.Dispatch<React.SetStateAction<string | null>>;
  setStatusFilter: React.Dispatch<React.SetStateAction<BedStatus | "ALL">>;
  setViewMode: React.Dispatch<React.SetStateAction<ViewMode>>;
  submitting: boolean;
}

/** Xếp giường thủ công cho chỉ định nhập viện của bác sĩ. */
export const AssignAdmissionModal: React.FC<AssignAdmissionModalProps> = ({
  data,
  handleManualAssignSubmit,
  loadingManualBeds,
  manualAssignBedId,
  manualAssignBeds,
  manualAssignDeptId,
  manualAssignNotes,
  manualAssignReq,
  setManualAssignBedId,
  setManualAssignDeptId,
  setManualAssignNotes,
  setManualAssignReq,
  setPendingManualRequest,
  setSearchQuery,
  setSelectedDepartmentId,
  setSelectedRoomId,
  setStatusFilter,
  setViewMode,
  submitting
}) => (
  <Modal
    open={Boolean(manualAssignReq)}
    onClose={() => setManualAssignReq(null)}
    title={`Chọn giường thủ công cho ${manualAssignReq?.patientName || ''}`}
    description={
      manualAssignReq
        ? `${manualAssignReq.patientCode} • Khoa chỉ định: ${manualAssignReq.admission.departmentName}`
        : undefined
    }
    size="lg"
  >
    {manualAssignReq && (
      <form onSubmit={handleManualAssignSubmit} className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] text-xs">
          <span>
            Hoặc bật chế độ chọn trực tiếp trên sơ đồ phòng bệnh để quan sát vị trí giường.
          </span>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => {
              const req = manualAssignReq;
              setPendingManualRequest(req);
              setManualAssignReq(null);
              setViewMode('FLOOR_PLAN');
              setStatusFilter('ALL');
              setSearchQuery('');
              setSelectedDepartmentId(req.admission.departmentId);
              setSelectedRoomId(null);
            }}
          >
            Chọn trực tiếp trên sơ đồ
          </Button>
        </div>
  
        <Select
          label="Khoa nội trú"
          value={manualAssignDeptId}
          onChange={(e) => setManualAssignDeptId(e.target.value)}
        >
          {data?.byDepartment.map((d) => (
            <option key={d.departmentId} value={d.departmentId}>
              {d.departmentName} ({d.available} trống / {d.total})
            </option>
          ))}
        </Select>
  
        {loadingManualBeds ? (
          <Spinner label="Đang tải danh sách giường trống..." />
        ) : (
          <Select
            label="Chọn giường trống"
            value={manualAssignBedId}
            onChange={(e) => setManualAssignBedId(e.target.value)}
            required
          >
            {manualAssignBeds.map((b) => (
              <option key={b.id} value={b.id}>
                {b.roomName} ({b.floor || b.departmentName}) — Giường {b.bedNumber}
              </option>
            ))}
          </Select>
        )}
  
        <Textarea
          label="Ghi chú xếp phòng"
          value={manualAssignNotes}
          onChange={(e) => setManualAssignNotes(e.target.value)}
        />
  
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setManualAssignReq(null)}>
            Hủy
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            disabled={!manualAssignBedId}
          >
            Xác nhận xếp giường
          </Button>
        </div>
      </form>
    )}
  </Modal>
);
