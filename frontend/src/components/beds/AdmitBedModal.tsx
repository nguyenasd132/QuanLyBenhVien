import React from 'react';
import { Badge, Button, Input, Modal, Select, Textarea } from '@/components/ui';
import { fuzzyMatchPatient } from '@/lib/fuzzy';
import type { BedDto, PatientSummaryDto } from '@/types';
import { Search } from 'lucide-react';

interface AdmitBedModalProps {
  admitBed: BedDto | null;
  admitNotes: string;
  handleAdmit: (e: React.FormEvent) => Promise<void>;
  patients: PatientSummaryDto[];
  patientSearch: string;
  selectedPatientId: string;
  setAdmitBed: React.Dispatch<React.SetStateAction<BedDto | null>>;
  setAdmitNotes: React.Dispatch<React.SetStateAction<string>>;
  setAdmitRecordId: React.Dispatch<React.SetStateAction<string | undefined>>;
  setPatientSearch: React.Dispatch<React.SetStateAction<string>>;
  setSelectedPatientId: React.Dispatch<React.SetStateAction<string>>;
  submitting: boolean;
}

/** Xếp bệnh nhân vào giường đã chọn (tìm kiếm mờ + chọn bệnh nhân). */
export const AdmitBedModal: React.FC<AdmitBedModalProps> = ({
  admitBed,
  admitNotes,
  handleAdmit,
  patients,
  patientSearch,
  selectedPatientId,
  setAdmitBed,
  setAdmitNotes,
  setAdmitRecordId,
  setPatientSearch,
  setSelectedPatientId,
  submitting
}) => (
  <Modal
    open={Boolean(admitBed)}
    onClose={() => {
      setAdmitBed(null);
      setAdmitRecordId(undefined);
    }}
    title={`Tiếp nhận Bệnh nhân vào Giường ${admitBed?.bedNumber || ''}`}
    description={admitBed ? `${admitBed.roomName} • ${admitBed.departmentName}` : undefined}
    size="lg"
  >
    <form onSubmit={handleAdmit} className="space-y-4">
      <div>
        <Input
          label="Tìm bệnh nhân"
          placeholder="Nhập tên, mã BN hoặc SĐT..."
          value={patientSearch}
          onChange={(e) => setPatientSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
        <p className="text-xs text-slate-600 mt-1">
          Hỗ trợ tìm mờ không dấu, mã BN, SĐT hoặc viết tắt (VD: 8251, hoang nam, phn, hoang nma)
        </p>
      </div>
  
      {/* Interactive fuzzy-ranked clickable patient cards */}
      <div className="max-h-48 overflow-y-auto scrollbar-thin rounded-xl border border-[#C7D6EA] bg-[#F8FAFD] p-2 space-y-1.5">
        {patients.length === 0 ? (
          <p className="text-xs text-slate-600 text-center py-3">
            Không tìm thấy bệnh nhân chưa xếp giường khớp từ khóa.
          </p>
        ) : (
          patients.slice(0, 12).map((p) => {
            const match = patientSearch.trim() ? fuzzyMatchPatient(p, patientSearch) : null;
            const isChosen = p.id === selectedPatientId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPatientId(p.id)}
                className={`w-full text-left px-3 py-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                  isChosen
                    ? 'bg-[#DCEAFB] border-[#1D5BB8] shadow-sm'
                    : 'bg-white border-[#C7D6EA] hover:bg-[#EDF3FB]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-[#15458E]">
                      {p.patientCode}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {p.fullName}
                    </span>
                    {p.allergies && p.allergies.length > 0 && (
                      <Badge variant="rose" size="sm">
                        Dị ứng: {p.allergies[0].name}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 truncate">
                    {p.phone || p.email}
                    {p.insuranceNumber ? ` • BHYT: ${p.insuranceNumber}` : ''}
                  </p>
                </div>
                {match?.reason && (
                  <Badge variant="blue" size="sm">
                    {match.reason}
                  </Badge>
                )}
              </button>
            );
          })
        )}
      </div>
  
      {/* Synchronized accessible Select (also supports standard E2E selection assertions) */}
      <Select
        label="Chọn bệnh nhân nhập viện"
        value={selectedPatientId}
        onChange={(e) => setSelectedPatientId(e.target.value)}
        required
      >
        {patients.map((p) => (
          <option key={p.id} value={p.id}>
            [{p.patientCode}] {p.fullName} — {p.phone || p.email}
          </option>
        ))}
      </Select>
  
      <Textarea
        label="Ghi chú nhập viện / Chẩn đoán theo dõi"
        placeholder="Ví dụ: Theo dõi sốt xuất huyết ngày 3..."
        value={admitNotes}
        onChange={(e) => setAdmitNotes(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          onClick={() => {
            setAdmitBed(null);
            setAdmitRecordId(undefined);
          }}
        >
          Hủy
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={submitting}
          disabled={!selectedPatientId}
        >
          Xác nhận xếp giường
        </Button>
      </div>
    </form>
  </Modal>
);
