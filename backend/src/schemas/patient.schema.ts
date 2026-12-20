/**
 * Zod schema validate dữ liệu Cổng Bệnh nhân: hồ sơ sức khỏe, kiểm tra thẻ BHYT, đánh giá lượt khám.
 */
import { Gender } from '@prisma/client';
import { z } from 'zod';
import type { EmergencyContact } from '../types';

const nullableTrimmedString = (maxLength: number) =>
  z
    .union([z.string().trim().max(maxLength, `Tối đa ${maxLength} ký tự`), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    });

const allergyItemSchema = z.object({
  name: z
    .string({ error: 'Vui lòng nhập tên tác nhân dị ứng' })
    .trim()
    .min(1, 'Tên tác nhân dị ứng không được để trống')
    .max(120, 'Tên dị ứng tối đa 120 ký tự'),
  severity: z.enum(['MILD', 'MODERATE', 'SEVERE']).optional(),
  reaction: z
    .string()
    .trim()
    .max(255, 'Mô tả phản ứng tối đa 255 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val ? val : undefined))
});

const chronicConditionItemSchema = z.object({
  name: z
    .string({ error: 'Vui lòng nhập tên bệnh nền' })
    .trim()
    .min(1, 'Tên bệnh nền không được để trống')
    .max(120, 'Tên bệnh nền tối đa 120 ký tự'),
  diagnosedYear: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : Number(val)),
    z
      .number({ error: 'Năm chẩn đoán phải là số nguyên' })
      .int('Năm chẩn đoán phải là số nguyên')
      .min(1900, 'Năm chẩn đoán không hợp lệ')
      .max(2100, 'Năm chẩn đoán không hợp lệ')
      .optional()
  ),
  notes: z
    .string()
    .trim()
    .max(255, 'Ghi chú tối đa 255 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val ? val : undefined))
});

const emergencyContactSchema = z
  .union([
    z.null(),
    z.object({
      name: z.string().trim().max(120).optional().default(''),
      relationship: z.string().trim().max(80).optional().default(''),
      phone: z.string().trim().max(20).optional().default('')
    })
  ])
  .optional()
  .transform((val): EmergencyContact | null | undefined => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (!val.name && !val.relationship && !val.phone) return null;
    return {
      name: val.name,
      relationship: val.relationship,
      phone: val.phone
    };
  });

export const updatePatientProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Họ và tên phải có ít nhất 2 ký tự')
    .max(120, 'Họ và tên tối đa 120 ký tự')
    .optional(),
  phone: nullableTrimmedString(20),
  dateOfBirth: nullableTrimmedString(30),
  gender: z
    .union([z.enum(['MALE', 'FEMALE', 'OTHER']), z.literal(''), z.null()])
    .optional()
    .transform((val): Gender | null | undefined => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      return val;
    }),
  address: nullableTrimmedString(255),
  nationalId: nullableTrimmedString(30),
  insuranceNumber: nullableTrimmedString(40),
  insuranceValidFrom: nullableTrimmedString(10),
  insuranceValidTo: nullableTrimmedString(10),
  registeredFacilityCode: nullableTrimmedString(10),
  registeredFacilityName: nullableTrimmedString(255),
  bloodType: nullableTrimmedString(10),
  allergies: z.array(allergyItemSchema).optional(),
  chronicConditions: z.array(chronicConditionItemSchema).optional(),
  emergencyContact: emergencyContactSchema
});

export type UpdatePatientProfileInput = z.infer<typeof updatePatientProfileSchema>;

export const verifyBhytSchema = z.object({
  insuranceNumber: z
    .string({ error: 'Vui lòng nhập mã thẻ BHYT' })
    .trim()
    .min(6, 'Mã thẻ BHYT không hợp lệ')
    .max(40, 'Mã thẻ BHYT tối đa 40 ký tự'),
  validFrom: z.string().trim().max(10).optional(),
  validTo: z.string().trim().max(10).optional()
});

export type VerifyBhytInput = z.infer<typeof verifyBhytSchema>;

export const createReviewSchema = z.object({
  receptionRating: z.coerce.number().int().min(1).max(5),
  doctorRating: z.coerce.number().int().min(1).max(5),
  overallRating: z.coerce.number().int().min(1).max(5).optional(),
  comment: z
    .string()
    .trim()
    .max(1000, 'Nội dung đánh giá tối đa 1000 ký tự')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined))
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
