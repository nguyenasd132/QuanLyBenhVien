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
export type InvoiceType =
  | 'HOSPITAL_FEE'
  | 'PRESCRIPTION'
  | 'CLS_SERVICE'
  | 'INPATIENT_DEPOSIT'
  | 'INPATIENT_SETTLEMENT'
  | 'SERVICE_FEE';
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

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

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
  orderedAt?: string;
  orderedByDoctorName?: string | null;
  completedAt?: string | null;
  completedByNurseName?: string | null;
  executionNotes?: string | null;
  followUpTemperature?: number | null;
}

export interface DigitalSignatureDto {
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

export interface BhytVerificationDto {
  valid: boolean;
  cardNumber: string;
  coverageRate: number;
  benefitGroup: string;
  registeredFacility: string;
  validFrom: string | null;
  validTo: string | null;
  expiryUnknown?: boolean;
  message: string;
}

export interface ClinicLoadDto {
  doctorId: string;
  doctorCode: string;
  doctorName: string;
  doctorTitle: string | null;
  specialty: string;
  departmentId: string;
  departmentName: string;
  roomId: string | null;
  roomName: string | null;
  floor: string | null;
  waitingCount: number;
  inProgressCount: number;
  completedCount: number;
  totalCount: number;
  maxPatients: number;
  isAvailable: boolean;
  loadStatus: 'LOW' | 'MEDIUM' | 'HIGH';
}

export type ClsPaymentState = 'PAID' | 'UNPAID' | 'INPATIENT_ACCOUNT' | 'NOT_BILLED' | 'CANCELLED';

export interface ClsOrderTicketDto {
  /** Trạng thái thu tiền CLS — UNPAID: chưa được thực hiện */
  paymentStatus?: ClsPaymentState;
  invoiceCode?: string | null;
  recordId: string;
  recordCode: string;
  orderKey: string;
  orderIndex: number;
  appointmentId: string;
  appointmentCode: string;
  appointmentDate: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  doctorId: string;
  doctorName: string;
  departmentName: string;
  serviceId: string | null;
  testName: string;
  category: string;
  status: 'ORDERED' | 'IN_PROGRESS' | 'COMPLETED';
  result: string;
  normalRange: string;
  unit: string;
  notes: string;
  orderedAt: string | null;
  completedAt: string | null;
  technicianName: string | null;
  imageUrl: string | null;
  imageCaption: string | null;
  metrics: LabMetricItem[];
}

// ---------------------------------------------------------------------------
// Y lệnh gắn với người bệnh (bảng y_lenh) & phân công buồng theo ca
// Bác sĩ không chọn điều dưỡng: người thực hiện được dò theo người bệnh → giường → buồng → phân công ca.
// ---------------------------------------------------------------------------
export type MedicalOrderType = 'MEDICATION' | 'PROCEDURE' | 'MONITORING' | 'CARE' | 'DIET';
export type MedicalOrderStatus = 'DRAFT' | 'ACTIVE' | 'STOPPED' | 'COMPLETED' | 'CANCELLED';
export type AdministrationStatus = 'DUE' | 'DONE' | 'NOT_DONE' | 'CANCELLED';
export type NurseShiftCode = 'MORNING' | 'AFTERNOON' | 'NIGHT';
export type FiveRight = 'patient' | 'drug' | 'dose' | 'route' | 'time';

export interface OrderAdministrationDto {
  id: string;
  orderId: string;
  scheduledAt: string;
  status: AdministrationStatus;
  performedAt: string | null;
  performedByName: string | null;
  rightsCheck: Record<FiveRight, boolean> | null;
  vitals: Partial<VitalsData> | null;
  notes: string | null;
  notDoneReason: string | null;
  roomName: string | null;
  bedNumber: string | null;
}

export interface MedicalOrderDto {
  id: string;
  orderCode: string;
  patientId: string;
  stayId: string | null;
  medicalRecordId: string | null;
  treatmentSheetId: string | null;
  departmentId: string;
  departmentName: string;
  executionRoom: { id: string; code: string; name: string } | null;
  orderType: MedicalOrderType;
  title: string;
  medicineId: string | null;
  medicationName: string | null;
  strength: string | null;
  dose: string | null;
  route: string | null;
  timesPerDay: number | null;
  scheduleTimes: string[];
  startDate: string;
  durationDays: number;
  isStat: boolean;
  monitoringMinutes: number | null;
  instructions: string | null;
  status: MedicalOrderStatus;
  orderedByDoctorId: string;
  orderedByDoctorName: string;
  signedAt: string | null;
  stoppedAt: string | null;
  stopReason: string | null;
  createdAt: string;
  progress: { total: number; done: number; notDone: number; due: number };
  administrations: OrderAdministrationDto[];
}

/** Một dòng y lệnh bác sĩ nhập (gửi lên API) */
export interface MedicalOrderItemInput {
  orderType: MedicalOrderType;
  title?: string | null;
  medicineId?: string | null;
  medicationName?: string | null;
  strength?: string | null;
  dose?: string | null;
  route?: string | null;
  timesPerDay?: number | null;
  scheduleTimes?: string[];
  startDate?: string;
  durationDays?: number;
  isStat?: boolean;
  monitoringMinutes?: number | null;
  instructions?: string | null;
}

export interface PatientLocationDto {
  roomId: string;
  roomName: string;
  roomCode: string;
  bedNumber: string | null;
  departmentId: string;
}

export interface ResponsibleNursesDto {
  location: PatientLocationDto | null;
  shift: NurseShiftCode;
  shiftLabel: string;
  /** false = buồng chưa được phân công trong ca, y lệnh báo cả khoa */
  assigned: boolean;
  nurses: string[];
}

export interface PatientOrdersDto {
  patient: { id: string; patientCode: string; fullName: string };
  responsible: ResponsibleNursesDto | null;
  orders: MedicalOrderDto[];
}

export interface ProcedureRoomDto {
  id: string;
  code: string;
  name: string;
  floor: string | null;
  departmentId: string;
  departmentName: string;
}

export interface WorklistItemDto extends OrderAdministrationDto {
  overdue: boolean;
  order: {
    id: string;
    orderCode: string;
    orderType: MedicalOrderType;
    title: string;
    medicationName: string | null;
    strength: string | null;
    dose: string | null;
    route: string | null;
    instructions: string | null;
    monitoringMinutes: number | null;
    isStat: boolean;
    status: MedicalOrderStatus;
    stopReason: string | null;
    orderedByDoctorName: string;
    medicalRecordId: string | null;
    stayCode: string | null;
  };
}

export interface WorklistPatientDto {
  patientId: string;
  patientCode: string;
  patientName: string;
  gender: string | null;
  dateOfBirth: string | null;
  bedNumber: string | null;
  careLevel: number | null;
  allergies: AllergyItem[];
  items: WorklistItemDto[];
}

export interface WorklistRoomDto {
  roomId: string | null;
  roomCode: string | null;
  roomName: string;
  /** Buồng điều dưỡng đang đăng nhập được phân công trong ca */
  mine: boolean;
  /** Buồng đã có người được phân công trong ca */
  assigned: boolean;
  patients: WorklistPatientDto[];
}

export interface WorklistDto {
  nurse: { id: string; fullName: string; departmentId: string; departmentName: string; isHeadNurse: boolean };
  shiftDate: string;
  shift: NurseShiftCode;
  shiftLabel: string;
  isCurrentShift: boolean;
  scope: 'mine' | 'department';
  myRooms: Array<{ id: string; code: string; name: string }>;
  counts: { due: number; overdue: number; done: number; notDone: number };
  rooms: WorklistRoomDto[];
}

export interface ShiftAssignmentDto {
  departmentId: string;
  departmentName: string;
  shiftDate: string;
  shift: NurseShiftCode;
  shiftLabel: string;
  canEdit: boolean;
  rooms: Array<{
    id: string;
    code: string;
    name: string;
    roomType: RoomType;
    floor: string | null;
    occupiedBeds: number;
    careLevel1: number;
    nurseIds: string[];
  }>;
  nurses: Array<{
    id: string;
    nurseCode: string;
    fullName: string;
    position: 'STAFF' | 'HEAD';
    roomCount: number;
    patientCount: number;
    careLevel1Count: number;
  }>;
  unassignedRooms: number;
}

export interface MedicationReminderSlot {
  id: string;
  medicineName: string;
  dosage: string;
  frequencyLabel: string;
  timeOfDay: string;
  sessionLabel: 'Sáng' | 'Trưa' | 'Tối';
  durationDays: number;
  startDate: string;
  endDate: string;
  instructions: string;
}

export type AdmissionOrderStatus = 'PENDING' | 'ASSIGNED' | 'CANCELLED';
export type AdmissionPriority = 'NORMAL' | 'URGENT';

export interface AdmissionOrderDto {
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
  digitalSignature?: DigitalSignatureDto | null;
  followUpDate?: string | null;
  admission?: AdmissionOrderDto | null;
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

export interface AuthUserDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  avatarUrl: string | null;
  isActive: boolean;
  patientProfile?: {
    id: string;
    patientCode: string;
    dateOfBirth: string | null;
    gender: Gender | null;
    address: string | null;
    nationalId: string | null;
    insuranceNumber: string | null;
    bloodType: string | null;
    allergies: AllergyItem[];
    chronicConditions: ChronicConditionItem[];
    emergencyContact: EmergencyContact | null;
  } | null;
  doctorProfile?: {
    id: string;
    doctorCode: string;
    departmentId: string;
    departmentName: string;
    roomId: string | null;
    roomName: string | null;
    specialty: string;
    title: string | null;
    consultationFee: number;
    isOnDuty: boolean;
  } | null;
  nurseProfile?: {
    id: string;
    nurseCode: string;
    departmentId: string;
    departmentName: string;
    shift: string | null;
  } | null;
}

export interface DepartmentDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  location: string | null;
  consultationFee: number;
  isActive: boolean;
  doctorCount?: number;
}

export interface RoomDto {
  id: string;
  code: string;
  name: string;
  roomType: RoomType;
  floor: string | null;
  departmentId: string;
  departmentName?: string;
  /** Đơn giá ngày giường (phòng nội trú) */
  bedDailyRate?: number;
  /** Giá ngày giường BHYT; null = không thuộc danh mục */
  bhytBedDailyRate?: number | null;
  isActive: boolean;
}

export interface DoctorDto {
  id: string;
  userId: string;
  doctorCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  title: string | null;
  specialty: string;
  bio: string | null;
  yearsOfExperience: number;
  consultationFee: number;
  isOnDuty: boolean;
  isActive: boolean;
  /** Giới hạn số bệnh nhân mỗi buổi khám do Giám đốc đặt (null = không giới hạn). */
  minPatientsPerShift?: number | null;
  maxPatientsPerShift?: number | null;
  department: {
    id: string;
    code: string;
    name: string;
  };
  room: {
    id: string;
    code: string;
    name: string;
    floor: string | null;
  } | null;
  averageRating?: number | null;
  reviewCount?: number;
}

export interface NurseDto {
  id: string;
  userId: string;
  nurseCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  shift: string | null;
  /** STAFF = điều dưỡng, HEAD = điều dưỡng trưởng khoa */
  position: 'STAFF' | 'HEAD';
  isActive: boolean;
  department: {
    id: string;
    code: string;
    name: string;
  };
}

export interface ScheduleAvailabilityDto {
  scheduleId: string;
  doctorId: string;
  doctorName: string;
  doctorTitle: string | null;
  doctorCode: string;
  specialty: string;
  consultationFee: number;
  departmentId: string;
  departmentName: string;
  roomName: string | null;
  scheduleDate: string;
  session: SessionType;
  sessionLabel: string;
  startTime: string;
  endTime: string;
  maxPatients: number;
  bookedCount: number;
  remainingSlots: number;
  nextQueueNumber: number;
  estimatedTime: string;
  avgMinutesPerPatient: number;
  isAvailable: boolean;
}

export interface DoctorScheduleDto {
  id: string;
  doctorId: string;
  doctorName?: string;
  departmentName?: string;
  scheduleDate: string;
  session: SessionType;
  startTime: string;
  endTime: string;
  maxPatients: number;
  avgMinutesPerPatient: number;
  lastQueueNumber: number;
  bookedCount: number;
  isAvailable: boolean;
  notes: string | null;
  /** Định mức BN mỗi buổi do Giám đốc đặt cho bác sĩ (null = không giới hạn); bác sĩ chỉ xem. */
  minPatientsPerShift?: number | null;
  maxPatientsPerShift?: number | null;
  /** Đơn xin nghỉ của bác sĩ cho buổi này (PENDING: chờ Giám đốc; APPROVED: Giám đốc đã tạm ngưng buổi) */
  leaveRequest?: { reason: string; requestedAt: string; status: 'PENDING' | 'APPROVED' } | null;
}

export interface PatientSummaryDto {
  id: string;
  userId: string;
  patientCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  address: string | null;
  nationalId: string | null;
  insuranceNumber: string | null;
  insuranceValidFrom?: string | null;
  insuranceValidTo?: string | null;
  /** Nơi đăng ký KCB ban đầu ghi trên thẻ BHYT */
  registeredFacilityCode?: string | null;
  registeredFacilityName?: string | null;
  bloodType: string | null;
  allergies: AllergyItem[];
  chronicConditions: ChronicConditionItem[];
  emergencyContact: EmergencyContact | null;
}

export interface NursingProcedureDto {
  id: string;
  appointmentId: string;
  nurseId: string;
  nurseName: string;
  vitals: VitalsData;
  vitalsHistory?: VitalsHistoryEntry[];
  checklistData: ChecklistData;
  triageNotes: string | null;
  recordedAt: string;
  routedAppointment?: {
    appointmentId: string;
    doctorId: string;
    doctorName: string;
    departmentName: string;
    roomName: string | null;
    queueNumber: number;
    waitingPosition: number;
  };
}

export interface AppointmentDto {
  id: string;
  appointmentCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  patientGender: Gender | null;
  patientDateOfBirth: string | null;
  patientInsuranceNumber?: string | null;
  patientAllergies?: AllergyItem[];
  doctorId: string;
  doctorCode: string;
  doctorName: string;
  doctorTitle: string | null;
  specialty: string;
  departmentId: string;
  departmentName: string;
  roomName: string | null;
  scheduleId: string | null;
  appointmentDate: string;
  session: SessionType;
  queueNumber: number;
  estimatedTime: string;
  timeSlot?: string | null;
  bhytApplied?: boolean;
  bhytCoverageRate?: number;
  clinicalStage?: string | null;
  liveCurrentStt: number | null;
  waitingPosition?: number | null;
  bookingType: BookingType;
  bookingFlow: string | null;
  status: AppointmentStatus;
  isPriority: boolean;
  chiefComplaint: string | null;
  cancelReason: string | null;
  checkedInAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  hasNursingProcedure: boolean;
  hasMedicalRecord: boolean;
  nursingProcedure?: NursingProcedureDto | null;
  medicalRecordId?: string | null;
  review?: AppointmentReviewDto | null;
}

export interface MedicineDto {
  id: string;
  code: string;
  name: string;
  genericName: string | null;
  unit: string;
  unitPrice: number;
  stockQuantity: number;
  dosageForm: string | null;
  contraindications: MedicineContraindications;
  manufacturer: string | null;
  /** Thuộc danh mục thuốc BHYT */
  bhytCovered?: boolean;
  /** Giá BHYT thanh toán; null = theo đơn giá */
  bhytPrice?: number | null;
  isActive: boolean;
}

export interface ServiceDto {
  id: string;
  code: string;
  name: string;
  category: ServiceCategory;
  departmentId: string | null;
  departmentName?: string | null;
  unitPrice: number;
  description: string | null;
  bhytCovered?: boolean;
  bhytPrice?: number | null;
  isActive: boolean;
}

export interface PrescriptionItemDto {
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

export interface PrescriptionDto {
  id: string;
  prescriptionCode: string;
  medicalRecordId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  departmentName?: string;
  diagnosis?: string;
  notes: string | null;
  allergyWarnings: AllergyWarningDto[];
  totalAmount: number;
  status: PrescriptionStatus;
  dispensedByNurseName: string | null;
  dispensedAt: string | null;
  createdAt: string;
  items: PrescriptionItemDto[];
  invoiceId?: string | null;
  invoiceStatus?: InvoiceStatus | null;
}

export interface MedicalRecordDto {
  id: string;
  recordCode: string;
  appointmentId: string;
  appointmentCode: string;
  appointmentDate: string;
  session: SessionType;
  queueNumber: number;
  patientId: string;
  patientCode: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  doctorTitle: string | null;
  departmentName: string;
  symptoms: string | null;
  diagnosis: string;
  icdCode: string | null;
  clinicalNotes: string | null;
  treatmentPlan: string | null;
  specialtyResults: SpecialtyResultsData;
  status: RecordStatus;
  publishedAt: string | null;
  createdAt: string;
  vitals?: VitalsData | null;
  vitalsHistory?: VitalsHistoryEntry[];
  appointmentStatus?: AppointmentStatus;
  clinicalStage?: string | null;
  bhytApplied?: boolean;
  bhytCoverageRate?: number;
  review?: AppointmentReviewDto | null;
  prescription?: PrescriptionDto | null;
}

export interface InvoiceItemDto {
  id: string;
  serviceId: string | null;
  medicineId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  bhytCovered?: boolean;
  bhytUnitPrice?: number | null;
  /** Phần quỹ BHYT chi trả cho dòng này */
  bhytPayAmount?: number;
  labOrderId?: string | null;
}

export interface PaymentDto {
  id: string;
  paymentCode: string;
  invoiceId: string;
  invoiceCode?: string;
  patientId: string;
  patientCode?: string;
  patientName?: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  qrReference: string | null;
  confirmedByNurseName: string | null;
  confirmedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface InvoiceDto {
  id: string;
  invoiceCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  appointmentId: string | null;
  appointmentCode: string | null;
  prescriptionId: string | null;
  prescriptionCode: string | null;
  invoiceType: InvoiceType;
  subtotal: number;
  insuranceDiscount: number;
  /** Tạm ứng đã cấn trừ (hóa đơn quyết toán ra viện) */
  depositApplied?: number;
  inpatientStayId?: string | null;
  totalAmount: number;
  status: InvoiceStatus;
  paidAt: string | null;
  createdAt: string;
  items: InvoiceItemDto[];
  payments: PaymentDto[];
  notes?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  cancelledByUserId?: string | null;
  approvedBy?: string | null;
  refundAmount?: number;
  refundMethod?: PaymentMethod | null;
  refundedAt?: string | null;
}

/** Người bệnh tra cứu tại quầy thu ngân */
export interface CashierPatientDto {
  id: string;
  patientCode: string;
  fullName: string;
  phone: string | null;
  dateOfBirth: string | null;
  insuranceNumber: string | null;
  bhytValid: boolean;
  bhytCoverageRate: number;
  bhytMessage: string | null;
  activeStay: { id: string; stayCode: string; departmentName: string } | null;
  unpaidInvoiceCount: number;
}

/** Dịch vụ trong danh mục để lập phiếu thu tại quầy */
export interface CashierServiceDto {
  id: string;
  code: string;
  name: string;
  category: ServiceCategory;
  departmentName: string | null;
  unitPrice: number;
  bhytCovered: boolean;
  bhytPrice: number | null;
}

export type CounterInvoicePayload =
  | {
      kind: 'SERVICE';
      patientId: string;
      items: Array<{ serviceId: string; quantity: number }>;
      applyBhyt?: boolean;
      notes?: string;
    }
  | { kind: 'DEPOSIT'; patientId: string; amount: number; notes?: string };

export type InpatientStayStatus = 'ACTIVE' | 'DISCHARGED' | 'SETTLED';
export type RefundStatus = 'NONE' | 'PENDING' | 'REFUNDED';

export interface BedSegmentDto {
  bedId: string;
  bedNumber: string;
  roomName: string;
  dailyRate: number;
  bhytDailyRate: number | null;
  from: string;
  to: string | null;
  days: number;
}

export interface InpatientStayDto {
  id: string;
  stayCode: string;
  status: InpatientStayStatus;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  insuranceNumber: string | null;
  bhytCoverageRate: number;
  departmentId: string;
  departmentName: string;
  currentBed: string | null;
  admittedAt: string;
  dischargedAt: string | null;
  bedSegments: BedSegmentDto[];
  bill: {
    items: InvoiceItemDto[];
    subtotal: number;
    insuranceDiscount: number;
    patientShare: number;
    depositPaid: number;
    depositPending: number;
    balance: number;
    bedDays: number;
  };
  refundAmount: number;
  refundStatus: RefundStatus;
  refundedAt: string | null;
  invoices: Array<{
    id: string;
    invoiceCode: string;
    invoiceType: InvoiceType;
    status: InvoiceStatus;
    subtotal: number;
    insuranceDiscount: number;
    depositApplied: number;
    totalAmount: number;
    paidAt: string | null;
    createdAt: string;
  }>;
}

export interface QrInfoDto {
  bankName: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  transferContent: string;
  qrDataString: string;
}

export interface EInvoiceDto {
  eInvoiceNumber: string;
  invoiceId: string;
  invoiceCode: string;
  invoiceType: InvoiceType;
  issuedAt: string;
  hospitalName: string;
  taxCode: string;
  hospitalAddress: string;
  buyerName: string;
  buyerCode: string;
  buyerPhone: string | null;
  paymentMethod: PaymentMethod;
  subtotal: number;
  insuranceDiscount: number;
  totalAmount: number;
  verificationCode: string;
  items: InvoiceItemDto[];
}

export interface BedDto {
  id: string;
  bedNumber: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  floor: string | null;
  departmentId: string;
  departmentName: string;
  status: BedStatus;
  admittedAt: string | null;
  notes: string | null;
  currentPatient: {
    id: string;
    patientCode: string;
    fullName: string;
    gender: Gender | null;
    dateOfBirth: string | null;
    phone: string | null;
  } | null;
}

export interface DepartmentBedStatsDto {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  total: number;
  occupied: number;
  available: number;
  maintenance: number;
  occupancyRate: number;
}

export interface NotificationDto {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  payload: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface DoctorQueueSessionDto {
  schedule: DoctorScheduleDto | null;
  currentServing: AppointmentDto | null;
  nextWaiting: AppointmentDto | null;
  stats: {
    total: number;
    waiting: number;
    inProgress: number;
    completed: number;
  };
  appointments: AppointmentDto[];
}

export interface DoctorQueueResponseDto {
  date: string;
  morning: DoctorQueueSessionDto;
  afternoon: DoctorQueueSessionDto;
}

export interface NurseBedsResponseDto {
  summary: {
    total: number;
    occupied: number;
    available: number;
    maintenance: number;
    occupancyRate: number;
  };
  byDepartment: DepartmentBedStatsDto[];
  beds: BedDto[];
}

export interface AdmissionRequestDto {
  recordId: string;
  recordCode: string;
  appointmentId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  patientGender: Gender | null;
  patientDateOfBirth: string | null;
  diagnosis: string;
  icdCode: string | null;
  doctorId: string;
  doctorName: string;
  admission: AdmissionOrderDto;
  currentPatientBed: {
    id: string;
    bedNumber: string;
    roomName: string;
    departmentName: string;
  } | null;
}

export interface AdminDashboardDto {
  date: string;
  kpis: {
    todayVisits: {
      count: number;
      yesterdayCount: number;
      percentChange: number;
    };
    todayAppointments: {
      total: number;
      upcoming: number;
      inProgress: number;
      completed: number;
      cancelled: number;
    };
    onDutyDoctors: {
      count: number;
      totalDoctors: number;
      byDepartment: { departmentName: string; count: number }[];
    };
    bedOccupancy: {
      occupied: number;
      available: number;
      maintenance: number;
      total: number;
      occupancyRate: number;
    };
  };
  visitsComparison7Days: {
    date: string;
    label: string;
    currentWeekCount: number;
    previousWeekCount: number;
  }[];
  onDutyDoctorsList: {
    id: string;
    fullName: string;
    title: string | null;
    specialty: string;
    departmentName: string;
    roomName: string | null;
    isOnDuty: boolean;
    todayQueueCount: number;
  }[];
  todayAppointmentsList: AppointmentDto[];
  bedOccupancyByDepartment: DepartmentBedStatsDto[];
  revenueSummary: {
    totalPaid: number;
    totalUnpaid: number;
    hospitalFeesPaid: number;
    prescriptionsPaid: number;
    todayRevenue: number;
    monthRevenue: number;
    /** Tạm ứng nội trú đã hoàn cho người bệnh */
    depositRefunds?: { today: number; month: number; total: number };
    /** Thực thu = đã thu − tạm ứng đã hoàn */
    netTodayRevenue?: number;
    netMonthRevenue?: number;
    netTotalPaid?: number;
  };
}

export type ImagingModality = 'XRAY' | 'CT' | 'MRI' | 'ULTRASOUND';
export type StorageAssetCategory =
  | 'DICOM_STUDY'
  | 'E_INVOICE_PDF'
  | 'BHYT_CARD_IMAGE'
  | 'MEDICAL_REPORT'
  | 'BACKUP_ARCHIVE';

export interface StorageAssetDto {
  id: string;
  bucket: string;
  objectKey: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  category: StorageAssetCategory;
  checksumSha256?: string | null;
  patientCode?: string | null;
  patientName?: string | null;
  presignedUrl: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export type PacsReportStatus = 'DRAFT' | 'READ_DONE' | 'APPROVED';
export type PacsTemplateScope = 'TEMPLATE' | 'ORDER' | 'PERSONAL';

export interface PacsReportKeyImage {
  id: string;
  url: string;
  sliceIndex: number;
  caption: string;
  capturedAt: string;
}

export interface PacsReportHistoryEntry {
  action: string;
  actor: string;
  timestamp: string;
  conclusion?: string;
}

export interface PacsDoctorReading {
  doctorUserId: string;
  doctorName: string;
  specialty: string;
  status: PacsReportStatus;
  descriptionHtml: string;
  conclusion: string;
  recommendation?: string;
  updatedAt: string;
}

export interface PacsRadiologyReport {
  status: PacsReportStatus;
  templateScope?: PacsTemplateScope;
  templateCode?: string;
  descriptionHtml: string;
  conclusion: string;
  recommendation?: string;
  price?: number;
  selectedImages?: PacsReportKeyImage[];
  digitalSigned?: boolean;
  digitalSignedAt?: string;
  digitalSignedBy?: string;
  sentToHis?: boolean;
  sentToHisAt?: string;
  updatedAt?: string;
  updatedBy?: string;
  primaryDoctorUserId?: string;
  history?: PacsReportHistoryEntry[];
  doctorReadings?: PacsDoctorReading[];
}

export interface ImagingStudyDto {
  id: string;
  studyCode: string;
  studyInstanceUid: string;
  orthancStudyId: string | null;
  dicomWebUrl: string;
  medicalRecordId: string | null;
  appointmentId: string | null;
  patientId: string;
  patientCode: string;
  patientName: string;
  doctorName: string | null;
  modality: ImagingModality;
  bodyPart: string;
  title: string;
  sliceCount: number;
  radiologistNote: string | null;
  technicianName: string | null;
  storageBucket: string;
  dicomObjectKey: string;
  presignedDownloadUrl: string;
  previewUrl: string;
  dicomMetadata: Record<string, unknown>;
  capturedAt: string;
  storageAssets?: StorageAssetDto[];
}

export interface PacsClusterStatusDto {
  orthanc: {
    status: 'ONLINE' | 'STANDBY_HYBRID';
    name: string;
    version: string;
    dicomAet: string;
    dicomPort: number;
    dicomWebEndpoint: string;
    totalStudies: number;
    totalSlices: number;
    byModality: Record<ImagingModality, number>;
  };
  minio: {
    status: 'ONLINE' | 'STANDBY_HYBRID';
    endpoint: string;
    bucket: string;
    presignedTtlSeconds: number;
    totalAssets: number;
    totalSizeBytes: number;
    byCategory: Record<string, { count: number; sizeBytes: number }>;
  };
}
