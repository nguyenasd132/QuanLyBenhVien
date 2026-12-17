# Graph Report - CNPM  (2026-12-16)

## Corpus Check
- 238 files · ~227,631 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 2, .example 1, .toml 1)

## Summary
- 1983 nodes · 5663 edges · 92 communities (88 shown, 4 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 80 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Frontend API Client & Inpatient Board
- Frontend Shared UI Primitives
- Dashboard Charts & Revenue Cards
- Admin Dashboard & Appointment Service
- Bed Allocation & Admission Service
- Admin Zod Validation Schemas
- Frontend App Router & Auth Shell
- Inpatient Bed & Admission DTOs
- Nurse Triage & Queue Routes
- Clinical Workflow & Appointment DTOs
- AppShell Layout & Navigation
- Vietnamese Domain Aliases & Types
- Backend Auth & Express Middleware
- API Contract & System Specs
- PACS Reporting Panel & Templates
- Express App, Prisma & Integration Tests
- Admin CRUD & CSV Export Schemas
- Doctor Exam & Prescription Schemas
- DICOM PACS Split-View Workstation
- Admin REST API Routes
- Appointment Booking & Queue Service
- Hospital Clinical Report PDF Forms
- CLS Results & Patient Result Service
- 4-Stage Clinical Journey UI Captures
- Payment, VietQR & Pharmacy Service
- Auth Routes, JWT & OTP Service
- RBAC Permission Matrix & Admin UI
- Orthanc PACS & MinIO Storage Service
- E2E Video Report Runner
- Patient Portal REST API Routes
- Doctor Record & Publish Tests
- Frontend Build & Vite Config
- Inpatient Ward Board Interactions
- Admin Staff & Catalog Provisioning
- Playwright E2E Core Portal Specs
- Frontend TypeScript Config
- Backend Env & Error Handler
- Official Clinical Report Form Modal
- Backend Dev Dependencies
- Drug Allergy & Contraindication Engine
- Backend TypeScript Config
- Docker Backend Environment Vars
- Bed Occupancy & Visits Charts
- Report: Doctor & Admin Use Cases
- Medication Schedule & Print Helpers
- Backend Package Manifest
- E2E Demo Presenter Helper
- Backend Runtime Dependencies
- Appointment Flow Integration Tests
- Report: Core Database Schema Docs
- E2E Package Manifest
- Docker MinIO Service Config
- Docker Frontend Service Config
- E2E 4-Stage Clinical Journey Spec
- Status Badges & Indicators
- Reusable Data Table Components
- Prisma Database Seed Script
- Backend NPM Scripts
- Docker PostgreSQL Service Config
- Report: Patient & Public Use Cases
- Frontend Runtime Dependencies
- EMR Publish Flow Tests
- Admin CRUD Integration Tests
- Docker Backend Build Config
- Docker Orthanc PACS Env Config
- Report: Nurse & Cashier Use Cases
- Report: Billing & Prescription Docs
- E2E Patient Booking Spec
- E2E Inpatient Floorplan Spec
- Toast Notification Provider
- Doctor Lifecycle & Deactivation
- Admin API Integration Tests
- Docker Compose Services & Volumes
- Docker Service Dependencies
- Report: System Architecture Overview
- Report: CLS & Orthanc PACS Docs
- E2E Nurse Billing & Beds Spec
- Docker Orthanc Container Config
- Button Component Variants
- Docker Postgres Healthcheck
- Report: Auth & RBAC Security Docs
- Report: Inpatient Bed Management Docs
- Frontend NPM Scripts
- Card Component Variants
- Alert & Tab Feedback Components
- Form Field Input Props
- ICD-10 Diagnosis Catalog Helper
- Modal Dialog & Class Utility
- Docker & Hybrid Dev Setup Guide

## God Nodes (most connected - your core abstractions)
1. `notFound()` - 79 edges
2. `Button` - 66 edges
3. `Card` - 65 edges
4. `Badge()` - 61 edges
5. `react` - 60 edges
6. `badRequest()` - 55 edges
7. `useToast()` - 55 edges
8. `Spinner()` - 54 edges
9. `Input` - 54 edges
10. `conflict()` - 53 edges

## Surprising Connections (you probably didn't know these)
- `An Tâm Hospital & Health Portal` --references--> `Automated Test Suite Guide (Vitest + Supertest for TV1)`  [EXTRACTED]
  README.md → backend/tests/README.md
- `Frontend HTML Entry Point (frontend/index.html)` --implements--> `Frontend Stack (React 18, TypeScript 5.6, Vite 5.4, Tailwind CSS 3.4)`  [INFERRED]
  frontend/index.html → README.md
- `Git Workflow & Base Code Protection Rules` --references--> `REST API Contract (Base URL /api)`  [EXTRACTED]
  README.md → backend/API_CONTRACT.md
- `Seeded Demo Accounts (Password 123456)` --semantically_similar_to--> `Seed Demo Accounts Specification (6 Demo Users)`  [EXTRACTED] [semantically similar]
  README.md → backend/API_CONTRACT.md
- `Cổng Điều dưỡng / Kỹ thuật viên CLS Portal Layout` --semantically_similar_to--> `An Tâm Patient Portal Sidebar-and-Breadcrumb Shell`  [INFERRED] [semantically similar]
  docs/images/ui/12-03a-doctor-cls-dispatch-and-results.png → docs/images/ui/12-01-patient-otp-and-bhyt-booking.png

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **22/09/2026 Clinical Workup Forms for Patient N26-0286881 (BS Trần Minh Triết)** — bieumau_duongtrungnguyen_22092026df2609220411_ecg_report, bieumau_duongtrungnguyen_22092026ra2609220478_xray_report, bieumau_duongtrungnguyen_22092026sb2609220241_thyroid_ultrasound_report, bieumau_duongtrungnguyen_22092026st2609220283_echocardiography_report, bieumau_duongtrungnguyen_id2609222089shmdhhnt_laboratory_report [EXTRACTED 1.00]

## Communities (92 total, 4 thin omitted)

### Community 0 - "Frontend API Client & Inpatient Board"
Cohesion: 0.05
Nodes (84): AdmissionQueueTab, DeptGroup, InpatientWardBoardProps, RoomGroup, ViewMode, AuthContextValue, AdmissionOrderPayload, API_BASE_URL (+76 more)

### Community 1 - "Frontend Shared UI Primitives"
Cohesion: 0.09
Nodes (39): Badge(), Button, EmptyState(), Spinner(), Tabs(), Input, Select, Modal() (+31 more)

### Community 2 - "Dashboard Charts & Revenue Cards"
Cohesion: 0.07
Nodes (41): RevenueBreakdownChart(), RevenueBreakdownProps, RevenueTooltip(), TooltipEntry, Card, CardContent(), CardHeader(), CardTitle() (+33 more)

### Community 3 - "Admin Dashboard & Appointment Service"
Cohesion: 0.04
Nodes (62): AdminDashboardDto, APPOINTMENT_INCLUDE, AppointmentDto, AppointmentRow, asArray(), assertDateOrder(), BED_INCLUDE, BedDto (+54 more)

### Community 4 - "Bed Allocation & Admission Service"
Cohesion: 0.09
Nodes (62): createBed(), deleteBed(), toBedDto(), updateBed(), updateSchedule(), assignAdmissionRequest(), cancelAdmissionRequest(), fetchAdmissionRequestByRecordId() (+54 more)

### Community 5 - "Admin Zod Validation Schemas"
Cohesion: 0.04
Nodes (56): adminBedStatusSchema, APPOINTMENT_STATUSES, BED_STATUSES, bedNumberField, bedStatusSchema, boolQuery, codeField, contraindicationsSchema (+48 more)

### Community 6 - "Frontend App Router & Auth Shell"
Cohesion: 0.08
Nodes (37): App(), AuthGate(), FullPageLoading(), RequireRole(), RootRedirect(), AppShell(), renderNavLinks(), AuthContext (+29 more)

### Community 7 - "Inpatient Bed & Admission DTOs"
Cohesion: 0.06
Nodes (50): AdmissionRequestDto, AdmitBedInput, admitBedSchema, admitPatientToBed(), asJsonArray(), AssignAdmissionRequestInput, assignAdmissionRequestSchema, AutoAdmitBedInput (+42 more)

### Community 8 - "Nurse Triage & Queue Routes"
Cohesion: 0.08
Nodes (45): APPOINTMENT_DETAIL_INCLUDE, AppointmentWithDetails, asJsonArray(), checkInLookupSchema, checklistSchema, computeLiveCurrentSttMap(), createWalkInSchema, getLiveCurrentSttForAppointment() (+37 more)

### Community 9 - "Clinical Workflow & Appointment DTOs"
Cohesion: 0.06
Nodes (45): AppointmentDto, NursingProcedureDto, PatientSummaryDto, AppointmentDto, NursingProcedureDto, AuthUserDto, ClinicLoadDto, clinicsLoadQuerySchema (+37 more)

### Community 10 - "AppShell Layout & Navigation"
Cohesion: 0.11
Nodes (28): AppShellProps, BreadcrumbItem, NavItem, roleBadgeLabels, EmptyStateProps, Alert(), QrCodeBox(), ApiError (+20 more)

### Community 11 - "Vietnamese Domain Aliases & Types"
Cohesion: 0.05
Nodes (44): BacSi, BenhNhan, BoDinhDangHoaDon, BoKiemTraDiUng, CaChupPacs, ChuyenKhoa, DanhGiaLichHen, DichVu (+36 more)

### Community 12 - "Backend Auth & Express Middleware"
Cohesion: 0.09
Nodes (31): authenticate(), requireRole(), asyncHandler(), validateBody(), validateQuery(), createStudySchema, registerAssetSchema, updateStudyReportSchema (+23 more)

### Community 13 - "API Contract & System Specs"
Cohesion: 0.05
Nodes (44): Admin Portal Endpoints (/api/admin/*), Allergy & Contraindication DTOs (AllergyItem, MedicineContraindications, AllergyWarningDto), Atomic Sequential STT (queueNumber) via SELECT FOR UPDATE, Doctor Portal Endpoints (/api/doctor/*), Standard Success/Error Envelopes & Error Codes, Health & Auth Endpoints (/api/health, /api/auth/*), JSONB Clinical DTOs (VitalsData, ChecklistData, LabOrderItem, SpecialtyResultsData), Notification Endpoints (/api/notifications) (+36 more)

### Community 14 - "PACS Reporting Panel & Templates"
Cohesion: 0.09
Nodes (37): extractPacsReport(), loadPersonalTemplates(), PacsReportingPanel(), applyEditorHtml(), handleAiFill(), handleApplyPeerReading(), handleApplyTemplate(), handleCaptureImage() (+29 more)

### Community 15 - "Express App, Prisma & Integration Tests"
Cohesion: 0.11
Nodes (26): app, globalForPrisma, prisma, signAuthToken(), createdInvoiceIds, TEST_STAMP, createdAppointmentIds, createdPatientIds (+18 more)

### Community 16 - "Admin CRUD & CSV Export Schemas"
Cohesion: 0.09
Nodes (33): createBedSchema, createDoctorSchema, createMedicineSchema, createSchedulesSchema, exportReportQuerySchema, listAppointmentsQuerySchema, listMedicinesQuerySchema, exportReportCsv() (+25 more)

### Community 17 - "Doctor Exam & Prescription Schemas"
Cohesion: 0.06
Nodes (34): AdmissionOrderInput, admissionOrderInputSchema, AppointmentStatusInput, CallNextInput, callNextSchema, CheckAllergiesInput, checkAllergiesSchema, CreateRecordInput (+26 more)

### Community 18 - "DICOM PACS Split-View Workstation"
Cohesion: 0.12
Nodes (24): DicomPacsViewerModal(), DicomPacsViewerModalProps, formatBytes(), MODALITY_META, MprPlane, RulerLine, SeriesThumb, ViewportLayout (+16 more)

### Community 19 - "Admin REST API Routes"
Cohesion: 0.06
Nodes (32): router, searchBedPatientsQuerySchema, createDepartmentSchema, createNurseSchema, createRoomSchema, createServiceSchema, dashboardQuerySchema, idParamSchema (+24 more)

### Community 20 - "Appointment Booking & Queue Service"
Cohesion: 0.14
Nodes (32): APPOINTMENT_INCLUDE, AppointmentWithRelations, BookAppointmentOptions, cancelAppointment(), CancelAppointmentInput, cancelAppointmentSchema, createAppointment(), createAppointmentForPatient() (+24 more)

### Community 21 - "Hospital Clinical Report PDF Forms"
Cohesion: 0.07
Nodes (34): Abdominal Organs Ultrasound Sections (Gan, Đường mật, Túi mật, Lách, Tụy, Thận, Bàng quang, Tiền liệt tuyến, Xoang bụng), Abdominal Ultrasound Report (SA261008-1015), Conclusion: Chưa thấy bất thường trên siêu âm bụng (BS CKII. Nguyễn Thu Thủy), Diagnosis: Viêm dạ dày ruột (K29.9) / Trĩ nội (K64.8), Khoa Chẩn đoán hình ảnh - Siêu âm (Khu A), Pk Chuyên Gia (Chuyên Khoa) - BS Võ Huy Văn, Diagnosis: Theo dõi tiêu ra máu (K92.2) / Khám sức khỏe tổng quát (Z00.0), ECG Conclusion: Nhịp xoang, Trục QRS lệch phải (ThS.BS. Nguyễn Đình Sơn Ngọc) (+26 more)

### Community 22 - "CLS Results & Patient Result Service"
Cohesion: 0.12
Nodes (30): mapAdmissionRecordToDto(), executeNursingOrder(), listClsOrders(), listNursingOrders(), submitClsResult(), getPatientIdByUserId(), getPatientPrescriptionDetail(), getPatientRecordDetail() (+22 more)

### Community 23 - "4-Stage Clinical Journey UI Captures"
Cohesion: 0.08
Nodes (32): BHYT 80% Insurance Coverage Badge, Phiếu khám ngoại trú An Tâm (Booking LH-20261206-F7FE60, STT #07, QR Check-in), An Tâm Patient Portal Sidebar-and-Breadcrumb Shell, UI Screenshot: Stage 1/4 Outpatient Booking Confirmation Slip (An Tâm Patient Portal), 15-Second Auto-Refresh Queue Status Polling Control, Live Appointment Queue & Room 204 Routing Card (STT #03, BS. Lê Hoàng Nam), UI Screenshot: Stage 2/4 Patient Appointments View After Nurse Check-in & Room Routing, Complete Blood Count Lab Result Card (WBC 12.8 G/L Elevated) (+24 more)

### Community 24 - "Payment, VietQR & Pharmacy Service"
Cohesion: 0.08
Nodes (29): asJsonArray(), ConfirmPaymentInput, confirmPaymentSchema, CreatePatientPaymentInput, createPatientPaymentSchema, dispenseNursePrescription(), EInvoiceDto, INVOICE_DETAIL_INCLUDE (+21 more)

### Community 25 - "Auth Routes, JWT & OTP Service"
Cohesion: 0.14
Nodes (25): router, asJsonArray(), AUTH_USER_INCLUDE, findUserByPhone(), getMe(), hashOtp(), issueTokenForUser(), login() (+17 more)

### Community 26 - "RBAC Permission Matrix & Admin UI"
Cohesion: 0.08
Nodes (26): CLS_SPECIALTY_KEYWORDS, DEFAULT_RBAC_MATRIX, getDefaultRbacState(), HospitalRoleGroup, inferDefaultRoleGroup(), loadRbacState(), MANAGED_ROLE_TABS, ManagedRoleTab (+18 more)

### Community 27 - "Orthanc PACS & MinIO Storage Service"
Cohesion: 0.15
Nodes (25): ClsOrderTicketDto, buildSimulatedClsTemplate(), createImagingStudy(), CreateImagingStudyInput, defaultDicomMetaByModality(), defaultPreviewByModality(), executeSimulatedClsCompletion(), formatStudyDto() (+17 more)

### Community 28 - "E2E Video Report Runner"
Cohesion: 0.07
Nodes (21): collectFiles(), detectedChannel, __dirname, dotEnv, durationSec, e2eRoot, env, exportedVideos (+13 more)

### Community 29 - "Patient Portal REST API Routes"
Cohesion: 0.10
Nodes (22): allergyItemSchema, asJsonArray(), chronicConditionItemSchema, createReviewSchema, emergencyContactSchema, mapPatientProfileToDto(), parseOptionalDateOfBirth(), PATIENT_PROFILE_INCLUDE (+14 more)

### Community 30 - "Doctor Record & Publish Tests"
Cohesion: 0.10
Nodes (22): appointmentStatusSchema, createRecordSchema, followUpSchema, prescriptionSchema, updateScheduleSchema, upsertScheduleSchema, auth(), book() (+14 more)

### Community 31 - "Frontend Build & Vite Config"
Cohesion: 0.11
Nodes (23): devDependencies, autoprefixer@^10.4.20, postcss@^8.4.49, tailwindcss@^3.4.15, @types/react@^18.3.12, @types/react-dom@^18.3.1, typescript@^5.6.3, vite@^5.4.11 (+15 more)

### Community 32 - "Inpatient Ward Board Interactions"
Cohesion: 0.14
Nodes (23): getShortSlotLabel(), InpatientWardBoard(), handleAdmit(), handleAutoAdmitSubmit(), handleAutoAssignAdmissionRequest(), handleCancelAdmissionSubmit(), handleDischarge(), handleManualAssignSubmit() (+15 more)

### Community 33 - "Admin Staff & Catalog Provisioning"
Cohesion: 0.14
Nodes (21): assertDepartmentActive(), assertEmailFree(), assertRoomCanDeactivate(), createDoctor(), createMedicine(), createNurse(), createRoom(), createService() (+13 more)

### Community 34 - "Playwright E2E Core Portal Specs"
Cohesion: 0.21
Nodes (9): prisma, { PrismaClient }, prisma, { PrismaClient }, STAMP, today, loginWithDemoCard(), visualStep() (+1 more)

### Community 35 - "Frontend TypeScript Config"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, baseUrl, isolatedModules, jsx, lib, module, moduleDetection (+11 more)

### Community 36 - "Backend Env & Error Handler"
Cohesion: 0.15
Nodes (15): createApp(), env, Express, Request, errorHandler(), notImplemented(), router, router (+7 more)

### Community 37 - "Official Clinical Report Form Modal"
Cohesion: 0.16
Nodes (15): BarcodeSvg(), ClinicalReportFormModal(), ClinicalReportFormModalProps, ClinicalReportPatientContext, DigitalSignatureBlock(), formatGenderVN(), formatSignTimeVN(), formatYear() (+7 more)

### Community 38 - "Backend Dev Dependencies"
Cohesion: 0.12
Nodes (17): devDependencies, supertest@^7.1.0, @types/bcryptjs@^2.4.6, @types/cors@^2.8.17, @types/express@^4.17.21, @types/jsonwebtoken@^9.0.9, @types/node@^22.14.0, @types/supertest@^6.0.3 (+9 more)

### Community 39 - "Drug Allergy & Contraindication Engine"
Cohesion: 0.24
Nodes (12): AllergyCheckMedicine, AllergyCheckPatient, checkMedicineAgainstPatient(), checkPrescriptionAllergies(), isRecord(), normalizeText(), parseChronicConditions(), parseContraindications() (+4 more)

### Community 40 - "Backend TypeScript Config"
Cohesion: 0.13
Nodes (14): compilerOptions, esModuleInterop, forceConsistentCasingInFileNames, module, moduleResolution, outDir, resolveJsonModule, rootDir (+6 more)

### Community 41 - "Docker Backend Environment Vars"
Cohesion: 0.13
Nodes (15): environment, CORS_ORIGIN, DATABASE_URL, JWT_EXPIRES_IN, JWT_SECRET, MINIO_ACCESS_KEY, MINIO_BUCKET, MINIO_ENDPOINT (+7 more)

### Community 42 - "Bed Occupancy & Visits Charts"
Cohesion: 0.18
Nodes (13): recharts@^2.13.3, BedOccupancyDonutChart(), BedOccupancyDonutProps, BedTooltip(), COLORS, TooltipEntry, CustomTooltipProps, VisitsComparisonChart() (+5 more)

### Community 43 - "Report: Doctor & Admin Use Cases"
Cohesion: 0.16
Nodes (14): Tác nhân Bác sĩ (Cổng Bác sĩ), Tác nhân Giám đốc Bệnh viện (Cổng Giám đốc), Dashboard KPI thời gian thực & Xuất báo cáo CSV UTF-8, Kê đơn an toàn & Cảnh báo/Chặn dị ứng thuốc tự động, UC04: Nhận, theo dõi và quản lý Thông báo hệ thống, UC07: Quản lý Hồ sơ sức khỏe điện tử (Dị ứng, Bệnh nền, BHYT), UC17: Quản lý Hàng đợi phòng khám theo Buổi và Gọi số tiếp theo, UC18: Khám lâm sàng chuẩn ICD-10, Chỉ định CLS và Y lệnh (+6 more)

### Community 44 - "Medication Schedule & Print Helpers"
Cohesion: 0.19
Nodes (7): buildEInvoiceHtml(), buildMedicationSchedulePreview(), buildPrescriptionHtml(), downloadTextFile(), normText(), BillingPage(), handleDownloadPrescription()

### Community 45 - "Backend Package Manifest"
Cohesion: 0.15
Nodes (12): description, prisma@^6.6.0, tsx@^4.19.3, main, name, overrides, rollup, prisma (+4 more)

### Community 46 - "E2E Demo Presenter Helper"
Cohesion: 0.40
Nodes (13): createDemoPresenter(), check(), clearSpotlight(), click(), focusTarget(), goto(), init(), pause() (+5 more)

### Community 47 - "Backend Runtime Dependencies"
Cohesion: 0.17
Nodes (12): dependencies, cors@^2.8.5, dotenv@^16.4.7, express@^4.21.2, helmet@^8.0.0, jsonwebtoken@^9.0.2, @prisma/client@^6.6.0, zod@^3.24.2 (+4 more)

### Community 48 - "Appointment Flow Integration Tests"
Cohesion: 0.20
Nodes (8): ApiEnvelope, AvailableSlot, BASE_URL, findAvailableSlots(), getFutureDateString(), sleep(), SLOWMO_MS, stepLog()

### Community 49 - "Report: Core Database Schema Docs"
Cohesion: 0.27
Nodes (12): Bảng appointments, Bảng audit_logs, Bảng departments, Bảng doctors, Bảng lich_truc_bac_si, Bảng notifications, Bảng nurses, Bảng rooms (+4 more)

### Community 50 - "E2E Package Manifest"
Cohesion: 0.17
Nodes (11): description, devDependencies, @playwright/test@^1.59.1, name, private, scripts, report, test (+3 more)

### Community 51 - "Docker MinIO Service Config"
Cohesion: 0.18
Nodes (11): MINIO_ROOT_PASSWORD, MINIO_ROOT_USER, command, container_name, environment, image, ports, restart (+3 more)

### Community 52 - "Docker Frontend Service Config"
Cohesion: 0.18
Nodes (11): VITE_API_URL, command, container_name, depends_on, environment, image, ports, restart (+3 more)

### Community 53 - "E2E 4-Stage Clinical Journey Spec"
Cohesion: 0.20
Nodes (7): clearSession(), DemoPresenter, loginWithEmail(), STAMP, today, DEFAULT_HUD, HudState

### Community 54 - "Status Badges & Indicators"
Cohesion: 0.20
Nodes (9): BadgeProps, badgeStyles, BadgeVariant, dotStyles, appointmentStatusMap, bedStatusMap, bookingTypeMap, invoiceStatusMap (+1 more)

### Community 55 - "Reusable Data Table Components"
Cohesion: 0.31
Nodes (10): TableBody(), TableCell(), TableColumn, TableContainer(), TableElement(), TableHead(), TableHeaderCell(), TableProps (+2 more)

### Community 56 - "Prisma Database Seed Script"
Cohesion: 0.31
Nodes (8): bcryptjs@^2.4.3, addDays(), computeEst(), getTodayVn(), main(), prisma, toDateOnly(), bcryptjs

### Community 57 - "Backend NPM Scripts"
Cohesion: 0.20
Nodes (10): scripts, build, dev, prisma:generate, prisma:migrate, prisma:seed, prisma:validate, start (+2 more)

### Community 58 - "Docker PostgreSQL Service Config"
Cohesion: 0.20
Nodes (10): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, container_name, environment, image, ports, restart (+2 more)

### Community 59 - "Report: Patient & Public Use Cases"
Cohesion: 0.22
Nodes (10): Tác nhân Bệnh nhân (Cổng Bệnh nhân), Tác nhân Khách vãng lai, Đặt lịch 3 luồng theo Buổi & Khóa chống trùng STT, UC02: Đăng ký tài khoản Bệnh nhân mới, UC03: Tra cứu công khai Đội ngũ Bác sĩ, Chuyên khoa và Trung tâm Trợ giúp, UC05: Đặt lịch khám 3 luồng theo Buổi, Xác thực BHYT và Cấp STT, UC06: Theo dõi STT trực tiếp, Đổi lịch và Hủy lịch hẹn (giữ nguyên STT), UC08: Tra cứu Bệnh án ký số, Kết quả CLS và Lịch nhắc uống thuốc (+2 more)

### Community 60 - "Frontend Runtime Dependencies"
Cohesion: 0.20
Nodes (10): dependencies, clsx@^2.1.1, lucide-react@^0.460.0, react@^18.3.1, react-dom@^18.3.1, react-router-dom@^6.28.0, tailwind-merge@^2.5.4, clsx (+2 more)

### Community 61 - "EMR Publish Flow Tests"
Cohesion: 0.22
Nodes (5): createdScheduleIds, invoices, service, STAMP, vitC

### Community 62 - "Admin CRUD Integration Tests"
Cohesion: 0.25
Nodes (6): createdBedIds, createdDepartmentIds, createdMedicineIds, createdRoomIds, createdServiceIds, STAMP

### Community 63 - "Docker Backend Build Config"
Cohesion: 0.25
Nodes (8): build, command, container_name, ports, restart, context, dockerfile, backend

### Community 64 - "Docker Orthanc PACS Env Config"
Cohesion: 0.25
Nodes (8): ORTHANC__AUTHENTICATION_ENABLED, ORTHANC__DICOM_AET, ORTHANC__DICOM_PORT, ORTHANC__DICOM_WEB__ENABLE, ORTHANC__HTTP_PORT, ORTHANC__NAME, ORTHANC__REGISTERED_USERS, environment

### Community 65 - "Report: Nurse & Cashier Use Cases"
Cohesion: 0.25
Nodes (8): Tác nhân Điều dưỡng & Thu ngân (Cổng Điều dưỡng), Thanh toán VietQR, Đối soát Thu ngân nguyên tử & Trừ tồn kho, Quy trình Đo sinh hiệu Triage, Tính BMI & Sàng lọc BHYT, UC09: Thanh toán Viện phí / Đơn thuốc qua VietQR và Hóa đơn điện tử, UC12: Đo chỉ số sinh hiệu Triage, Sàng lọc dị ứng/BHYT và Điều phối phòng khám, UC13: Tiếp nhận chỉ định và Cập nhật kết quả Cận lâm sàng, UC14: Thực hiện Y lệnh điều trị ngoại trú và Theo dõi sinh hiệu, UC15: Đối soát Thu ngân nguyên tử và Cấp phát thuốc trừ tồn kho

### Community 66 - "Report: Billing & Prescription Docs"
Cohesion: 0.32
Nodes (8): Bảng invoices, Bảng medicines, Bảng payments, Bảng prescriptions, Ký số Công bố EMR & Tách 2 Hóa đơn khấu trừ BHYT, AllergyChecker, PaymentService / PaymentAndBedService, RecordService

### Community 67 - "E2E Patient Booking Spec"
Cohesion: 0.25
Nodes (4): prisma, { Prisma, PrismaClient }, TARGET_DATE, testStartedAt

### Community 68 - "E2E Inpatient Floorplan Spec"
Cohesion: 0.25
Nodes (5): prisma, { PrismaClient }, STAMP, today, touchedBedIds

### Community 69 - "Toast Notification Provider"
Cohesion: 0.25
Nodes (7): toastColors, ToastContext, ToastContextValue, toastIcons, ToastItem, ToastProvider(), ToastType

### Community 70 - "Doctor Lifecycle & Deactivation"
Cohesion: 0.38
Nodes (7): assertDoctorCanDeactivate(), closeFutureSchedulesInTx(), deleteDoctor(), getDoctorOrThrow(), listDoctors(), toDoctorDto(), updateDoctor()

### Community 71 - "Admin API Integration Tests"
Cohesion: 0.33
Nodes (4): admin(), bearer(), created, STAMP

### Community 72 - "Docker Compose Services & Volumes"
Cohesion: 0.29
Nodes (6): services, volumes, frontend_node_modules, minio_data, orthanc_data, postgres_data

### Community 73 - "Docker Service Dependencies"
Cohesion: 0.29
Nodes (7): depends_on, minio, orthanc, postgres, condition, condition, condition

### Community 74 - "Report: System Architecture Overview"
Cohesion: 0.43
Nodes (7): Backend Node.js 22 + Express + Prisma ORM + Zod, Báo cáo Đồ án CNPM: Hệ thống Quản lý Bệnh viện An Tâm, Hạ tầng Docker Compose (5 containers) & Tailscale, Frontend React 18 + TypeScript + Vite + Tailwind CSS, Hệ thống Quản lý Bệnh viện và Cổng Sức khỏe An Tâm, Kiến trúc Web 3 tầng Client-Server (RESTful API), Kiểm thử đa tầng (Vitest, Supertest, Playwright)

### Community 75 - "Report: CLS & Orthanc PACS Docs"
Cohesion: 0.29
Nodes (7): Quy trình Cận lâm sàng (CLS) & Trình xem phim DICOM, Bảng appointment_reviews, Bảng ca_chup_pacs, Bảng medical_records, Bảng tep_luu_tru, Orthanc PACS (antam_orthanc, DICOM :4242, DICOMweb :8042), ClinicalWorkflowService

### Community 76 - "E2E Nurse Billing & Beds Spec"
Cohesion: 0.29
Nodes (4): prisma, { PrismaClient }, STAMP, today

### Community 77 - "Docker Orthanc Container Config"
Cohesion: 0.33
Nodes (6): container_name, image, ports, restart, volumes, orthanc

### Community 78 - "Button Component Variants"
Cohesion: 0.33
Nodes (5): ButtonProps, ButtonSize, ButtonVariant, sizeClasses, variantClasses

### Community 79 - "Docker Postgres Healthcheck"
Cohesion: 0.40
Nodes (5): interval, retries, test, timeout, healthcheck

### Community 80 - "Report: Auth & RBAC Security Docs"
Cohesion: 0.40
Nodes (5): Bảo mật Xác thực bcrypt, JWT, OTP & RBAC 4 vai trò, Bảng patients, Bảng users, AuthService, UC01: Đăng nhập hệ thống (Email/Mật khẩu hoặc OTP) và Phân cổng vai trò

### Community 81 - "Report: Inpatient Bed Management Docs"
Cohesion: 0.40
Nodes (5): Bảng beds, Điều phối 200 Giường bệnh nội trú (Xếp, Chuyển, Xuất viện), BedService, UC16: Điều phối Giường bệnh nội trú, UC20: Ký số Công bố Bệnh án, Tách 2 Hóa đơn BHYT, Tái khám & Nhập viện

### Community 82 - "Frontend NPM Scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, preview, typecheck

### Community 83 - "Card Component Variants"
Cohesion: 0.40
Nodes (4): CardDescription(), CardFooter(), CardProps, paddingClasses

### Community 84 - "Alert & Tab Feedback Components"
Cohesion: 0.40
Nodes (4): alertIcons, alertStyles, AlertVariant, TabItem

### Community 85 - "Form Field Input Props"
Cohesion: 0.40
Nodes (4): InputProps, SelectOption, SelectProps, TextareaProps

### Community 86 - "ICD-10 Diagnosis Catalog Helper"
Cohesion: 0.50
Nodes (4): ICD10_CATALOG, Icd10CodeItem, norm(), searchIcd10Catalog()

### Community 88 - "Docker & Hybrid Dev Setup Guide"
Cohesion: 0.67
Nodes (3): Docker Compose 3-Container Setup (antam-postgres, antam-backend, antam-frontend), Hybrid Dev Mode (Docker Postgres + Local Backend/Frontend with Vite Proxy), PostgreSQL Port & Env Configuration (5432 vs 5433 & backend/.env)

## Knowledge Gaps
- **59 isolated node(s):** `RFC-4180`, `Backend Stack (Node.js 22, Express 4, TypeScript 5.8, Zod, JWT, bcryptjs)`, `Database Stack (PostgreSQL 16, Prisma ORM 6, 17 tables, 12 JSONB, GIN & Partial Unique Index)`, `Implemented Auth & Health Module (auth.service.ts, auth.routes.ts, GET /api/health)`, `Pending Business Service & Router Modules (501 NOT_IMPLEMENTED TODOs)` (+54 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 783 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `AppShell Layout & Navigation` to `Frontend API Client & Inpatient Board`, `Frontend Shared UI Primitives`, `Dashboard Charts & Revenue Cards`, `Frontend App Router & Auth Shell`, `PACS Reporting Panel & Templates`, `DICOM PACS Split-View Workstation`, `RBAC Permission Matrix & Admin UI`, `Frontend Build & Vite Config`, `Official Clinical Report Form Modal`, `Bed Occupancy & Visits Charts`, `Status Badges & Indicators`, `Reusable Data Table Components`, `Frontend Runtime Dependencies`, `Toast Notification Provider`, `Button Component Variants`, `Card Component Variants`, `Alert & Tab Feedback Components`, `Form Field Input Props`, `Modal Dialog & Class Utility`?**
  _High betweenness centrality (0.181) - this node is a cross-community bridge._
- **What connects `RFC-4180`, `Backend Stack (Node.js 22, Express 4, TypeScript 5.8, Zod, JWT, bcryptjs)`, `Database Stack (PostgreSQL 16, Prisma ORM 6, 17 tables, 12 JSONB, GIN & Partial Unique Index)` to the rest of the system?**
  _59 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Frontend API Client & Inpatient Board` be split into smaller, more focused modules?**
  _Cohesion score 0.048189762796504367 - nodes in this community are weakly interconnected._
- **Should `Frontend Shared UI Primitives` be split into smaller, more focused modules?**
  _Cohesion score 0.09448416751787539 - nodes in this community are weakly interconnected._
- **Should `Dashboard Charts & Revenue Cards` be split into smaller, more focused modules?**
  _Cohesion score 0.07355769230769231 - nodes in this community are weakly interconnected._
- **Should `Admin Dashboard & Appointment Service` be split into smaller, more focused modules?**
  _Cohesion score 0.04265873015873016 - nodes in this community are weakly interconnected._
- **Should `Bed Allocation & Admission Service` be split into smaller, more focused modules?**
  _Cohesion score 0.0890937019969278 - nodes in this community are weakly interconnected._