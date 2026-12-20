import React from 'react';
import { Button, DatePickerCalendar, Modal, Select, Textarea } from '@/components/ui';
import { formatDateVN, formatQueueNumber, getSessionShortLabel, getTodayISODate } from '@/lib/format';
import type { AppointmentDto, DoctorDto, PatientSummaryDto, ScheduleAvailabilityDto, SessionType } from '@/types';
import { CheckCircle2 } from 'lucide-react';

interface ReferralModalProps {
  doctorsList: DoctorDto[];
  followUpOpen: boolean;
  fuAvailability: ScheduleAvailabilityDto[];
  fuComplaint: string;
  fuDate: string;
  fuDoctorId: string;
  fuIssued: AppointmentDto | null;
  fuSession: SessionType;
  fuSubmitting: boolean;
  handleBookFollowUp: (e: React.FormEvent) => Promise<void>;
  patient: PatientSummaryDto;
  setFollowUpOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setFuComplaint: React.Dispatch<React.SetStateAction<string>>;
  setFuDate: React.Dispatch<React.SetStateAction<string>>;
  setFuDoctorId: React.Dispatch<React.SetStateAction<string>>;
  setFuSession: React.Dispatch<React.SetStateAction<SessionType>>;
}

/** Chuyển chuyên khoa: chọn bác sĩ, ngày và buổi khám, cấp STT mới. */
export const ReferralModal: React.FC<ReferralModalProps> = ({
  doctorsList,
  followUpOpen,
  fuAvailability,
  fuComplaint,
  fuDate,
  fuDoctorId,
  fuIssued,
  fuSession,
  fuSubmitting,
  handleBookFollowUp,
  patient,
  setFollowUpOpen,
  setFuComplaint,
  setFuDate,
  setFuDoctorId,
  setFuSession
}) => (
  <Modal
    open={followUpOpen}
    onClose={() => setFollowUpOpen(false)}
    title="Chuyển chuyên khoa"
    description={`Bệnh nhân: ${patient.fullName} (${patient.patientCode})`}
  >
    {fuIssued ? (
      <div className="space-y-4">
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-center space-y-2">
          <CheckCircle2 className="h-10 w-10 text-emerald-700 mx-auto" />
          <p className="text-sm font-bold text-emerald-900">
            Đã chuyển chuyên khoa & cấp Số thứ tự thành công!
          </p>
          <div className="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-white border border-emerald-300">
            <span className="text-2xl font-extrabold text-[#1D5BB8]">
              {formatQueueNumber(fuIssued.queueNumber)}
            </span>
            <div className="text-left text-xs text-slate-600">
              <p className="font-bold text-slate-900">{fuIssued.doctorName}</p>
              <p>
                {formatDateVN(fuIssued.appointmentDate)} •{' '}
                {getSessionShortLabel(fuIssued.session)} ({fuIssued.estimatedTime})
              </p>
              <p>Mã hẹn: {fuIssued.appointmentCode}</p>
            </div>
          </div>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => setFollowUpOpen(false)}>
            Đóng
          </Button>
        </div>
      </div>
    ) : (
      <form onSubmit={handleBookFollowUp} className="space-y-4">
        <Select
          label="Bác sĩ & Chuyên khoa chuyển đến"
          value={fuDoctorId}
          onChange={(e) => setFuDoctorId(e.target.value)}
        >
          {doctorsList.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {doc.title ? `${doc.title} ` : ''}
              {doc.fullName} — {doc.department.name}
              {doc.room ? ` (${doc.room.name})` : ''}
            </option>
          ))}
        </Select>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <DatePickerCalendar
            label="Ngày khám chuyên khoa"
            minDate={getTodayISODate()}
            value={fuDate}
            onChange={(iso) => setFuDate(iso)}
            required
          />
          <Select
            label="Buổi khám"
            value={fuSession}
            onChange={(e) => setFuSession(e.target.value as SessionType)}
            options={[
              { value: 'MORNING', label: 'Buổi Sáng (07:30 - 11:30)' },
              { value: 'AFTERNOON', label: 'Buổi Chiều (13:30 - 17:00)' },
            ]}
          />
        </div>

        {fuAvailability.length > 0 ? (
          <div className="p-3 rounded-xl bg-[#DCEAFB] border border-[#9EC0EC] text-xs text-[#15458E]">
            Còn <strong>{fuAvailability[0].remainingSlots}</strong>/{fuAvailability[0].maxPatients}{' '}
            lượt • STT dự kiến tiếp theo:{' '}
            <strong>{formatQueueNumber(fuAvailability[0].nextQueueNumber)}</strong> (khoảng{' '}
            {fuAvailability[0].estimatedTime})
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-800">
            Lưu ý: Hệ thống sẽ tự động mở hoặc kiểm tra lịch của bác sĩ trong buổi đã chọn.
          </div>
        )}

        <Textarea
          label="Lý do chuyển chuyên khoa"
          value={fuComplaint}
          onChange={(e) => setFuComplaint(e.target.value)}
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => setFollowUpOpen(false)}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={fuSubmitting}>
            Xác nhận chuyển khoa & Cấp STT
          </Button>
        </div>
      </form>
    )}
  </Modal>
);
