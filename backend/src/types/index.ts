export type Role = 'PATIENT' | 'DOCTOR' | 'NURSE' | 'ADMIN' | 'CASHIER' | 'DIRECTOR';
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type SessionType = 'MORNING' | 'AFTERNOON';
export type BookingType = 'ONLINE' | 'WALK_IN' | 'FOLLOW_UP';
export type BookingFlow = 'BY_DEPARTMENT' | 'BY_DOCTOR' | 'BY_DATE' | 'WALK_IN' | 'FOLLOW_UP';
export type AppointmentStatus =
  | 'BOOKED'
  | 'CHECKED_IN'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';
export type RoomType = 'EXAMINATION' | 'INPATIENT_WARD' | 'TRIAGE' | 'PHARMACY' | 'LAB' | 'PROCEDURE';
export type BedStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
export type RecordStatus = 'DRAFT' | 'PUBLISHED';
export type ServiceCategory = 'CONSULTATION' | 'LAB_TEST' | 'IMAGING' | 'PROCEDURE';
export type PrescriptionStatus = 'PENDING_PAYMENT' | 'PAID' | 'DISPENSED' | 'CANCELLED';
export type InvoiceType = 'HOSPITAL_FEE' | 'PRESCRIPTION';
export type InvoiceStatus = 'UNPAID' | 'PENDING_VERIFICATION' | 'PAID' | 'CANCELLED';
export type PaymentMethod = 'QR_TRANSFER' | 'COUNTER_CASH' | 'CARD';
export type PaymentStatus = 'PENDING' | 'CONFIRMED' | 'FAILED' | 'REJECTED';
export type NotificationType =
  | 'APPOINTMENT'
  | 'QUEUE_CALL'
  | 'EXAM_RESULT'
  | 'PAYMENT'
  | 'PRESCRIPTION'
  | 'SYSTEM';

export interface AllergyItem {
  name: string;
  severity?: 'MILD' | 'MODERATE' | 'SEVERE';
  reaction?: string;
}

export interface ChronicConditionItem {
  name: string;
  diagnosedYear?: number;
  notes?: string;
}

export interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
}

export interface VitalsData {
  bloodPressureSystolic?: number;
  bloodPressureDiastolic?: number;
  heartRate?: number;
  temperature?: number;
  spo2?: number;
  respiratoryRate?: number;
  heightCm?: number;
  weightKg?: number;
  bmi?: number;
}

export interface ChecklistData {
  bhytVerified?: boolean;
  identityVerified?: boolean;
  allergyScreened?: boolean;
  consentSigned?: boolean;
  notes?: string;
  items?: { label: string; checked: boolean }[];
}

export interface VitalsHistoryEntry {
  recordedAt: string;
  recordedByName: string;
  note?: string | null;
  vitals: VitalsData;
}

export interface LabMetricItem {
  name: string;
  value: string;
  unit?: string;
  normalRange?: string;
  flag?: 'NORMAL' | 'HIGH' | 'LOW';
}

export interface ClinicalReportSectionItem {
  label: string;
  value: string;
  subItems?: { label: string; value: string }[];
}

export interface ClinicalLabReportRow {
  group?: string;
  testName: string;
  result: string;
  unit?: string;
  refRange?: string;
  procedureCode?: string;
  flag?: 'NORMAL' | 'HIGH' | 'LOW';
  indent?: boolean;
}

export interface ClinicalReportFormData {
  formType: 'XRAY' | 'CT' | 'MRI' | 'ULTRASOUND' | 'ECG' | 'LAB';
  formTitle: string;
  formSubtitle?: string;
  departmentHeader: string;
  receiptNumber: string;
  confirmationCode: string;
  sampleId?: string;
  specimen?: string;
  specimenQuality?: string;
  machineOrRoom?: string;
  technique?: string;
  isoStandard?: string;
  sections?: ClinicalReportSectionItem[];
  labRows?: ClinicalLabReportRow[];
  conclusion: string;
  signedByDoctor: string;
  departmentHead?: string;
  signedAt: string;
  attachedImages?: { url: string; caption?: string }[];
}

export interface LabOrderItem {
  id?: string;
  serviceId?: string;
  testName: string;
  category?: string;
  status: 'ORDERED' | 'IN_PROGRESS' | 'COMPLETED';
  result?: string;
  normalRange?: string;
  unit?: string;
  notes?: string;
  orderedAt?: string;
  completedAt?: string;
  technicianName?: string;
  imageUrl?: string;
  imageCaption?: string;
  metrics?: LabMetricItem[];
  reportForm?: ClinicalReportFormData;
}

export interface NursingOrderItem {
  id: string;
  title: string;
  medicationName?: string | null;
  dosage?: string | null;
  monitoringMinutes?: number | null;
  instructions?: string | null;
  status: 'PENDING' | 'COMPLETED';
  orderedAt: string;
  orderedByDoctorName?: string | null;
  completedAt?: string | null;
  completedByNurseName?: string | null;
  executionNotes?: string | null;
  followUpTemperature?: number | null;
}

export interface DigitalSignatureJson {
  signedByDoctorId: string;
  signedByDoctorName: string;
  doctorCode: string;
  signedAt: string;
  certificateSerial: string;
  signatureHash: string;
}

export interface AppointmentReviewDto {
  id: string;
  appointmentId: string;
  patientId: string;
  doctorId: string;
  receptionRating: number;
  doctorRating: number;
  overallRating: number;
  comment: string | null;
  createdAt: string;
}

export type AdmissionOrderStatus = 'PENDING' | 'ASSIGNED' | 'CANCELLED';
export type AdmissionPriority = 'NORMAL' | 'URGENT';

export interface AdmissionOrderJson {
  required: boolean;
  status: AdmissionOrderStatus;
  departmentId: string;
  departmentName?: string;
  priority: AdmissionPriority;
  reason?: string | null;
  requestedAt: string;
  requestedByDoctorId: string;
  requestedByDoctorName?: string;
  assignedBedId?: string | null;
  assignedBedNumber?: string | null;
  assignedRoomName?: string | null;
  assignedAt?: string | null;
  assignedByUserId?: string | null;
  assignedByName?: string | null;
  assignmentMode?: 'MANUAL' | 'AUTO' | null;
  cancelReason?: string | null;
}

export interface SpecialtyResultsData {
  examFindings?: string;
  imagingNotes?: string;
  labOrders?: LabOrderItem[];
  nursingOrders?: NursingOrderItem[];
  digitalSignature?: DigitalSignatureJson | null;
  followUpDate?: string | null;
  admission?: AdmissionOrderJson | null;
}

export interface MedicineContraindications {
  allergens?: string[];
  conditions?: string[];
  warningText?: string;
}

export interface AllergyWarningDto {
  medicineId: string;
  medicineName: string;
  matchedAllergens: string[];
  matchedConditions: string[];
  severity: 'MODERATE' | 'HIGH';
  message: string;
}

export interface JwtPayload {
  userId: string;
  email: string;
  role: Role;
  /** Phiên bản token (User.tokenVersion) để thu hồi phiên khi đăng xuất/đổi mật khẩu */
  tv?: number;
}

export interface TriageDataJson {
  id: string;
  nurseId: string;
  nurseName: string;
  vitals: VitalsData;
  vitalsHistory?: VitalsHistoryEntry[];
  checklistData: ChecklistData;
  triageNotes: string | null;
  recordedAt: string;
}

export interface PrescriptionItemJson {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  genericName: string | null;
  unit: string;
  quantity: number;
  dosage: string;
  frequency: string | null;
  durationDays: number | null;
  instructions: string | null;
  unitPrice: number;
  lineTotal: number;
}

export interface InvoiceItemJson {
  id: string;
  serviceId: string | null;
  medicineId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** Dòng thuộc danh mục BHYT */
  bhytCovered?: boolean;
  /** Đơn giá BHYT thanh toán (≤ đơn giá bán) */
  bhytUnitPrice?: number | null;
  /** Số tiền quỹ BHYT chi trả cho dòng này */
  bhytPayAmount?: number;
  /** Chỉ định CLS (labOrders[].id) mà dòng này thu tiền — dùng cho hóa đơn CLS_SERVICE */
  labOrderId?: string | null;
}

export interface BedSegmentJson {
  bedId: string;
  bedNumber: string;
  roomName: string;
  dailyRate: number;
  bhytDailyRate: number | null;
  from: string;
  to: string | null;
}

export interface BedAssignmentHistoryJson {
  id: string;
  patientId: string;
  assignedByNurseId: string | null;
  assignedByUserId?: string | null;
  assignedByName?: string | null;
  assignedByRole?: Role | null;
  assignmentMode?: 'MANUAL' | 'AUTO';
  admissionRecordId?: string | null;
  action: 'ADMIT' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'DISCHARGE';
  admittedAt: string | null;
  dischargedAt: string | null;
  notes: string | null;
}
