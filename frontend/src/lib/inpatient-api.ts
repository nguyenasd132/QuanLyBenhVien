import { apiClient } from './api';
import type { MedicalOrderDto, MedicalOrderItemInput, ResponsibleNursesDto } from '@/types';

/** Nội trú hằng ngày — `/api/inpatient` */
export type Shift = 'MORNING' | 'AFTERNOON' | 'NIGHT';
export type DischargeOutcome = 'KHOI' | 'DO' | 'KHONG_DOI' | 'NANG_HON' | 'CHUYEN_VIEN' | 'TU_VONG';

export interface StaySummary {
  id: string;
  stayCode: string;
  status: 'ACTIVE' | 'DISCHARGED' | 'SETTLED';
  patientId: string;
  patientName: string;
  patientCode: string;
  patientPhone: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  allergies: Array<{ name?: string; allergen?: string; severity?: string }>;
  departmentId: string;
  departmentName: string;
  bedLabel: string | null;
  admittedAt: string;
  dischargedAt: string | null;
  daysInHospital: number;
  careLevel: number | null;
  bhytCoverageRate: number;
  bhytRouting: string | null;
  lastCareNoteAt: string | null;
  lastTreatmentSheetDate: string | null;
  treatmentSheetToday: boolean;
  hasDischargeSummary: boolean;
  dischargeSummarySigned: boolean;
}

export interface CareVitals {
  temperature?: number;
  heartRate?: number;
  bloodPressureSystolic?: number;
  bloodPressureDiastolic?: number;
  respiratoryRate?: number;
  spo2?: number;
}

export interface CareNote {
  id: string;
  shift: Shift;
  shiftLabel: string;
  recordedAt: string;
  careLevel: number | null;
  vitals: CareVitals;
  observations: string;
  nursingProblem: string | null;
  interventions: string | null;
  evaluation: string | null;
  authorName: string;
}

export interface TreatmentSheet {
  id: string;
  sheetDate: string;
  progress: string;
  orders: string;
  medications: Array<{ medicineName: string; dosage?: string; route?: string; frequency?: string }>;
  careLevel: number | null;
  diet: string | null;
  authorName: string;
  createdAt: string;
}

export interface DischargeSummary {
  id: string;
  summaryCode: string;
  stayId: string;
  stayCode: string | null;
  patientName: string | null;
  patientCode: string | null;
  departmentName: string | null;
  hospitalName: string;
  admittedAt: string | null;
  dischargeAt: string;
  admissionDiagnosis: string | null;
  dischargeDiagnosis: string;
  icdCode: string | null;
  treatmentSummary: string;
  procedures: string | null;
  conditionAtDischarge: string;
  outcome: DischargeOutcome;
  outcomeLabel: string;
  followUpInstructions: string | null;
  followUpDate: string | null;
  doctorName: string;
  signedAt: string | null;
  updatedAt: string;
}

export interface StayDetail extends StaySummary {
  admission: {
    diagnosis: string;
    icdCode: string | null;
    symptoms: string | null;
    clinicalNotes: string | null;
    treatmentPlan: string | null;
  } | null;
  careNotes: CareNote[];
  treatmentSheets: TreatmentSheet[];
  dischargeSummary: DischargeSummary | null;
  referrals: Array<{ id: string; referralCode: string; toFacilityName: string; issuedAt: string }>;
  careLevelLabels: Record<string, string>;
  shiftLabels: Record<Shift, string>;
  /** Y lệnh có cấu trúc của đợt điều trị (đang hiệu lực + 7 ngày gần nhất) */
  orders: MedicalOrderDto[];
  /** Điều dưỡng phụ trách người bệnh trong ca hiện tại (theo giường → buồng → phân công) */
  responsibleNurses: ResponsibleNursesDto;
}

export interface HandoverItem {
  stayId: string;
  stayCode: string;
  patientName: string;
  patientCode: string;
  bedLabel: string | null;
  careLevel: number | null;
  lastCareNoteAt: string | null;
  note: string;
}

export interface Handover {
  id: string;
  departmentId: string;
  departmentName: string;
  shiftDate: string;
  shift: Shift;
  shiftLabel: string;
  fromUserId: string;
  fromName: string;
  toUserId: string | null;
  toName: string | null;
  items: HandoverItem[];
  generalNotes: string | null;
  acknowledgedAt: string | null;
  createdAt: string;
}

export interface HandoverList {
  departmentId: string;
  departmentName: string;
  currentShift: { shift: Shift; shiftDate: string; label: string };
  handovers: Handover[];
}

export const inpatientApi = {
  listStays: (params?: { departmentId?: string; status?: string; search?: string }) =>
    apiClient.get<StaySummary[]>('/inpatient/stays', params),
  getStay: (id: string) => apiClient.get<StayDetail>(`/inpatient/stays/${id}`),
  setCareLevel: (id: string, careLevel: number, reason?: string) =>
    apiClient.put<StayDetail>(`/inpatient/stays/${id}/care-level`, { careLevel, reason }),
  addCareNote: (
    id: string,
    payload: {
      shift?: Shift;
      careLevel?: number;
      vitals?: CareVitals;
      observations: string;
      nursingProblem?: string | null;
      interventions?: string | null;
      evaluation?: string | null;
    }
  ) => apiClient.post<StayDetail>(`/inpatient/stays/${id}/care-notes`, payload),
  listHandovers: (params?: { departmentId?: string; date?: string }) =>
    apiClient.get<HandoverList>('/inpatient/handovers', params),
  listHandoverNurses: () =>
    apiClient.get<Array<{ userId: string; nurseCode: string; fullName: string; sameDepartment: boolean }>>(
      '/inpatient/handovers/nurses'
    ),
  createHandover: (payload: {
    departmentId?: string;
    shiftDate?: string;
    shift?: Shift;
    toUserId?: string | null;
    generalNotes?: string | null;
    notes?: Record<string, string>;
  }) => apiClient.post<Handover>('/inpatient/handovers', payload),
  acknowledgeHandover: (id: string) => apiClient.post<Handover>(`/inpatient/handovers/${id}/acknowledge`, {}),
  addTreatmentSheet: (
    id: string,
    payload: {
      sheetDate?: string;
      progress: string;
      orders?: string;
      orderItems?: MedicalOrderItemInput[];
      medications?: TreatmentSheet['medications'];
      careLevel?: number;
      diet?: string | null;
    }
  ) => apiClient.post<StayDetail>(`/inpatient/stays/${id}/treatment-sheets`, payload),
  saveDischargeSummary: (
    id: string,
    payload: {
      admissionDiagnosis?: string | null;
      dischargeDiagnosis: string;
      icdCode?: string | null;
      treatmentSummary: string;
      procedures?: string | null;
      conditionAtDischarge: string;
      outcome?: DischargeOutcome;
      followUpInstructions?: string | null;
      followUpDate?: string | null;
      sign?: boolean;
    }
  ) => apiClient.put<StayDetail>(`/inpatient/stays/${id}/discharge-summary`, payload),
  myDischargeSummaries: () => apiClient.get<DischargeSummary[]>('/inpatient/my/discharge-summaries'),
};

export const CARE_LEVEL_SHORT: Record<number, string> = { 1: 'Cấp I', 2: 'Cấp II', 3: 'Cấp III' };
export const SHIFT_OPTIONS: Array<{ value: Shift; label: string }> = [
  { value: 'MORNING', label: 'Ca sáng (7h–14h)' },
  { value: 'AFTERNOON', label: 'Ca chiều (14h–21h)' },
  { value: 'NIGHT', label: 'Ca đêm (21h–7h)' },
];
export const OUTCOME_OPTIONS: Array<{ value: DischargeOutcome; label: string }> = [
  { value: 'KHOI', label: 'Khỏi' },
  { value: 'DO', label: 'Đỡ, giảm' },
  { value: 'KHONG_DOI', label: 'Không thay đổi' },
  { value: 'NANG_HON', label: 'Nặng hơn' },
  { value: 'CHUYEN_VIEN', label: 'Chuyển viện' },
  { value: 'TU_VONG', label: 'Tử vong' },
];
