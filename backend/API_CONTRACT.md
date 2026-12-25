# An Tâm Hospital & Clinic Management System — REST API Contract

Base URL: `http://localhost:4000/api` (configurable via `VITE_API_URL`)

## 1. Conventions & Common Envelopes

### Authentication
All protected routes require:
```http
Authorization: Bearer <jwt_token>
```

### Sessions
- JWT lifetime defaults to `8h` (`JWT_EXPIRES_IN`). Tokens carry `tv` (= `User.tokenVersion`).
- `POST /api/auth/logout` increments `tokenVersion`, revoking every token of that account; changing the password does the same and `PATCH /api/auth/profile` then returns a fresh `token`. Deactivated accounts are rejected immediately.
- With `NODE_ENV=production`, a missing/default/short (< 32 chars) `JWT_SECRET` is replaced by a random per-process secret (warning logged).

### Standard Success Envelope
```json
{
  "success": true,
  "data": {},
  "meta": {
    "total": 100,
    "page": 1,
    "limit": 20
  }
}
```
(`meta` is included on paginated endpoints.)

### Standard Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Thông báo lỗi tiếng Việt dễ hiểu",
    "details": {}
  }
}
```

### Common Error Codes
- `UNAUTHORIZED` (401): Missing/invalid/expired JWT token
- `FORBIDDEN` (403): Insufficient role permissions
- `NOT_FOUND` (404): Resource does not exist
- `VALIDATION_ERROR` (400): Zod schema validation failure
- `CONFLICT` (409): Duplicate booking, full session, bed occupied, invalid state transition
- `ALLERGY_CONFLICT` / `INSUFFICIENT_STOCK` (400/409)
- `TOO_MANY_ATTEMPTS` (429): Too many failed logins / OTP attempts. Header `Retry-After` (seconds). Limits (in-memory, per backend process): 5 wrong passwords per email / 15 min → 15-min lock; 20 failures per IP / 15 min; 5 OTP requests per phone / 15 min; 10 wrong OTPs per phone / 15 min
- `DUPLICATE_BOOKING` (409): Patient already has an appointment with the same doctor in the same session, or a not-yet-finished one (`BOOKED`/`CHECKED_IN`/`IN_PROGRESS`) in the other session of the same day (applies to online booking, reschedule, walk-in and doctor follow-up)
- `PATIENT_ALREADY_EXISTS` (409): Walk-in "new patient" matches an existing patient by CCCD, BHYT card number (case-insensitive) or phone + full name. `details = { patientId, patientCode, fullName, matchedBy }`
- `CLS_UNPAID` (409): Lab/imaging (CLS) order has not been paid yet; results cannot be entered or received until its `CLS_SERVICE` invoice is `PAID`
- `INTERNAL_ERROR` (500)

### Critical Domain Rules
1. **Session-Based Outpatient Booking** (no 15-min fixed slot grid):
   - `MORNING`: `07:30` – `11:30`
   - `AFTERNOON`: `13:30` – `17:00`
   - 3 booking flows supported: `BY_DEPARTMENT`, `BY_DOCTOR`, `BY_DATE`.
2. **Atomic Sequential STT (`queueNumber`)**:
   - Issued inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` on `doctor_schedules`, enforced by PostgreSQL Partial Unique Indexes (`WHERE status <> 'CANCELLED'`).
   - Cancelled appointments keep their `queueNumber` intact (`last_queue_number` never decrements).
   - A patient cannot hold two active (`status <> 'CANCELLED'`) appointments for the same `(doctorId, date, session)`.
   - `estimatedTime` is computed from session start + `(queueNumber - 1) * avgMinutesPerPatient` formatted as `"HH:mm"`.

3. **Cashier role (`CASHIER`)**: payment confirmation/rejection and inpatient deposits/settlement belong to the cashier portal (`/api/cashier`). Nurses no longer have `payment:confirm`; they keep dispensing (`/api/nurse/prescriptions`).
4. **Prepaid CLS**: when a doctor dispatches lab/imaging orders, the system immediately creates one `CLS_SERVICE` invoice (`UNPAID`) for the new orders and notifies the patient. Technicians cannot submit results (`409 CLS_UNPAID`) until it is paid. Publishing the medical record no longer bills CLS items already invoiced. If the patient has an active inpatient stay, the CLS invoice is linked to the stay and may be settled at discharge instead.
5. **Per-line BHYT**: `Medicine` and `Service` carry `bhytCovered` and `bhytPrice` (BHYT reference price). For each invoice line: `bhytPayAmount = round(min(unitPrice, bhytPrice ?? unitPrice) × quantity × rate / 100)` when `bhytCovered`, otherwise 0. The consultation fee is capped at 42,100đ (Thông tư 22/2023, hạng I). `insuranceDiscount` is the sum of line amounts.
6. **BHYT card validity**: `Patient.insuranceValidFrom` / `insuranceValidTo` replace the old hardcoded 01/01–31/12 window. Expired or not-yet-valid cards give coverage 0. Cards without dates are accepted with `expiryUnknown: true`.
7. **Inpatient billing**: admitting to a bed opens an `InpatientStay` (`NT-…`) and an `INPATIENT_DEPOSIT` invoice (`TU-…`, max(1,000,000đ, 3 days × bed rate)). Bed days = discharge date − admission date (Vietnam time, Thông tư 39/2018 & Công văn 3385/BYT-KH-TC); a same-day stay counts as 1 day. Discharge creates an `INPATIENT_SETTLEMENT` invoice (`QT-…`) that merges bed days (BHYT bed rate from `Room.bhytBedDailyRate`) and unpaid stay-linked CLS invoices, subtracts paid deposits (`depositApplied`) and records any refund (`refundStatus = PENDING`) for the cashier.

---

## 2. Shared TypeScript Interfaces

```ts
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
export type RoomType = 'EXAMINATION' | 'INPATIENT_WARD' | 'TRIAGE' | 'PHARMACY' | 'LAB';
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

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    total: number;
    page: number;
    limit: number;
  };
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

export interface LabOrderItem {
  serviceId?: string;
  testName: string;
  category?: string;
  status: 'ORDERED' | 'COMPLETED';
  result?: string;
  normalRange?: string;
  unit?: string;
  notes?: string;
}

export interface SpecialtyResultsData {
  examFindings?: string;
  imagingNotes?: string;
  labOrders?: LabOrderItem[];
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
}

export interface NurseDto {
  id: string;
  userId: string;
  nurseCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  shift: string | null;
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
  scheduleDate: string; // YYYY-MM-DD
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
  checklistData: ChecklistData;
  triageNotes: string | null;
  recordedAt: string;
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
  doctorId: string;
  doctorCode: string;
  doctorName: string;
  doctorTitle: string | null;
  specialty: string;
  departmentId: string;
  departmentName: string;
  roomName: string | null;
  scheduleId: string | null;
  appointmentDate: string; // YYYY-MM-DD
  session: SessionType;
  queueNumber: number;
  estimatedTime: string;
  liveCurrentStt: number | null;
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
  totalAmount: number;
  status: InvoiceStatus;
  paidAt: string | null;
  createdAt: string;
  items: InvoiceItemDto[];
  payments: PaymentDto[];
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
  occupancyRate: number; // 0-100 integer or 1 decimal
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
  };
}
```

---

## 3. Endpoint Reference

### 3.1 Health & Auth

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server & service healthcheck |
| `POST` | `/api/auth/login` | Public | Email/password login -> JWT + `AuthUserDto` |
| `POST` | `/api/auth/register` | Public | Register new `PATIENT` account -> JWT + `AuthUserDto` |
| `GET` | `/api/auth/me` | Any auth | Current authenticated user & role profile |
| `PATCH` | `/api/auth/profile` | Any auth | Update `fullName`, `phone`, `avatarUrl`, or password |

**`POST /api/auth/login`**
- Body: `{ email: string, password: string }`
- Response `200`: `{ success: true, data: { token: string, user: AuthUserDto } }`

**`POST /api/auth/register`**
- Body: `{ email: string, password: string, fullName: string, phone?: string, dateOfBirth?: string, gender?: Gender, address?: string, nationalId?: string, insuranceNumber?: string }`
- Response `201`: `{ success: true, data: { token: string, user: AuthUserDto } }`

**`GET /api/auth/me`**
- Response `200`: `{ success: true, data: { user: AuthUserDto } }`

**`PATCH /api/auth/profile`**
- Body: `{ fullName?: string, phone?: string, avatarUrl?: string, currentPassword?: string, newPassword?: string }`
- Response `200`: `{ success: true, data: { user: AuthUserDto } }`

---

### 3.2 Public & Shared Catalog Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/departments` | Public | List active clinical departments (`?includeInactive=true`) |
| `GET` | `/api/doctors` | Public | Search/filter doctors (`?departmentId=&search=&onDuty=`) |
| `GET` | `/api/schedules/availability` | Public | Query session availability for all 3 booking flows |
| `GET` | `/api/services` | Public | List medical services & lab tests (`?category=&departmentId=&search=`) |
| `GET` | `/api/medicines` | `DOCTOR, NURSE, ADMIN` | Search medicine catalog (`?search=&inStockOnly=true`) |

**`GET /api/schedules/availability`**
- Query params:
  - `flow`: `'BY_DEPARTMENT' | 'BY_DOCTOR' | 'BY_DATE'` (optional)
  - `departmentId`: filter by department UUID
  - `doctorId`: filter by doctor UUID
  - `date`: exact date `YYYY-MM-DD`
  - `fromDate` / `toDate`: date range `YYYY-MM-DD` (defaults to today through +7 days when `date` omitted)
  - `session`: `'MORNING' | 'AFTERNOON'`
- Response `200`: `ApiSuccessResponse<ScheduleAvailabilityDto[]>`

---

### 3.3 Notifications (All Authenticated Users)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/notifications` | Any auth | List user's notifications (`?unreadOnly=true&limit=20`) |
| `PATCH` | `/api/notifications/:id/read` | Any auth | Mark one notification read |
| `PATCH` | `/api/notifications/read-all` | Any auth | Mark all notifications read |

**`GET /api/notifications`**
- Response `200`: `{ success: true, data: { items: NotificationDto[], unreadCount: number } }`

---

### 3.4 Patient Portal (`/api/patient`, Role: `PATIENT`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/patient/profile` | Get full patient health profile |
| `PUT` | `/api/patient/profile` | Update personal info, allergies, chronic conditions, BHYT, emergency contact |
| `PATCH` | `/api/patient/profile` | Partial update of patient health profile |
| `GET` | `/api/patient/appointments` | List patient appointments (`?status=&upcoming=true`) |
| `POST` | `/api/patient/appointments` | Book appointment by session (atomic STT issuance) |
| `GET` | `/api/patient/appointments/:id` | Detailed appointment view incl. live STT, vitals, record |
| `PATCH` | `/api/patient/appointments/:id/reschedule` | Reschedule to new date/session/doctor (issues new STT) |
| `PATCH` | `/api/patient/appointments/:id/cancel` | Cancel appointment (keeps existing STTs intact) |
| `GET` | `/api/patient/records` | List published medical records |
| `GET` | `/api/patient/records/:id` | Detailed medical record with vitals, labOrders & prescription |
| `GET` | `/api/patient/prescriptions` | List patient prescriptions |
| `GET` | `/api/patient/prescriptions/:id` | Detailed prescription |
| `GET` | `/api/patient/invoices` | List invoices (`?type=HOSPITAL_FEE|PRESCRIPTION&status=`) |
| `GET` | `/api/patient/invoices/:id` | Invoice details with items & payments |
| `GET` | `/api/patient/payments` | List patient payment receipts |
| `POST` | `/api/patient/payments` | Initiate simulated QR transfer or pay-at-counter request |

**`POST /api/patient/appointments`**
- Body:
  ```json
  {
    "doctorId": "uuid",
    "date": "2026-11-18",
    "session": "MORNING",
    "bookingFlow": "BY_DEPARTMENT",
    "chiefComplaint": "Đau đầu, chóng mặt nhẹ 2 ngày nay"
  }
  ```
- Response `201`: `ApiSuccessResponse<AppointmentDto>`

**`PATCH /api/patient/appointments/:id/reschedule`**
- Body: `{ date: string, session: SessionType, doctorId?: string }`
- Response `200`: `ApiSuccessResponse<AppointmentDto>`

**`PATCH /api/patient/appointments/:id/cancel`**
- Body: `{ reason?: string }`
- Response `200`: `ApiSuccessResponse<AppointmentDto>`

**`POST /api/patient/payments`**
- Body: `{ invoiceId: string, method: 'QR_TRANSFER' | 'COUNTER_CASH', notes?: string }`
- Behavior: Moves invoice `status` -> `PENDING_VERIFICATION` and creates a `PENDING` `Payment` awaiting nurse confirmation.
- Response `201`:
  ```json
  {
    "success": true,
    "data": {
      "payment": { ... },
      "invoice": { ... },
      "qrInfo": {
        "bankName": "Vietcombank - CN TP.HCM",
        "accountNumber": "1029384756",
        "accountName": "BENH VIEN DA KHOA AN TAM",
        "amount": 150000,
        "transferContent": "ANTAM HD-20261117-001",
        "qrDataString": "ANTAM|VCB|1029384756|150000|HD-20261117-001"
      }
    }
  }
  ```

---

### 3.5 Doctor Portal (`/api/doctor`, Role: `DOCTOR`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/doctor/queue` | Doctor's queue grouped by `morning` and `afternoon` ordered by STT (`?date=YYYY-MM-DD&session=`) |
| `POST` | `/api/doctor/queue/call-next` | Call next waiting patient in session (`{ date?, session, completeCurrent?: boolean }`). Only a patient *in the room* blocks (409) / is completed by `completeCurrent`; `IN_PROGRESS` patients whose `clinicalStage` is `WAITING_CLS`, `CLS_READY` or `WAITING_PAYMENT_ORDERS` are out of the room and neither block nor get completed. `completeCurrent` only completes a patient whose medical record is `PUBLISHED`, otherwise 409 `RECORD_NOT_PUBLISHED` (the doctor must finish the exam in the record first) |
| `PATCH` | `/api/doctor/appointments/:id/status` | Transition appointment status (`START`, `COMPLETE`, `NO_SHOW`, `CALL_NEXT`). `COMPLETE` while `clinicalStage = WAITING_CLS` → 409 (CLS results not back yet); `COMPLETE` when the medical record is missing or still `DRAFT` → 409 `RECORD_NOT_PUBLISHED` |
| `GET` | `/api/doctor/patients/:id` | Patient profile, allergies, chronic conditions, full visit/record history (`{ patient, appointments, records, medicalRecords }`) |
| `POST` | `/api/doctor/prescriptions/check-allergies` | Real-time allergy check (`{ patientId, medicineIds }`) -> `{ warnings, hasWarnings }` |
| `GET` | `/api/doctor/records/:id` | Load single medical record (draft or published) for editing |
| `POST` | `/api/doctor/records` | Create/save (and optionally publish) medical record + labOrders + prescription |
| `PUT` | `/api/doctor/records/:id` | Update medical record + prescription |
| `POST` | `/api/doctor/records/:id/publish` | Publish record, auto-create/update invoices, notify patient, complete appointment |
| `POST` | `/api/doctor/follow-up` | Book follow-up/referral appointment by date + session issuing STT. 409 `SESSION_FULL` when the target doctor already has `maxPatientsPerShift` bookings in that session |
| `GET` | `/api/doctor/schedules` | List doctor's own schedules (`?from=&to=`); each item also carries the director-set `minPatientsPerShift` / `maxPatientsPerShift` (read-only for the doctor) |
| `POST` | `/api/doctor/schedules` | Register/update a session (`{ date, session, avgMinutesPerPatient?, isAvailable?, notes? }`). **Doctors cannot choose the patient count**: a new session gets `maxPatients` from the director's limits (20 clamped into `[min, max]`), an existing one keeps its value; a `maxPatients` field sent by the client is ignored |
| `PATCH` | `/api/doctor/schedules/:id` | Toggle `isAvailable`, adjust `avgMinutesPerPatient` / `notes`. `maxPatients` is ignored (a body containing only `maxPatients` → 400); capacity is managed via `/api/director/schedules` |
| `POST` | `/api/doctor/schedules/:id/leave-request` | Doctor requests leave for one assigned session (`{ reason }`, 5–500 chars). Does **not** disable the session: notifies every active DIRECTOR (notification payload `kind: LEAVE_REQUEST`); the director approves by pausing the session (`PATCH /api/director/schedules/:id { isAvailable: false }`). `GET /api/doctor/schedules` returns `leaveRequest: { reason, requestedAt, status: PENDING \| APPROVED } \| null`. 409 `LEAVE_ALREADY_REQUESTED` on duplicates, 400 for past sessions |

**`GET /api/doctor/queue`**
- Query: `?date=YYYY-MM-DD&session=MORNING|AFTERNOON` (date defaults to today)
- Response `200`:
  ```ts
  {
    success: true,
    data: {
      date: string;
      morning: {
        schedule: DoctorScheduleDto | null;
        currentServing: AppointmentDto | null;
        nextWaiting: AppointmentDto | null;
        stats: { total: number; waiting: number; inProgress: number; completed: number };
        appointments: AppointmentDto[];
      };
      afternoon: { ... };
    }
  }
  ```

**`PATCH /api/doctor/appointments/:id/status`**
- Body: `{ status?: 'IN_PROGRESS' | 'COMPLETED' | 'NO_SHOW', action?: 'START' | 'COMPLETE' | 'NO_SHOW' | 'CALL_NEXT' }`
- Response `200`: `ApiSuccessResponse<AppointmentDto>`

**`POST /api/doctor/records`** & **`PUT /api/doctor/records/:id`**
- Body:
  ```json
  {
    "appointmentId": "uuid",
    "symptoms": "Sốt nhẹ 38.2°C, ho khan",
    "diagnosis": "Viêm họng cấp",
    "icdCode": "J02.9",
    "clinicalNotes": "Họng đỏ, amidan không sưng mủ",
    "treatmentPlan": "Uống thuốc 5 ngày, nghỉ ngơi, tái khám nếu sốt cao",
    "specialtyResults": {
      "examFindings": "Tim đều, phổi trong",
      "imagingNotes": "",
      "labOrders": [
        { "serviceId": "uuid", "testName": "Công thức máu", "status": "ORDERED" }
      ]
    },
    "orderedServiceIds": ["uuid"],
    "prescription": {
      "notes": "Uống đủ nước ấm",
      "items": [
        {
          "medicineId": "uuid",
          "quantity": 10,
          "dosage": "1 viên x 2 lần/ngày",
          "frequency": "Sáng - Tối",
          "durationDays": 5,
          "instructions": "Uống sau ăn"
        }
      ]
    },
    "publish": true
  }
  ```
- Response `201` / `200`:
  ```json
  {
    "success": true,
    "data": {
      "medicalRecord": { ... },
      "prescription": { ... },
      "invoices": [ ... ],
      "allergyWarnings": [ ... ]
    }
  }
  ```

**`POST /api/doctor/follow-up`**
- Body: `{ patientId: string, date: string, session: SessionType, doctorId?: string, chiefComplaint?: string }`
- Response `201`: `ApiSuccessResponse<AppointmentDto>`


#### Y lệnh (orders) — ra cho người bệnh, không chọn điều dưỡng

Y lệnh gắn với **người bệnh** (đợt nội trú `stayId` hoặc hồ sơ khám ngoại trú `medicalRecordId`). Người thực hiện được tra lúc cần: người bệnh → giường đang nằm (hoặc phòng thủ thuật `executionRoomId` với ngoại trú) → buồng → điều dưỡng được phân công buồng trong ca (`/api/nurse/shift-assignments`). Buồng chưa phân công thì báo cả khoa (`assigned: false`).

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/doctor/procedure-rooms` | Phòng thủ thuật / lưu theo dõi (`roomType = PROCEDURE`) |
| `GET` | `/api/doctor/patients/:id/orders` | `?date=` → `{ patient, responsible: { location, shift, shiftLabel, assigned, nurses[] } \| null, orders: MedicalOrderDto[] }` |
| `POST` | `/api/doctor/orders` | `{ patientId, stayId?, medicalRecordId?, executionRoomId?, sign?, items: MedicalOrderItemInput[] }` → `201`. Không truyền `stayId`/`medicalRecordId` thì lấy đợt nội trú đang điều trị. Dị ứng mức HIGH → 409 `ALLERGY_BLOCKED` |
| `POST` | `/api/doctor/orders/sign` | `{ orderIds: string[] }` — ký: chuyển `ACTIVE`, sinh lịch thực hiện, báo điều dưỡng phụ trách |
| `POST` | `/api/doctor/orders/:id/stop` | `{ reason }` (≥ 3 ký tự). Nháp → `CANCELLED`, đang hiệu lực → `STOPPED`, các lần chưa làm → `CANCELLED` |

`MedicalOrderItemInput`: `{ orderType: MEDICATION|PROCEDURE|MONITORING|CARE|DIET, title?, medicineId?, medicationName?, strength?, dose?, route?, timesPerDay?, scheduleTimes?: "HH:mm"[], startDate?, durationDays? (1–14), isStat?, monitoringMinutes?, instructions? }`. Thuốc bắt buộc `dose` và `route` (TT 23/2011/TT-BYT). Không có giờ hoặc `isStat` → một lần ngay khi ký.

Hồ sơ khám ngoại trú vẫn nhận `specialtyResults.nursingOrders` (dạng cũ): được chuyển thành y lệnh nháp của hồ sơ, ký khi công bố bệnh án.

**Y lệnh nội trú tại giường: dữ liệu (bảng `y_lenh`, `lan_thuc_hien_y_lenh`)**

- `y_lenh` (model `MedicalOrder`): một dòng là một y lệnh của bác sĩ cho người bệnh.
  - Gắn với `patient_id`, kèm `stay_id` (đợt nội trú) hoặc `medical_record_id` (hồ sơ ngoại trú), có thể kèm `treatment_sheet_id` (tờ điều trị sinh ra y lệnh).
  - `department_id` là khoa thực hiện; `execution_room_id` là phòng thủ thuật / lưu theo dõi (chỉ với ngoại trú).
  - Nội dung: `order_type` (MEDICATION, PROCEDURE, MONITORING, CARE, DIET), `title`, thuốc (`medicine_id`/`medication_name`, `strength`, `dose`, `route`), lịch (`times_per_day`, `schedule_times` JSONB "HH:mm" giờ VN, `start_date`, `duration_days` 1–14, `is_stat`), `monitoring_minutes`, `instructions`.
  - Không lưu tên điều dưỡng: người thực hiện được tra theo giường → buồng → phân công ca (`phan_cong_ca_dieu_duong`).
- Vòng đời `status`:
  - Mới tạo là `DRAFT`.
  - Khi ký thì thành `ACTIVE`, ghi `signed_at` và `signature_hash`, sinh các lần thực hiện, rồi báo điều dưỡng phụ trách.
  - Ngừng: nháp thành `CANCELLED`, đang hiệu lực thành `STOPPED` (ghi `stop_reason`, `stopped_by_user_id`).
  - Làm hết các lần thực hiện thì thành `COMPLETED`.
- `lan_thuc_hien_y_lenh` (model `OrderAdministration`): mỗi lần phải làm, theo `scheduled_at`.
  - Trạng thái `DUE`, `DONE`, `NOT_DONE` (bắt buộc `not_done_reason`, báo lại bác sĩ) hoặc `CANCELLED`.
  - Lưu người làm (`performed_by_nurse_id`, `performed_by_name`), kiểm tra 5 đúng (`rights_check`), sinh hiệu (`vitals`), buồng/giường lúc làm.
- Ca trực điều dưỡng theo giờ VN (`utils/shift.ts`): MORNING 07:00–14:00, AFTERNOON 14:00–21:00, NIGHT 21:00–07:00 (ca đêm tính theo ngày bắt đầu ca).
- Liên quan Cổng Bác sĩ (TV3):
  - Y lệnh nháp của hồ sơ ngoại trú được đồng bộ mỗi lần lưu hồ sơ (Lưu nháp, tự lưu chỉ định CLS, Gửi CLS): nháp không còn trong danh sách bị xóa, mục chưa có `id` được tạo mới.
  - Công bố bệnh án thì ký các nháp này. Nếu còn lần thực hiện chờ, lượt khám ở lại `IN_PROGRESS` với `clinicalStage = WAITING_PAYMENT_ORDERS` (ngoài phòng khám, không chặn gọi số).

---

### 3.6 Nurse Portal (`/api/nurse`, Role: `NURSE`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/nurse/patients` | Search patients (`?search=`) for walk-in or bed admission |
| `GET` | `/api/nurse/appointments` | List appointments (`?date=&session=&status=&search=`) |
| `POST` | `/api/nurse/appointments/check-in` | Check in by `{ appointmentId }` or `{ appointmentCode }` or `{ queueNumber, doctorId, date, session }` |
| `PATCH` | `/api/nurse/appointments/:id/check-in` | Check in appointment by ID |
| `POST` | `/api/nurse/appointments/walk-in` | Register walk-in appointment issuing next STT + optional priority flag (accepts flat patient fields or `newPatient` object) |
| `GET` | `/api/nurse/procedures` | List triage/nursing procedures (`?appointmentId=&date=`) |
| `POST` | `/api/nurse/procedures` | Save/upsert triage vitals JSONB & procedure checklist JSONB |
| `GET` | `/api/nurse/prescriptions` | List prescriptions for dispensing (`?status=PAID\|DISPENSED\|PENDING_PAYMENT&search=`) |
| `POST` | `/api/nurse/prescriptions/:id/dispense` | Dispense PAID prescription & decrement medicine stock |
| `GET` | `/api/nurse/beds` | List beds & occupancy stats (`?departmentId=&status=&search=`) |
| `POST` | `/api/nurse/beds/:id/admit` | Admit patient (`{ patientId, notes? }`); opens an inpatient stay + deposit invoice |
| `POST` | `/api/nurse/beds/:id/transfer` | Transfer patient to another available bed (`{ targetBedId, notes? }`) |
| `POST` | `/api/nurse/beds/:id/discharge` | Discharge patient (`{ notes? }`); creates the settlement invoice and refund |
| `PATCH` | `/api/nurse/beds/:id/status` | Set bed to `AVAILABLE` or `MAINTENANCE` (`{ status, notes? }`) |
| `GET` | `/api/nurse/worklist` | Bảng thực hiện y lệnh `?scope=mine\|department&date=&shift=MORNING\|AFTERNOON\|NIGHT&search=` → nhóm theo buồng → người bệnh → lần thực hiện (kèm lần quá hạn ≤ 24h) |
| `POST` | `/api/nurse/administrations/:id/perform` | `{ rightsChecked: ('patient'\|'drug'\|'dose'\|'route'\|'time')[], vitals?, notes? }`. Thuốc phải đủ 5 đúng, loại khác cần đúng người bệnh → 400 `RIGHTS_NOT_CHECKED`; khác khoa 403; không còn chờ 409. Trả `visitCompleted` khi lượt khám ngoại trú xong |
| `POST` | `/api/nurse/administrations/:id/not-done` | `{ reason }` — ghi không thực hiện được, báo bác sĩ ra y lệnh |
| `GET` | `/api/nurse/patients/:id/orders` | Y lệnh của người bệnh (như phía bác sĩ) |
| `GET` | `/api/nurse/shift-assignments` | `?date=&shift=` → buồng (số người bệnh, số cấp I, điều dưỡng được phân) + tải từng điều dưỡng, `canEdit` |
| `PUT` | `/api/nurse/shift-assignments` | Điều dưỡng trưởng khoa (`position = HEAD`): `{ date, shift, assignments: [{ roomId, nurseIds[] }] }` |
| `POST` | `/api/nurse/shift-assignments/copy` | Điều dưỡng trưởng: chép phân công ca liền trước `{ date, shift }` |

**`GET /api/nurse/beds`**
- Response `200`:
  ```ts
  {
    success: true,
    data: {
      summary: { total: number, occupied: number, available: number, maintenance: number, occupancyRate: number },
      byDepartment: DepartmentBedStatsDto[],
      beds: BedDto[]
    }
  }
  ```

---

### 3.6b Cashier Portal (`/api/cashier`, Role: `CASHIER`)

> Payment endpoints moved here from `/api/nurse/payments` (removed).

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/cashier/invoices` (alias `/payments`) | List invoices & payments (`?status=PENDING\|UNPAID\|PENDING_VERIFICATION\|PAID&type=CONSULTATION_FEE\|PRESCRIPTION\|CLS_SERVICE\|INPATIENT_DEPOSIT\|INPATIENT_SETTLEMENT\|SERVICE_FEE&search=`) |
| `POST` | `/api/cashier/payments/:id/confirm` | Atomic payment confirmation (`:id` = `invoiceId` or `paymentId`); records `confirmedByUserId`. Paying a `CLS_SERVICE` invoice unlocks the lab/imaging orders; paying a settlement marks the stay `SETTLED` |
| `POST` | `/api/cashier/payments/:id/reject` | Reject pending QR payment |
| `GET` | `/api/cashier/inpatient-stays` | List stays (`?status=ACTIVE\|DISCHARGED\|SETTLED&search=`) with running bill |
| `GET` | `/api/cashier/inpatient-stays/:id` | Stay detail: bed segments, deposits, invoices, `bill { items, subtotal, insuranceDiscount, patientShare, depositPaid, depositPending, balance, bedDays }` |
| `POST` | `/api/cashier/inpatient-stays/:id/deposits` | Add a deposit invoice (`{ amount ≥ 100000, notes? }`) → `201` |
| `POST` | `/api/cashier/inpatient-stays/:id/refund` | Record refund of excess deposit (`{ notes? }`); `409` if nothing to refund or already refunded |
| `GET` | `/api/cashier/patients?search=` | Find a patient at the counter (code, name, phone, CCCD, BHYT number; ≥ 2 chars). Returns BHYT validity/rate, active inpatient stay and unpaid invoice count |
| `GET` | `/api/cashier/services?search=` | Active service catalogue for counter receipts (price, BHYT price, in/out of BHYT list) |
| `POST` | `/api/cashier/invoices` | Create a counter receipt → `201`. `{ kind: "SERVICE", patientId, items: [{ serviceId, quantity }], applyBhyt?, notes? }` creates a `SERVICE_FEE` invoice (`DV-…`) with per-line BHYT when the card is valid; `{ kind: "DEPOSIT", patientId, amount ≥ 100000, notes? }` creates an `INPATIENT_DEPOSIT` for the patient's active stay (`409 NO_ACTIVE_STAY` otherwise) |
| `POST` | `/api/cashier/invoices/:id/cancel` | Cancel an unpaid invoice or refund a paid one. `{ reason ≥ 5 chars, approvedBy, refundMethod? }`; `refundMethod` (`COUNTER_CASH\|QR_TRANSFER\|CARD`) is required for paid invoices. Sets `CANCELLED`, `cancelReason`, `approvedBy`, `refundAmount`, `refundMethod`, `refundedAt`. `409` for settlements (`SETTLEMENT_LOCKED`), dispensed prescriptions (`ALREADY_DISPENSED`), deposits of a closed stay (`DEPOSIT_SETTLED`), performed CLS orders (`CLS_PERFORMED`) or pending QR payments. A cancelled CLS invoice blocks its order (`CLS_CANCELLED`) |

**Invoice types (`InvoiceType`)**: `CONSULTATION_FEE`, `PRESCRIPTION`, `CLS_SERVICE`, `INPATIENT_DEPOSIT`, `INPATIENT_SETTLEMENT`.
**Invoice line BHYT fields**: `bhytCovered?: boolean`, `bhytUnitPrice?: number`, `bhytPayAmount?: number`, `labOrderId?: string` (CLS lines). **Invoice**: `depositApplied: number`, `inpatientStayId: string \| null`.

---

### 3.7 System Admin Portal (`/api/admin`, Role: `ADMIN` — Quản trị hệ thống)

Quản trị hệ thống chỉ quản lý tài khoản nhân viên, khoa, phòng, giường (hạ tầng) và danh mục thuốc, dịch vụ.
Không có bảng điều khiển, báo cáo, bệnh án, hồ sơ bệnh nhân hay thao tác nhập/chuyển/xuất giường
(các thao tác giường nằm ở `/api/nurse/beds*` và `/api/nurse/admission-requests*`).
Danh sách giường trả về `currentPatient: null` (không lộ người bệnh đang nằm giường).

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/admin/departments` | List all departments |
| `POST` | `/api/admin/departments` | Create department |
| `PATCH` | `/api/admin/departments/:id` | Update department |
| `DELETE` | `/api/admin/departments/:id` | Deactivate/delete department |
| `GET` | `/api/admin/rooms` | List all rooms (`?departmentId=&roomType=`) |
| `POST` | `/api/admin/rooms` | Create room (inpatient wards: `bedDailyRate`, `bhytBedDailyRate`) |
| `PATCH` | `/api/admin/rooms/:id` | Update room |
| `DELETE` | `/api/admin/rooms/:id` | Deactivate/delete room |
| `GET` | `/api/admin/beds` | List all beds (`?departmentId=&status=`), `currentPatient` luôn `null` |
| `GET` | `/api/admin/beds/overview` | Floor-plan stats + beds (`?departmentId=&status=&search=`), `currentPatient` luôn `null` |
| `POST` | `/api/admin/beds` | Create bed |
| `PATCH` | `/api/admin/beds/:id` | Update bed (`bedNumber`, `roomId`, `status`, `notes`) |
| `DELETE` | `/api/admin/beds/:id` | Delete unoccupied bed |
| `GET` | `/api/admin/doctors` | List all doctors (`?departmentId=&search=`) |
| `POST` | `/api/admin/doctors` | Create doctor account + profile |
| `PATCH` | `/api/admin/doctors/:id` | Update doctor profile, room, `isOnDuty`, `isActive` |
| `DELETE` | `/api/admin/doctors/:id` | Deactivate doctor |
| `GET` | `/api/admin/nurses` | List all nurses (`?departmentId=&search=`) |
| `POST` | `/api/admin/nurses` | Create nurse account + profile |
| `PATCH` | `/api/admin/nurses/:id` | Update nurse profile, shift, `isActive` |
| `DELETE` | `/api/admin/nurses/:id` | Deactivate nurse |
| `GET` | `/api/admin/medicines` | List all medicines (`?search=&includeInactive=true`) |
| `POST` | `/api/admin/medicines` | Create medicine (`bhytCovered`, `bhytPrice`) |
| `PATCH` | `/api/admin/medicines/:id` | Update medicine & stock |
| `DELETE` | `/api/admin/medicines/:id` | Deactivate medicine |
| `GET` | `/api/admin/services` | List all services (`?category=&search=&includeInactive=true`) |
| `POST` | `/api/admin/services` | Create service (`bhytCovered`, `bhytPrice`) |
| `PATCH` | `/api/admin/services/:id` | Update service |
| `DELETE` | `/api/admin/services/:id` | Deactivate service |
| `GET` | `/api/admin/cashiers` | List cashier accounts (`?search=&includeInactive=true`) |
| `POST` | `/api/admin/cashiers` | Create cashier account `{ email, password, fullName, phone? }` |
| `PATCH` | `/api/admin/cashiers/:id` | Update name/phone, reset password, `isActive` (đổi mật khẩu / ngưng thì thu hồi phiên) |
| `DELETE` | `/api/admin/cashiers/:id` | Deactivate cashier (xóa mềm) |

### 3.7b Hospital Director Portal (`/api/director`, Role: `DIRECTOR` — Giám đốc bệnh viện)

Giám đốc xem số liệu tổng hợp, nhật ký và điều chỉnh lịch bác sĩ khi cần. Không xem chi tiết bệnh án,
hồ sơ bệnh nhân, phim chụp hay tệp của người bệnh; không sửa nghiệp vụ hằng ngày.

| Method | Path | Permission | Description |
|---|---|---|---|
| `GET` | `/api/director/dashboard` | `report:read` | KPIs, 7-day visits comparison, on-duty doctors, today appointments (đã ẩn thông tin người bệnh: `patientName`, `patientCode`, `patientPhone`, `chiefComplaint`… để trống), bed occupancy, revenue |
| `GET` | `/api/director/reports/export` | `report:read` | Download CSV report (`?type=appointments\|revenue\|beds\|patients&from=&to=`). Không có cột định danh người bệnh; `patients` là thống kê người bệnh mới theo ngày (tổng, Nam, Nữ, Khác, có BHYT) |
| `GET` | `/api/director/audit-logs` | `audit_log:read` | Nhật ký hệ thống (`?action=&entityType=&userId=&page=&limit=`) |
| `GET` | `/api/director/departments` | — | List departments (read-only, phục vụ lọc lịch) |
| `GET` | `/api/director/doctors` | — | List doctors (read-only, `?departmentId=&search=`) |
| `GET` | `/api/director/schedules` | `doctor_schedule:manage` | List schedules (`?doctorId=&departmentId=&from=&to=`) |
| `POST` | `/api/director/schedules` | `doctor_schedule:manage` | Create single or bulk schedules (`{ doctorId, date?, fromDate?, toDate?, sessions?: SessionType[], maxPatients?, avgMinutesPerPatient?, isAvailable? }`) |
| `PATCH` | `/api/director/schedules/:id` | `doctor_schedule:manage` | Update schedule (`maxPatients`, `avgMinutesPerPatient`, `isAvailable`) |
| `PATCH` | `/api/director/doctors/:id/shift-limits` | `doctor_schedule:manage` | Định mức bệnh nhân mỗi buổi khám của bác sĩ `{ minPatientsPerShift?: number\|null, maxPatientsPerShift?: number\|null, applyToUpcoming?: boolean }` (1–100, `null` = không giới hạn, tối thiểu ≤ tối đa) → `{ doctor, adjustedCount, skipped[] }`. `applyToUpcoming` kéo `maxPatients` của các buổi từ hôm nay vào khoảng mới (buổi đã có nhiều lịch hẹn hơn mức mới thì vào `skipped`) |

Định mức buổi khám của bác sĩ (`bac_si.min/max_patients_per_shift`) khác với ca trực điều dưỡng (MORNING/AFTERNOON/NIGHT, bảng `phan_cong_ca_dieu_duong`).
- Tạo hoặc sửa buổi có `maxPatients` ngoài khoảng định mức thì trả 400 `SHIFT_LIMIT_VIOLATION`.
- Buổi mới không nhập `maxPatients` lấy 20, kéo vào khoảng định mức.
- Tái khám vào buổi đã đủ `maxPatientsPerShift` thì trả 409 `SESSION_FULL`.

### 3.8 BHYT Routing & Referral Letters (`/api/bhyt`)

Mức hưởng thực tế = mức theo mã quyền lợi trên thẻ × tỷ lệ theo tuyến (Luật BHYT sửa đổi 2024, Điều 22).
`DANG_KY_BAN_DAU`, `CHUYEN_TUYEN` (giấy còn hạn), `CAP_CUU`, `BENH_HIEM` → 100% tỷ lệ tuyến.
`TU_DEN` → cấp ban đầu 100%; cấp cơ bản ngoại trú `BHYT_SELF_REFERRAL_OUTPATIENT_RATE` (mặc định 50), nội trú 100%;
cấp chuyên sâu ngoại trú 50%, nội trú 40%. Cấp của bệnh viện: env `HOSPITAL_TECH_LEVEL` (mặc định `CO_BAN`),
mã cơ sở: `HOSPITAL_BHYT_CODE`.

`Appointment` có thêm `visitType` (`BHYT` | `SERVICE`), `bhytRouting`, `bhytCardRate` (mức theo thẻ);
`bhytCoverageRate` là mức thực tế dùng tính hóa đơn. Đặt lịch nhận `visitType` (giữ `useBhyt` để tương thích).
`Patient` có thêm `registeredFacilityCode`, `registeredFacilityName`.

| Method | Path | Role | Description |
|---|---|---|---|
| `GET` | `/api/bhyt/policy` | any | Cấp bệnh viện và bảng tỷ lệ theo tuyến |
| `GET` | `/api/bhyt/appointments/:id/routing` | NURSE, CASHIER, DOCTOR | Thẻ, tuyến hiện tại, mức hưởng xem trước cho từng tuyến, giấy chuyển đến còn hạn |
| `PUT` | `/api/bhyt/appointments/:id/routing` | NURSE, CASHIER | `{ visitType, routing?, referral?, referralId?, registeredFacilityCode?, registeredFacilityName?, note? }`. 409 `ROUTING_LOCKED_BY_INVOICE` khi lượt khám đã có hóa đơn chưa hủy |
| `POST` | `/api/bhyt/referrals/outgoing` | DOCTOR | Lập giấy chuyển tuyến đi `{ medicalRecordId | inpatientStayId, toFacilityName, reason, ... }` |
| `GET` | `/api/bhyt/referrals` | NURSE, CASHIER, DOCTOR | `?patientId=&direction=IN|OUT` |
| `GET` | `/api/bhyt/referrals/mine` | PATIENT | Giấy chuyển tuyến của chính bệnh nhân |
| `GET` | `/api/bhyt/referrals/:id` | staff hoặc chính bệnh nhân | Chi tiết giấy |

### 3.9 Inpatient Daily Care (`/api/inpatient`)

Cấp chăm sóc 1–3 (Cấp I/II/III), ca trực `MORNING` (7–14h) | `AFTERNOON` (14–21h) | `NIGHT` (21–7h, sau 0h tính cho ngày trước).

| Method | Path | Role | Description |
|---|---|---|---|
| `GET` | `/api/inpatient/stays` | NURSE, DOCTOR | `?departmentId=&status=ACTIVE|DISCHARGED|SETTLED|ALL&search=` |
| `GET` | `/api/inpatient/stays/:id` | NURSE, DOCTOR | Chi tiết: chẩn đoán vào viện, phiếu chăm sóc, tờ điều trị, giấy ra viện, `orders`, `responsibleNurses` |
| `PUT` | `/api/inpatient/stays/:id/care-level` | NURSE, DOCTOR | `{ careLevel: 1..3, reason? }` |
| `POST` | `/api/inpatient/stays/:id/care-notes` | NURSE | Phiếu chăm sóc `{ shift?, vitals?, observations, nursingProblem?, interventions?, evaluation?, careLevel? }` |
| `GET` | `/api/inpatient/handovers` | NURSE | `?date=&departmentId=` (mặc định khoa của điều dưỡng) |
| `GET` | `/api/inpatient/handovers/nurses` | NURSE | Điều dưỡng có thể nhận ca |
| `POST` | `/api/inpatient/handovers` | NURSE | `{ shiftDate?, shift?, toUserId?, generalNotes?, notes: { [stayId]: string } }`; tự lấy danh sách người bệnh của khoa. 409 `HANDOVER_EXISTS` |
| `POST` | `/api/inpatient/handovers/:id/acknowledge` | NURSE | Người nhận ca xác nhận |
| `POST` | `/api/inpatient/stays/:id/treatment-sheets` | DOCTOR | Tờ điều trị `{ sheetDate?, progress, orders?, orderItems?: MedicalOrderItemInput[], medications?, careLevel?, diet? }`; cần ít nhất một trong `orders`/`orderItems`/`medications`. Tờ của ngày hôm nay sinh y lệnh đã ký từ `orderItems` + `medications` (`frequency` như "2 lần/ngày" → số lần) |
| `PUT` | `/api/inpatient/stays/:id/discharge-summary` | DOCTOR | Giấy ra viện (lưu nháp hoặc `sign: true`); đã ký thì 409 `DISCHARGE_SIGNED` |
| `GET` | `/api/inpatient/my/discharge-summaries` | PATIENT | Giấy ra viện đã ký của chính bệnh nhân |

---

## 4. Seed Demo Accounts (Password: `123456` for all demo users)

| Role | Name | Email | Code / Notes |
|---|---|---|---|
| `PATIENT` | Lê Minh Anh | `minhanh.patient@antam.vn` | `BN-08250` |
| `DOCTOR` | BS. Hoàng Minh Long | `long.doctor@antam.vn` | `BS-001` • Nội tổng quát • Phòng 201 |
| `DOCTOR` | BS. Trần Thảo Nguyên | `nguyen.doctor@antam.vn` | `BS-002` • Tim mạch • Phòng 305 |
| `DOCTOR` | BS. Nguyễn Quốc Huy | `huy.doctor@antam.vn` | `BS-003` • Nhi khoa • Phòng 102 |
| `NURSE` | ĐD. Phạm Thị Mai | `mai.nurse@antam.vn` | `DD-001` • Nội tổng quát • Điều dưỡng trưởng khoa (phân công ca) |
| `NURSE` | ĐD. Nguyễn Văn Tuấn | `vantuan.nurse@antam.vn` | `DD-003` • Nội tổng quát |
| `NURSE` | ĐD. Trần Thị Lan | `lan.nurse@antam.vn` | `DD-004` • Nội tổng quát • Ca sáng: buồng W-NOI-01..03 + phòng thủ thuật TT-NOI |
| `NURSE` | ĐD. Nguyễn Hoàng Yến | `yen.nurse@antam.vn` | `DD-002` • Ngoại • Điều dưỡng trưởng khoa |
| `CASHIER` | TN. Trần Thị Lan | `thungan.lan@antam.vn` | Phòng Tài chính Kế toán |
| `CASHIER` | TN. Võ Minh Hùng | `thungan.hung@antam.vn` | Phòng Tài chính Kế toán |
| `ADMIN` | Minh Anh (Quản trị hệ thống) | `admin@antam.vn` | System Admin |
| `DIRECTOR` | TS.BS Trần Quốc Bảo (Giám đốc) | `director@antam.vn` | Hospital Director |
