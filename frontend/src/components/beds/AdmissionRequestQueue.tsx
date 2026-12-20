import React from 'react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@/components/ui';
import type { AdmissionRequestDto } from '@/types';
import { BedDouble, ClipboardCheck, Sparkles, XCircle } from 'lucide-react';
import type { AdmissionQueueTab } from '@/components/beds/wardTypes';

interface AdmissionRequestQueueProps {
  admissionRequests: AdmissionRequestDto[];
  admissionTab: AdmissionQueueTab;
  assigningRequestId: string | null;
  deptAvailMap: Map<string, number>;
  filteredAdmissionRequests: AdmissionRequestDto[];
  handleAutoAssignAdmissionRequest: (req: AdmissionRequestDto) => Promise<void>;
  pendingAdmissionCount: number;
  setAdmissionTab: React.Dispatch<React.SetStateAction<AdmissionQueueTab>>;
  setCancelReason: React.Dispatch<React.SetStateAction<string>>;
  setCancelReq: React.Dispatch<React.SetStateAction<AdmissionRequestDto | null>>;
  setManualAssignDeptId: React.Dispatch<React.SetStateAction<string>>;
  setManualAssignNotes: React.Dispatch<React.SetStateAction<string>>;
  setManualAssignReq: React.Dispatch<React.SetStateAction<AdmissionRequestDto | null>>;
  urgentPendingCount: number;
}

/** Hàng chờ chỉ định nhập viện từ bác sĩ. */
export const AdmissionRequestQueue: React.FC<AdmissionRequestQueueProps> = ({
  admissionRequests,
  admissionTab,
  assigningRequestId,
  deptAvailMap,
  filteredAdmissionRequests,
  handleAutoAssignAdmissionRequest,
  pendingAdmissionCount,
  setAdmissionTab,
  setCancelReason,
  setCancelReq,
  setManualAssignDeptId,
  setManualAssignNotes,
  setManualAssignReq,
  urgentPendingCount
}) => (
  <Card className="border-[#9EC0EC] overflow-hidden" data-testid="admission-requests-panel">
    <CardHeader className="bg-[#EDF3FB] py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="h-9 w-9 rounded-xl bg-[#1D5BB8] text-white flex items-center justify-center shrink-0">
          <ClipboardCheck className="h-4.5 w-4.5" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-sm sm:text-base">
              Chỉ định nhập viện từ Bác sĩ
            </CardTitle>
            <Badge variant={pendingAdmissionCount > 0 ? 'amber' : 'emerald'} size="sm">
              {pendingAdmissionCount} chờ xếp phòng
            </Badge>
            {urgentPendingCount > 0 && (
              <Badge variant="rose" size="sm" dot pulse>
                {urgentPendingCount} khẩn cấp
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            Xác nhận xếp phòng tự động đúng chuyên khoa hoặc chọn giường thủ công trên sơ đồ.
          </p>
        </div>
      </div>
  
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'PENDING', label: `Chờ xếp phòng (${pendingAdmissionCount})` },
            { id: 'ASSIGNED', label: 'Đã xếp phòng' },
            { id: 'ALL', label: `Tất cả (${admissionRequests.length})` },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setAdmissionTab(tabItem.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              admissionTab === tabItem.id
                ? 'bg-[#1D5BB8] border-[#1D5BB8] text-white'
                : 'bg-white border-[#C7D6EA] text-slate-700 hover:bg-[#DCEAFB]/60'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>
    </CardHeader>
  
    <CardContent className="p-4">
      {filteredAdmissionRequests.length === 0 ? (
        <p className="text-xs text-slate-600 text-center py-2">
          {admissionTab === 'PENDING'
            ? 'Hiện không có chỉ định nhập viện nào đang chờ xếp phòng.'
            : 'Không có hồ sơ chỉ định nhập viện trong mục này.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredAdmissionRequests.map((req) => {
            const isPending = req.admission.status === 'PENDING';
            const isAssigned = req.admission.status === 'ASSIGNED';
            const isUrgent = req.admission.priority === 'URGENT';
            const deptAvail = deptAvailMap.get(req.admission.departmentId);
  
            return (
              <div
                key={req.recordId}
                data-testid={`admission-req-${req.recordCode}`}
                className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 ${
                  isPending && isUrgent
                    ? 'bg-rose-50/50 border-rose-300'
                    : isPending
                      ? 'bg-white border-[#9EC0EC]'
                      : isAssigned
                        ? 'bg-emerald-50/40 border-emerald-300'
                        : 'bg-slate-50 border-slate-300'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isUrgent ? (
                        <Badge variant="rose" size="sm" dot pulse>
                          Khẩn cấp
                        </Badge>
                      ) : (
                        <Badge variant="blue" size="sm">
                          Thường
                        </Badge>
                      )}
                      <span className="font-bold text-sm text-slate-900">
                        {req.patientName}
                      </span>
                      <span className="font-mono text-xs text-slate-600">
                        ({req.patientCode})
                      </span>
                    </div>
                    <Badge
                      variant={isPending ? 'amber' : isAssigned ? 'emerald' : 'slate'}
                      size="sm"
                    >
                      {isPending
                        ? 'Chờ xếp phòng'
                        : isAssigned
                          ? `Đã xếp ${req.admission.assignedBedNumber || 'giường'}`
                          : 'Đã hủy'}
                    </Badge>
                  </div>
  
                  <p className="text-xs text-slate-800">
                    <strong>Chẩn đoán:</strong> {req.diagnosis}
                    {req.icdCode ? ` (${req.icdCode})` : ''}
                  </p>
  
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span>
                      <strong>Khoa chỉ định:</strong>{' '}
                      <span className="text-[#1D5BB8] font-semibold">
                        {req.admission.departmentName || 'Nội trú'}
                      </span>
                      {deptAvail !== undefined && ` (${deptAvail} giường trống)`}
                    </span>
                    <span>
                      <strong>Bác sĩ:</strong> {req.doctorName}
                    </span>
                  </div>
  
                  {req.admission.reason && (
                    <p className="text-xs text-slate-600 bg-[#EDF3FB] border border-[#C7D6EA] rounded-xl px-2.5 py-1.5">
                      Lý do: {req.admission.reason}
                    </p>
                  )}
  
                  {isAssigned && req.admission.assignedBedNumber && (
                    <p className="text-xs text-emerald-800 font-semibold">
                      Phòng {req.admission.assignedRoomName} • Giường{' '}
                      {req.admission.assignedBedNumber} (
                      {req.admission.assignmentMode === 'AUTO' ? 'Xếp tự động' : 'Xếp thủ công'}
                      {req.admission.assignedByName
                        ? ` bởi ${req.admission.assignedByName}`
                        : ''}
                      )
                    </p>
                  )}
                </div>
  
                {isPending && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#C7D6EA]">
                    <Button
                      variant="primary"
                      size="xs"
                      loading={assigningRequestId === req.recordId}
                      leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                      onClick={() => void handleAutoAssignAdmissionRequest(req)}
                    >
                      Xếp tự động (đúng khoa)
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      leftIcon={<BedDouble className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setManualAssignReq(req);
                        setManualAssignDeptId(req.admission.departmentId);
                        setManualAssignNotes(req.admission.reason || req.diagnosis || '');
                      }}
                    >
                      Chọn giường thủ công
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      leftIcon={<XCircle className="h-3.5 w-3.5 text-rose-600" />}
                      onClick={() => {
                        setCancelReq(req);
                        setCancelReason('');
                      }}
                    >
                      Hủy
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </CardContent>
  </Card>
);
