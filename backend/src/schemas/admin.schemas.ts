import { z } from 'zod';

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** Chuỗi tùy chọn: '' -> null, trim khoảng trắng. */
const nullableText = (max: number) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());

/** Mã (code): chữ/số/gạch ngang/gạch dưới, tự viết hoa. */
const codeField = z
  .string()
  .trim()
  .min(2, 'Mã phải có ít nhất 2 ký tự')
  .max(30, 'Mã tối đa 30 ký tự')
  .regex(/^[A-Za-z0-9_-]+$/, 'Mã chỉ gồm chữ, số, gạch ngang (-) hoặc gạch dưới (_)')
  .transform((v) => v.toUpperCase());

const nameField = z.string().trim().min(1, 'Tên không được để trống').max(200);

const moneyField = z.number().int('Giá phải là số nguyên (VNĐ)').min(0, 'Giá không được âm').max(1_000_000_000);

const uuidField = z.string().uuid('ID không hợp lệ');

const boolQuery = z.preprocess(
  (v) => (v === 'true' ? true : v === 'false' ? false : v),
  z.boolean().optional()
);

export const ROOM_TYPES = ['EXAMINATION', 'INPATIENT_WARD', 'TRIAGE', 'PHARMACY', 'LAB', 'PROCEDURE'] as const;
export const BED_STATUSES = ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE'] as const;
export const SERVICE_CATEGORIES = ['CONSULTATION', 'LAB_TEST', 'IMAGING', 'PROCEDURE'] as const;

export const roomTypeSchema = z.enum(ROOM_TYPES);
export const bedStatusSchema = z.enum(BED_STATUSES);
export const serviceCategorySchema = z.enum(SERVICE_CATEGORIES);

export const idParamSchema = z.object({ id: uuidField });

export const createDepartmentSchema = z.object({
  code: codeField,
  name: nameField,
  description: nullableText(1000),
  location: nullableText(200),
  consultationFee: moneyField.optional()
});

export const updateDepartmentSchema = z.object({
  code: codeField.optional(),
  name: nameField.optional(),
  description: nullableText(1000),
  location: nullableText(200),
  consultationFee: moneyField.optional(),
  isActive: z.boolean().optional()
});

/* Phòng (rooms)*/
export const listRoomsQuerySchema = z.object({
  departmentId: uuidField.optional(),
  roomType: roomTypeSchema.optional()
});

export const createRoomSchema = z.object({
  code: codeField,
  name: nameField,
  roomType: roomTypeSchema,
  floor: nullableText(50),
  departmentId: uuidField,
  bedDailyRate: z.number().int().min(0).max(100_000_000).optional(),
  bhytBedDailyRate: z.number().int().min(0).max(100_000_000).nullable().optional()
});

export const updateRoomSchema = z.object({
  code: codeField.optional(),
  name: nameField.optional(),
  roomType: roomTypeSchema.optional(),
  floor: nullableText(50),
  departmentId: uuidField.optional(),
  bedDailyRate: z.number().int().min(0).max(100_000_000).optional(),
  bhytBedDailyRate: z.number().int().min(0).max(100_000_000).nullable().optional(),
  isActive: z.boolean().optional()
});


/* Giường bệnh (beds)*/
export const listBedsQuerySchema = z.object({
  departmentId: uuidField.optional(),
  status: bedStatusSchema.optional()
});

const bedNumberField = z
  .string()
  .trim()
  .min(1, 'Số giường không được để trống')
  .max(30, 'Số giường tối đa 30 ký tự');

/** Admin chỉ được tạo giường AVAILABLE/MAINTENANCE; OCCUPIED do luồng nhập viện của điều dưỡng. */
const adminBedStatusSchema = z.enum(['AVAILABLE', 'MAINTENANCE']);

export const createBedSchema = z.object({
  bedNumber: bedNumberField,
  roomId: uuidField,
  departmentId: uuidField.optional(),
  status: adminBedStatusSchema.optional(),
  notes: nullableText(500)
});

export const updateBedSchema = z.object({
  bedNumber: bedNumberField.optional(),
  roomId: uuidField.optional(),
  status: adminBedStatusSchema.optional(),
  notes: nullableText(500)
});

/* Thuốc (medicines) + chống chỉ định JSONB*/
const stringList = z
  .array(z.string().trim().min(1, 'Không được có phần tử rỗng').max(100))
  .max(50, 'Tối đa 50 phần tử')
  .transform((list) => {
    // Loại trùng không phân biệt hoa/thường nhưng giữ nguyên cách viết của phần tử đầu tiên.
    const seen = new Map<string, string>();
    for (const item of list) {
      const key = item.toLowerCase();
      if (!seen.has(key)) seen.set(key, item);
    }
    return Array.from(seen.values());
  });

/**
 * Cấu trúc JSONB `medicines.contraindications` (khớp MedicineContraindications trong API_CONTRACT):
 *   { allergens?: string[]; conditions?: string[]; warningText?: string }
 * strict(): từ chối khóa lạ để JSONB luôn sạch.
 */
export const contraindicationsSchema = z
  .object({
    allergens: stringList.optional(),
    conditions: stringList.optional(),
    warningText: z.preprocess(emptyToNull, z.string().trim().max(500).nullable().optional())
  })
  .strict()
  .transform((v) => {
    const out: { allergens?: string[]; conditions?: string[]; warningText?: string } = {};
    if (v.allergens && v.allergens.length > 0) out.allergens = v.allergens;
    if (v.conditions && v.conditions.length > 0) out.conditions = v.conditions;
    if (v.warningText) out.warningText = v.warningText;
    return out;
  });

export const listMedicinesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  includeInactive: boolQuery
});

export const createMedicineSchema = z.object({
  code: codeField,
  name: nameField,
  genericName: nullableText(200),
  unit: z.string().trim().min(1, 'Đơn vị tính không được để trống').max(30),
  unitPrice: moneyField,
  stockQuantity: z.number().int().min(0, 'Tồn kho không được âm').max(10_000_000).optional(),
  dosageForm: nullableText(100),
  contraindications: contraindicationsSchema.optional(),
  manufacturer: nullableText(200),
  bhytCovered: z.boolean().optional(),
  bhytPrice: z.number().int().min(0).max(1_000_000_000).nullable().optional()
});

export const updateMedicineSchema = z.object({
  code: codeField.optional(),
  name: nameField.optional(),
  genericName: nullableText(200),
  unit: z.string().trim().min(1).max(30).optional(),
  unitPrice: moneyField.optional(),
  stockQuantity: z.number().int().min(0).max(10_000_000).optional(),
  dosageForm: nullableText(100),
  contraindications: contraindicationsSchema.optional(),
  manufacturer: nullableText(200),
  bhytCovered: z.boolean().optional(),
  bhytPrice: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  isActive: z.boolean().optional()
});


/* Dịch vụ kỹ thuật (services)*/
export const listServicesQuerySchema = z.object({
  category: serviceCategorySchema.optional(),
  search: z.string().trim().max(100).optional(),
  includeInactive: boolQuery
});

export const createServiceSchema = z.object({
  code: codeField,
  name: nameField,
  category: serviceCategorySchema,
  departmentId: uuidField.nullable().optional(),
  unitPrice: moneyField,
  description: nullableText(1000),
  bhytCovered: z.boolean().optional(),
  bhytPrice: z.number().int().min(0).max(1_000_000_000).nullable().optional()
});

export const updateServiceSchema = z.object({
  code: codeField.optional(),
  name: nameField.optional(),
  category: serviceCategorySchema.optional(),
  departmentId: uuidField.nullable().optional(),
  unitPrice: moneyField.optional(),
  description: nullableText(1000),
  bhytCovered: z.boolean().optional(),
  bhytPrice: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  isActive: z.boolean().optional()
});


/* Nhân sự & Lịch trực (chỉ đọc; ghi/sửa chờ TV3/TV4)*/
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Ngày không hợp lệ');

export const listStaffQuerySchema = z.object({
  departmentId: uuidField.optional(),
  search: z.string().trim().max(100).optional()
});

export const listSchedulesQuerySchema = z.object({
  doctorId: uuidField.optional(),
  departmentId: uuidField.optional(),
  from: dateString.optional(),
  to: dateString.optional()
});


/* Dashboard, tra cứu toàn viện, xuất báo cáo*/
export const APPOINTMENT_STATUSES = ['BOOKED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
export const RECORD_STATUSES = ['DRAFT', 'PUBLISHED'] as const;
export const REPORT_TYPES = ['appointments', 'revenue', 'beds', 'patients'] as const;

/**
 * page/limit không dùng .default() để kiểu vào = kiểu ra (khớp validateQuery<T>(ZodSchema<T>));
 * giá trị mặc định (page 1, limit 20) được áp dụng trong service.
 */
const pageField = z.coerce.number().int().min(1).max(1000).optional();
const limitField = z.coerce.number().int().min(1).max(100).optional();
const searchField = z.string().trim().max(100).optional();

export const dashboardQuerySchema = z.object({ date: dateString.optional() });

export const listAppointmentsQuerySchema = z.object({
  date: dateString.optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  departmentId: uuidField.optional(),
  doctorId: uuidField.optional(),
  search: searchField,
  page: pageField,
  limit: limitField
});

export const listPatientsQuerySchema = z.object({
  search: searchField,
  page: pageField,
  limit: limitField
});

export const listRecordsQuerySchema = z.object({
  search: searchField,
  doctorId: uuidField.optional(),
  departmentId: uuidField.optional(),
  status: z.enum(RECORD_STATUSES).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  page: pageField,
  limit: limitField
});

export const exportReportQuerySchema = z.object({
  type: z.enum(REPORT_TYPES),
  from: dateString.optional(),
  to: dateString.optional()
});


/* Nhân sự & Lịch trực: tạo / sửa*/


export const sessionTypeSchema = z.enum(['MORNING', 'AFTERNOON']);

const emailField = z.string().trim().toLowerCase().email('Email không hợp lệ').max(254);

/** bcrypt chỉ dùng tối đa 72 byte đầu của mật khẩu. */
const passwordField = z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự').max(72, 'Mật khẩu tối đa 72 ký tự');
/** Tạo tài khoản nhân sự bắt buộc đặt mật khẩu (không còn mật khẩu mặc định 123456). */
const requiredPasswordField = z
  .string({ error: 'Vui lòng đặt mật khẩu cho tài khoản mới' })
  .min(6, 'Mật khẩu tối thiểu 6 ký tự')
  .max(72, 'Mật khẩu tối đa 72 ký tự');
/** Số điện thoại VN: bỏ khoảng trắng, dấu chấm, gạch ngang rồi kiểm tra 0xxxxxxxxx hoặc +84xxxxxxxxx. */
const phoneField = z.preprocess(
  (v) => emptyToNull(typeof v === 'string' ? v.replace(/[\s.-]/g, '') : v),
  z
    .string()
    .regex(/^(\+84|0)\d{8,10}$/, 'Số điện thoại không hợp lệ')
    .nullable()
    .optional()
);

const fullNameField = z.string().trim().min(2, 'Họ tên quá ngắn').max(100);

export const createDoctorSchema = z.object({
  email: emailField,
  password: requiredPasswordField,
  fullName: fullNameField,
  phone: phoneField,
  doctorCode: codeField,
  departmentId: uuidField,
  roomId: uuidField.nullable().optional(),
  specialty: z.string().trim().min(1, 'Chuyên môn không được để trống').max(100),
  title: nullableText(50),
  bio: nullableText(2000),
  yearsOfExperience: z.number().int().min(0).max(60).optional(),
  consultationFee: z.number().int().min(0).max(1_000_000_000).optional(),
  isOnDuty: z.boolean().optional()
});

export const updateDoctorSchema = z.object({
  password: passwordField.optional(), // đặt lại mật khẩu
  fullName: fullNameField.optional(),
  phone: phoneField,
  doctorCode: codeField.optional(),
  departmentId: uuidField.optional(),
  roomId: uuidField.nullable().optional(),
  specialty: z.string().trim().min(1).max(100).optional(),
  title: nullableText(50),
  bio: nullableText(2000),
  yearsOfExperience: z.number().int().min(0).max(60).optional(),
  consultationFee: z.number().int().min(0).max(1_000_000_000).optional(),
  isOnDuty: z.boolean().optional(),
  isActive: z.boolean().optional()
});

export const createNurseSchema = z.object({
  email: emailField,
  password: requiredPasswordField,
  fullName: fullNameField,
  phone: phoneField,
  nurseCode: codeField,
  departmentId: uuidField,
  shift: nullableText(100),
  /** STAFF = điều dưỡng, HEAD = điều dưỡng trưởng khoa (được phân công buồng theo ca) */
  position: z.enum(['STAFF', 'HEAD']).optional()
});

export const updateNurseSchema = z.object({
  password: passwordField.optional(),
  fullName: fullNameField.optional(),
  phone: phoneField,
  nurseCode: codeField.optional(),
  departmentId: uuidField.optional(),
  shift: nullableText(100),
  position: z.enum(['STAFF', 'HEAD']).optional(),
  isActive: z.boolean().optional()
});

const MAX_SCHEDULE_RANGE_DAYS = 62;

/** Tạo lịch trực cho 1 ngày (`date`) hoặc cả khoảng ngày (`fromDate` + `toDate`), theo từng buổi. */
export const createSchedulesSchema = z
  .object({
    doctorId: uuidField,
    date: dateString.optional(),
    fromDate: dateString.optional(),
    toDate: dateString.optional(),
    sessions: z.array(sessionTypeSchema).min(1).max(2).optional(),
    maxPatients: z.number().int().min(1, 'Tối thiểu 1 bệnh nhân').max(100).optional(),
    avgMinutesPerPatient: z.number().int().min(1).max(120).optional(),
    isAvailable: z.boolean().optional(),
    notes: nullableText(500)
  })
  .superRefine((v, ctx) => {
    const hasRange = Boolean(v.fromDate || v.toDate);
    if (v.date && hasRange) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Chỉ chọn "date" hoặc "fromDate/toDate", không chọn cả hai' });
      return;
    }
    if (!v.date && !(v.fromDate && v.toDate)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Cần "date" hoặc cả "fromDate" và "toDate"' });
      return;
    }
    if (v.fromDate && v.toDate) {
      if (v.toDate < v.fromDate) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['toDate'], message: '"toDate" phải sau hoặc bằng "fromDate"' });
        return;
      }
      const days =
        (new Date(`${v.toDate}T00:00:00.000Z`).getTime() - new Date(`${v.fromDate}T00:00:00.000Z`).getTime()) /
          86_400_000 +
        1;
      if (days > MAX_SCHEDULE_RANGE_DAYS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['toDate'],
          message: `Tối đa ${MAX_SCHEDULE_RANGE_DAYS} ngày mỗi lần tạo`
        });
      }
    }
  });

export const updateScheduleSchema = z.object({
  isAvailable: z.boolean().optional(),
  maxPatients: z.number().int().min(1).max(100).optional(),
  avgMinutesPerPatient: z.number().int().min(1).max(120).optional(),
  notes: nullableText(500)
});

/** Giới hạn số bệnh nhân mỗi buổi của 1 bác sĩ. Gửi null để bỏ giới hạn ở đầu đó. */
const shiftLimitField = z
  .number()
  .int('Số bệnh nhân phải là số nguyên')
  .min(1, 'Tối thiểu 1 bệnh nhân')
  .max(100, 'Tối đa 100 bệnh nhân')
  .nullable();

export const updateDoctorShiftLimitsSchema = z
  .object({
    minPatientsPerShift: shiftLimitField,
    maxPatientsPerShift: shiftLimitField,
    /** Kéo "Số lượt tối đa" của các buổi từ hôm nay trở đi vào khoảng mới. */
    applyToUpcoming: z.boolean().optional()
  })
  .superRefine((v, ctx) => {
    if (v.minPatientsPerShift != null && v.maxPatientsPerShift != null && v.minPatientsPerShift > v.maxPatientsPerShift) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minPatientsPerShift'],
        message: 'Số bệnh nhân tối thiểu không được lớn hơn tối đa'
      });
    }
  });

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type ListRoomsQuery = z.infer<typeof listRoomsQuerySchema>;
export type CreateBedInput = z.infer<typeof createBedSchema>;
export type UpdateBedInput = z.infer<typeof updateBedSchema>;
export type ListBedsQuery = z.infer<typeof listBedsQuerySchema>;
export type CreateMedicineInput = z.infer<typeof createMedicineSchema>;
export type UpdateMedicineInput = z.infer<typeof updateMedicineSchema>;
export type ListMedicinesQuery = z.infer<typeof listMedicinesQuerySchema>;
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;
export type ListStaffQuery = z.infer<typeof listStaffQuerySchema>;
export type ListSchedulesQuery = z.infer<typeof listSchedulesQuerySchema>;
export type UpdateDoctorShiftLimitsInput = z.infer<typeof updateDoctorShiftLimitsSchema>;
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;
export type ListPatientsQuery = z.infer<typeof listPatientsQuerySchema>;
export type ListRecordsQuery = z.infer<typeof listRecordsQuerySchema>;
export type ExportReportQuery = z.infer<typeof exportReportQuerySchema>;
export type CreateDoctorInput = z.infer<typeof createDoctorSchema>;
export type UpdateDoctorInput = z.infer<typeof updateDoctorSchema>;
export type CreateNurseInput = z.infer<typeof createNurseSchema>;
export type UpdateNurseInput = z.infer<typeof updateNurseSchema>;
export type CreateSchedulesInput = z.infer<typeof createSchedulesSchema>;
export type UpdateScheduleInput = z.infer<typeof updateScheduleSchema>;

/* Nhân viên thu ngân (Role CASHIER — không có bảng hồ sơ riêng) */
export const createCashierSchema = z.object({
  email: emailField,
  password: requiredPasswordField,
  fullName: fullNameField,
  phone: phoneField
});
export const updateCashierSchema = z.object({
  password: passwordField.optional(),
  fullName: fullNameField.optional(),
  phone: phoneField,
  isActive: z.boolean().optional()
});
export const listCashiersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  includeInactive: z.enum(['true', 'false']).optional()
});
export type CreateCashierInput = z.infer<typeof createCashierSchema>;
export type UpdateCashierInput = z.infer<typeof updateCashierSchema>;
