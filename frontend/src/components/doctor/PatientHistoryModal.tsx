import React from 'react';
import { FileText } from 'lucide-react';
import { Badge, Modal } from '@/components/ui';
import { formatDateVN } from '@/lib/format';
import { stripHtmlPlain } from '@/lib/text';
import type { MedicalRecordDto } from '@/types';

interface PatientHistoryModalProps {
  open: boolean;
  onClose: () => void;
  patientName: string;
  patientCode: string;
  /** Các lần khám, đã sắp xếp từ mới nhất đến cũ nhất */
  records: MedicalRecordDto[];
  activeRecord: MedicalRecordDto | null;
  onSelectRecord: (recordId: string) => void;
}

/** Hồ sơ khám bệnh toàn viện của bệnh nhân (mới nhất -> cũ nhất, bất kể bác sĩ khám). */
export const PatientHistoryModal: React.FC<PatientHistoryModalProps> = ({
  open,
  onClose,
  patientName,
  patientCode,
  records,
  activeRecord,
  onSelectRecord
}) => (
  <Modal
    open={open}
    onClose={onClose}
    title={`Hồ sơ khám bệnh toàn viện — ${patientName}`}
    description={`Mã BN: ${patientCode} • Tổng cộng ${records.length} lần khám (sắp xếp từ mới nhất đến cũ nhất)`}
    size="xl"
  >
    {records.length === 0 ? (
      <div className="py-8 text-center text-sm text-slate-500">
        Bệnh nhân chưa có lịch sử khám bệnh nào tại bệnh viện.
      </div>
    ) : (
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 max-h-[70vh]">
        {/* Left list: Select any visit (newest -> oldest) */}
        <div className="md:col-span-5 space-y-2 overflow-y-auto max-h-[65vh] pr-1 scrollbar-thin">
          {records.map((rec, idx) => {
            const isSelected = activeRecord?.id === rec.id;
            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => onSelectRecord(rec.id)}
                className={`w-full text-left p-3 rounded-xl border transition-all space-y-1 ${
                  isSelected
                    ? 'bg-[#DCEAFB] border-[#1D5BB8] ring-1 ring-[#1D5BB8]/30 shadow-xs'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#1D5BB8]">
                    #{records.length - idx} • {formatDateVN(rec.appointmentDate)}
                  </span>
                  <Badge variant={rec.status === 'PUBLISHED' ? 'emerald' : 'amber'} size="sm">
                    {rec.status === 'PUBLISHED' ? 'Đã công bố' : 'Bản nháp'}
                  </Badge>
                </div>
                <p className="text-xs font-bold text-slate-900 line-clamp-1">
                  {rec.diagnosis || 'Chưa có chẩn đoán'}
                </p>
                <p className="text-[11px] text-slate-600">
                  {rec.departmentName} • BS. {rec.doctorName}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right detail pane */}
        <div className="md:col-span-7 overflow-y-auto max-h-[65vh] pr-1 scrollbar-thin">
          {activeRecord && (
            <div className="p-4 rounded-2xl border border-[#C7D6EA] bg-[#F8FBFF] space-y-3.5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#DCE6F5]">
                <div>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#1D5BB8]" />
                    <span className="font-mono font-bold text-[#1D5BB8]">
                      {activeRecord.recordCode}
                    </span>
                    {activeRecord.icdCode && (
                      <Badge variant="blue" size="sm">
                        ICD: {activeRecord.icdCode}
                      </Badge>
                    )}
                  </div>
                  <h4 className="text-sm font-extrabold text-slate-900 mt-1">
                    {activeRecord.diagnosis || 'Chưa cập nhật chẩn đoán'}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Ngày khám: {formatDateVN(activeRecord.appointmentDate)} • Khoa:{' '}
                    <strong>{activeRecord.departmentName}</strong> • Bác sĩ:{' '}
                    <strong>{activeRecord.doctorName}</strong>
                  </p>
                </div>
              </div>

              {activeRecord.symptoms && (
                <div>
                  <p className="font-bold text-slate-700 mb-0.5">
                    Triệu chứng &amp; Khám thực thể:
                  </p>
                  <p className="text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200 whitespace-pre-line">
                    {stripHtmlPlain(activeRecord.symptoms)}
                  </p>
                </div>
              )}

              {activeRecord.treatmentPlan && (
                <div>
                  <p className="font-bold text-slate-700 mb-0.5">Hướng điều trị &amp; Lời dặn:</p>
                  <p className="text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200 whitespace-pre-line">
                    {stripHtmlPlain(activeRecord.treatmentPlan)}
                  </p>
                </div>
              )}

              {activeRecord.specialtyResults?.labOrders &&
                activeRecord.specialtyResults.labOrders.length > 0 && (
                  <div>
                    <p className="font-bold text-slate-700 mb-1">
                      Cận lâm sàng ({activeRecord.specialtyResults.labOrders.length}):
                    </p>
                    <div className="space-y-1.5">
                      {activeRecord.specialtyResults.labOrders.map((lo, lIdx) => (
                        <div
                          key={lIdx}
                          className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-slate-800">{lo.testName}</span>
                          <Badge
                            variant={lo.status === 'COMPLETED' ? 'emerald' : 'amber'}
                            size="sm"
                          >
                            {lo.status === 'COMPLETED' ? 'Đã có KQ' : 'Đã chỉ định'}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {activeRecord.prescription &&
                activeRecord.prescription.items.length > 0 && (
                  <div>
                    <p className="font-bold text-slate-700 mb-1">
                      Đơn thuốc đã kê ({activeRecord.prescription.items.length} thuốc):
                    </p>
                    <div className="space-y-1">
                      {activeRecord.prescription.items.map((it, mIdx) => (
                        <div
                          key={mIdx}
                          className="p-2 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-1"
                        >
                          <span className="font-semibold text-slate-800">
                            {it.medicineName} ({it.quantity} {it.unit})
                          </span>
                          <span className="text-slate-500">
                            {it.dosage} • {it.instructions}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>
      </div>
    )}
  </Modal>
);
