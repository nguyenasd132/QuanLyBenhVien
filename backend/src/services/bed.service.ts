import crypto from 'crypto';
import { BedStatus, Gender, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import {
  closeInpatientStayInTx,
  moveInpatientBedInTx,
  openInpatientStayInTx
} from './billing.service';
import {
  AdmissionOrderJson,
  AllergyItem,
  BedAssignmentHistoryJson,
  ChronicConditionItem,
  EmergencyContact,
  Role
} from '../types';
import { formatDateOnly } from '../utils/date';
import { badRequest, conflict, notFound } from '../utils/errors';
import { fuzzyMatchBed, fuzzyMatchPatient, normalizeVietnamese } from '../utils/fuzzy';
import { parseSpecialtyResults } from './record.formatter';
import { asJsonArray } from '../utils/json';

// ---------------------------------------------------------------------------
// 1. DTO Interfaces (Theo đặc tả backend/API_CONTRACT.md)
// ---------------------------------------------------------------------------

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

export interface BedSummaryStatsDto {
  total: number;
  occupied: number;
  available: number;
  maintenance: number;
  occupancyRate: number;
}

export interface NurseBedsResponseDto {
  summary: BedSummaryStatsDto;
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
  admission: AdmissionOrderJson;
  currentPatientBed: {
    id: string;
    bedNumber: string;
    roomName: string;
    departmentName: string;
  } | null;
}

// ---------------------------------------------------------------------------
// 2. Zod Schemas
// ---------------------------------------------------------------------------

export const listBedsQuerySchema = z.object({
  departmentId: z.string().trim().optional(),
  status: z.enum(['AVAILABLE', 'OCCUPIED', 'MAINTENANCE']).optional(),
  search: z.string().trim().optional()
});

export const admitBedSchema = z.object({
  patientId: z
    .string({ error: 'Vui lòng chọn bệnh nhân nhập viện' })
    .trim()
    .min(1, 'Vui lòng chọn bệnh nhân nhập viện'),
  notes: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional(),
  admissionRecordId: z.string().uuid('Mã hồ sơ không hợp lệ').optional()
});

export const autoAdmitBedSchema = z.object({
  patientId: z
    .string({ error: 'Vui lòng chọn bệnh nhân nhập viện' })
    .trim()
    .min(1, 'Vui lòng chọn bệnh nhân nhập viện'),
  departmentId: z
    .string({ error: 'Vui lòng chọn chuyên khoa nội trú' })
    .trim()
    .min(1, 'Vui lòng chọn chuyên khoa nội trú'),
  notes: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional(),
  admissionRecordId: z.string().uuid('Mã hồ sơ không hợp lệ').optional()
});

export const transferBedSchema = z.object({
  targetBedId: z
    .string({ error: 'Vui lòng chọn giường đích cần chuyển đến' })
    .trim()
    .min(1, 'Vui lòng chọn giường đích cần chuyển đến'),
  notes: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional()
});

export const dischargeBedSchema = z.object({
  notes: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional()
});

export const updateBedStatusSchema = z.object({
  status: z.enum(['AVAILABLE', 'MAINTENANCE'], { error: 'Trạng thái giường phải là AVAILABLE hoặc MAINTENANCE' }),
  notes: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional()
});

export const listAdmissionRequestsQuerySchema = z.object({
  status: z.enum(['PENDING', 'ASSIGNED', 'CANCELLED', 'ALL']).optional(),
  departmentId: z.string().trim().optional(),
  search: z.string().trim().optional()
});

export const assignAdmissionRequestSchema = z
  .object({
    mode: z.enum(['AUTO', 'MANUAL']).default('AUTO'),
    bedId: z.string().uuid('ID giường bệnh không hợp lệ').optional(),
    departmentId: z.string().uuid('ID khoa không hợp lệ').optional(),
    notes: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').optional()
  })
  .refine((v) => v.mode === 'AUTO' || Boolean(v.bedId), {
    message: 'Vui lòng chọn giường bệnh khi xếp giường thủ công',
    path: ['bedId']
  });

export const cancelAdmissionRequestSchema = z.object({
  reason: z.string().trim().max(500, 'Lý do tối đa 500 ký tự').optional()
});

export type ListBedsQuery = z.infer<typeof listBedsQuerySchema>;
export type AdmitBedInput = z.infer<typeof admitBedSchema>;
export type AutoAdmitBedInput = z.infer<typeof autoAdmitBedSchema>;
export type TransferBedInput = z.infer<typeof transferBedSchema>;
export type DischargeBedInput = z.infer<typeof dischargeBedSchema>;
export type UpdateBedStatusInput = z.infer<typeof updateBedStatusSchema>;
export type ListAdmissionRequestsQuery = z.infer<typeof listAdmissionRequestsQuerySchema>;
export type AssignAdmissionRequestInput = z.infer<typeof assignAdmissionRequestSchema>;
export type CancelAdmissionRequestInput = z.infer<typeof cancelAdmissionRequestSchema>;

// ---------------------------------------------------------------------------
// 3. Prisma Includes & Mappers
// ---------------------------------------------------------------------------

export const BED_DETAIL_INCLUDE = {
  room: {
    select: {
      id: true,
      code: true,
      name: true,
      floor: true
    }
  },
  department: {
    select: {
      id: true,
      code: true,
      name: true
    }
  },
  currentPatient: {
    include: {
      user: {
        select: {
          fullName: true,
          phone: true
        }
      }
    }
  }
} satisfies Prisma.BedInclude;

export type BedWithDetails = Prisma.BedGetPayload<{
  include: typeof BED_DETAIL_INCLUDE;
}>;

export function mapBedToDto(bed: BedWithDetails): BedDto {
  return {
    id: bed.id,
    bedNumber: bed.bedNumber,
    roomId: bed.roomId,
    roomCode: bed.room.code,
    roomName: bed.room.name,
    floor: bed.room.floor,
    departmentId: bed.departmentId,
    departmentName: bed.department.name,
    status: bed.status,
    admittedAt: bed.admittedAt ? bed.admittedAt.toISOString() : null,
    notes: bed.notes,
    currentPatient: bed.currentPatient
      ? {
          id: bed.currentPatient.id,
          patientCode: bed.currentPatient.patientCode,
          fullName: bed.currentPatient.user.fullName,
          gender: bed.currentPatient.gender,
          dateOfBirth: bed.currentPatient.dateOfBirth
            ? formatDateOnly(bed.currentPatient.dateOfBirth)
            : null,
          phone: bed.currentPatient.user.phone
        }
      : null
  };
}

function calcOccupancyRate(occupied: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((occupied / total) * 100);
}

function parseAssignmentHistory(raw: Prisma.JsonValue | null | undefined): BedAssignmentHistoryJson[] {
  return Array.isArray(raw) ? (raw as unknown as BedAssignmentHistoryJson[]) : [];
}


interface ResolvedActor {
  userId: string;
  fullName: string;
  role: Role | null;
  nurseId: string | null;
}

async function resolveActor(tx: Prisma.TransactionClient, actorUserId: string): Promise<ResolvedActor> {
  const user = await tx.user.findUnique({
    where: { id: actorUserId },
    select: {
      id: true,
      fullName: true,
      role: true,
      nurseProfile: { select: { id: true } }
    }
  });
  return {
    userId: user?.id ?? actorUserId,
    fullName: user?.fullName ?? 'Nhân viên bệnh viện',
    role: (user?.role as Role | undefined) ?? null,
    nurseId: user?.nurseProfile?.id ?? null
  };
}

async function markAdmissionRequestsAssigned(
  tx: Prisma.TransactionClient,
  params: {
    patientId: string;
    admissionRecordId?: string;
    bed: BedDto;
    actor: ResolvedActor;
    assignmentMode: 'MANUAL' | 'AUTO';
    assignedAt: string;
  }
) {
  const records = await tx.medicalRecord.findMany({
    where: {
      patientId: params.patientId,
      specialtyResults: { path: ['admission', 'required'], equals: true }
    },
    include: {
      doctor: { select: { userId: true } },
      patient: { select: { patientCode: true, user: { select: { fullName: true } } } }
    }
  });

  for (const rec of records) {
    const spec = parseSpecialtyResults(rec.specialtyResults);
    const adm = spec.admission;
    if (!adm || !adm.required || adm.status !== 'PENDING') continue;
    if (params.admissionRecordId && rec.id !== params.admissionRecordId && records.some((x) => x.id === params.admissionRecordId)) {
      // Nếu chỉ định đích danh một recordId vẫn cập nhật toàn bộ các chỉ định PENDING còn tồn của bệnh nhân này
      // để tránh treo lặp khi bệnh nhân đã có giường nội trú.
    }

    const updatedAdmission: AdmissionOrderJson = {
      ...adm,
      status: 'ASSIGNED',
      assignedBedId: params.bed.id,
      assignedBedNumber: params.bed.bedNumber,
      assignedRoomName: params.bed.roomName,
      assignedAt: params.assignedAt,
      assignedByUserId: params.actor.userId,
      assignedByName: params.actor.fullName,
      assignmentMode: params.assignmentMode
    };

    const nextSpec = {
      ...(spec.examFindings ? { examFindings: spec.examFindings } : {}),
      ...(spec.imagingNotes ? { imagingNotes: spec.imagingNotes } : {}),
      labOrders: spec.labOrders ?? [],
      admission: updatedAdmission
    };

    await tx.medicalRecord.update({
      where: { id: rec.id },
      data: { specialtyResults: nextSpec as unknown as Prisma.InputJsonValue }
    });

    await tx.notification.create({
      data: {
        userId: rec.doctor.userId,
        type: 'SYSTEM',
        title: `Đã xếp giường nội trú • ${rec.patient.user.fullName}`,
        message: `${params.actor.fullName} đã xếp ${rec.patient.user.fullName} (${rec.patient.patientCode}) vào giường ${params.bed.bedNumber} (${params.bed.roomName} • ${params.bed.departmentName}).`,
        payload: {
          medicalRecordId: rec.id,
          recordCode: rec.recordCode,
          bedId: params.bed.id,
          bedNumber: params.bed.bedNumber,
          assignmentMode: params.assignmentMode
        }
      }
    });
  }
}

// ---------------------------------------------------------------------------
// 4. Nghiệp vụ Quản lý, Tìm kiếm mờ & Điều phối Giường bệnh Nội trú
// ---------------------------------------------------------------------------

/** Tìm kiếm mờ bệnh nhân (mã BN, họ tên tiếng Việt không dấu, viết tắt, sai chính tả nhẹ, SĐT/CCCD/BHYT). */
export async function searchPatientsFuzzy(search?: string, excludeAdmitted = false) {
  const keyword = search?.trim();
  const baseWhere: Prisma.PatientWhereInput = excludeAdmitted ? { currentBed: { is: null } } : {};

  const patients = await prisma.patient.findMany({
    where: baseWhere,
    include: {
      user: {
        select: {
          fullName: true,
          email: true,
          phone: true
        }
      }
    },
    orderBy: [{ createdAt: 'desc' }],
    take: keyword ? 500 : 50
  });

  const mapped = patients.map((p) => ({
    id: p.id,
    userId: p.userId,
    patientCode: p.patientCode,
    fullName: p.user.fullName,
    email: p.user.email,
    phone: p.user.phone,
    dateOfBirth: p.dateOfBirth ? formatDateOnly(p.dateOfBirth) : null,
    gender: p.gender,
    address: p.address,
    nationalId: p.nationalId,
    insuranceNumber: p.insuranceNumber,
    bloodType: p.bloodType,
    allergies: asJsonArray<AllergyItem>(p.allergies),
    chronicConditions: asJsonArray<ChronicConditionItem>(p.chronicConditions),
    emergencyContact: p.emergencyContact
      ? (p.emergencyContact as unknown as EmergencyContact)
      : null
  }));

  if (!keyword) {
    return mapped;
  }

  return mapped
    .map((patient) => ({
      patient,
      match: fuzzyMatchPatient(patient, keyword)
    }))
    .filter((entry) => entry.match.matched)
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, 50)
    .map((entry) => entry.patient);
}

/** Lấy sơ đồ giường bệnh kèm thống kê tổng quan và tỷ lệ lấp đầy theo từng khoa. */
/**
 * @param options.hidePatients Ẩn thông tin người bệnh đang nằm giường (dùng cho Quản trị hệ thống:
 *   chỉ quản lý hạ tầng giường, không cần biết ai đang nằm).
 */
export async function listBedsWithStats(
  query: ListBedsQuery,
  options: { hidePatients?: boolean } = {}
): Promise<NurseBedsResponseDto> {
  const allBeds = await prisma.bed.findMany({
    include: BED_DETAIL_INCLUDE,
    orderBy: [{ bedNumber: 'asc' }]
  });

  const total = allBeds.length;
  const occupied = allBeds.filter((b) => b.status === 'OCCUPIED').length;
  const available = allBeds.filter((b) => b.status === 'AVAILABLE').length;
  const maintenance = allBeds.filter((b) => b.status === 'MAINTENANCE').length;

  const summary: BedSummaryStatsDto = {
    total,
    occupied,
    available,
    maintenance,
    occupancyRate: calcOccupancyRate(occupied, total)
  };

  const deptStatsMap = new Map<string, DepartmentBedStatsDto>();
  for (const bed of allBeds) {
    let entry = deptStatsMap.get(bed.departmentId);
    if (!entry) {
      entry = {
        departmentId: bed.department.id,
        departmentCode: bed.department.code,
        departmentName: bed.department.name,
        total: 0,
        occupied: 0,
        available: 0,
        maintenance: 0,
        occupancyRate: 0
      };
      deptStatsMap.set(bed.departmentId, entry);
    }
    entry.total += 1;
    if (bed.status === 'OCCUPIED') entry.occupied += 1;
    else if (bed.status === 'AVAILABLE') entry.available += 1;
    else if (bed.status === 'MAINTENANCE') entry.maintenance += 1;
  }

  const byDepartment = Array.from(deptStatsMap.values()).map((dept) => ({
    ...dept,
    occupancyRate: calcOccupancyRate(dept.occupied, dept.total)
  }));

  let filtered = allBeds;

  if (query.departmentId && query.departmentId !== 'ALL') {
    filtered = filtered.filter((b) => b.departmentId === query.departmentId);
  }

  if (query.status) {
    filtered = filtered.filter((b) => b.status === query.status);
  }

  const mappedBeds = filtered
    .map(mapBedToDto)
    .map((bed) => (options.hidePatients ? { ...bed, currentPatient: null } : bed));
  const search = query.search?.trim();
  if (!search) {
    return {
      summary,
      byDepartment,
      beds: mappedBeds
    };
  }

  const searchedBeds = mappedBeds
    .map((bed) => ({ bed, match: fuzzyMatchBed(bed, search) }))
    .filter((entry) => entry.match.matched)
    .sort((a, b) => b.match.score - a.match.score || a.bed.bedNumber.localeCompare(b.bed.bedNumber))
    .map((entry) => entry.bed);

  return {
    summary,
    byDepartment,
    beds: searchedBeds
  };
}

/**
 * Tiếp nhận bệnh nhân vào giường nội trú (Admit):
 * - Chặn nếu giường đang OCCUPIED hoặc MAINTENANCE
 * - Chặn nếu bệnh nhân đã nằm ở một giường khác
 * - Ghi lịch sử ADMIT vào cột assignment_history JSONB & tự động hoàn tất chỉ định nhập viện đang chờ (nếu có)
 */
export async function admitPatientToBed(
  actorUserId: string,
  bedId: string,
  input: AdmitBedInput,
  assignmentMode: 'MANUAL' | 'AUTO' = 'MANUAL'
): Promise<BedDto> {
  return prisma.$transaction(async (tx) => {
    const actor = await resolveActor(tx, actorUserId);

    if (input.admissionRecordId) {
      await tx.$queryRaw`
        SELECT id FROM ho_so_benh_an WHERE id = ${input.admissionRecordId} FOR UPDATE
      `;
    }

    await tx.$queryRaw`
      SELECT id FROM giuong_benh WHERE id = ${bedId} FOR UPDATE
    `;

    const bed = await tx.bed.findUnique({
      where: { id: bedId }
    });

    if (!bed) {
      throw notFound('Không tìm thấy giường bệnh');
    }

    if (bed.status !== 'AVAILABLE' || bed.currentPatientId !== null) {
      throw conflict('Giường bệnh hiện đang có người nằm hoặc đang bảo trì, không thể xếp bệnh nhân');
    }

    const patient = await tx.patient.findUnique({
      where: { id: input.patientId },
      include: { user: { select: { id: true, fullName: true } } }
    });

    if (!patient) {
      throw notFound('Không tìm thấy hồ sơ bệnh nhân cần nhập viện');
    }

    // Kiểm tra xem bệnh nhân có đang nằm ở giường nào khác không
    const occupiedBed = await tx.bed.findFirst({
      where: { currentPatientId: patient.id },
      select: { id: true, bedNumber: true }
    });

    if (occupiedBed) {
      throw conflict(
        `Bệnh nhân hiện đang nằm tại giường ${occupiedBed.bedNumber}, vui lòng sử dụng chức năng Chuyển giường`
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const history = parseAssignmentHistory(bed.assignmentHistory);
    history.push({
      id: crypto.randomUUID(),
      patientId: patient.id,
      assignedByNurseId: actor.nurseId,
      assignedByUserId: actor.userId,
      assignedByName: actor.fullName,
      assignedByRole: actor.role,
      assignmentMode,
      admissionRecordId: input.admissionRecordId ?? null,
      action: 'ADMIT',
      admittedAt: nowIso,
      dischargedAt: null,
      notes: input.notes ?? null
    });

    const updated = await tx.bed.update({
      where: { id: bed.id },
      data: {
        status: 'OCCUPIED',
        currentPatientId: patient.id,
        admittedAt: now,
        notes: input.notes ?? null,
        assignmentHistory: history as unknown as Prisma.InputJsonValue
      },
      include: BED_DETAIL_INCLUDE
    });

    const bedDto = mapBedToDto(updated);

    // Mở đợt điều trị nội trú + phiếu tạm ứng nhập viện
    await openInpatientStayInTx(tx, {
      patientId: patient.id,
      bedId: bed.id,
      departmentId: bed.departmentId,
      admissionRecordId: input.admissionRecordId ?? null,
      at: now
    });

    await markAdmissionRequestsAssigned(tx, {
      patientId: patient.id,
      admissionRecordId: input.admissionRecordId,
      bed: bedDto,
      actor,
      assignmentMode,
      assignedAt: nowIso
    });

    await tx.notification.create({
      data: {
        userId: patient.userId,
        type: 'SYSTEM',
        title: `Đã xếp phòng nội trú • Giường ${bedDto.bedNumber}`,
        message: `Bạn đã được sắp xếp vào ${bedDto.roomName}, khoa ${bedDto.departmentName} (giường ${bedDto.bedNumber}).`,
        payload: {
          bedId: bedDto.id,
          bedNumber: bedDto.bedNumber,
          roomName: bedDto.roomName,
          departmentId: bedDto.departmentId,
          departmentName: bedDto.departmentName
        }
      }
    });

    return bedDto;
  });
}

/**
 * Tự động tìm và xếp 1 giường trống phù hợp đúng chuyên khoa cho bệnh nhân (load-balancing phòng ít người nhất trước).
 */
export async function autoAdmitPatient(
  actorUserId: string,
  input: AutoAdmitBedInput
): Promise<BedDto> {
  return prisma.$transaction(async (tx) => {
    const actor = await resolveActor(tx, actorUserId);

    if (input.admissionRecordId) {
      await tx.$queryRaw`
        SELECT id FROM ho_so_benh_an WHERE id = ${input.admissionRecordId} FOR UPDATE
      `;
    }

    const patient = await tx.patient.findUnique({
      where: { id: input.patientId },
      include: { user: { select: { id: true, fullName: true } } }
    });

    if (!patient) {
      throw notFound('Không tìm thấy hồ sơ bệnh nhân cần nhập viện');
    }

    const occupiedBed = await tx.bed.findFirst({
      where: { currentPatientId: patient.id },
      select: { id: true, bedNumber: true }
    });

    if (occupiedBed) {
      throw conflict(
        `Bệnh nhân hiện đang nằm tại giường ${occupiedBed.bedNumber}, vui lòng sử dụng chức năng Chuyển giường`
      );
    }

    const dept = await tx.department.findUnique({
      where: { id: input.departmentId },
      select: { id: true, name: true, isActive: true }
    });

    if (!dept || !dept.isActive) {
      throw notFound('Không tìm thấy chuyên khoa nội trú được chọn');
    }

    const candidates = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT b.id
      FROM giuong_benh b
      JOIN phong r ON r.id = b.room_id
      WHERE b.department_id = ${input.departmentId}
        AND b.status = 'AVAILABLE'
        AND b.current_patient_id IS NULL
        AND r.is_active = true
      ORDER BY
        (SELECT COUNT(*) FROM giuong_benh b2 WHERE b2.room_id = b.room_id AND b2.status = 'OCCUPIED') ASC,
        r.code ASC,
        b.bed_number ASC
      LIMIT 1
      FOR UPDATE OF b SKIP LOCKED
    `;

    if (candidates.length === 0) {
      throw conflict(
        `Khoa ${dept.name} hiện không còn giường trống phù hợp. Vui lòng chọn khoa nội trú khác hoặc xếp giường thủ công.`
      );
    }

    const pickedBedId = candidates[0].id;
    const pickedBed = await tx.bed.findUniqueOrThrow({ where: { id: pickedBedId } });

    const now = new Date();
    const nowIso = now.toISOString();
    const history = parseAssignmentHistory(pickedBed.assignmentHistory);
    history.push({
      id: crypto.randomUUID(),
      patientId: patient.id,
      assignedByNurseId: actor.nurseId,
      assignedByUserId: actor.userId,
      assignedByName: actor.fullName,
      assignedByRole: actor.role,
      assignmentMode: 'AUTO',
      admissionRecordId: input.admissionRecordId ?? null,
      action: 'ADMIT',
      admittedAt: nowIso,
      dischargedAt: null,
      notes: input.notes ?? null
    });

    const updated = await tx.bed.update({
      where: { id: pickedBed.id },
      data: {
        status: 'OCCUPIED',
        currentPatientId: patient.id,
        admittedAt: now,
        notes: input.notes ?? null,
        assignmentHistory: history as unknown as Prisma.InputJsonValue
      },
      include: BED_DETAIL_INCLUDE
    });

    const bedDto = mapBedToDto(updated);

    await openInpatientStayInTx(tx, {
      patientId: patient.id,
      bedId: pickedBed.id,
      departmentId: pickedBed.departmentId,
      admissionRecordId: input.admissionRecordId ?? null,
      at: now
    });

    await markAdmissionRequestsAssigned(tx, {
      patientId: patient.id,
      admissionRecordId: input.admissionRecordId,
      bed: bedDto,
      actor,
      assignmentMode: 'AUTO',
      assignedAt: nowIso
    });

    await tx.notification.create({
      data: {
        userId: patient.userId,
        type: 'SYSTEM',
        title: `Đã xếp phòng nội trú • Giường ${bedDto.bedNumber}`,
        message: `Hệ thống đã sắp xếp tự động bạn vào ${bedDto.roomName}, khoa ${bedDto.departmentName} (giường ${bedDto.bedNumber}).`,
        payload: {
          bedId: bedDto.id,
          bedNumber: bedDto.bedNumber,
          roomName: bedDto.roomName,
          departmentId: bedDto.departmentId,
          departmentName: bedDto.departmentName
        }
      }
    });

    return bedDto;
  });
}

/**
 * Chuyển bệnh nhân từ giường đang nằm sang giường trống khác (Transfer):
 * - Giải phóng giường cũ về AVAILABLE (ghi lịch sử TRANSFER_OUT)
 * - Chuyển bệnh nhân sang giường đích OCCUPIED (ghi lịch sử TRANSFER_IN)
 */
export async function transferPatientBed(
  actorUserId: string,
  sourceBedId: string,
  input: TransferBedInput
): Promise<BedDto> {
  if (sourceBedId === input.targetBedId) {
    throw badRequest('Giường chuyển đến phải khác giường hiện tại');
  }

  return prisma.$transaction(async (tx) => {
    const actor = await resolveActor(tx, actorUserId);

    const sourceBed = await tx.bed.findUnique({
      where: { id: sourceBedId }
    });

    if (!sourceBed) {
      throw notFound('Không tìm thấy giường nguồn');
    }

    if (sourceBed.status !== 'OCCUPIED' || !sourceBed.currentPatientId) {
      throw conflict('Giường nguồn hiện không có bệnh nhân để chuyển');
    }

    const targetBed = await tx.bed.findUnique({
      where: { id: input.targetBedId }
    });

    if (!targetBed) {
      throw notFound('Không tìm thấy giường đích');
    }

    if (targetBed.status !== 'AVAILABLE' || targetBed.currentPatientId !== null) {
      throw conflict('Giường đích không còn trống, không thể chuyển bệnh nhân đến');
    }

    const patientId = sourceBed.currentPatientId;
    const now = new Date();
    const nowIso = now.toISOString();

    // Cập nhật lịch sử giường cũ và giải phóng currentPatientId trước (do cột current_patient_id là UNIQUE)
    const sourceHistory = parseAssignmentHistory(sourceBed.assignmentHistory).map((item) =>
      item.patientId === patientId && !item.dischargedAt
        ? { ...item, dischargedAt: nowIso }
        : item
    );
    sourceHistory.push({
      id: crypto.randomUUID(),
      patientId,
      assignedByNurseId: actor.nurseId,
      assignedByUserId: actor.userId,
      assignedByName: actor.fullName,
      assignedByRole: actor.role,
      action: 'TRANSFER_OUT',
      admittedAt: sourceBed.admittedAt ? sourceBed.admittedAt.toISOString() : null,
      dischargedAt: nowIso,
      notes: input.notes ?? `Chuyển sang giường ${targetBed.bedNumber}`
    });

    await tx.bed.update({
      where: { id: sourceBed.id },
      data: {
        status: 'AVAILABLE',
        currentPatientId: null,
        admittedAt: null,
        notes: null,
        assignmentHistory: sourceHistory as unknown as Prisma.InputJsonValue
      }
    });

    // Cập nhật lịch sử giường mới và gán bệnh nhân vào
    const targetHistory = parseAssignmentHistory(targetBed.assignmentHistory);
    targetHistory.push({
      id: crypto.randomUUID(),
      patientId,
      assignedByNurseId: actor.nurseId,
      assignedByUserId: actor.userId,
      assignedByName: actor.fullName,
      assignedByRole: actor.role,
      action: 'TRANSFER_IN',
      admittedAt: nowIso,
      dischargedAt: null,
      notes: input.notes ?? `Chuyển từ giường ${sourceBed.bedNumber}`
    });

    const updatedTarget = await tx.bed.update({
      where: { id: targetBed.id },
      data: {
        status: 'OCCUPIED',
        currentPatientId: patientId,
        admittedAt: sourceBed.admittedAt ?? now,
        notes: input.notes ?? sourceBed.notes,
        assignmentHistory: targetHistory as unknown as Prisma.InputJsonValue
      },
      include: BED_DETAIL_INCLUDE
    });

    // Tiền giường tính theo đơn giá phòng mới kể từ thời điểm chuyển
    await moveInpatientBedInTx(tx, { patientId, toBedId: targetBed.id, at: now });

    return mapBedToDto(updatedTarget);
  });
}

/**
 * Làm thủ tục xuất viện & trả lại giường trống (Discharge):
 * - Đóng lịch sử nằm viện trong assignment_history JSONB
 * - Chuyển trạng thái giường về AVAILABLE
 */
export async function dischargePatientFromBed(
  actorUserId: string,
  bedId: string,
  input: DischargeBedInput = {}
): Promise<BedDto> {
  return prisma.$transaction(async (tx) => {
    const actor = await resolveActor(tx, actorUserId);

    const bed = await tx.bed.findUnique({
      where: { id: bedId }
    });

    if (!bed) {
      throw notFound('Không tìm thấy giường bệnh');
    }

    if (bed.status !== 'OCCUPIED' || !bed.currentPatientId) {
      throw conflict('Giường bệnh hiện không có bệnh nhân đang nằm để làm thủ tục xuất viện');
    }

    const patientId = bed.currentPatientId;
    const now = new Date();
    const nowIso = now.toISOString();

    const history = parseAssignmentHistory(bed.assignmentHistory).map((item) =>
      item.patientId === patientId && !item.dischargedAt
        ? { ...item, dischargedAt: nowIso }
        : item
    );
    history.push({
      id: crypto.randomUUID(),
      patientId,
      assignedByNurseId: actor.nurseId,
      assignedByUserId: actor.userId,
      assignedByName: actor.fullName,
      assignedByRole: actor.role,
      action: 'DISCHARGE',
      admittedAt: bed.admittedAt ? bed.admittedAt.toISOString() : null,
      dischargedAt: nowIso,
      notes: input.notes ?? 'Hoàn tất thủ tục xuất viện'
    });

    const updated = await tx.bed.update({
      where: { id: bed.id },
      data: {
        status: 'AVAILABLE',
        currentPatientId: null,
        admittedAt: null,
        notes: null,
        assignmentHistory: history as unknown as Prisma.InputJsonValue
      },
      include: BED_DETAIL_INCLUDE
    });

    // Quyết toán ra viện: tiền giường + CLS ghi nợ − BHYT − tạm ứng
    const closed = await closeInpatientStayInTx(tx, { patientId, at: now });
    if (closed) {
      const patientUser = await tx.patient.findUnique({
        where: { id: patientId },
        select: { userId: true }
      });
      if (patientUser) {
        const { bill, settlement, stay } = closed;
        const msg =
          bill.amountDue > 0
            ? `Vui lòng thanh toán ${bill.amountDue.toLocaleString('vi-VN')}đ còn thiếu tại quầy thu ngân.`
            : bill.refund > 0
              ? `Bạn được hoàn ${bill.refund.toLocaleString('vi-VN')}đ tạm ứng dư tại quầy thu ngân.`
              : 'Chi phí đã được cấn trừ đủ từ tạm ứng.';
        await tx.notification.create({
          data: {
            userId: patientUser.userId,
            type: 'PAYMENT',
            title: `Quyết toán ra viện • ${settlement.invoiceCode}`,
            message: `Đợt điều trị ${stay.stayCode}: tổng chi phí ${bill.subtotal.toLocaleString('vi-VN')}đ, BHYT trả ${bill.insuranceDiscount.toLocaleString('vi-VN')}đ, đã tạm ứng ${bill.depositPaid.toLocaleString('vi-VN')}đ. ${msg}`,
            payload: {
              invoiceId: settlement.id,
              inpatientStayId: stay.id,
              amountDue: bill.amountDue,
              refund: bill.refund
            }
          }
        });
      }
    }

    return mapBedToDto(updated);
  });
}

/**
 * Đổi trạng thái giường trống <-> bảo trì (AVAILABLE / MAINTENANCE):
 * - Chặn nếu giường đang có bệnh nhân nằm (OCCUPIED)
 */
export async function updateBedStatus(
  bedId: string,
  input: UpdateBedStatusInput
): Promise<BedDto> {
  const bed = await prisma.bed.findUnique({
    where: { id: bedId }
  });

  if (!bed) {
    throw notFound('Không tìm thấy giường bệnh');
  }

  if (bed.status === 'OCCUPIED' || bed.currentPatientId !== null) {
    throw conflict('Không thể chuyển trạng thái khi giường đang có bệnh nhân nằm');
  }

  const updated = await prisma.bed.update({
    where: { id: bed.id },
    data: {
      status: input.status,
      notes:
        input.status === 'MAINTENANCE'
          ? input.notes ?? 'Đang bảo trì / vệ sinh giường'
          : input.notes ?? null
    },
    include: BED_DETAIL_INCLUDE
  });

  return mapBedToDto(updated);
}

// ---------------------------------------------------------------------------
// 5. Hàng chờ Chỉ định Nhập viện từ Bác sĩ (Doctor -> Nurse / Admin)
// ---------------------------------------------------------------------------

function mapAdmissionRecordToDto(
  rec: {
    id: string;
    recordCode: string;
    appointmentId: string;
    patientId: string;
    diagnosis: string;
    icdCode: string | null;
    doctorId: string;
    specialtyResults: Prisma.JsonValue;
    patient: {
      patientCode: string;
      gender: Gender | null;
      dateOfBirth: Date | null;
      user: { fullName: string; phone: string | null };
      currentBed?: {
        id: string;
        bedNumber: string;
        room: { name: string };
        department: { name: string };
      } | null;
    };
    doctor: { user: { fullName: string } };
  }
): AdmissionRequestDto | null {
  const spec = parseSpecialtyResults(rec.specialtyResults);
  if (!spec.admission || !spec.admission.required) return null;

  return {
    recordId: rec.id,
    recordCode: rec.recordCode,
    appointmentId: rec.appointmentId,
    patientId: rec.patientId,
    patientCode: rec.patient.patientCode,
    patientName: rec.patient.user.fullName,
    patientPhone: rec.patient.user.phone,
    patientGender: rec.patient.gender,
    patientDateOfBirth: rec.patient.dateOfBirth ? formatDateOnly(rec.patient.dateOfBirth) : null,
    diagnosis: rec.diagnosis,
    icdCode: rec.icdCode,
    doctorId: rec.doctorId,
    doctorName: rec.doctor.user.fullName,
    admission: spec.admission,
    currentPatientBed: rec.patient.currentBed
      ? {
          id: rec.patient.currentBed.id,
          bedNumber: rec.patient.currentBed.bedNumber,
          roomName: rec.patient.currentBed.room.name,
          departmentName: rec.patient.currentBed.department.name
        }
      : null
  };
}

/** Lấy danh sách chỉ định nhập viện do bác sĩ tạo để điều dưỡng/giám đốc xác nhận xếp phòng. */
export async function listAdmissionRequests(
  query: ListAdmissionRequestsQuery
): Promise<AdmissionRequestDto[]> {
  const records = await prisma.medicalRecord.findMany({
    where: {
      specialtyResults: { path: ['admission', 'required'], equals: true }
    },
    include: {
      patient: {
        select: {
          patientCode: true,
          gender: true,
          dateOfBirth: true,
          user: { select: { fullName: true, phone: true } },
          currentBed: {
            select: {
              id: true,
              bedNumber: true,
              room: { select: { name: true } },
              department: { select: { name: true } }
            }
          }
        }
      },
      doctor: { select: { user: { select: { fullName: true } } } }
    },
    orderBy: [{ createdAt: 'desc' }]
  });

  let items = records
    .map(mapAdmissionRecordToDto)
    .filter((item): item is AdmissionRequestDto => item !== null);

  if (query.status && query.status !== 'ALL') {
    items = items.filter((it) => it.admission.status === query.status);
  }

  if (query.departmentId && query.departmentId !== 'ALL') {
    items = items.filter((it) => it.admission.departmentId === query.departmentId);
  }

  const search = query.search?.trim();
  if (search) {
    const qNorm = normalizeVietnamese(search);
    items = items.filter((it) => {
      const patientMatch = fuzzyMatchPatient(
        {
          patientCode: it.patientCode,
          fullName: it.patientName,
          phone: it.patientPhone
        },
        search
      );
      if (patientMatch.matched) return true;
      return (
        normalizeVietnamese(it.recordCode).includes(qNorm) ||
        normalizeVietnamese(it.diagnosis).includes(qNorm) ||
        normalizeVietnamese(it.doctorName).includes(qNorm) ||
        normalizeVietnamese(it.admission.departmentName).includes(qNorm)
      );
    });
  }

  const statusOrder: Record<string, number> = { PENDING: 0, ASSIGNED: 1, CANCELLED: 2 };
  return items.sort((a, b) => {
    const sa = statusOrder[a.admission.status] ?? 9;
    const sb = statusOrder[b.admission.status] ?? 9;
    if (sa !== sb) return sa - sb;

    if (a.admission.status === 'PENDING') {
      const pa = a.admission.priority === 'URGENT' ? 0 : 1;
      const pb = b.admission.priority === 'URGENT' ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return a.admission.requestedAt.localeCompare(b.admission.requestedAt);
    }
    return b.admission.requestedAt.localeCompare(a.admission.requestedAt);
  });
}

async function fetchAdmissionRequestByRecordId(recordId: string): Promise<AdmissionRequestDto> {
  const rec = await prisma.medicalRecord.findUniqueOrThrow({
    where: { id: recordId },
    include: {
      patient: {
        select: {
          patientCode: true,
          gender: true,
          dateOfBirth: true,
          user: { select: { fullName: true, phone: true } },
          currentBed: {
            select: {
              id: true,
              bedNumber: true,
              room: { select: { name: true } },
              department: { select: { name: true } }
            }
          }
        }
      },
      doctor: { select: { user: { select: { fullName: true } } } }
    }
  });
  const dto = mapAdmissionRecordToDto(rec);
  if (!dto) throw notFound('Không tìm thấy chỉ định nhập viện');
  return dto;
}

/** Điều dưỡng hoặc Giám đốc xác nhận xếp phòng (tự động đúng khoa hoặc thủ công vào 1 giường). */
export async function assignAdmissionRequest(
  actorUserId: string,
  recordId: string,
  input: AssignAdmissionRequestInput
): Promise<{ bed: BedDto; admissionRequest: AdmissionRequestDto }> {
  const rec = await prisma.medicalRecord.findUnique({
    where: { id: recordId }
  });
  if (!rec) {
    throw notFound('Không tìm thấy hồ sơ bệnh án cần xếp phòng');
  }

  const spec = parseSpecialtyResults(rec.specialtyResults);
  const adm = spec.admission;
  if (!adm || !adm.required) {
    throw badRequest('Hồ sơ bệnh án này không có chỉ định nhập viện');
  }
  if (adm.status === 'ASSIGNED') {
    throw conflict('Chỉ định nhập viện này đã được xếp giường trước đó');
  }
  if (adm.status === 'CANCELLED') {
    throw conflict('Chỉ định nhập viện này đã bị hủy');
  }

  const combinedNotes = input.notes?.trim() || adm.reason || rec.diagnosis || undefined;

  const bed =
    input.mode === 'MANUAL'
      ? await admitPatientToBed(
          actorUserId,
          input.bedId!,
          {
            patientId: rec.patientId,
            notes: combinedNotes,
            admissionRecordId: rec.id
          },
          'MANUAL'
        )
      : await autoAdmitPatient(actorUserId, {
          patientId: rec.patientId,
          departmentId: input.departmentId || adm.departmentId,
          notes: combinedNotes,
          admissionRecordId: rec.id
        });

  const admissionRequest = await fetchAdmissionRequestByRecordId(rec.id);
  return { bed, admissionRequest };
}

/** Hủy chỉ định nhập viện đang chờ xếp phòng. */
export async function cancelAdmissionRequest(
  actorUserId: string,
  recordId: string,
  input: CancelAdmissionRequestInput = {}
): Promise<AdmissionRequestDto> {
  await prisma.$transaction(async (tx) => {
    const actor = await resolveActor(tx, actorUserId);

    await tx.$queryRaw`
      SELECT id FROM ho_so_benh_an WHERE id = ${recordId} FOR UPDATE
    `;

    const rec = await tx.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        doctor: { select: { userId: true } },
        patient: { select: { patientCode: true, user: { select: { fullName: true } } } }
      }
    });
    if (!rec) throw notFound('Không tìm thấy hồ sơ bệnh án');

    const spec = parseSpecialtyResults(rec.specialtyResults);
    const adm = spec.admission;
    if (!adm || !adm.required) {
      throw badRequest('Hồ sơ bệnh án này không có chỉ định nhập viện');
    }
    if (adm.status === 'ASSIGNED') {
      throw conflict('Bệnh nhân đã được xếp giường nội trú từ chỉ định này, không thể hủy');
    }
    if (adm.status === 'CANCELLED') {
      throw conflict('Chỉ định nhập viện này đã bị hủy trước đó');
    }

    const reasonText = input.reason?.trim() || 'Điều dưỡng / Quản lý hủy chỉ định xếp phòng';
    const nextSpec = {
      ...(spec.examFindings ? { examFindings: spec.examFindings } : {}),
      ...(spec.imagingNotes ? { imagingNotes: spec.imagingNotes } : {}),
      labOrders: spec.labOrders ?? [],
      admission: {
        ...adm,
        status: 'CANCELLED',
        cancelReason: reasonText
      }
    };

    await tx.medicalRecord.update({
      where: { id: rec.id },
      data: { specialtyResults: nextSpec as unknown as Prisma.InputJsonValue }
    });

    await tx.notification.create({
      data: {
        userId: rec.doctor.userId,
        type: 'SYSTEM',
        title: `Đã hủy chỉ định nhập viện • ${rec.patient.user.fullName}`,
        message: `${actor.fullName} đã hủy chỉ định nhập viện cho ${rec.patient.user.fullName} (${rec.patient.patientCode}). Lý do: ${reasonText}`,
        payload: {
          medicalRecordId: rec.id,
          recordCode: rec.recordCode,
          reason: reasonText
        }
      }
    });
  });

  return fetchAdmissionRequestByRecordId(recordId);
}
