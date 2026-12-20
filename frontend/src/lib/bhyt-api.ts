import { apiClient } from './api';

/** Tuyến BHYT & giấy chuyển tuyến — `/api/bhyt` */
export type VisitType = 'BHYT' | 'SERVICE';
export type BhytRouting = 'DANG_KY_BAN_DAU' | 'CHUYEN_TUYEN' | 'CAP_CUU' | 'TU_DEN' | 'BENH_HIEM';

export interface BhytBenefitPreview {
  routing: BhytRouting;
  routingLabel: string;
  level: string;
  levelLabel: string;
  cardRate: number;
  levelRate: number;
  effectiveRate: number;
  explanation: string;
}

export interface BhytPolicyDto {
  hospitalName: string;
  hospitalBhytCode: string;
  level: string;
  levelLabel: string;
  legalBasis: string;
  routings: Array<{ code: BhytRouting; label: string; outpatientRate: number; inpatientRate: number }>;
}

export interface ReferralDto {
  id: string;
  referralCode: string;
  direction: 'IN' | 'OUT';
  patientId: string;
  patientName: string | null;
  patientCode: string | null;
  documentNumber: string | null;
  fromFacilityCode: string | null;
  fromFacilityName: string;
  toFacilityCode: string | null;
  toFacilityName: string;
  issuedAt: string;
  validUntil: string;
  isValidToday: boolean;
  diagnosis: string;
  icdCode: string | null;
  reason: string | null;
  treatmentSummary: string | null;
  transportMode: string | null;
  isChronic: boolean;
  medicalRecordId: string | null;
  inpatientStayId: string | null;
  doctorName: string | null;
  createdAt: string;
}

export interface AppointmentRoutingDto {
  appointmentId: string;
  appointmentCode: string;
  appointmentDate: string;
  status: string;
  patientId: string;
  patientName: string;
  visitType: VisitType;
  bhytApplied: boolean;
  bhytRouting: BhytRouting | null;
  bhytRoutingLabel: string | null;
  bhytCardRate: number;
  bhytCoverageRate: number;
  card: {
    cardNumber: string;
    valid: boolean;
    coverageRate: number;
    message: string;
    validFrom: string | null;
    validTo: string | null;
  } | null;
  registeredFacilityCode: string | null;
  registeredFacilityName: string | null;
  registeredHere: boolean;
  referral: ReferralDto | null;
  savedIncomingReferrals: ReferralDto[];
  lockedByInvoices: string[];
  previews: BhytBenefitPreview[];
  policy: BhytPolicyDto;
}

export interface IncomingReferralPayload {
  documentNumber?: string | null;
  fromFacilityCode?: string | null;
  fromFacilityName: string;
  issuedAt: string;
  validUntil?: string;
  diagnosis: string;
  icdCode?: string | null;
  isChronic?: boolean;
}

export interface SetRoutingPayload {
  visitType: VisitType;
  routing?: BhytRouting;
  referral?: IncomingReferralPayload;
  referralId?: string;
  registeredFacilityCode?: string | null;
  registeredFacilityName?: string | null;
  note?: string | null;
}

export interface OutgoingReferralPayload {
  medicalRecordId?: string;
  inpatientStayId?: string;
  toFacilityCode?: string | null;
  toFacilityName: string;
  reason: string;
  treatmentSummary?: string | null;
  diagnosis?: string | null;
  icdCode?: string | null;
  transportMode?: string | null;
  isChronic?: boolean;
  validUntil?: string;
}

export const bhytApi = {
  getPolicy: () => apiClient.get<BhytPolicyDto>('/bhyt/policy'),
  getRouting: (appointmentId: string) =>
    apiClient.get<AppointmentRoutingDto>(`/bhyt/appointments/${appointmentId}/routing`),
  setRouting: (appointmentId: string, payload: SetRoutingPayload) =>
    apiClient.put<AppointmentRoutingDto>(`/bhyt/appointments/${appointmentId}/routing`, payload),
  createOutgoingReferral: (payload: OutgoingReferralPayload) =>
    apiClient.post<ReferralDto>('/bhyt/referrals/outgoing', payload),
  listReferrals: (params?: { patientId?: string; direction?: 'IN' | 'OUT' }) =>
    apiClient.get<ReferralDto[]>('/bhyt/referrals', params),
  myReferrals: () => apiClient.get<ReferralDto[]>('/bhyt/referrals/mine'),
  getReferral: (id: string) => apiClient.get<ReferralDto>(`/bhyt/referrals/${id}`),
};

export const ROUTING_OPTIONS: Array<{ value: BhytRouting; label: string }> = [
  { value: 'DANG_KY_BAN_DAU', label: 'Đăng ký KCB ban đầu tại bệnh viện' },
  { value: 'CHUYEN_TUYEN', label: 'Có giấy chuyển tuyến' },
  { value: 'CAP_CUU', label: 'Cấp cứu' },
  { value: 'TU_DEN', label: 'Tự đến (không có giấy chuyển tuyến)' },
  { value: 'BENH_HIEM', label: 'Bệnh hiếm / hiểm nghèo cần kỹ thuật cao' },
];

export const fmtDateVi = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');
