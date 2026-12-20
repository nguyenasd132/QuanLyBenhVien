import React from 'react';
import { AppointmentStatusBadge, Badge, BookingTypeBadge, Button, Card, EmptyState, Select, Spinner, Tabs } from '@/components/ui';
import { SearchCombobox, type SearchSuggestion } from '@/components/ui/SearchCombobox';
import { formatQueueNumber, getSessionShortLabel } from '@/lib/format';
import type { AppointmentDto, AppointmentStatus, SessionType } from '@/types';
import { Activity, AlertTriangle, HeartPulse, Send, ShieldAlert, Sparkles, UserCheck } from 'lucide-react';
import { NURSE_STAGE_BADGES } from '@/components/nurse/receptionConstants';

interface ReceptionPatientListProps {
  busyId: string | null;
  completedCount: number;
  handleCheckInRow: (apt: AppointmentDto) => Promise<void>;
  lanes: { items: AppointmentDto[]; id: string; title: string; hint: string; match: (a: AppointmentDto) => boolean; }[];
  loading: boolean;
  openTriageModal: (apt: AppointmentDto) => void;
  pagedAppointments: AppointmentDto[];
  PATIENT_PAGE_SIZE: 10;
  receptionSuggestions: SearchSuggestion[];
  renderLaneCard: (apt: AppointmentDto) => React.JSX.Element;
  safePatientPage: number;
  searchQuery: string;
  sentDirectionIds: Record<string, boolean>;
  sessionFilter: SessionType | "ALL";
  setDirectionApt: React.Dispatch<React.SetStateAction<AppointmentDto | null>>;
  setPatientPage: React.Dispatch<React.SetStateAction<number>>;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  setSessionFilter: React.Dispatch<React.SetStateAction<SessionType | "ALL">>;
  setStatusFilter: React.Dispatch<React.SetStateAction<"ALL" | AppointmentStatus>>;
  setViewMode: React.Dispatch<React.SetStateAction<"BOARD" | "LIST">>;
  setWalkInOpen: React.Dispatch<React.SetStateAction<boolean>>;
  sortedAppointments: AppointmentDto[];
  statusFilter: "ALL" | AppointmentStatus;
  totalPatientPages: number;
  viewMode: "BOARD" | "LIST";
}

/** Bộ lọc và danh sách bệnh nhân tiếp nhận (tối đa 10 người/trang). */
export const ReceptionPatientList: React.FC<ReceptionPatientListProps> = ({
  busyId,
  completedCount,
  handleCheckInRow,
  lanes,
  loading,
  openTriageModal,
  pagedAppointments,
  PATIENT_PAGE_SIZE,
  receptionSuggestions,
  renderLaneCard,
  safePatientPage,
  searchQuery,
  sentDirectionIds,
  sessionFilter,
  setDirectionApt,
  setPatientPage,
  setSearchQuery,
  setSessionFilter,
  setStatusFilter,
  setViewMode,
  setWalkInOpen,
  sortedAppointments,
  statusFilter,
  totalPatientPages,
  viewMode
}) => (
  <div className="space-y-3">
    <Card padding="sm" className="border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            activeId={sessionFilter}
            onChange={(id) => {
              setSessionFilter(id as 'ALL' | SessionType);
              setPatientPage(1);
            }}
            items={[
              { id: 'ALL', label: 'Cả ngày' },
              { id: 'MORNING', label: 'Buổi Sáng' },
              { id: 'AFTERNOON', label: 'Buổi Chiều' },
            ]}
          />
          <div className="w-48">
            <Select
              aria-label="Lọc theo trạng thái tiếp nhận"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | AppointmentStatus);
                setPatientPage(1);
              }}
              options={[
                { value: 'ALL', label: 'Tất cả trạng thái' },
                { value: 'BOOKED', label: 'Đã đặt lịch' },
                { value: 'CHECKED_IN', label: 'Đã check-in' },
                { value: 'IN_PROGRESS', label: 'Đang khám' },
                { value: 'COMPLETED', label: 'Hoàn thành' },
              ]}
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5 w-full lg:w-auto">
          <div className="w-full sm:w-72">
            <SearchCombobox
              placeholder="Tìm bệnh nhân, mã hẹn, SĐT..."
              value={searchQuery}
              onValueChange={(v) => {
                setSearchQuery(v);
                setPatientPage(1);
              }}
              suggestions={receptionSuggestions}
              onSelect={(item) => {
                setSearchQuery(item.id.split('|')[1] ?? item.title);
                setPatientPage(1);
              }}
            />
          </div>
          <div className="inline-flex rounded-xl border border-[#C7D6EA] bg-[#EDF3FB] p-1 shrink-0" role="group" aria-label="Kiểu hiển thị">
            {(
              [
                ['BOARD', 'Bảng luồng'],
                ['LIST', 'Danh sách'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={viewMode === id}
                onClick={() => setViewMode(id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  viewMode === id ? 'bg-white text-[#1D5BB8] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {viewMode === 'LIST' && (
            <span className="text-xs font-semibold text-slate-600 shrink-0 hidden sm:inline">
              Trang {safePatientPage}/{totalPatientPages} ({sortedAppointments.length} BN)
            </span>
          )}
        </div>
      </div>
    </Card>

    {/* Appointments List (max 10 per page) */}
    {loading ? (
      <Spinner label="Đang tải danh sách tiếp nhận..." />
    ) : sortedAppointments.length === 0 ? (
      <EmptyState
        title="Chưa có lịch hẹn nào"
        description="Không tìm thấy lượt khám phù hợp bộ lọc hiện tại."
        action={
          <Button variant="primary" onClick={() => setWalkInOpen(true)}>
            Tiếp nhận Walk-in mới
          </Button>
        }
      />
    ) : viewMode === 'BOARD' ? (
      <div className="space-y-2">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
          {lanes.map((lane) => (
            <section
              key={lane.id}
              aria-label={lane.title}
              className="rounded-2xl bg-[#EDF3FB] border border-[#C7D6EA] p-2.5 space-y-2"
            >
              <header className="flex items-baseline justify-between gap-2 px-1">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">{lane.title}</h3>
                <span className="text-sm font-extrabold text-[#1D5BB8]">{lane.items.length}</span>
              </header>
              <p className="px-1 text-[11px] text-slate-600 -mt-1">{lane.hint}</p>
              <div className="space-y-2 max-h-[calc(100vh-360px)] overflow-y-auto pr-0.5">
                {lane.items.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-4">Trống</p>
                ) : (
                  lane.items.map(renderLaneCard)
                )}
              </div>
            </section>
          ))}
        </div>
        {completedCount > 0 && (
          <p className="text-xs text-slate-600 px-1">
            {completedCount} lượt đã hoàn tất khám.{' '}
            <button type="button" className="text-[#1D5BB8] font-semibold" onClick={() => setViewMode('LIST')}>
              Xem trong danh sách
            </button>
          </p>
        )}
      </div>
    ) : (
      <div className="space-y-3">
        {pagedAppointments.map((apt) => (
          <Card key={apt.id} className="overflow-hidden">
            <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="h-12 w-12 rounded-xl bg-[#DCEAFB] text-[#1D5BB8] border border-[#9EC0EC] flex flex-col items-center justify-center shrink-0">
                  <span className="text-[10px] font-bold uppercase opacity-75">STT</span>
                  <span className="text-sm font-extrabold leading-none">
                    {formatQueueNumber(apt.queueNumber)}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm sm:text-base">
                      {apt.patientName}
                    </span>
                    <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                      {apt.patientCode}
                    </span>
                    <AppointmentStatusBadge status={apt.status} />
                    {apt.isPriority && (
                      <Badge variant="rose" size="sm">
                        <Sparkles className="h-3 w-3 mr-1" />
                        Ưu tiên
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1">
                    <span>Mã hẹn: {apt.appointmentCode}</span>
                    <span>
                      {apt.doctorName} ({apt.departmentName}
                      {apt.roomName ? ` • ${apt.roomName}` : ''})
                    </span>
                    <span>
                      {getSessionShortLabel(apt.session)} •{' '}
                      {apt.timeSlot ? `Khung giờ ${apt.timeSlot}` : apt.estimatedTime}
                    </span>
                    {apt.patientPhone && <span>SĐT: {apt.patientPhone}</span>}
                    <BookingTypeBadge type={apt.bookingType} />
                    {apt.clinicalStage && NURSE_STAGE_BADGES[apt.clinicalStage] && (
                      <Badge
                        variant={NURSE_STAGE_BADGES[apt.clinicalStage].variant}
                        size="sm"
                      >
                        {NURSE_STAGE_BADGES[apt.clinicalStage].label}
                      </Badge>
                    )}
                    {sentDirectionIds[apt.id] && (
                      <Badge variant="emerald" size="sm">
                        Đã gửi hướng dẫn phòng
                      </Badge>
                    )}
                  </div>

                  {/* Cảnh báo lâm sàng nổi bật (Von Restorff Effect) */}
                  {((typeof apt.nursingProcedure?.vitals?.temperature === 'number' &&
                    apt.nursingProcedure.vitals.temperature >= 38) ||
                    (apt.patientAllergies && apt.patientAllergies.length > 0)) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-xs">
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-700 shrink-0" />
                      {typeof apt.nursingProcedure?.vitals?.temperature === 'number' &&
                        apt.nursingProcedure.vitals.temperature >= 38 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-100 text-orange-900 border border-orange-300 font-bold">
                            <AlertTriangle className="h-3 w-3" />
                            Sốt {apt.nursingProcedure.vitals.temperature}°C
                          </span>
                        )}
                      {apt.patientAllergies && apt.patientAllergies.length > 0 && (
                        <span className="font-bold text-rose-800">
                          Dị ứng: {apt.patientAllergies.map((a) => a.name).join(', ')}
                        </span>
                      )}
                    </div>
                  )}

                  {apt.nursingProcedure && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] bg-emerald-50/70 text-emerald-800 border border-emerald-300 px-3 py-1.5 rounded-xl">
                      <HeartPulse className="h-3.5 w-3.5 text-emerald-700" />
                      <span>
                        HA: {apt.nursingProcedure.vitals.bloodPressureSystolic ?? '--'}/
                        {apt.nursingProcedure.vitals.bloodPressureDiastolic ?? '--'} mmHg • Mạch:{' '}
                        {apt.nursingProcedure.vitals.heartRate ?? '--'} bpm • Nhiệt độ:{' '}
                        {apt.nursingProcedure.vitals.temperature ?? '--'}°C • SpO2:{' '}
                        {apt.nursingProcedure.vitals.spo2 ?? '--'}%
                        {apt.nursingProcedure.vitals.bmi !== undefined
                          ? ` • BMI: ${apt.nursingProcedure.vitals.bmi}`
                          : ''}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
                {apt.status === 'BOOKED' && (
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<UserCheck className="h-4 w-4" />}
                    loading={busyId === apt.id}
                    onClick={() => void handleCheckInRow(apt)}
                  >
                    Check-in
                  </Button>
                )}
                <Button
                  variant={apt.hasNursingProcedure ? 'outline' : 'secondary'}
                  size="sm"
                  leftIcon={<Activity className="h-4 w-4" />}
                  onClick={() => openTriageModal(apt)}
                >
                  {apt.hasNursingProcedure ? 'Sửa sinh hiệu' : 'Đo sinh hiệu & BHYT'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Send className="h-4 w-4" />}
                  onClick={() => setDirectionApt(apt)}
                >
                  Gửi hướng dẫn phòng khám
                </Button>
              </div>
            </div>
          </Card>
        ))}

        {totalPatientPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 px-1">
            <span className="text-xs text-slate-600">
              Hiển thị {(safePatientPage - 1) * PATIENT_PAGE_SIZE + 1}–
              {Math.min(safePatientPage * PATIENT_PAGE_SIZE, sortedAppointments.length)} trên{' '}
              {sortedAppointments.length} bệnh nhân (tối đa 10 người/trang)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={safePatientPage <= 1}
                onClick={() => setPatientPage((p) => Math.max(1, p - 1))}
              >
                Trang trước
              </Button>
              {Array.from({ length: totalPatientPages }, (_, idx) => idx + 1).map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => setPatientPage(pageNum)}
                  className={`h-8 min-w-8 px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                    pageNum === safePatientPage
                      ? 'bg-[#1D5BB8] text-white border-[#1D5BB8]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pageNum}
                </button>
              ))}
              <Button
                variant="outline"
                size="sm"
                disabled={safePatientPage >= totalPatientPages}
                onClick={() => setPatientPage((p) => Math.min(totalPatientPages, p + 1))}
              >
                Trang sau
              </Button>
            </div>
          </div>
        )}
      </div>
    )}
  </div>
);
