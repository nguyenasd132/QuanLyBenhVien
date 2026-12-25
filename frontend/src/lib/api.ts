import type {
  AdminDashboardDto,
  AdmissionPriority,
  AdmissionRequestDto,
  AllergyItem,
  AllergyWarningDto,
  ApiErrorResponse,
  ApiSuccessResponse,
  AppointmentDto,
  AppointmentReviewDto,
  AppointmentStatus,
  AuthUserDto,
  BedDto,
  BedStatus,
  BhytVerificationDto,
  BookingFlow,
  ChecklistData,
  ChronicConditionItem,
  ClinicLoadDto,
  ClsOrderTicketDto,
  DepartmentBedStatsDto,
  DepartmentDto,
  DoctorDto,
  DoctorQueueResponseDto,
  DoctorScheduleDto,
  EInvoiceDto,
  EmergencyContact,
  Gender,
  ImagingModality,
  ImagingStudyDto,
  InvoiceDto,
  CashierPatientDto,
  CashierServiceDto,
  CounterInvoicePayload,
  InvoiceStatus,
  InvoiceType,
  InpatientStayDto,
  InpatientStayStatus,
  LabMetricItem,
  LabOrderItem,
  MedicalRecordDto,
  MedicationReminderSlot,
  MedicineContraindications,
  MedicineDto,
  NotificationDto,
  NurseBedsResponseDto,
  NurseDto,
  PacsClusterStatusDto,
  FiveRight,
  MedicalOrderDto,
  MedicalOrderItemInput,
  NurseShiftCode,
  OrderAdministrationDto,
  PatientOrdersDto,
  ProcedureRoomDto,
  ShiftAssignmentDto,
  WorklistDto,
  NursingProcedureDto,
  PaginationMeta,
  PatientSummaryDto,
  PaymentDto,
  PaymentMethod,
  PrescriptionDto,
  PrescriptionStatus,
  QrInfoDto,
  RoomDto,
  RoomType,
  ScheduleAvailabilityDto,
  ServiceCategory,
  ServiceDto,
  SessionType,
  SpecialtyResultsData,
  StorageAssetCategory,
  StorageAssetDto,
  VitalsData,
} from '@/types';

const TOKEN_STORAGE_KEY = 'antam_token';
const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function buildQuery(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return '';
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const str = search.toString();
  return str ? `?${str}` : '';
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  returnMeta = false
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (
    response.status === 401 &&
    unauthorizedHandler &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/logout') &&
    !path.startsWith('/auth/otp/')
  ) {
    unauthorizedHandler();
  }

  const text = await response.text();
  let json: ApiSuccessResponse<T> | ApiErrorResponse | null = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      if (!response.ok) {
        throw new ApiError(response.status, 'HTTP_ERROR', text || 'Lỗi kết nối máy chủ');
      }
      return text as unknown as T;
    }
  }

  if (!response.ok || (json && !json.success)) {
    const errPayload = json && !json.success ? json.error : null;
    throw new ApiError(
      response.status,
      errPayload?.code || 'REQUEST_FAILED',
      errPayload?.message || `Yêu cầu thất bại (${response.status})`,
      errPayload?.details
    );
  }

  if (returnMeta) {
    return json as unknown as T;
  }

  return (json as ApiSuccessResponse<T>).data;
}

export const apiClient = {
  get: <T>(path: string, params?: Record<string, string | number | boolean | undefined | null>) =>
    request<T>(`${path}${buildQuery(params)}`, { method: 'GET' }),
  getWithMeta: <T>(
    path: string,
    params?: Record<string, string | number | boolean | undefined | null>
  ) =>
    request<{ data: T; meta?: PaginationMeta }>(
      `${path}${buildQuery(params)}`,
      { method: 'GET' },
      true
    ),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'DELETE', body: body !== undefined ? JSON.stringify(body) : undefined }),
  async downloadCsv(path: string, filename: string, params?: Record<string, string | undefined>) {
    const token = getStoredToken();
    const url = `${API_BASE_URL}${path}${buildQuery(params)}`;
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!response.ok) {
      throw new ApiError(response.status, 'EXPORT_FAILED', 'Không thể xuất báo cáo CSV');
    }
    const blob = await response.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
  },
};

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  dateOfBirth?: string;
  gender?: Gender;
  address?: string;
  nationalId?: string;
  insuranceNumber?: string;
}

export const authApi = {
  login: (email: string, password: string) =>
    apiClient.post<{ token: string; user: AuthUserDto }>('/auth/login', { email, password }),
  requestOtp: (phone: string) =>
    apiClient.post<{
      phone: string;
      expiresInSeconds: number;
      maskedName: string;
      demoOtp: string;
      message: string;
    }>('/auth/otp/request', { phone }),
  verifyOtp: (phone: string, otp: string) =>
    apiClient.post<{ token: string; user: AuthUserDto }>('/auth/otp/verify', { phone, otp }),
  register: (payload: RegisterPayload) =>
    apiClient.post<{ token: string; user: AuthUserDto }>('/auth/register', payload),
  me: () => apiClient.get<{ user: AuthUserDto }>('/auth/me'),
  updateProfile: (payload: {
    fullName?: string;
    phone?: string;
    avatarUrl?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => apiClient.patch<{ user: AuthUserDto; token?: string }>('/auth/profile', payload),
  /** Thu hồi mọi phiên của tài khoản trên máy chủ */
  logout: () => apiClient.post<{ loggedOut: boolean }>('/auth/logout', {}),
};

export const publicApi = {
  health: () => apiClient.get<{ status: string }>('/health'),
  getDepartments: (includeInactive?: boolean) =>
    apiClient.get<DepartmentDto[]>('/departments', { includeInactive }),
  getDoctors: (params?: { departmentId?: string; search?: string; onDuty?: boolean }) =>
    apiClient.get<DoctorDto[]>('/doctors', params),
  getAvailability: (params?: {
    flow?: BookingFlow;
    departmentId?: string;
    doctorId?: string;
    date?: string;
    fromDate?: string;
    toDate?: string;
    session?: SessionType;
  }) => apiClient.get<ScheduleAvailabilityDto[]>('/schedules/availability', params),
  getServices: (params?: { category?: ServiceCategory; departmentId?: string; search?: string }) =>
    apiClient.get<ServiceDto[]>('/services', params),
  getMedicines: (params?: { search?: string; inStockOnly?: boolean }) =>
    apiClient.get<MedicineDto[]>('/medicines', params),
};

export const notificationsApi = {
  list: (params?: { unreadOnly?: boolean; limit?: number }) =>
    apiClient.get<{ items: NotificationDto[]; unreadCount: number }>('/notifications', params),
  markRead: (id: string) => apiClient.patch<NotificationDto>(`/notifications/${id}/read`),
  markAllRead: () => apiClient.patch<{ updatedCount?: number }>('/notifications/read-all'),
};

export interface UpdatePatientProfilePayload {
  fullName?: string;
  phone?: string;
  dateOfBirth?: string | null;
  gender?: Gender | null;
  address?: string | null;
  nationalId?: string | null;
  insuranceNumber?: string | null;
  /** Hạn thẻ BHYT (YYYY-MM-DD) */
  insuranceValidFrom?: string | null;
  insuranceValidTo?: string | null;
  registeredFacilityCode?: string | null;
  registeredFacilityName?: string | null;
  bloodType?: string | null;
  allergies?: AllergyItem[];
  chronicConditions?: ChronicConditionItem[];
  emergencyContact?: EmergencyContact | null;
}

export const patientApi = {
  getProfile: () => apiClient.get<PatientSummaryDto>('/patient/profile'),
  updateProfile: (payload: UpdatePatientProfilePayload) =>
    apiClient.put<PatientSummaryDto>('/patient/profile', payload),
  patchProfile: (payload: UpdatePatientProfilePayload) =>
    apiClient.patch<PatientSummaryDto>('/patient/profile', payload),
  getAppointments: (params?: { status?: AppointmentStatus; upcoming?: boolean }) =>
    apiClient.get<AppointmentDto[]>('/patient/appointments', params),
  bookAppointment: (payload: {
    doctorId: string;
    date: string;
    session: SessionType;
    bookingFlow?: BookingFlow;
    timeSlot?: string;
    visitType?: 'BHYT' | 'SERVICE';
    useBhyt?: boolean;
    insuranceNumber?: string;
    chiefComplaint?: string;
  }) => apiClient.post<AppointmentDto>('/patient/appointments', payload),
  verifyBhyt: (insuranceNumber: string) =>
    apiClient.post<BhytVerificationDto>('/patient/bhyt/verify', { insuranceNumber }),
  getAppointmentDetail: (id: string) =>
    apiClient.get<AppointmentDto & { medicalRecord?: MedicalRecordDto | null }>(
      `/patient/appointments/${id}`
    ),
  rescheduleAppointment: (
    id: string,
    payload: { date: string; session: SessionType; doctorId?: string }
  ) => apiClient.patch<AppointmentDto>(`/patient/appointments/${id}/reschedule`, payload),
  cancelAppointment: (id: string, reason?: string) =>
    apiClient.patch<AppointmentDto>(`/patient/appointments/${id}/cancel`, { reason }),
  getRecords: () => apiClient.get<MedicalRecordDto[]>('/patient/records'),
  getRecordDetail: (id: string) => apiClient.get<MedicalRecordDto>(`/patient/records/${id}`),
  getPrescriptions: () => apiClient.get<PrescriptionDto[]>('/patient/prescriptions'),
  getPrescriptionDetail: (id: string) =>
    apiClient.get<PrescriptionDto>(`/patient/prescriptions/${id}`),
  activatePrescriptionReminders: (id: string) =>
    apiClient.post<{
      prescriptionId: string;
      prescriptionCode: string;
      slots: MedicationReminderSlot[];
      icsContent: string;
    }>(`/patient/prescriptions/${id}/reminders`),
  getInvoices: (params?: { type?: InvoiceType; status?: InvoiceStatus }) =>
    apiClient.get<InvoiceDto[]>('/patient/invoices', params),
  getInvoiceDetail: (id: string) => apiClient.get<InvoiceDto>(`/patient/invoices/${id}`),
  confirmVietQrInstant: (invoiceId: string) =>
    apiClient.post<{ invoice: InvoiceDto; payment: PaymentDto; eInvoice: EInvoiceDto }>(
      `/patient/invoices/${invoiceId}/confirm-vietqr`
    ),
  getEInvoice: (invoiceId: string) =>
    apiClient.get<EInvoiceDto>(`/patient/invoices/${invoiceId}/e-invoice`),
  getReviews: () => apiClient.get<AppointmentReviewDto[]>('/patient/reviews'),
  submitAppointmentReview: (
    appointmentId: string,
    payload: {
      receptionRating: number;
      doctorRating: number;
      overallRating?: number;
      comment?: string;
    }
  ) => apiClient.post<AppointmentReviewDto>(`/patient/appointments/${appointmentId}/review`, payload),
  getPayments: () => apiClient.get<PaymentDto[]>('/patient/payments'),
  createPayment: (payload: {
    invoiceId: string;
    method: Extract<PaymentMethod, 'QR_TRANSFER' | 'COUNTER_CASH'>;
    notes?: string;
  }) =>
    apiClient.post<{
      payment: PaymentDto;
      invoice: InvoiceDto;
      qrInfo?: QrInfoDto;
    }>('/patient/payments', payload),
};

export interface AdmissionOrderPayload {
  required: boolean;
  departmentId?: string | null;
  priority?: AdmissionPriority;
  reason?: string | null;
}

export interface SaveRecordPayload {
  appointmentId: string;
  symptoms?: string;
  diagnosis: string;
  icdCode?: string;
  clinicalNotes?: string;
  treatmentPlan?: string;
  specialtyResults?: SpecialtyResultsData;
  admissionOrder?: AdmissionOrderPayload | null;
  orderedServiceIds?: string[];
  prescription?: {
    notes?: string;
    items: {
      medicineId: string;
      quantity: number;
      dosage: string;
      frequency?: string;
      durationDays?: number;
      instructions?: string;
    }[];
  };
  publish?: boolean;
}

export interface SaveRecordResponse {
  medicalRecord: MedicalRecordDto;
  prescription: PrescriptionDto | null;
  invoices: InvoiceDto[];
  allergyWarnings: AllergyWarningDto[];
}

export const doctorApi = {
  // Y lệnh gắn với người bệnh (không chọn điều dưỡng)
  getProcedureRooms: () => apiClient.get<ProcedureRoomDto[]>('/doctor/procedure-rooms'),
  getPatientOrders: (patientId: string, params?: { date?: string }) =>
    apiClient.get<PatientOrdersDto>(`/doctor/patients/${patientId}/orders`, params),
  createOrders: (payload: {
    patientId: string;
    stayId?: string;
    medicalRecordId?: string;
    executionRoomId?: string;
    sign?: boolean;
    items: MedicalOrderItemInput[];
  }) => apiClient.post<MedicalOrderDto[]>('/doctor/orders', payload),
  signOrders: (orderIds: string[]) => apiClient.post<MedicalOrderDto[]>('/doctor/orders/sign', { orderIds }),
  stopOrder: (id: string, reason: string) =>
    apiClient.post<MedicalOrderDto>(`/doctor/orders/${id}/stop`, { reason }),
  getInpatientDepartments: () =>
    apiClient.get<DepartmentBedStatsDto[]>('/doctor/inpatient-departments'),
  getQueue: (params?: { date?: string; session?: SessionType }) =>
    apiClient.get<DoctorQueueResponseDto>('/doctor/queue', params),
  callNext: (payload: { date?: string; session: SessionType; completeCurrent?: boolean }) =>
    apiClient.post<AppointmentDto | null>('/doctor/queue/call-next', payload),
  updateAppointmentStatus: (
    id: string,
    payload: {
      status?: 'IN_PROGRESS' | 'COMPLETED' | 'NO_SHOW';
      action?: 'START' | 'COMPLETE' | 'NO_SHOW' | 'CALL_NEXT';
    }
  ) => apiClient.patch<AppointmentDto>(`/doctor/appointments/${id}/status`, payload),
  dispatchCls: (
    appointmentId: string,
    payload: {
      labOrders?: LabOrderItem[];
      orderedServiceIds?: string[];
      symptoms?: string;
      examFindings?: string;
      clinicalNotes?: string;
    }
  ) => apiClient.post<MedicalRecordDto>(`/doctor/appointments/${appointmentId}/dispatch-cls`, payload),
  getMyPatients: () =>
    apiClient.get<{
      items: Array<{
        id: string;
        recordId: string | null;
        recordCode: string | null;
        recordStatus: 'DRAFT' | 'PUBLISHED' | null;
        appointmentId: string | null;
        appointmentCode: string | null;
        appointmentDate: string;
        appointmentStatus: string | null;
        patientId: string;
        patientCode: string;
        patientName: string;
        patientPhone: string | null;
        patientGender: string | null;
        patientDob: string | null;
        diagnosis: string | null;
        icdCode: string | null;
        symptoms: string | null;
        treatmentPlan: string | null;
        followUpDate: string | null;
        clsTotal: number;
        clsCompleted: number;
        nursingTotal: number;
        nursingPending: number;
        imagingCount: number;
        prescriptionItemsCount: number;
        inpatientBed: { bedNumber: string; roomName: string; departmentName: string } | null;
        careStage: 'IN_TREATMENT' | 'COMPLETED';
        updatedAt: string;
      }>;
      counts: {
        total: number;
        inTreatment: number;
        completed: number;
      };
    }>('/doctor/my-patients'),
  getPatientHistory: (patientId: string) =>
    apiClient.get<{
      patient: PatientSummaryDto;
      appointments: AppointmentDto[];
      records: MedicalRecordDto[];
      medicalRecords?: MedicalRecordDto[];
    }>(`/doctor/patients/${patientId}`),
  checkAllergies: (payload: { patientId: string; medicineIds: string[] }) =>
    apiClient.post<{ warnings: AllergyWarningDto[]; hasWarnings: boolean }>(
      '/doctor/prescriptions/check-allergies',
      payload
    ),
  createRecord: (payload: SaveRecordPayload) =>
    apiClient.post<SaveRecordResponse>('/doctor/records', payload),
  updateRecord: (id: string, payload: Partial<SaveRecordPayload>) =>
    apiClient.put<SaveRecordResponse>(`/doctor/records/${id}`, payload),
  updateRecordAdmission: (id: string, payload: AdmissionOrderPayload) =>
    apiClient.patch<MedicalRecordDto>(`/doctor/records/${id}/admission`, payload),
  publishRecord: (id: string) =>
    apiClient.post<SaveRecordResponse>(`/doctor/records/${id}/publish`),
  simulateClsResults: (recordId: string) =>
    apiClient.post<{ recordId: string; labOrders: LabOrderItem[]; clinicalStage: string }>(
      `/doctor/records/${recordId}/simulate-cls-results`
    ),
  bookFollowUp: (payload: {
    patientId: string;
    date: string;
    session: SessionType;
    doctorId?: string;
    chiefComplaint?: string;
  }) => apiClient.post<AppointmentDto>('/doctor/follow-up', payload),
  getSchedules: (params?: { from?: string; to?: string }) =>
    apiClient.get<DoctorScheduleDto[]>('/doctor/schedules', params),
  // Bác sĩ không gửi maxPatients: số lượt mỗi buổi theo định mức Giám đốc đặt (backend từ chối nếu gửi).
  upsertSchedule: (payload: {
    date: string;
    session: SessionType;
    avgMinutesPerPatient?: number;
    isAvailable?: boolean;
    notes?: string;
  }) => apiClient.post<DoctorScheduleDto>('/doctor/schedules', payload),
  updateSchedule: (
    id: string,
    payload: {
      avgMinutesPerPatient?: number;
      isAvailable?: boolean;
      notes?: string;
    }
  ) => apiClient.patch<DoctorScheduleDto>(`/doctor/schedules/${id}`, payload),
  /** Xin nghỉ 1 buổi trực: gửi đơn cho Giám đốc duyệt (không tự tắt buổi khám) */
  requestLeave: (id: string, payload: { reason: string }) =>
    apiClient.post<{ scheduleId: string; status: 'PENDING'; reason: string; bookedCount: number; notifiedDirectors: number }>(
      `/doctor/schedules/${id}/leave-request`,
      payload
    ),
};

export const nurseApi = {
  getPatients: (search?: string, excludeAdmitted?: boolean) =>
    apiClient.get<PatientSummaryDto[]>('/nurse/patients', {
      search,
      excludeAdmitted: excludeAdmitted ? 'true' : undefined,
    }),
  getAppointments: (params?: {
    date?: string;
    session?: SessionType;
    status?: AppointmentStatus;
    search?: string;
  }) => apiClient.get<AppointmentDto[]>('/nurse/appointments', params),
  getClinicsLoad: (params?: { date?: string; session?: SessionType; departmentId?: string }) =>
    apiClient.get<ClinicLoadDto[]>('/nurse/clinics/load', params),
  routeAppointment: (appointmentId: string, doctorId: string) =>
    apiClient.post<{
      appointmentId: string;
      doctorId: string;
      doctorName: string;
      departmentName: string;
      roomName: string | null;
      queueNumber: number;
      waitingPosition: number;
    }>(`/nurse/appointments/${appointmentId}/route`, { doctorId }),
  checkInLookup: (payload: {
    appointmentId?: string;
    appointmentCode?: string;
    queueNumber?: number;
    doctorId?: string;
    date?: string;
    session?: SessionType;
  }) => apiClient.post<AppointmentDto>('/nurse/appointments/check-in', payload),
  checkInById: (id: string) =>
    apiClient.patch<AppointmentDto>(`/nurse/appointments/${id}/check-in`),
  createWalkIn: (payload: {
    patientId?: string;
    fullName?: string;
    phone?: string;
    dateOfBirth?: string;
    gender?: Gender;
    newPatient?: {
      fullName: string;
      phone?: string;
      dateOfBirth?: string;
      gender?: Gender;
    };
    doctorId: string;
    date?: string;
    session: SessionType;
    isPriority?: boolean;
    chiefComplaint?: string;
  }) => apiClient.post<AppointmentDto>('/nurse/appointments/walk-in', payload),
  getProcedures: (params?: { appointmentId?: string; date?: string }) =>
    apiClient.get<NursingProcedureDto[]>('/nurse/procedures', params),
  saveProcedure: (payload: {
    appointmentId: string;
    vitals: VitalsData;
    checklistData: ChecklistData;
    triageNotes?: string;
    allergies?: AllergyItem[];
    targetDoctorId?: string;
  }) => apiClient.post<NursingProcedureDto>('/nurse/procedures', payload),
  getClsOrders: (params?: { status?: string; category?: string; search?: string }) =>
    apiClient.get<ClsOrderTicketDto[]>('/nurse/cls/orders', params),
  submitClsResult: (
    recordId: string,
    orderKey: string,
    payload: {
      status?: 'IN_PROGRESS' | 'COMPLETED';
      result?: string;
      normalRange?: string;
      unit?: string;
      notes?: string;
      imageUrl?: string;
      imageCaption?: string;
      metrics?: LabMetricItem[];
    }
  ) =>
    apiClient.patch<{ ticket: ClsOrderTicketDto; allCompleted: boolean }>(
      `/nurse/cls/orders/${recordId}/${encodeURIComponent(orderKey)}/result`,
      payload
    ),
  // Bảng thực hiện y lệnh: "mine" = các buồng được phân công trong ca, "department" = cả khoa
  getWorklist: (params?: { scope?: 'mine' | 'department'; date?: string; shift?: NurseShiftCode; search?: string }) =>
    apiClient.get<WorklistDto>('/nurse/worklist', params),
  performAdministration: (
    id: string,
    payload: { rightsChecked: FiveRight[]; vitals?: Partial<VitalsData>; notes?: string }
  ) =>
    apiClient.post<{ administration: OrderAdministrationDto; visitCompleted: boolean }>(
      `/nurse/administrations/${id}/perform`,
      payload
    ),
  markAdministrationNotDone: (id: string, reason: string) =>
    apiClient.post<{ administration: OrderAdministrationDto; visitCompleted: boolean }>(
      `/nurse/administrations/${id}/not-done`,
      { reason }
    ),
  getPatientOrders: (patientId: string, params?: { date?: string }) =>
    apiClient.get<PatientOrdersDto>(`/nurse/patients/${patientId}/orders`, params),
  // Phân công buồng theo ca (điều dưỡng trưởng sửa, điều dưỡng xem)
  getShiftAssignments: (params?: { date?: string; shift?: NurseShiftCode; departmentId?: string }) =>
    apiClient.get<ShiftAssignmentDto>('/nurse/shift-assignments', params),
  saveShiftAssignments: (payload: {
    date: string;
    shift: NurseShiftCode;
    assignments: Array<{ roomId: string; nurseIds: string[] }>;
  }) => apiClient.put<ShiftAssignmentDto>('/nurse/shift-assignments', payload),
  copyPreviousShift: (payload: { date: string; shift: NurseShiftCode }) =>
    apiClient.post<ShiftAssignmentDto>('/nurse/shift-assignments/copy', payload),
  getPrescriptions: (params?: { status?: PrescriptionStatus; search?: string }) =>
    apiClient.get<PrescriptionDto[]>('/nurse/prescriptions', params),
  dispensePrescription: (id: string) =>
    apiClient.post<PrescriptionDto>(`/nurse/prescriptions/${id}/dispense`),
  getBeds: (params?: { departmentId?: string; status?: BedStatus; search?: string }) =>
    apiClient.get<NurseBedsResponseDto>('/nurse/beds', params),
  admitBed: (
    bedId: string,
    payload: { patientId: string; notes?: string; admissionRecordId?: string }
  ) => apiClient.post<BedDto>(`/nurse/beds/${bedId}/admit`, payload),
  autoAdmitBed: (payload: {
    patientId: string;
    departmentId: string;
    notes?: string;
    admissionRecordId?: string;
  }) => apiClient.post<BedDto>('/nurse/beds/auto-admit', payload),
  transferBed: (bedId: string, payload: { targetBedId: string; notes?: string }) =>
    apiClient.post<BedDto>(`/nurse/beds/${bedId}/transfer`, payload),
  dischargeBed: (bedId: string, payload?: { notes?: string }) =>
    apiClient.post<BedDto>(`/nurse/beds/${bedId}/discharge`, payload),
  updateBedStatus: (
    bedId: string,
    payload: { status: Extract<BedStatus, 'AVAILABLE' | 'MAINTENANCE'>; notes?: string }
  ) => apiClient.patch<BedDto>(`/nurse/beds/${bedId}/status`, payload),
  getAdmissionRequests: (params?: {
    status?: 'PENDING' | 'ASSIGNED' | 'CANCELLED' | 'ALL';
    departmentId?: string;
    search?: string;
  }) => apiClient.get<AdmissionRequestDto[]>('/nurse/admission-requests', params),
  assignAdmissionRequest: (
    recordId: string,
    payload: { mode: 'AUTO' | 'MANUAL'; bedId?: string; departmentId?: string; notes?: string }
  ) =>
    apiClient.post<{ bed: BedDto; admissionRequest: AdmissionRequestDto }>(
      `/nurse/admission-requests/${recordId}/assign`,
      payload
    ),
  cancelAdmissionRequest: (recordId: string, payload?: { reason?: string }) =>
    apiClient.post<AdmissionRequestDto>(`/nurse/admission-requests/${recordId}/cancel`, payload ?? {}),
};

/** Cổng Thu ngân (vai trò CASHIER) — /api/cashier */
export const cashierApi = {
  getInvoices: (params?: { status?: string; type?: InvoiceType; search?: string }) =>
    apiClient.get<InvoiceDto[]>('/cashier/invoices', params),
  confirmPayment: (id: string, payload?: { method?: PaymentMethod; notes?: string }) =>
    apiClient.post<{ invoice: InvoiceDto; payment?: PaymentDto }>(
      `/cashier/payments/${id}/confirm`,
      payload
    ),
  rejectPayment: (id: string, payload?: { reason?: string }) =>
    apiClient.post<{ invoice: InvoiceDto; payment?: PaymentDto }>(
      `/cashier/payments/${id}/reject`,
      payload
    ),
  getInpatientStays: (params?: { status?: InpatientStayStatus | 'ALL'; search?: string }) =>
    apiClient.get<InpatientStayDto[]>('/cashier/inpatient-stays', params),
  getInpatientStay: (id: string) => apiClient.get<InpatientStayDto>(`/cashier/inpatient-stays/${id}`),
  addDeposit: (id: string, payload: { amount: number; notes?: string }) =>
    apiClient.post<InpatientStayDto>(`/cashier/inpatient-stays/${id}/deposits`, payload),
  refund: (id: string, payload?: { method?: PaymentMethod; notes?: string }) =>
    apiClient.post<InpatientStayDto>(`/cashier/inpatient-stays/${id}/refund`, payload),
  searchPatients: (search: string) =>
    apiClient.get<CashierPatientDto[]>('/cashier/patients', { search }),
  getServices: (search?: string) => apiClient.get<CashierServiceDto[]>('/cashier/services', { search }),
  createInvoice: (payload: CounterInvoicePayload) =>
    apiClient.post<InvoiceDto>('/cashier/invoices', payload),
  cancelInvoice: (
    id: string,
    payload: { reason: string; approvedBy: string; refundMethod?: PaymentMethod }
  ) => apiClient.post<InvoiceDto>(`/cashier/invoices/${id}/cancel`, payload),
};

/** Cổng Quản trị hệ thống (ADMIN): tài khoản, khoa, phòng, giường (hạ tầng), danh mục. */
export const adminApi = {
  getDepartments: () => apiClient.get<DepartmentDto[]>('/admin/departments'),
  createDepartment: (payload: {
    code: string;
    name: string;
    description?: string;
    location?: string;
    consultationFee?: number;
  }) => apiClient.post<DepartmentDto>('/admin/departments', payload),
  updateDepartment: (id: string, payload: Partial<DepartmentDto>) =>
    apiClient.patch<DepartmentDto>(`/admin/departments/${id}`, payload),
  deleteDepartment: (id: string) => apiClient.delete<{ deleted: boolean }>(`/admin/departments/${id}`),
  getRooms: (params?: { departmentId?: string; roomType?: RoomType }) =>
    apiClient.get<RoomDto[]>('/admin/rooms', params),
  createRoom: (payload: {
    code: string;
    name: string;
    roomType: RoomType;
    floor?: string;
    departmentId: string;
    bedDailyRate?: number;
    bhytBedDailyRate?: number | null;
  }) => apiClient.post<RoomDto>('/admin/rooms', payload),
  updateRoom: (id: string, payload: Partial<RoomDto>) =>
    apiClient.patch<RoomDto>(`/admin/rooms/${id}`, payload),
  deleteRoom: (id: string) => apiClient.delete<{ deleted: boolean }>(`/admin/rooms/${id}`),
  getBeds: (params?: { departmentId?: string; status?: BedStatus }) =>
    apiClient.get<BedDto[]>('/admin/beds', params),
  getBedsOverview: (params?: { departmentId?: string; status?: BedStatus; search?: string }) =>
    apiClient.get<NurseBedsResponseDto>('/admin/beds/overview', params),
  createBed: (payload: {
    bedNumber: string;
    roomId: string;
    departmentId?: string;
    status?: BedStatus;
    notes?: string;
  }) => apiClient.post<BedDto>('/admin/beds', payload),
  updateBed: (
    id: string,
    payload: { bedNumber?: string; roomId?: string; status?: BedStatus; notes?: string }
  ) => apiClient.patch<BedDto>(`/admin/beds/${id}`, payload),
  deleteBed: (id: string) => apiClient.delete<{ deleted: boolean }>(`/admin/beds/${id}`),
  getDoctors: (params?: { departmentId?: string; search?: string }) =>
    apiClient.get<DoctorDto[]>('/admin/doctors', params),
  createDoctor: (payload: {
    email: string;
    password?: string;
    fullName: string;
    phone?: string;
    doctorCode: string;
    departmentId: string;
    roomId?: string;
    specialty: string;
    title?: string;
    bio?: string;
    yearsOfExperience?: number;
    consultationFee?: number;
    isOnDuty?: boolean;
  }) => apiClient.post<DoctorDto>('/admin/doctors', payload),
  updateDoctor: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch<DoctorDto>(`/admin/doctors/${id}`, payload),
  deleteDoctor: (id: string) => apiClient.delete<{ deleted: boolean }>(`/admin/doctors/${id}`),
  getNurses: (params?: { departmentId?: string; search?: string }) =>
    apiClient.get<NurseDto[]>('/admin/nurses', params),
  createNurse: (payload: {
    email: string;
    password?: string;
    fullName: string;
    phone?: string;
    nurseCode: string;
    departmentId: string;
    shift?: string;
    position?: 'STAFF' | 'HEAD';
  }) => apiClient.post<NurseDto>('/admin/nurses', payload),
  updateNurse: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch<NurseDto>(`/admin/nurses/${id}`, payload),
  deleteNurse: (id: string) => apiClient.delete<{ deleted: boolean }>(`/admin/nurses/${id}`),
  getMedicines: (params?: { search?: string; includeInactive?: boolean }) =>
    apiClient.get<MedicineDto[]>('/admin/medicines', params),
  createMedicine: (payload: {
    code: string;
    name: string;
    genericName?: string;
    unit: string;
    unitPrice: number;
    stockQuantity?: number;
    dosageForm?: string;
    contraindications?: MedicineContraindications;
    manufacturer?: string;
    bhytCovered?: boolean;
    bhytPrice?: number | null;
  }) => apiClient.post<MedicineDto>('/admin/medicines', payload),
  updateMedicine: (id: string, payload: Partial<MedicineDto>) =>
    apiClient.patch<MedicineDto>(`/admin/medicines/${id}`, payload),
  deleteMedicine: (id: string) => apiClient.delete<{ deleted: boolean }>(`/admin/medicines/${id}`),
  getServices: (params?: {
    category?: ServiceCategory;
    search?: string;
    includeInactive?: boolean;
  }) => apiClient.get<ServiceDto[]>('/admin/services', params),
  createService: (payload: {
    code: string;
    name: string;
    category: ServiceCategory;
    departmentId?: string | null;
    unitPrice: number;
    description?: string;
    bhytCovered?: boolean;
    bhytPrice?: number | null;
  }) => apiClient.post<ServiceDto>('/admin/services', payload),
  updateService: (id: string, payload: Partial<ServiceDto>) =>
    apiClient.patch<ServiceDto>(`/admin/services/${id}`, payload),
  deleteService: (id: string) => apiClient.delete<{ deleted: boolean }>(`/admin/services/${id}`),
};

export interface AuditLogDto {
  id: string;
  userId: string | null;
  userFullName: string | null;
  userEmail: string | null;
  userRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

/**
 * Cổng Giám đốc bệnh viện (DIRECTOR): bảng điều khiển, báo cáo số liệu tổng hợp,
 * nhật ký hệ thống, xem và chỉnh lịch bác sĩ. Không xem chi tiết bệnh án.
 */
export const directorApi = {
  getDashboard: (date?: string) => apiClient.get<AdminDashboardDto>('/director/dashboard', { date }),
  getDepartments: () => apiClient.get<DepartmentDto[]>('/director/departments'),
  getDoctors: (params?: { departmentId?: string; search?: string }) =>
    apiClient.get<DoctorDto[]>('/director/doctors', params),
  getSchedules: (params?: { doctorId?: string; departmentId?: string; from?: string; to?: string }) =>
    apiClient.get<DoctorScheduleDto[]>('/director/schedules', params),
  createSchedules: (payload: {
    doctorId: string;
    date?: string;
    fromDate?: string;
    toDate?: string;
    sessions?: SessionType[];
    maxPatients?: number;
    avgMinutesPerPatient?: number;
    isAvailable?: boolean;
  }) => apiClient.post<DoctorScheduleDto | DoctorScheduleDto[]>('/director/schedules', payload),
  updateSchedule: (id: string, payload: Partial<DoctorScheduleDto>) =>
    apiClient.patch<DoctorScheduleDto>(`/director/schedules/${id}`, payload),
  /** Đặt giới hạn tối thiểu / tối đa số bệnh nhân mỗi buổi cho 1 bác sĩ (null = không giới hạn). */
  updateDoctorShiftLimits: (
    doctorId: string,
    payload: {
      minPatientsPerShift: number | null;
      maxPatientsPerShift: number | null;
      applyToUpcoming?: boolean;
    }
  ) =>
    apiClient.patch<{
      doctor: DoctorDto;
      adjustedCount: number;
      skipped: { id: string; scheduleDate: string; session: SessionType; bookedCount: number; maxPatients: number }[];
    }>(`/director/doctors/${doctorId}/shift-limits`, payload),
  getAuditLogs: (params?: { action?: string; entityType?: string; userId?: string; page?: number; limit?: number }) =>
    apiClient.getWithMeta<AuditLogDto[]>('/director/audit-logs', params),
  exportCsvReport: (type: 'appointments' | 'revenue' | 'beds' | 'patients', params?: { from?: string; to?: string }) =>
    apiClient.downloadCsv('/director/reports/export', `antam-${type}-report.csv`, {
      type,
      from: params?.from,
      to: params?.to,
    }),
};

export const imagingApi = {
  getClusterStatus: () => apiClient.get<PacsClusterStatusDto>('/imaging/cluster-status'),
  listStudies: (params?: {
    patientId?: string;
    medicalRecordId?: string;
    modality?: ImagingModality;
    search?: string;
  }) => apiClient.get<ImagingStudyDto[]>('/imaging/studies', params),
  getStudyViewer: (studyId: string) =>
    apiClient.get<ImagingStudyDto>(`/imaging/studies/${studyId}`),
  updateStudyReport: (
    studyId: string,
    payload: {
      status: 'DRAFT' | 'READ_DONE' | 'APPROVED';
      templateScope?: 'TEMPLATE' | 'ORDER' | 'PERSONAL';
      templateCode?: string;
      descriptionHtml: string;
      conclusion: string;
      recommendation?: string;
      price?: number;
      selectedImages?: {
        id: string;
        url: string;
        sliceIndex: number;
        caption: string;
        capturedAt: string;
      }[];
      digitalSigned?: boolean;
      digitalSignedAt?: string;
      digitalSignedBy?: string;
      sentToHis?: boolean;
      sentToHisAt?: string;
      actionLabel?: string;
      setAsPrimary?: boolean;
      primaryDoctorUserId?: string;
    }
  ) => apiClient.patch<ImagingStudyDto>(`/imaging/studies/${studyId}/report`, payload),
  createStudy: (payload: {
    patientId: string;
    medicalRecordId?: string;
    appointmentId?: string;
    orderedByDoctorId?: string;
    modality: ImagingModality;
    bodyPart: string;
    title: string;
    sliceCount?: number;
    radiologistNote?: string;
    technicianName?: string;
    fileName?: string;
    fileBase64?: string;
    previewUrl?: string;
    dicomMetadata?: Record<string, unknown>;
  }) => apiClient.post<ImagingStudyDto>('/imaging/studies', payload),
  listAssets: (params?: { category?: StorageAssetCategory; patientId?: string }) =>
    apiClient.get<StorageAssetDto[]>('/imaging/assets', params),
  registerAsset: (payload: {
    originalName: string;
    mimeType: string;
    sizeBytes?: number;
    category: StorageAssetCategory;
    patientId?: string;
    imagingStudyId?: string;
    invoiceId?: string;
    fileBase64?: string;
    metadata?: Record<string, unknown>;
  }) => apiClient.post<StorageAssetDto>('/imaging/assets', payload),
};
