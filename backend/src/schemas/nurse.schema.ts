/**
 * Zod schema validate dữ liệu Cổng Điều dưỡng: Tiếp đón, Walk-in (TV4-02) & Sinh hiệu (TV4-03).
 */
import { z } from 'zod';

const optionalTrimmed = (maxLength = 255) =>
  z
    .string()
    .trim()
    .max(maxLength, `Tối đa ${maxLength} ký tự`)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined));

export const searchPatientsQuerySchema = z.object({
  search: z.string().trim().optional(),
  excludeAdmitted: z.enum(['true', 'false']).optional()
});

export const listReceptionAppointmentsQuerySchema = z.object({
  date: z.string().trim().optional(),
  session: z.enum(['MORNING', 'AFTERNOON', 'ALL']).optional(),
  status: z
    .enum(['BOOKED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'ALL'])
    .optional(),
  doctorId: z.string().trim().optional(),
  departmentId: z.string().trim().optional(),
  search: z.string().trim().optional()
});

export const checkInLookupSchema = z.object({
  appointmentId: optionalTrimmed(100),
  appointmentCode: optionalTrimmed(100),
  queueNumber: z.coerce.number().int().positive('Số thứ tự phải lớn hơn 0').optional(),
  doctorId: optionalTrimmed(100),
  date: optionalTrimmed(30),
  session: z.enum(['MORNING', 'AFTERNOON']).optional()
});

const newWalkInPatientSchema = z.object({
  fullName: z
    .string({ error: 'Vui lòng nhập họ và tên bệnh nhân' })
    .trim()
    .min(2, 'Họ và tên phải có ít nhất 2 ký tự')
    .max(120, 'Họ và tên tối đa 120 ký tự'),
  phone: optionalTrimmed(20),
  email: optionalTrimmed(120),
  dateOfBirth: optionalTrimmed(30),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  address: optionalTrimmed(255),
  nationalId: optionalTrimmed(30),
  insuranceNumber: optionalTrimmed(40)
});

export const createWalkInSchema = z.object({
  patientId: optionalTrimmed(100),
  fullName: optionalTrimmed(120),
  phone: optionalTrimmed(20),
  email: optionalTrimmed(120),
  dateOfBirth: optionalTrimmed(30),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  address: optionalTrimmed(255),
  nationalId: optionalTrimmed(30),
  insuranceNumber: optionalTrimmed(40),
  newPatient: newWalkInPatientSchema.optional(),
  doctorId: z
    .string({ error: 'Vui lòng chọn bác sĩ khám' })
    .trim()
    .min(1, 'Vui lòng chọn bác sĩ khám'),
  date: optionalTrimmed(30),
  session: z.enum(['MORNING', 'AFTERNOON']).default('MORNING'),
  isPriority: z.boolean().optional().default(false),
  chiefComplaint: optionalTrimmed(500),
  autoCheckIn: z.boolean().optional().default(true)
});

export const listProceduresQuerySchema = z.object({
  appointmentId: z.string().trim().optional(),
  date: z.string().trim().optional()
});

const vitalsSchema = z.object({
  bloodPressureSystolic: z.coerce.number().positive().optional(),
  bloodPressureDiastolic: z.coerce.number().positive().optional(),
  heartRate: z.coerce.number().positive().optional(),
  temperature: z.coerce.number().positive().optional(),
  spo2: z.coerce.number().min(0).max(100).optional(),
  respiratoryRate: z.coerce.number().positive().optional(),
  heightCm: z.coerce.number().positive().optional(),
  weightKg: z.coerce.number().positive().optional(),
  bmi: z.coerce.number().positive().optional()
});

const checklistSchema = z.object({
  bhytVerified: z.boolean().optional(),
  identityVerified: z.boolean().optional(),
  allergyScreened: z.boolean().optional(),
  consentSigned: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        label: z.string().trim(),
        checked: z.boolean()
      })
    )
    .optional()
});

const triageAllergyItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  severity: z.enum(['MILD', 'MODERATE', 'SEVERE']).optional(),
  reaction: z.string().trim().max(255).optional()
});

export const saveProcedureSchema = z.object({
  appointmentId: optionalTrimmed(100),
  vitals: vitalsSchema.optional(),
  // Hỗ trợ truyền phẳng các chỉ số sinh hiệu nếu gọi từ endpoint /:id/triage
  bloodPressureSystolic: z.coerce.number().positive().optional(),
  bloodPressureDiastolic: z.coerce.number().positive().optional(),
  heartRate: z.coerce.number().positive().optional(),
  temperature: z.coerce.number().positive().optional(),
  spo2: z.coerce.number().min(0).max(100).optional(),
  respiratoryRate: z.coerce.number().positive().optional(),
  heightCm: z.coerce.number().positive().optional(),
  weightKg: z.coerce.number().positive().optional(),
  bmi: z.coerce.number().positive().optional(),
  checklistData: checklistSchema.optional(),
  triageNotes: optionalTrimmed(500),
  allergies: z.array(triageAllergyItemSchema).max(30).optional(),
  targetDoctorId: z.string().uuid('targetDoctorId phải là UUID hợp lệ').optional()
});


export type SearchPatientsQuery = z.infer<typeof searchPatientsQuerySchema>;
export type ListReceptionAppointmentsQuery = z.infer<typeof listReceptionAppointmentsQuerySchema>;
export type CheckInLookupInput = z.infer<typeof checkInLookupSchema>;
export type CreateWalkInInput = z.infer<typeof createWalkInSchema>;
export type ListProceduresQuery = z.infer<typeof listProceduresQuerySchema>;
export type SaveProcedureInput = z.infer<typeof saveProcedureSchema>;
