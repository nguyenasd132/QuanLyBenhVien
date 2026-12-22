import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma';
import {
  CreateBedInput,
  CreateDepartmentInput,
  CreateDoctorInput,
  CreateMedicineInput,
  CreateNurseInput,
  CreateRoomInput,
  CreateSchedulesInput,
  CreateServiceInput,
  ExportReportQuery,
  ListAppointmentsQuery,
  ListBedsQuery,
  ListMedicinesQuery,
  ListPatientsQuery,
  ListRecordsQuery,
  ListRoomsQuery,
  ListSchedulesQuery,
  ListServicesQuery,
  ListStaffQuery,
  UpdateBedInput,
  UpdateDepartmentInput,
  UpdateDoctorInput,
  UpdateDoctorShiftLimitsInput,
  UpdateMedicineInput,
  UpdateNurseInput,
  UpdateRoomInput,
  UpdateScheduleInput,
  UpdateServiceInput
} from '../schemas/admin.schemas';
import { addDays, formatDateOnly, getSessionBounds, getTodayDateString, toDateOnly } from '../utils/date';
import {
  buildVisitsComparison,
  occupancyRate,
  percentChange,
  vnDayStart,
  vnMonthStart,
  vnNextDayStart,
  VisitsComparisonPoint
} from '../utils/dashboard';
import {
  APPOINTMENT_STATUS_VI,
  BED_STATUS_VI,
  BOOKING_TYPE_VI,
  buildCsv,
  formatDateTimeVi,
  formatDateVi,
  INVOICE_STATUS_VI,
  INVOICE_TYPE_VI,
  label,
  SESSION_VI
} from '../utils/csv';
import { badRequest, conflict, notFound } from '../utils/errors';
import { assertPhoneAvailable } from '../utils/phone';
import {
  assertWithinShiftLimits,
  clampToShiftLimits,
  defaultShiftCapacity,
  DoctorShiftLimits
} from '../utils/shift-limits';
import { PaginationMeta } from '../utils/response';
import { BCRYPT_SALT_ROUNDS } from '../config/security';

/** Chuyển lỗi trùng khóa duy nhất (P2002) thành 409 với thông báo cụ thể. */
async function withUnique<T>(fn: () => Promise<T>, message: string): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict(message);
    }
    throw err;
  }
}

interface MedicineContraindications {
  allergens?: string[];
  conditions?: string[];
  warningText?: string;
}

/* Chuyên khoa (departments)*/
export interface DepartmentDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  location: string | null;
  consultationFee: number;
  isActive: boolean;
  doctorCount: number;
}

const DEPARTMENT_INCLUDE = {
  _count: { select: { doctors: { where: { user: { isActive: true } } } } }
} satisfies Prisma.DepartmentInclude;

type DepartmentRow = Prisma.DepartmentGetPayload<{ include: typeof DEPARTMENT_INCLUDE }>;

function toDepartmentDto(d: DepartmentRow): DepartmentDto {
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    description: d.description,
    location: d.location,
    consultationFee: d.consultationFee,
    isActive: d.isActive,
    doctorCount: d._count.doctors
  };
}

/** Không cho ngưng chuyên khoa còn nhân sự đang hoạt động hoặc giường đang có bệnh nhân. */
async function assertDepartmentCanDeactivate(id: string) {
  const [doctors, nurses, occupiedBeds] = await Promise.all([
    prisma.doctor.count({ where: { departmentId: id, user: { isActive: true } } }),
    prisma.nurse.count({ where: { departmentId: id, user: { isActive: true } } }),
    prisma.bed.count({ where: { departmentId: id, status: 'OCCUPIED' } })
  ]);
  if (doctors > 0 || nurses > 0 || occupiedBeds > 0) {
    throw conflict(
      'Không thể ngưng chuyên khoa khi còn bác sĩ/điều dưỡng đang hoạt động hoặc giường đang có bệnh nhân',
      { doctors, nurses, occupiedBeds }
    );
  }
}

export async function listDepartments(): Promise<DepartmentDto[]> {
  const rows = await prisma.department.findMany({
    include: DEPARTMENT_INCLUDE,
    orderBy: { code: 'asc' }
  });
  return rows.map(toDepartmentDto);
}

export async function createDepartment(input: CreateDepartmentInput): Promise<DepartmentDto> {
  const row = await withUnique(
    () =>
      prisma.department.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          location: input.location ?? null,
          ...(input.consultationFee !== undefined ? { consultationFee: input.consultationFee } : {})
        },
        include: DEPARTMENT_INCLUDE
      }),
    `Mã chuyên khoa "${input.code}" đã tồn tại`
  );
  return toDepartmentDto(row);
}

export async function updateDepartment(
  id: string,
  input: UpdateDepartmentInput
): Promise<DepartmentDto> {
  const existing = await prisma.department.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy chuyên khoa');

  if (input.isActive === false && existing.isActive) {
    await assertDepartmentCanDeactivate(id);
  }

  const row = await withUnique(
    () => prisma.department.update({ where: { id }, data: input, include: DEPARTMENT_INCLUDE }),
    `Mã chuyên khoa "${input.code}" đã tồn tại`
  );
  return toDepartmentDto(row);
}

/** Xóa mềm: giữ toàn vẹn lịch hẹn/bệnh án cũ. */
export async function deleteDepartment(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.department.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy chuyên khoa');
  if (existing.isActive) {
    await assertDepartmentCanDeactivate(id);
    await prisma.department.update({ where: { id }, data: { isActive: false } });
  }
  return { deleted: true };
}

/* Phòng (rooms)*/

export interface RoomDto {
  id: string;
  code: string;
  name: string;
  roomType: string;
  floor: string | null;
  departmentId: string;
  departmentName: string;
  bedDailyRate: number;
  bhytBedDailyRate: number | null;
  isActive: boolean;
}

const ROOM_INCLUDE = {
  department: { select: { name: true } }
} satisfies Prisma.RoomInclude;

type RoomRow = Prisma.RoomGetPayload<{ include: typeof ROOM_INCLUDE }>;

function toRoomDto(r: RoomRow): RoomDto {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    roomType: r.roomType,
    floor: r.floor,
    departmentId: r.departmentId,
    departmentName: r.department.name,
    bedDailyRate: r.bedDailyRate,
    bhytBedDailyRate: r.bhytBedDailyRate,
    isActive: r.isActive
  };
}

async function assertRoomCanDeactivate(id: string) {
  const [occupiedBeds, doctors] = await Promise.all([
    prisma.bed.count({ where: { roomId: id, status: 'OCCUPIED' } }),
    prisma.doctor.count({ where: { roomId: id, user: { isActive: true } } })
  ]);
  if (occupiedBeds > 0 || doctors > 0) {
    throw conflict(
      'Không thể ngưng phòng khi còn giường đang có bệnh nhân hoặc bác sĩ được phân vào phòng này',
      { occupiedBeds, doctors }
    );
  }
}

async function assertDepartmentActive(departmentId: string) {
  const dept = await prisma.department.findUnique({ where: { id: departmentId } });
  if (!dept) throw notFound('Không tìm thấy chuyên khoa');
  if (!dept.isActive) throw badRequest('Chuyên khoa đang ngưng hoạt động', undefined, 'INVALID_STATE');
}

export async function listRooms(query: ListRoomsQuery): Promise<RoomDto[]> {
  const rows = await prisma.room.findMany({
    where: {
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.roomType ? { roomType: query.roomType } : {})
    },
    include: ROOM_INCLUDE,
    orderBy: { code: 'asc' }
  });
  return rows.map(toRoomDto);
}

export async function createRoom(input: CreateRoomInput): Promise<RoomDto> {
  await assertDepartmentActive(input.departmentId);
  const row = await withUnique(
    () =>
      prisma.room.create({
        data: {
          code: input.code,
          name: input.name,
          roomType: input.roomType,
          floor: input.floor ?? null,
          departmentId: input.departmentId,
          bedDailyRate: input.bedDailyRate ?? 0,
          bhytBedDailyRate: input.bhytBedDailyRate ?? null
        },
        include: ROOM_INCLUDE
      }),
    `Mã phòng "${input.code}" đã tồn tại`
  );
  return toRoomDto(row);
}

export async function updateRoom(id: string, input: UpdateRoomInput): Promise<RoomDto> {
  const existing = await prisma.room.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy phòng');

  if (input.departmentId && input.departmentId !== existing.departmentId) {
    await assertDepartmentActive(input.departmentId);
    // Giường mang departmentId riêng, nên chỉ cho chuyển khoa khi phòng chưa có giường.
    const bedCount = await prisma.bed.count({ where: { roomId: id } });
    if (bedCount > 0) {
      throw conflict('Phòng đang có giường bệnh, hãy chuyển hoặc xóa giường trước khi đổi chuyên khoa');
    }
  }

  if (input.isActive === false && existing.isActive) {
    await assertRoomCanDeactivate(id);
  }

  const row = await withUnique(
    () => prisma.room.update({ where: { id }, data: input, include: ROOM_INCLUDE }),
    `Mã phòng "${input.code}" đã tồn tại`
  );
  return toRoomDto(row);
}

/** Xóa mềm phòng. */
export async function deleteRoom(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.room.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy phòng');
  if (existing.isActive) {
    await assertRoomCanDeactivate(id);
    await prisma.room.update({ where: { id }, data: { isActive: false } });
  }
  return { deleted: true };
}

/* Giường bệnh (beds)*/
export interface BedDto {
  id: string;
  bedNumber: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  floor: string | null;
  departmentId: string;
  departmentName: string;
  status: string;
  admittedAt: string | null;
  notes: string | null;
  currentPatient: {
    id: string;
    patientCode: string;
    fullName: string;
    gender: string | null;
    dateOfBirth: string | null;
    phone: string | null;
  } | null;
}

const BED_INCLUDE = {
  room: { select: { code: true, name: true, floor: true } },
  department: { select: { name: true } },
  currentPatient: {
    select: {
      id: true,
      patientCode: true,
      gender: true,
      dateOfBirth: true,
      user: { select: { fullName: true, phone: true } }
    }
  }
} satisfies Prisma.BedInclude;

type BedRow = Prisma.BedGetPayload<{ include: typeof BED_INCLUDE }>;

function toBedDto(b: BedRow): BedDto {
  const p = b.currentPatient;
  return {
    id: b.id,
    bedNumber: b.bedNumber,
    roomId: b.roomId,
    roomCode: b.room.code,
    roomName: b.room.name,
    floor: b.room.floor,
    departmentId: b.departmentId,
    departmentName: b.department.name,
    status: b.status,
    admittedAt: b.admittedAt ? b.admittedAt.toISOString() : null,
    notes: b.notes,
    currentPatient: p
      ? {
          id: p.id,
          patientCode: p.patientCode,
          fullName: p.user.fullName,
          gender: p.gender,
          dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().slice(0, 10) : null,
          phone: p.user.phone
        }
      : null
  };
}

export async function listBeds(query: ListBedsQuery): Promise<BedDto[]> {
  const rows = await prisma.bed.findMany({
    where: {
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.status ? { status: query.status } : {})
    },
    include: BED_INCLUDE,
    orderBy: [{ department: { code: 'asc' } }, { bedNumber: 'asc' }]
  });
  return rows.map(toBedDto);
}

export async function createBed(input: CreateBedInput): Promise<BedDto> {
  const room = await prisma.room.findUnique({ where: { id: input.roomId } });
  if (!room) throw notFound('Không tìm thấy phòng');
  if (!room.isActive) throw badRequest('Phòng đang ngưng hoạt động', undefined, 'INVALID_STATE');
  if (input.departmentId && input.departmentId !== room.departmentId) {
    throw badRequest('Phòng được chọn không thuộc chuyên khoa này');
  }

  const row = await withUnique(
    () =>
      prisma.bed.create({
        data: {
          bedNumber: input.bedNumber,
          roomId: room.id,
          departmentId: room.departmentId, // luôn lấy theo phòng để dữ liệu nhất quán
          status: input.status ?? 'AVAILABLE',
          notes: input.notes ?? null
        },
        include: BED_INCLUDE
      }),
    `Số giường "${input.bedNumber}" đã tồn tại`
  );
  return toBedDto(row);
}

export async function updateBed(id: string, input: UpdateBedInput): Promise<BedDto> {
  const existing = await prisma.bed.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy giường bệnh');

  const isOccupied = existing.status === 'OCCUPIED' || existing.currentPatientId !== null;
  if (isOccupied && input.status !== undefined) {
    throw conflict('Giường đang có bệnh nhân, hãy xuất viện/chuyển giường trước khi đổi trạng thái');
  }

  const data: Prisma.BedUncheckedUpdateInput = {};
  if (input.bedNumber !== undefined) data.bedNumber = input.bedNumber;
  if (input.status !== undefined) data.status = input.status;
  if (input.notes !== undefined) data.notes = input.notes;

  if (input.roomId !== undefined && input.roomId !== existing.roomId) {
    if (isOccupied) {
      throw conflict('Giường đang có bệnh nhân, không thể chuyển sang phòng khác');
    }
    const room = await prisma.room.findUnique({ where: { id: input.roomId } });
    if (!room) throw notFound('Không tìm thấy phòng');
    if (!room.isActive) throw badRequest('Phòng đang ngưng hoạt động', undefined, 'INVALID_STATE');
    data.roomId = room.id;
    data.departmentId = room.departmentId;
  }

  const row = await withUnique(
    () => prisma.bed.update({ where: { id }, data, include: BED_INCLUDE }),
    `Số giường "${input.bedNumber}" đã tồn tại`
  );
  return toBedDto(row);
}

/** Xóa cứng giường trống. Giường đang có bệnh nhân không được xóa. */
export async function deleteBed(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.bed.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy giường bệnh');
  if (existing.status === 'OCCUPIED' || existing.currentPatientId !== null) {
    throw conflict('Giường đang có bệnh nhân, không thể xóa');
  }
  await prisma.bed.delete({ where: { id } });
  return { deleted: true };
}

/* Thuốc (medicines) + chống chỉ định JSONB*/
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
  bhytCovered: boolean;
  bhytPrice: number | null;
  isActive: boolean;
}

function parseContraindications(value: Prisma.JsonValue): MedicineContraindications {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const out: MedicineContraindications = {};
  if (Array.isArray(raw.allergens)) out.allergens = raw.allergens.filter((x): x is string => typeof x === 'string');
  if (Array.isArray(raw.conditions)) out.conditions = raw.conditions.filter((x): x is string => typeof x === 'string');
  if (typeof raw.warningText === 'string') out.warningText = raw.warningText;
  return out;
}

function toMedicineDto(m: Prisma.MedicineGetPayload<object>): MedicineDto {
  return {
    id: m.id,
    code: m.code,
    name: m.name,
    genericName: m.genericName,
    unit: m.unit,
    unitPrice: m.unitPrice,
    stockQuantity: m.stockQuantity,
    dosageForm: m.dosageForm,
    contraindications: parseContraindications(m.contraindications),
    manufacturer: m.manufacturer,
    bhytCovered: m.bhytCovered,
    bhytPrice: m.bhytPrice,
    isActive: m.isActive
  };
}

export async function listMedicines(query: ListMedicinesQuery): Promise<MedicineDto[]> {
  const where: Prisma.MedicineWhereInput = {};
  if (!query.includeInactive) where.isActive = true;
  if (query.search) {
    where.OR = [
      { code: { contains: query.search, mode: 'insensitive' } },
      { name: { contains: query.search, mode: 'insensitive' } },
      { genericName: { contains: query.search, mode: 'insensitive' } }
    ];
  }
  const rows = await prisma.medicine.findMany({ where, orderBy: { name: 'asc' } });
  return rows.map(toMedicineDto);
}

export async function createMedicine(input: CreateMedicineInput): Promise<MedicineDto> {
  const row = await withUnique(
    () =>
      prisma.medicine.create({
        data: {
          code: input.code,
          name: input.name,
          genericName: input.genericName ?? null,
          unit: input.unit,
          unitPrice: input.unitPrice,
          ...(input.stockQuantity !== undefined ? { stockQuantity: input.stockQuantity } : {}),
          dosageForm: input.dosageForm ?? null,
          contraindications: (input.contraindications ?? {}) as Prisma.InputJsonValue,
          manufacturer: input.manufacturer ?? null,
          bhytCovered: input.bhytCovered ?? false,
          bhytPrice: input.bhytPrice ?? null
        }
      }),
    `Mã thuốc "${input.code}" đã tồn tại`
  );
  return toMedicineDto(row);
}

export async function updateMedicine(id: string, input: UpdateMedicineInput): Promise<MedicineDto> {
  const existing = await prisma.medicine.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy thuốc');

  const { contraindications, ...rest } = input;
  const row = await withUnique(
    () =>
      prisma.medicine.update({
        where: { id },
        data: {
          ...rest,
          // Gửi contraindications = thay toàn bộ JSONB (không merge); không gửi = giữ nguyên.
          ...(contraindications !== undefined
            ? { contraindications: contraindications as Prisma.InputJsonValue }
            : {})
        }
      }),
    `Mã thuốc "${input.code}" đã tồn tại`
  );
  return toMedicineDto(row);
}

/** Ngưng sử dụng thuốc (giữ lại để đơn thuốc/hóa đơn cũ vẫn tham chiếu được). */
export async function deleteMedicine(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.medicine.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy thuốc');
  if (existing.isActive) {
    await prisma.medicine.update({ where: { id }, data: { isActive: false } });
  }
  return { deleted: true };
}

/* Dịch vụ kỹ thuật (services)*/

export interface ServiceDto {
  id: string;
  code: string;
  name: string;
  category: string;
  departmentId: string | null;
  departmentName: string | null;
  unitPrice: number;
  description: string | null;
  bhytCovered: boolean;
  bhytPrice: number | null;
  isActive: boolean;
}

const SERVICE_INCLUDE = {
  department: { select: { name: true } }
} satisfies Prisma.ServiceInclude;

type ServiceRow = Prisma.ServiceGetPayload<{ include: typeof SERVICE_INCLUDE }>;

function toServiceDto(s: ServiceRow): ServiceDto {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    category: s.category,
    departmentId: s.departmentId,
    departmentName: s.department?.name ?? null,
    unitPrice: s.unitPrice,
    description: s.description,
    bhytCovered: s.bhytCovered,
    bhytPrice: s.bhytPrice,
    isActive: s.isActive
  };
}

export async function listServices(query: ListServicesQuery): Promise<ServiceDto[]> {
  const where: Prisma.ServiceWhereInput = {};
  if (!query.includeInactive) where.isActive = true;
  if (query.category) where.category = query.category;
  if (query.search) {
    where.OR = [
      { code: { contains: query.search, mode: 'insensitive' } },
      { name: { contains: query.search, mode: 'insensitive' } }
    ];
  }
  const rows = await prisma.service.findMany({
    where,
    include: SERVICE_INCLUDE,
    orderBy: [{ category: 'asc' }, { name: 'asc' }]
  });
  return rows.map(toServiceDto);
}

export async function createService(input: CreateServiceInput): Promise<ServiceDto> {
  if (input.departmentId) await assertDepartmentActive(input.departmentId);
  const row = await withUnique(
    () =>
      prisma.service.create({
        data: {
          code: input.code,
          name: input.name,
          category: input.category,
          departmentId: input.departmentId ?? null,
          unitPrice: input.unitPrice,
          description: input.description ?? null,
          bhytCovered: input.bhytCovered ?? false,
          bhytPrice: input.bhytPrice ?? null
        },
        include: SERVICE_INCLUDE
      }),
    `Mã dịch vụ "${input.code}" đã tồn tại`
  );
  return toServiceDto(row);
}

export async function updateService(id: string, input: UpdateServiceInput): Promise<ServiceDto> {
  const existing = await prisma.service.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy dịch vụ');
  if (input.departmentId && input.departmentId !== existing.departmentId) {
    await assertDepartmentActive(input.departmentId);
  }
  const row = await withUnique(
    () => prisma.service.update({ where: { id }, data: input, include: SERVICE_INCLUDE }),
    `Mã dịch vụ "${input.code}" đã tồn tại`
  );
  return toServiceDto(row);
}

export async function deleteService(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.service.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy dịch vụ');
  if (existing.isActive) {
    await prisma.service.update({ where: { id }, data: { isActive: false } });
  }
  return { deleted: true };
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
  /** Giới hạn số bệnh nhân mỗi buổi (null = không giới hạn). */
  minPatientsPerShift: number | null;
  maxPatientsPerShift: number | null;
  department: { id: string; code: string; name: string };
  room: { id: string; code: string; name: string; floor: string | null } | null;
}

const DOCTOR_INCLUDE = {
  user: { select: { email: true, fullName: true, phone: true, avatarUrl: true, isActive: true } },
  department: { select: { id: true, code: true, name: true } },
  room: { select: { id: true, code: true, name: true, floor: true } }
} satisfies Prisma.DoctorInclude;

type DoctorRow = Prisma.DoctorGetPayload<{ include: typeof DOCTOR_INCLUDE }>;

function toDoctorDto(d: DoctorRow): DoctorDto {
  return {
    id: d.id,
    userId: d.userId,
    doctorCode: d.doctorCode,
    fullName: d.user.fullName,
    email: d.user.email,
    phone: d.user.phone,
    avatarUrl: d.user.avatarUrl,
    title: d.title,
    specialty: d.specialty,
    bio: d.bio,
    yearsOfExperience: d.yearsOfExperience,
    consultationFee: d.consultationFee,
    isOnDuty: d.isOnDuty,
    isActive: d.user.isActive,
    minPatientsPerShift: d.minPatientsPerShift,
    maxPatientsPerShift: d.maxPatientsPerShift,
    department: d.department,
    room: d.room
  };
}

export async function listDoctors(query: ListStaffQuery): Promise<DoctorDto[]> {
  const where: Prisma.DoctorWhereInput = {};
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.search) {
    where.OR = [
      { doctorCode: { contains: query.search, mode: 'insensitive' } },
      { specialty: { contains: query.search, mode: 'insensitive' } },
      { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { user: { email: { contains: query.search, mode: 'insensitive' } } }
    ];
  }
  const rows = await prisma.doctor.findMany({
    where,
    include: DOCTOR_INCLUDE,
    orderBy: [{ department: { code: 'asc' } }, { doctorCode: 'asc' }]
  });
  return rows.map(toDoctorDto);
}

export interface NurseDto {
  id: string;
  userId: string;
  nurseCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  shift: string | null;
  position: 'STAFF' | 'HEAD';
  isActive: boolean;
  department: { id: string; code: string; name: string };
}

const NURSE_INCLUDE = {
  user: { select: { email: true, fullName: true, phone: true, isActive: true } },
  department: { select: { id: true, code: true, name: true } }
} satisfies Prisma.NurseInclude;

type NurseRow = Prisma.NurseGetPayload<{ include: typeof NURSE_INCLUDE }>;

function toNurseDto(n: NurseRow): NurseDto {
  return {
    id: n.id,
    userId: n.userId,
    nurseCode: n.nurseCode,
    fullName: n.user.fullName,
    email: n.user.email,
    phone: n.user.phone,
    shift: n.shift,
    position: n.position,
    isActive: n.user.isActive,
    department: n.department
  };
}

export async function listNurses(query: ListStaffQuery): Promise<NurseDto[]> {
  const where: Prisma.NurseWhereInput = {};
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.search) {
    where.OR = [
      { nurseCode: { contains: query.search, mode: 'insensitive' } },
      { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { user: { email: { contains: query.search, mode: 'insensitive' } } }
    ];
  }
  const rows = await prisma.nurse.findMany({
    where,
    include: NURSE_INCLUDE,
    orderBy: [{ department: { code: 'asc' } }, { nurseCode: 'asc' }]
  });
  return rows.map(toNurseDto);
}

export interface ScheduleDto {
  id: string;
  doctorId: string;
  doctorName: string;
  departmentName: string;
  scheduleDate: string;
  session: string;
  startTime: string;
  endTime: string;
  maxPatients: number;
  avgMinutesPerPatient: number;
  lastQueueNumber: number;
  bookedCount: number;
  isAvailable: boolean;
  notes: string | null;
}

const SCHEDULE_INCLUDE = {
  doctor: { select: { user: { select: { fullName: true } }, department: { select: { name: true } } } },
  _count: { select: { appointments: { where: { status: { not: 'CANCELLED' } } } } }
} satisfies Prisma.DoctorScheduleInclude;

type ScheduleRow = Prisma.DoctorScheduleGetPayload<{ include: typeof SCHEDULE_INCLUDE }>;

function toScheduleDto(s: ScheduleRow): ScheduleDto {
  return {
    id: s.id,
    doctorId: s.doctorId,
    doctorName: s.doctor.user.fullName,
    departmentName: s.doctor.department.name,
    scheduleDate: formatDateOnly(s.scheduleDate),
    session: s.session,
    startTime: s.startTime,
    endTime: s.endTime,
    maxPatients: s.maxPatients,
    avgMinutesPerPatient: s.avgMinutesPerPatient,
    lastQueueNumber: s.lastQueueNumber,
    bookedCount: s._count.appointments,
    isAvailable: s.isAvailable,
    notes: s.notes
  };
}

export async function listSchedules(query: ListSchedulesQuery): Promise<ScheduleDto[]> {
  // Không truyền from/to thì chỉ lấy lịch từ hôm nay trở đi.
  const from = query.from ?? (query.to ? undefined : getTodayDateString());

  const where: Prisma.DoctorScheduleWhereInput = {};
  if (query.doctorId) where.doctorId = query.doctorId;
  if (query.departmentId) where.doctor = { departmentId: query.departmentId };
  if (from || query.to) {
    where.scheduleDate = {
      ...(from ? { gte: toDateOnly(from) } : {}),
      ...(query.to ? { lte: toDateOnly(query.to) } : {})
    };
  }

  const rows = await prisma.doctorSchedule.findMany({
    where,
    include: SCHEDULE_INCLUDE,
    orderBy: [{ scheduleDate: 'asc' }, { session: 'asc' }, { doctor: { doctorCode: 'asc' } }],
    take: 1000
  });
  return rows.map(toScheduleDto);
}

/* Lịch hẹn dạng DTO (dùng chung cho Dashboard và tra cứu toàn viện)   */
export interface AppointmentDto {
  id: string;
  appointmentCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  patientGender: string | null;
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
  appointmentDate: string;
  session: string;
  queueNumber: number;
  estimatedTime: string;
  liveCurrentStt: number | null;
  bookingType: string;
  bookingFlow: string | null;
  status: string;
  isPriority: boolean;
  chiefComplaint: string | null;
  cancelReason: string | null;
  checkedInAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  hasNursingProcedure: boolean;
  hasMedicalRecord: boolean;
  medicalRecordId: string | null;
}

export const APPOINTMENT_INCLUDE = {
  patient: {
    select: {
      patientCode: true,
      gender: true,
      dateOfBirth: true,
      user: { select: { fullName: true, phone: true } }
    }
  },
  doctor: {
    select: {
      doctorCode: true,
      title: true,
      specialty: true,
      user: { select: { fullName: true } },
      room: { select: { name: true } }
    }
  },
  department: { select: { name: true } },
  medicalRecord: { select: { id: true } }
} satisfies Prisma.AppointmentInclude;

export type AppointmentRow = Prisma.AppointmentGetPayload<{ include: typeof APPOINTMENT_INCLUDE }>;

/** Điều dưỡng đã phân luồng khi cột JSONB triage_data là một object có dữ liệu. */
function hasTriageData(value: Prisma.JsonValue | null): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0;
}

export function toAppointmentDto(a: AppointmentRow, liveCurrentStt: number | null = null): AppointmentDto {
  return {
    id: a.id,
    appointmentCode: a.appointmentCode,
    patientId: a.patientId,
    patientCode: a.patient.patientCode,
    patientName: a.patient.user.fullName,
    patientPhone: a.patient.user.phone,
    patientGender: a.patient.gender,
    patientDateOfBirth: a.patient.dateOfBirth ? formatDateOnly(a.patient.dateOfBirth) : null,
    doctorId: a.doctorId,
    doctorCode: a.doctor.doctorCode,
    doctorName: a.doctor.user.fullName,
    doctorTitle: a.doctor.title,
    specialty: a.doctor.specialty,
    departmentId: a.departmentId,
    departmentName: a.department.name,
    roomName: a.doctor.room?.name ?? null,
    scheduleId: a.scheduleId,
    appointmentDate: formatDateOnly(a.appointmentDate),
    session: a.session,
    queueNumber: a.queueNumber,
    estimatedTime: a.estimatedTime,
    liveCurrentStt,
    bookingType: a.bookingType,
    bookingFlow: a.bookingFlow,
    status: a.status,
    isPriority: a.isPriority,
    chiefComplaint: a.chiefComplaint,
    cancelReason: a.cancelReason,
    checkedInAt: a.checkedInAt ? a.checkedInAt.toISOString() : null,
    startedAt: a.startedAt ? a.startedAt.toISOString() : null,
    completedAt: a.completedAt ? a.completedAt.toISOString() : null,
    createdAt: a.createdAt.toISOString(),
    hasNursingProcedure: hasTriageData(a.triageData),
    hasMedicalRecord: a.medicalRecord !== null,
    medicalRecordId: a.medicalRecord?.id ?? null
  };
}

/** Bỏ thông tin định danh và lâm sàng của người bệnh khỏi một lịch hẹn (dùng cho số liệu tổng hợp). */
export function deidentifyAppointment(dto: AppointmentDto): AppointmentDto {
  return {
    ...dto,
    patientId: '',
    patientCode: '',
    patientName: '',
    patientPhone: null,
    patientDateOfBirth: null,
    chiefComplaint: null,
    cancelReason: null,
    medicalRecordId: null
  };
}

/* Dashboard (GET /api/director/dashboard)*/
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

export interface AdminDashboardDto {
  date: string;
  kpis: {
    todayVisits: { count: number; yesterdayCount: number; percentChange: number };
    todayAppointments: { total: number; upcoming: number; inProgress: number; completed: number; cancelled: number };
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
  visitsComparison7Days: VisitsComparisonPoint[];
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
    /** Tiền tạm ứng nội trú đã hoàn trả cho người bệnh khi quyết toán */
    depositRefunds: { today: number; month: number; total: number };
    /** Doanh thu thực thu = đã thu − tạm ứng đã hoàn */
    netTodayRevenue: number;
    netMonthRevenue: number;
    netTotalPaid: number;
  };
}

/**
 * Quy ước số liệu (cần thống nhất với TV3/TV4 khi ghép nối):
 * - "Lượt khám" = lịch hẹn đã khám xong (status COMPLETED), tính theo ngày hẹn.
 * - "Sắp tới" = BOOKED + CHECKED_IN; "Hủy" gồm cả CANCELLED và NO_SHOW (để tổng các nhóm = tổng lịch hẹn).
 * - "Bác sĩ đang trực" = bác sĩ đang hoạt động có cờ isOnDuty.
 * - Công suất giường = occupied / tổng số giường (gồm cả giường bảo trì).
 * - Doanh thu = tổng totalAmount (sau giảm BHYT) của hóa đơn PAID; "chưa thu" = UNPAID + PENDING_VERIFICATION.
 * - "Hôm nay", "tháng này" tính theo giờ Việt Nam (UTC+7). Truyền ?date=YYYY-MM-DD để xem lại một ngày khác.
 */
export async function getDashboard(date?: string): Promise<AdminDashboardDto> {
  const today = date ?? getTodayDateString();
  const yesterday = addDays(today, -1);
  const todayDate = toDateOnly(today);
  const chartFrom = toDateOnly(addDays(today, -13)); // 7 ngày gần nhất + 7 ngày trước đó
  const dayStart = vnDayStart(today);
  const dayEnd = vnNextDayStart(today);
  const monthStart = vnMonthStart(today);

  const [
    appointmentRows,
    statusGroups,
    visitGroups,
    doctors,
    bedGroups,
    departments,
    invoiceGroups,
    todayRevenueAgg,
    monthRevenueAgg
  ] = await Promise.all([
    prisma.appointment.findMany({
      where: { appointmentDate: todayDate },
      include: APPOINTMENT_INCLUDE,
      orderBy: [{ session: 'asc' }, { estimatedTime: 'asc' }, { queueNumber: 'asc' }],
      take: 500
    }),
    prisma.appointment.groupBy({
      by: ['status'],
      where: { appointmentDate: todayDate },
      _count: { _all: true }
    }),
    prisma.appointment.groupBy({
      by: ['appointmentDate'],
      where: { status: 'COMPLETED', appointmentDate: { gte: chartFrom, lte: todayDate } },
      _count: { _all: true }
    }),
    prisma.doctor.findMany({
      where: { user: { isActive: true } },
      include: DOCTOR_INCLUDE,
      orderBy: [{ department: { code: 'asc' } }, { doctorCode: 'asc' }]
    }),
    prisma.bed.groupBy({ by: ['departmentId', 'status'], _count: { _all: true } }),
    prisma.department.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: 'asc' } }),
    prisma.invoice.groupBy({ by: ['status', 'invoiceType'], _sum: { totalAmount: true } }),
    prisma.invoice.aggregate({
      where: { status: 'PAID', paidAt: { gte: dayStart, lt: dayEnd } },
      _sum: { totalAmount: true }
    }),
    prisma.invoice.aggregate({
      where: { status: 'PAID', paidAt: { gte: monthStart, lt: dayEnd } },
      _sum: { totalAmount: true }
    })
  ]);

  /* Tạm ứng nội trú đã hoàn khi quyết toán — trừ khỏi doanh thu thực thu */
  const [refundToday, refundMonth, refundTotal] = await Promise.all([
    prisma.inpatientStay.aggregate({
      where: { refundStatus: 'REFUNDED', refundedAt: { gte: dayStart, lt: dayEnd } },
      _sum: { refundAmount: true }
    }),
    prisma.inpatientStay.aggregate({
      where: { refundStatus: 'REFUNDED', refundedAt: { gte: monthStart, lt: dayEnd } },
      _sum: { refundAmount: true }
    }),
    prisma.inpatientStay.aggregate({ where: { refundStatus: 'REFUNDED' }, _sum: { refundAmount: true } })
  ]);
  const depositRefunds = {
    today: refundToday._sum.refundAmount ?? 0,
    month: refundMonth._sum.refundAmount ?? 0,
    total: refundTotal._sum.refundAmount ?? 0
  };

  /* Lịch hẹn hôm nay */
  const countByStatus = new Map<string, number>(
    statusGroups.map((g): [string, number] => [g.status as string, g._count._all])
  );
  const statusCount = (...statuses: string[]) => statuses.reduce((sum, st) => sum + (countByStatus.get(st) ?? 0), 0);
  const todayAppointments = {
    total: statusGroups.reduce((sum, g) => sum + g._count._all, 0),
    upcoming: statusCount('BOOKED', 'CHECKED_IN'),
    inProgress: statusCount('IN_PROGRESS'),
    completed: statusCount('COMPLETED'),
    cancelled: statusCount('CANCELLED', 'NO_SHOW')
  };

  // Số thứ tự đang được khám của từng (bác sĩ, buổi) = STT lớn nhất đang IN_PROGRESS.
  const liveStt = new Map<string, number>();
  for (const a of appointmentRows) {
    if (a.status !== 'IN_PROGRESS') continue;
    const key = `${a.doctorId}|${a.session}`;
    liveStt.set(key, Math.max(liveStt.get(key) ?? 0, a.queueNumber));
  }
  // Bảng điều khiển của Giám đốc chỉ cần số liệu vận hành: ẩn thông tin định danh và lâm sàng của người bệnh.
  const todayAppointmentsList = appointmentRows.map((a) =>
    deidentifyAppointment(toAppointmentDto(a, liveStt.get(`${a.doctorId}|${a.session}`) ?? null))
  );

  /* Lượt khám 7 ngày */
  const visitsByDate = new Map<string, number>(
    visitGroups.map((g): [string, number] => [formatDateOnly(g.appointmentDate), g._count._all])
  );
  const todayVisits = visitsByDate.get(today) ?? 0;
  const yesterdayVisits = visitsByDate.get(yesterday) ?? 0;

  /* Bác sĩ đang trực */
  const queueCountByDoctor = new Map<string, number>();
  for (const a of appointmentRows) {
    if (a.status === 'CANCELLED' || a.status === 'NO_SHOW') continue;
    queueCountByDoctor.set(a.doctorId, (queueCountByDoctor.get(a.doctorId) ?? 0) + 1);
  }
  const onDutyDoctors = doctors.filter((d) => d.isOnDuty);
  const onDutyByDepartment = new Map<string, number>();
  for (const d of onDutyDoctors) {
    onDutyByDepartment.set(d.department.name, (onDutyByDepartment.get(d.department.name) ?? 0) + 1);
  }

  /* Giường bệnh */
  const bedTotals = { occupied: 0, available: 0, maintenance: 0 };
  const bedsByDepartment = new Map<string, { occupied: number; available: number; maintenance: number }>();
  for (const g of bedGroups) {
    const n = g._count._all;
    const bucket = bedsByDepartment.get(g.departmentId) ?? { occupied: 0, available: 0, maintenance: 0 };
    if (g.status === 'OCCUPIED') {
      bedTotals.occupied += n;
      bucket.occupied += n;
    } else if (g.status === 'MAINTENANCE') {
      bedTotals.maintenance += n;
      bucket.maintenance += n;
    } else {
      bedTotals.available += n;
      bucket.available += n;
    }
    bedsByDepartment.set(g.departmentId, bucket);
  }
  const totalBeds = bedTotals.occupied + bedTotals.available + bedTotals.maintenance;

  const bedOccupancyByDepartment: DepartmentBedStatsDto[] = departments
    .filter((d) => bedsByDepartment.has(d.id))
    .map((d) => {
      const b = bedsByDepartment.get(d.id)!;
      const total = b.occupied + b.available + b.maintenance;
      return {
        departmentId: d.id,
        departmentCode: d.code,
        departmentName: d.name,
        total,
        occupied: b.occupied,
        available: b.available,
        maintenance: b.maintenance,
        occupancyRate: occupancyRate(b.occupied, total)
      };
    });

  /* Doanh thu */
  let hospitalFeesPaid = 0;
  let prescriptionsPaid = 0;
  let totalUnpaid = 0;
  for (const g of invoiceGroups) {
    const amount = g._sum.totalAmount ?? 0;
    if (g.status === 'PAID') {
      // Viện phí gồm phí khám, CLS thu trước, tạm ứng & quyết toán nội trú
      if (g.invoiceType === 'PRESCRIPTION') prescriptionsPaid += amount;
      else hospitalFeesPaid += amount;
    } else if (g.status === 'UNPAID' || g.status === 'PENDING_VERIFICATION') {
      totalUnpaid += amount;
    }
  }

  return {
    date: today,
    kpis: {
      todayVisits: {
        count: todayVisits,
        yesterdayCount: yesterdayVisits,
        percentChange: percentChange(todayVisits, yesterdayVisits)
      },
      todayAppointments,
      onDutyDoctors: {
        count: onDutyDoctors.length,
        totalDoctors: doctors.length,
        byDepartment: Array.from(onDutyByDepartment, ([departmentName, count]) => ({ departmentName, count })).sort(
          (a, b) => b.count - a.count || a.departmentName.localeCompare(b.departmentName, 'vi')
        )
      },
      bedOccupancy: {
        ...bedTotals,
        total: totalBeds,
        occupancyRate: occupancyRate(bedTotals.occupied, totalBeds)
      }
    },
    visitsComparison7Days: buildVisitsComparison(today, visitsByDate),
    onDutyDoctorsList: onDutyDoctors.map((d) => ({
      id: d.id,
      fullName: d.user.fullName,
      title: d.title,
      specialty: d.specialty,
      departmentName: d.department.name,
      roomName: d.room?.name ?? null,
      isOnDuty: d.isOnDuty,
      todayQueueCount: queueCountByDoctor.get(d.id) ?? 0
    })),
    todayAppointmentsList,
    bedOccupancyByDepartment,
    revenueSummary: {
      totalPaid: hospitalFeesPaid + prescriptionsPaid,
      totalUnpaid,
      hospitalFeesPaid,
      prescriptionsPaid,
      todayRevenue: todayRevenueAgg._sum.totalAmount ?? 0,
      monthRevenue: monthRevenueAgg._sum.totalAmount ?? 0,
      depositRefunds,
      netTodayRevenue: (todayRevenueAgg._sum.totalAmount ?? 0) - depositRefunds.today,
      netMonthRevenue: (monthRevenueAgg._sum.totalAmount ?? 0) - depositRefunds.month,
      netTotalPaid: hospitalFeesPaid + prescriptionsPaid - depositRefunds.total
    }
  };
}

/* Tra cứu toàn viện: lịch hẹn, bệnh nhân, hồ sơ bệnh án*/
const DEFAULT_PAGE_SIZE = 20;

function pageParams(page?: number, limit?: number) {
  const p = page ?? 1;
  const l = limit ?? DEFAULT_PAGE_SIZE;
  return { page: p, limit: l, skip: (p - 1) * l };
}

export interface Paged<T> {
  data: T[];
  meta: PaginationMeta;
}

/** Điều kiện lọc theo khoảng ngày (YYYY-MM-DD, gồm cả hai đầu); `date` ưu tiên hơn from/to. */
function dateRangeWhere(date?: string, from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (date) return { gte: toDateOnly(date), lte: toDateOnly(date) };
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: toDateOnly(from) } : {}),
    ...(to ? { lte: toDateOnly(to) } : {})
  };
}

function assertDateOrder(from?: string, to?: string) {
  if (from && to && to < from) throw badRequest('"to" phải sau hoặc bằng "from"');
}

/* Lịch hẹn */

export async function listAppointments(query: ListAppointmentsQuery): Promise<Paged<AppointmentDto>> {
  assertDateOrder(query.from, query.to);
  const { page, limit, skip } = pageParams(query.page, query.limit);

  const where: Prisma.AppointmentWhereInput = {};
  const dateFilter = dateRangeWhere(query.date, query.from, query.to);
  if (dateFilter) where.appointmentDate = dateFilter;
  if (query.status) where.status = query.status;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.doctorId) where.doctorId = query.doctorId;
  if (query.search) {
    where.OR = [
      { appointmentCode: { contains: query.search, mode: 'insensitive' } },
      { patient: { patientCode: { contains: query.search, mode: 'insensitive' } } },
      { patient: { user: { fullName: { contains: query.search, mode: 'insensitive' } } } },
      { patient: { user: { phone: { contains: query.search } } } },
      { doctor: { user: { fullName: { contains: query.search, mode: 'insensitive' } } } }
    ];
  }

  const [total, rows] = await Promise.all([
    prisma.appointment.count({ where }),
    prisma.appointment.findMany({
      where,
      include: APPOINTMENT_INCLUDE,
      orderBy: [{ appointmentDate: 'desc' }, { session: 'asc' }, { queueNumber: 'asc' }, { id: 'asc' }],
      skip,
      take: limit
    })
  ]);

  // Số đang khám chỉ có ý nghĩa với các ca trong trang này đang IN_PROGRESS.
  const liveStt = new Map<string, number>();
  for (const a of rows) {
    if (a.status !== 'IN_PROGRESS') continue;
    const key = `${a.doctorId}|${formatDateOnly(a.appointmentDate)}|${a.session}`;
    liveStt.set(key, Math.max(liveStt.get(key) ?? 0, a.queueNumber));
  }

  return {
    data: rows.map((a) =>
      toAppointmentDto(a, liveStt.get(`${a.doctorId}|${formatDateOnly(a.appointmentDate)}|${a.session}`) ?? null)
    ),
    meta: { total, page, limit }
  };
}

/* Bệnh nhân */

export interface PatientSummaryDto {
  id: string;
  userId: string;
  patientCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  nationalId: string | null;
  insuranceNumber: string | null;
  bloodType: string | null;
  allergies: unknown[];
  chronicConditions: unknown[];
  emergencyContact: unknown | null;
}

const PATIENT_INCLUDE = {
  user: { select: { email: true, fullName: true, phone: true } }
} satisfies Prisma.PatientInclude;

type PatientRow = Prisma.PatientGetPayload<{ include: typeof PATIENT_INCLUDE }>;

function toPatientSummaryDto(p: PatientRow): PatientSummaryDto {
  return {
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
    allergies: Array.isArray(p.allergies) ? p.allergies : [],
    chronicConditions: Array.isArray(p.chronicConditions) ? p.chronicConditions : [],
    emergencyContact:
      p.emergencyContact && typeof p.emergencyContact === 'object' && !Array.isArray(p.emergencyContact)
        ? p.emergencyContact
        : null
  };
}

export async function listPatients(query: ListPatientsQuery): Promise<Paged<PatientSummaryDto>> {
  const { page, limit, skip } = pageParams(query.page, query.limit);

  const where: Prisma.PatientWhereInput = {};
  if (query.search) {
    where.OR = [
      { patientCode: { contains: query.search, mode: 'insensitive' } },
      { nationalId: { contains: query.search } },
      { insuranceNumber: { contains: query.search, mode: 'insensitive' } },
      { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { user: { phone: { contains: query.search } } },
      { user: { email: { contains: query.search, mode: 'insensitive' } } }
    ];
  }

  const [total, rows] = await Promise.all([
    prisma.patient.count({ where }),
    prisma.patient.findMany({ where, include: PATIENT_INCLUDE, orderBy: { patientCode: 'asc' }, skip, take: limit })
  ]);
  return { data: rows.map(toPatientSummaryDto), meta: { total, page, limit } };
}

/* Hồ sơ bệnh án (kèm đơn thuốc) */

export interface PrescriptionDto {
  id: string;
  prescriptionCode: string;
  medicalRecordId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  departmentName: string;
  diagnosis: string;
  notes: string | null;
  allergyWarnings: unknown[];
  totalAmount: number;
  status: string;
  dispensedByNurseName: string | null;
  dispensedAt: string | null;
  createdAt: string;
  items: unknown[];
  invoiceId: string | null;
  invoiceStatus: string | null;
}

export interface MedicalRecordDto {
  id: string;
  recordCode: string;
  appointmentId: string;
  appointmentCode: string;
  appointmentDate: string;
  session: string;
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
  specialtyResults: unknown;
  status: string;
  publishedAt: string | null;
  createdAt: string;
  vitals: unknown | null;
  prescription: PrescriptionDto | null;
}

const RECORD_INCLUDE = {
  appointment: {
    select: {
      appointmentCode: true,
      appointmentDate: true,
      session: true,
      queueNumber: true,
      triageData: true,
      department: { select: { name: true } }
    }
  },
  patient: { select: { patientCode: true, user: { select: { fullName: true } } } },
  doctor: { select: { title: true, user: { select: { fullName: true } } } },
  prescription: {
    include: {
      dispensedByNurse: { select: { user: { select: { fullName: true } } } },
      invoice: { select: { id: true, status: true } }
    }
  }
} satisfies Prisma.MedicalRecordInclude;

type RecordRow = Prisma.MedicalRecordGetPayload<{ include: typeof RECORD_INCLUDE }>;

function asArray(value: Prisma.JsonValue): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Sinh hiệu do điều dưỡng ghi nằm trong triage_data.vitals. */
function extractVitals(triage: Prisma.JsonValue | null): unknown | null {
  if (!triage || typeof triage !== 'object' || Array.isArray(triage)) return null;
  const vitals = (triage as Record<string, unknown>).vitals;
  return vitals && typeof vitals === 'object' ? vitals : null;
}

function toMedicalRecordDto(r: RecordRow): MedicalRecordDto {
  const rx = r.prescription;
  return {
    id: r.id,
    recordCode: r.recordCode,
    appointmentId: r.appointmentId,
    appointmentCode: r.appointment.appointmentCode,
    appointmentDate: formatDateOnly(r.appointment.appointmentDate),
    session: r.appointment.session,
    queueNumber: r.appointment.queueNumber,
    patientId: r.patientId,
    patientCode: r.patient.patientCode,
    patientName: r.patient.user.fullName,
    doctorId: r.doctorId,
    doctorName: r.doctor.user.fullName,
    doctorTitle: r.doctor.title,
    departmentName: r.appointment.department.name,
    symptoms: r.symptoms,
    diagnosis: r.diagnosis,
    icdCode: r.icdCode,
    clinicalNotes: r.clinicalNotes,
    treatmentPlan: r.treatmentPlan,
    specialtyResults: r.specialtyResults,
    status: r.status,
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    vitals: extractVitals(r.appointment.triageData),
    prescription: rx
      ? {
          id: rx.id,
          prescriptionCode: rx.prescriptionCode,
          medicalRecordId: rx.medicalRecordId,
          patientId: rx.patientId,
          patientCode: r.patient.patientCode,
          patientName: r.patient.user.fullName,
          doctorId: rx.doctorId,
          doctorName: r.doctor.user.fullName,
          departmentName: r.appointment.department.name,
          diagnosis: r.diagnosis,
          notes: rx.notes,
          allergyWarnings: asArray(rx.allergyWarnings),
          totalAmount: rx.totalAmount,
          status: rx.status,
          dispensedByNurseName: rx.dispensedByNurse?.user.fullName ?? null,
          dispensedAt: rx.dispensedAt ? rx.dispensedAt.toISOString() : null,
          createdAt: rx.createdAt.toISOString(),
          items: asArray(rx.items),
          invoiceId: rx.invoice?.id ?? null,
          invoiceStatus: rx.invoice?.status ?? null
        }
      : null
  };
}

export async function listMedicalRecords(query: ListRecordsQuery): Promise<Paged<MedicalRecordDto>> {
  assertDateOrder(query.from, query.to);
  const { page, limit, skip } = pageParams(query.page, query.limit);

  const where: Prisma.MedicalRecordWhereInput = {};
  if (query.doctorId) where.doctorId = query.doctorId;
  if (query.status) where.status = query.status;

  const appointmentWhere: Prisma.AppointmentWhereInput = {};
  if (query.departmentId) appointmentWhere.departmentId = query.departmentId;
  const dateFilter = dateRangeWhere(undefined, query.from, query.to);
  if (dateFilter) appointmentWhere.appointmentDate = dateFilter;
  if (Object.keys(appointmentWhere).length > 0) where.appointment = appointmentWhere;

  if (query.search) {
    where.OR = [
      { recordCode: { contains: query.search, mode: 'insensitive' } },
      { diagnosis: { contains: query.search, mode: 'insensitive' } },
      { icdCode: { contains: query.search, mode: 'insensitive' } },
      { patient: { patientCode: { contains: query.search, mode: 'insensitive' } } },
      { patient: { user: { fullName: { contains: query.search, mode: 'insensitive' } } } },
      { doctor: { user: { fullName: { contains: query.search, mode: 'insensitive' } } } }
    ];
  }

  const [total, rows] = await Promise.all([
    prisma.medicalRecord.count({ where }),
    prisma.medicalRecord.findMany({
      where,
      include: RECORD_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip,
      take: limit
    })
  ]);
  return { data: rows.map(toMedicalRecordDto), meta: { total, page, limit } };
}

/** Chi tiết 1 hồ sơ bệnh án theo id (GET /api/admin/medical-records/:id). */
export async function getMedicalRecordDetail(id: string): Promise<MedicalRecordDto> {
  const record = await prisma.medicalRecord.findUnique({ where: { id }, include: RECORD_INCLUDE });
  if (!record) throw notFound('Không tìm thấy hồ sơ bệnh án');
  return toMedicalRecordDto(record);
}

/* ---------- Chi tiết bệnh nhân (hồ sơ + lịch sử) ---------- */

export interface PaymentDto {
  id: string;
  paymentCode: string;
  invoiceId: string;
  invoiceCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  amount: number;
  method: string;
  status: string;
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
  invoiceType: string;
  subtotal: number;
  insuranceDiscount: number;
  totalAmount: number;
  status: string;
  paidAt: string | null;
  createdAt: string;
  items: unknown[];
  payments: PaymentDto[];
}

const INVOICE_INCLUDE = {
  patient: { select: { patientCode: true, user: { select: { fullName: true } } } },
  appointment: { select: { appointmentCode: true } },
  prescription: { select: { prescriptionCode: true } },
  payments: {
    include: { confirmedByNurse: { select: { user: { select: { fullName: true } } } } },
    orderBy: { createdAt: 'asc' }
  }
} satisfies Prisma.InvoiceInclude;

type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

function toInvoiceDto(i: InvoiceRow): InvoiceDto {
  return {
    id: i.id,
    invoiceCode: i.invoiceCode,
    patientId: i.patientId,
    patientCode: i.patient.patientCode,
    patientName: i.patient.user.fullName,
    appointmentId: i.appointmentId,
    appointmentCode: i.appointment?.appointmentCode ?? null,
    prescriptionId: i.prescriptionId,
    prescriptionCode: i.prescription?.prescriptionCode ?? null,
    invoiceType: i.invoiceType,
    subtotal: i.subtotal,
    insuranceDiscount: i.insuranceDiscount,
    totalAmount: i.totalAmount,
    status: i.status,
    paidAt: i.paidAt ? i.paidAt.toISOString() : null,
    createdAt: i.createdAt.toISOString(),
    items: asArray(i.items),
    payments: i.payments.map((p) => ({
      id: p.id,
      paymentCode: p.paymentCode,
      invoiceId: p.invoiceId,
      invoiceCode: i.invoiceCode,
      patientId: p.patientId,
      patientCode: i.patient.patientCode,
      patientName: i.patient.user.fullName,
      amount: p.amount,
      method: p.method,
      status: p.status,
      qrReference: p.qrReference,
      confirmedByNurseName: p.confirmedByNurse?.user.fullName ?? null,
      confirmedAt: p.confirmedAt ? p.confirmedAt.toISOString() : null,
      notes: p.notes,
      createdAt: p.createdAt.toISOString()
    }))
  };
}

const PATIENT_DETAIL_LIMIT = 100;

export async function getPatientDetail(id: string) {
  const patient = await prisma.patient.findUnique({ where: { id }, include: PATIENT_INCLUDE });
  if (!patient) throw notFound('Không tìm thấy bệnh nhân');

  const [appointments, records, invoices] = await Promise.all([
    prisma.appointment.findMany({
      where: { patientId: id },
      include: APPOINTMENT_INCLUDE,
      orderBy: [{ appointmentDate: 'desc' }, { queueNumber: 'asc' }],
      take: PATIENT_DETAIL_LIMIT
    }),
    prisma.medicalRecord.findMany({
      where: { patientId: id },
      include: RECORD_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: PATIENT_DETAIL_LIMIT
    }),
    prisma.invoice.findMany({
      where: { patientId: id },
      include: INVOICE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: PATIENT_DETAIL_LIMIT
    })
  ]);

  return {
    patient: toPatientSummaryDto(patient),
    appointments: appointments.map((a) => toAppointmentDto(a)),
    records: records.map(toMedicalRecordDto),
    invoices: invoices.map(toInvoiceDto)
  };
}

/* Xuất báo cáo CSV (GET /api/admin/reports/export)*/
/** Giới hạn số dòng mỗi lần xuất để tránh tràn bộ nhớ*/
const EXPORT_MAX_ROWS = 1000;

export interface CsvExport {
  filename: string;
  content: string; 
}

/** Cận [from, to] theo ngày giờ Việt Nam cho cột thời điểm (createdAt, ...). */
function vnTimestampRange(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: vnDayStart(from) } : {}),
    ...(to ? { lt: vnNextDayStart(to) } : {})
  };
}

export async function exportReportCsv(query: ExportReportQuery): Promise<CsvExport> {
  assertDateOrder(query.from, query.to);
  const filename = `antam-${query.type}-report.csv`;

  switch (query.type) {
    case 'appointments': {
      const range = dateRangeWhere(undefined, query.from, query.to);
      const rows = await prisma.appointment.findMany({
        where: range ? { appointmentDate: range } : {},
        include: APPOINTMENT_INCLUDE,
        orderBy: [{ appointmentDate: 'asc' }, { session: 'asc' }, { queueNumber: 'asc' }],
        take: EXPORT_MAX_ROWS
      });
      const content = buildCsv(
        ['Mã lịch hẹn', 'Ngày khám', 'Buổi', 'STT', 'Giờ dự kiến', 'Bác sĩ', 'Chuyên khoa', 'Hình thức đặt',
          'Trạng thái'],
        rows.map((a) => [
          a.appointmentCode,
          formatDateVi(formatDateOnly(a.appointmentDate)),
          label(SESSION_VI, a.session),
          a.queueNumber,
          a.estimatedTime,
          a.doctor.user.fullName,
          a.department.name,
          label(BOOKING_TYPE_VI, a.bookingType),
          label(APPOINTMENT_STATUS_VI, a.status)
        ])
      );
      return { filename, content };
    }

    case 'revenue': {
      const range = vnTimestampRange(query.from, query.to);
      const rows = await prisma.invoice.findMany({
        where: range ? { createdAt: range } : {},
        include: INVOICE_INCLUDE,
        orderBy: { createdAt: 'asc' },
        take: EXPORT_MAX_ROWS
      });
      const content = buildCsv(
        ['Mã hóa đơn', 'Loại', 'Tạm tính (VNĐ)', 'Giảm BHYT (VNĐ)', 'Thành tiền (VNĐ)',
          'Trạng thái', 'Ngày tạo', 'Ngày thanh toán'],
        rows.map((i) => [
          i.invoiceCode,
          label(INVOICE_TYPE_VI, i.invoiceType),
          i.subtotal,
          i.insuranceDiscount,
          i.totalAmount,
          label(INVOICE_STATUS_VI, i.status),
          formatDateTimeVi(i.createdAt),
          formatDateTimeVi(i.paidAt)
        ])
      );
      return { filename, content };
    }

    case 'beds': {
      // Ảnh chụp tình trạng giường hiện tại, không lọc theo ngày.
      const rows = await prisma.bed.findMany({
        include: BED_INCLUDE,
        orderBy: [{ department: { code: 'asc' } }, { bedNumber: 'asc' }],
        take: EXPORT_MAX_ROWS
      });
      const content = buildCsv(
        ['Chuyên khoa', 'Phòng', 'Tầng', 'Số giường', 'Trạng thái', 'Ngày nhập giường', 'Ghi chú'],
        rows.map((b) => [
          b.department.name,
          b.room.name,
          b.room.floor,
          b.bedNumber,
          label(BED_STATUS_VI, b.status),
          formatDateTimeVi(b.admittedAt),
          b.notes
        ])
      );
      return { filename, content };
    }

    case 'patients': {
      // Số liệu tổng hợp: số hồ sơ người bệnh mới theo ngày, giới tính và BHYT (không xuất thông tin định danh).
      const range = vnTimestampRange(query.from, query.to);
      const rows = await prisma.patient.findMany({
        where: range ? { createdAt: range } : {},
        select: { createdAt: true, gender: true, insuranceNumber: true },
        orderBy: { createdAt: 'asc' }
      });
      const vnDay = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      });
      const byDay = new Map<string, { total: number; male: number; female: number; other: number; bhyt: number }>();
      for (const p of rows) {
        const day = formatDateVi(vnDay.format(p.createdAt));
        const bucket = byDay.get(day) ?? { total: 0, male: 0, female: 0, other: 0, bhyt: 0 };
        bucket.total += 1;
        if (p.gender === 'MALE') bucket.male += 1;
        else if (p.gender === 'FEMALE') bucket.female += 1;
        else bucket.other += 1;
        if (p.insuranceNumber) bucket.bhyt += 1;
        byDay.set(day, bucket);
      }
      const content = buildCsv(
        ['Ngày tạo hồ sơ', 'Số người bệnh mới', 'Nam', 'Nữ', 'Khác', 'Có BHYT'],
        [...byDay.entries()].map(([day, b]) => [day, b.total, b.male, b.female, b.other, b.bhyt])
      );
      return { filename, content };
    }

    default:
      throw badRequest('Loại báo cáo không hợp lệ');
  }
}

/* Nhân sự & Lịch trực — GHI (tạo / sửa / xóa mềm)*/


/** Lịch hẹn còn hiệu lực: chưa khám xong, chưa hủy. */
const OPEN_APPOINTMENT_STATUSES = ['BOOKED', 'CHECKED_IN', 'IN_PROGRESS'] as const;

/** Email không phân biệt hoa/thường (đăng nhập cũng so khớp không phân biệt hoa/thường). */
async function assertEmailFree(email: string) {
  const exists = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true }
  });
  if (exists) throw conflict(`Email "${email}" đã được sử dụng`);
}

async function assertRoomInDepartment(roomId: string, departmentId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw notFound('Không tìm thấy phòng');
  if (!room.isActive) throw badRequest('Phòng đang ngưng hoạt động', undefined, 'INVALID_STATE');
  if (room.departmentId !== departmentId) {
    throw badRequest('Phòng được chọn không thuộc chuyên khoa của bác sĩ');
  }
}

/* Bác sĩ */

async function getDoctorOrThrow(id: string): Promise<DoctorRow> {
  const row = await prisma.doctor.findUnique({ where: { id }, include: DOCTOR_INCLUDE });
  if (!row) throw notFound('Không tìm thấy bác sĩ');
  return row;
}

/** Không cho ngưng bác sĩ còn lịch hẹn chưa hoàn tất từ hôm nay trở đi. */
async function assertDoctorCanDeactivate(doctorId: string) {
  const openAppointments = await prisma.appointment.count({
    where: {
      doctorId,
      status: { in: [...OPEN_APPOINTMENT_STATUSES] },
      appointmentDate: { gte: toDateOnly(getTodayDateString()) }
    }
  });
  if (openAppointments > 0) {
    throw conflict(
      'Bác sĩ còn lịch hẹn chưa hoàn tất, hãy hủy hoặc chuyển lịch trước khi ngưng hoạt động',
      { openAppointments }
    );
  }
}

/** Đóng các lịch trực từ hôm nay trở đi của bác sĩ bị ngưng. */
async function closeFutureSchedulesInTx(tx: Prisma.TransactionClient, doctorId: string) {
  await tx.doctorSchedule.updateMany({
    where: { doctorId, scheduleDate: { gte: toDateOnly(getTodayDateString()) } },
    data: { isAvailable: false }
  });
}

export async function createDoctor(input: CreateDoctorInput): Promise<DoctorDto> {
  await assertDepartmentActive(input.departmentId);
  if (input.roomId) await assertRoomInDepartment(input.roomId, input.departmentId);
  await assertEmailFree(input.email);
  await assertPhoneAvailable(input.phone);
  if (await prisma.doctor.findUnique({ where: { doctorCode: input.doctorCode }, select: { id: true } })) {
    throw conflict(`Mã bác sĩ "${input.doctorCode}" đã tồn tại`);
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

  const row = await withUnique(
    () =>
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            fullName: input.fullName,
            phone: input.phone ?? null,
            role: 'DOCTOR'
          }
        });
        return tx.doctor.create({
          data: {
            userId: user.id,
            doctorCode: input.doctorCode,
            departmentId: input.departmentId,
            roomId: input.roomId ?? null,
            specialty: input.specialty,
            title: input.title ?? null,
            bio: input.bio ?? null,
            ...(input.yearsOfExperience !== undefined ? { yearsOfExperience: input.yearsOfExperience } : {}),
            ...(input.consultationFee !== undefined ? { consultationFee: input.consultationFee } : {}),
            ...(input.isOnDuty !== undefined ? { isOnDuty: input.isOnDuty } : {})
          },
          include: DOCTOR_INCLUDE
        });
      }),
    'Email hoặc mã bác sĩ đã tồn tại'
  );
  return toDoctorDto(row);
}

export async function updateDoctor(id: string, input: UpdateDoctorInput): Promise<DoctorDto> {
  const existing = await getDoctorOrThrow(id);

  const finalDepartmentId = input.departmentId ?? existing.departmentId;
  const finalRoomId = input.roomId !== undefined ? input.roomId : existing.roomId;

  if (input.departmentId && input.departmentId !== existing.departmentId) {
    await assertDepartmentActive(input.departmentId);
  }
  // Đổi khoa hoặc đổi phòng thì phòng cuối cùng phải thuộc khoa cuối cùng.
  if (finalRoomId && (input.roomId !== undefined || input.departmentId !== undefined)) {
    await assertRoomInDepartment(finalRoomId, finalDepartmentId);
  }

  const deactivating = input.isActive === false && existing.user.isActive;
  if (deactivating) await assertDoctorCanDeactivate(id);

  if (input.phone) await assertPhoneAvailable(input.phone, existing.userId);
  const passwordHash = input.password ? await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS) : undefined;

  await withUnique(
    () =>
      prisma.$transaction(async (tx) => {
        const userData: Prisma.UserUpdateInput = {};
        if (input.fullName !== undefined) userData.fullName = input.fullName;
        if (input.phone !== undefined) userData.phone = input.phone;
        if (input.isActive !== undefined) userData.isActive = input.isActive;
        if (passwordHash) userData.passwordHash = passwordHash;
        if (Object.keys(userData).length > 0) {
          await tx.user.update({ where: { id: existing.userId }, data: userData });
        }

        const doctorData: Prisma.DoctorUncheckedUpdateInput = {};
        if (input.doctorCode !== undefined) doctorData.doctorCode = input.doctorCode;
        if (input.departmentId !== undefined) doctorData.departmentId = input.departmentId;
        if (input.roomId !== undefined) doctorData.roomId = input.roomId;
        if (input.specialty !== undefined) doctorData.specialty = input.specialty;
        if (input.title !== undefined) doctorData.title = input.title;
        if (input.bio !== undefined) doctorData.bio = input.bio;
        if (input.yearsOfExperience !== undefined) doctorData.yearsOfExperience = input.yearsOfExperience;
        if (input.consultationFee !== undefined) doctorData.consultationFee = input.consultationFee;
        if (input.isOnDuty !== undefined) doctorData.isOnDuty = input.isOnDuty;
        if (deactivating) doctorData.isOnDuty = false;
        if (Object.keys(doctorData).length > 0) {
          await tx.doctor.update({ where: { id }, data: doctorData });
        }

        if (deactivating) await closeFutureSchedulesInTx(tx, id);
      }),
    `Mã bác sĩ "${input.doctorCode}" đã tồn tại`
  );

  return toDoctorDto(await getDoctorOrThrow(id));
}

/** Xóa mềm: ngưng tài khoản, không xóa dữ liệu để giữ lịch sử khám/đơn thuốc. */
export async function deleteDoctor(id: string): Promise<{ deleted: boolean }> {
  const existing = await getDoctorOrThrow(id);
  if (existing.user.isActive) {
    await assertDoctorCanDeactivate(id);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: existing.userId }, data: { isActive: false } });
      await tx.doctor.update({ where: { id }, data: { isOnDuty: false } });
      await closeFutureSchedulesInTx(tx, id);
    });
  }
  return { deleted: true };
}

/* Điều dưỡng */

async function getNurseOrThrow(id: string): Promise<NurseRow> {
  const row = await prisma.nurse.findUnique({ where: { id }, include: NURSE_INCLUDE });
  if (!row) throw notFound('Không tìm thấy điều dưỡng');
  return row;
}

export async function createNurse(input: CreateNurseInput): Promise<NurseDto> {
  await assertDepartmentActive(input.departmentId);
  await assertEmailFree(input.email);
  await assertPhoneAvailable(input.phone);
  if (await prisma.nurse.findUnique({ where: { nurseCode: input.nurseCode }, select: { id: true } })) {
    throw conflict(`Mã điều dưỡng "${input.nurseCode}" đã tồn tại`);
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

  const row = await withUnique(
    () =>
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            fullName: input.fullName,
            phone: input.phone ?? null,
            role: 'NURSE'
          }
        });
        return tx.nurse.create({
          data: {
            userId: user.id,
            nurseCode: input.nurseCode,
            departmentId: input.departmentId,
            shift: input.shift ?? null,
            position: input.position ?? 'STAFF'
          },
          include: NURSE_INCLUDE
        });
      }),
    'Email hoặc mã điều dưỡng đã tồn tại'
  );
  return toNurseDto(row);
}

export async function updateNurse(id: string, input: UpdateNurseInput): Promise<NurseDto> {
  const existing = await getNurseOrThrow(id);

  if (input.departmentId && input.departmentId !== existing.departmentId) {
    await assertDepartmentActive(input.departmentId);
  }

  if (input.phone) await assertPhoneAvailable(input.phone, existing.userId);
  const passwordHash = input.password ? await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS) : undefined;

  await withUnique(
    () =>
      prisma.$transaction(async (tx) => {
        const userData: Prisma.UserUpdateInput = {};
        if (input.fullName !== undefined) userData.fullName = input.fullName;
        if (input.phone !== undefined) userData.phone = input.phone;
        if (input.isActive !== undefined) userData.isActive = input.isActive;
        if (passwordHash) userData.passwordHash = passwordHash;
        if (Object.keys(userData).length > 0) {
          await tx.user.update({ where: { id: existing.userId }, data: userData });
        }

        const nurseData: Prisma.NurseUncheckedUpdateInput = {};
        if (input.nurseCode !== undefined) nurseData.nurseCode = input.nurseCode;
        if (input.departmentId !== undefined) nurseData.departmentId = input.departmentId;
        if (input.shift !== undefined) nurseData.shift = input.shift;
        if (input.position !== undefined) nurseData.position = input.position;
        if (Object.keys(nurseData).length > 0) {
          await tx.nurse.update({ where: { id }, data: nurseData });
        }
      }),
    `Mã điều dưỡng "${input.nurseCode}" đã tồn tại`
  );

  return toNurseDto(await getNurseOrThrow(id));
}

/** Xóa mềm: chỉ ngưng tài khoản, giữ nguyên lịch sử thao tác của điều dưỡng. */
export async function deleteNurse(id: string): Promise<{ deleted: boolean }> {
  const existing = await getNurseOrThrow(id);
  if (existing.user.isActive) {
    await prisma.user.update({ where: { id: existing.userId }, data: { isActive: false } });
  }
  return { deleted: true };
}

/* Lịch trực */
/**
 * Tạo lịch trực cho 1 ngày hoặc cả khoảng ngày, theo buổi.
 * - Buổi chưa có lịch: tạo mới (giờ theo getSessionBounds: sáng 07:30–11:30, chiều 13:30–17:00).
 * - Buổi đã có lịch: cập nhật các trường được gửi (upsert), không tạo trùng.
 * Luôn trả về mảng các lịch thuộc khoảng vừa tạo/cập nhật.
 */
export async function createSchedules(input: CreateSchedulesInput): Promise<ScheduleDto[]> {
  const doctor = await prisma.doctor.findUnique({
    where: { id: input.doctorId },
    include: { user: { select: { isActive: true } } }
  });
  if (!doctor) throw notFound('Không tìm thấy bác sĩ');
  if (!doctor.user.isActive) {
    throw badRequest('Bác sĩ đã ngưng hoạt động', undefined, 'INVALID_STATE');
  }
  // Số lượt mỗi buổi phải nằm trong giới hạn Giám đốc đặt cho bác sĩ này.
  assertWithinShiftLimits(input.maxPatients, doctor);
  const newShiftCapacity = input.maxPatients ?? defaultShiftCapacity(doctor);

  const fromStr = (input.date ?? input.fromDate) as string;
  const toStr = (input.date ?? input.toDate) as string;
  if (fromStr < getTodayDateString()) {
    throw badRequest('Không thể tạo lịch trực trong quá khứ');
  }

  const dates: string[] = [];
  for (let d = fromStr; d <= toStr; d = addDays(d, 1)) dates.push(d);
  const sessions = Array.from(new Set(input.sessions ?? (['MORNING', 'AFTERNOON'] as const)));

  const whereKeys: Prisma.DoctorScheduleWhereInput = {
    doctorId: input.doctorId,
    scheduleDate: { in: dates.map((d) => toDateOnly(d)) },
    session: { in: sessions }
  };

  await prisma.$transaction(
    async (tx) => {
      const existing = await tx.doctorSchedule.findMany({ where: whereKeys, include: SCHEDULE_INCLUDE });
      const existingByKey = new Map(existing.map((e) => [`${formatDateOnly(e.scheduleDate)}|${e.session}`, e] as const));

      // Kiểm tra trước toàn bộ, tránh ghi dở dang rồi mới báo lỗi.
      if (input.maxPatients !== undefined) {
        for (const e of existing) {
          if (input.maxPatients < e._count.appointments) {
            throw conflict(
              `Ngày ${formatDateOnly(e.scheduleDate)} (${e.session}) đã có ${e._count.appointments} lịch hẹn, không thể đặt tối đa ${input.maxPatients}`
            );
          }
        }
      }

      const toCreate: Prisma.DoctorScheduleCreateManyInput[] = [];
      const updates: Promise<unknown>[] = [];

      for (const date of dates) {
        for (const session of sessions) {
          const found = existingByKey.get(`${date}|${session}`);
          if (found) {
            const data: Prisma.DoctorScheduleUncheckedUpdateInput = {};
            if (input.maxPatients !== undefined) data.maxPatients = input.maxPatients;
            if (input.avgMinutesPerPatient !== undefined) data.avgMinutesPerPatient = input.avgMinutesPerPatient;
            if (input.isAvailable !== undefined) data.isAvailable = input.isAvailable;
            if (input.notes !== undefined) data.notes = input.notes;
            if (Object.keys(data).length > 0) {
              updates.push(tx.doctorSchedule.update({ where: { id: found.id }, data }));
            }
          } else {
            const bounds = getSessionBounds(session);
            toCreate.push({
              doctorId: input.doctorId,
              scheduleDate: toDateOnly(date),
              session,
              startTime: bounds.startTime,
              endTime: bounds.endTime,
              maxPatients: newShiftCapacity,
              ...(input.avgMinutesPerPatient !== undefined ? { avgMinutesPerPatient: input.avgMinutesPerPatient } : {}),
              ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
              notes: input.notes ?? null
            });
          }
        }
      }

      if (toCreate.length > 0) await tx.doctorSchedule.createMany({ data: toCreate, skipDuplicates: true });
      await Promise.all(updates);
    },
    { timeout: 15_000 } // khoảng 62 ngày x 2 buổi có thể vượt mặc định 5 giây
  );

  const rows = await prisma.doctorSchedule.findMany({
    where: whereKeys,
    include: SCHEDULE_INCLUDE,
    orderBy: [{ scheduleDate: 'asc' }, { session: 'asc' }]
  });
  return rows.map(toScheduleDto);
}

export async function updateSchedule(id: string, input: UpdateScheduleInput): Promise<ScheduleDto> {
  const existing = await prisma.doctorSchedule.findUnique({ where: { id }, include: SCHEDULE_INCLUDE });
  if (!existing) throw notFound('Không tìm thấy lịch trực');

  if (input.maxPatients !== undefined) {
    const limits = await prisma.doctor.findUnique({
      where: { id: existing.doctorId },
      select: { minPatientsPerShift: true, maxPatientsPerShift: true }
    });
    if (limits) assertWithinShiftLimits(input.maxPatients, limits);
  }

  if (input.maxPatients !== undefined && input.maxPatients < existing._count.appointments) {
    throw conflict(
      `Lịch này đã có ${existing._count.appointments} lịch hẹn, không thể đặt tối đa ${input.maxPatients} bệnh nhân`,
      { bookedCount: existing._count.appointments }
    );
  }

  const data: Prisma.DoctorScheduleUncheckedUpdateInput = {};
  if (input.isAvailable !== undefined) data.isAvailable = input.isAvailable;
  if (input.maxPatients !== undefined) data.maxPatients = input.maxPatients;
  if (input.avgMinutesPerPatient !== undefined) data.avgMinutesPerPatient = input.avgMinutesPerPatient;
  if (input.notes !== undefined) data.notes = input.notes;

  const row = await prisma.doctorSchedule.update({ where: { id }, data, include: SCHEDULE_INCLUDE });
  return toScheduleDto(row);
}

/* Giới hạn số bệnh nhân mỗi buổi của từng bác sĩ */
export interface DoctorShiftLimitsResult {
  doctor: DoctorDto;
  /** Số buổi sắp tới đã được kéo vào khoảng mới. */
  adjustedCount: number;
  /** Các buổi không thể giảm vì đã có nhiều lượt đặt hơn mức tối đa mới. */
  skipped: { id: string; scheduleDate: string; session: string; bookedCount: number; maxPatients: number }[];
}

/**
 * Đặt giới hạn tối thiểu / tối đa số bệnh nhân mỗi buổi cho 1 bác sĩ.
 * Khi applyToUpcoming = true, "Số lượt tối đa" của các buổi từ hôm nay trở đi được kéo vào khoảng mới;
 * buổi đã có nhiều lượt đặt hơn mức tối đa mới thì giữ nguyên và trả về trong `skipped`.
 */
export async function updateDoctorShiftLimits(
  id: string,
  input: UpdateDoctorShiftLimitsInput
): Promise<DoctorShiftLimitsResult> {
  const existing = await prisma.doctor.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw notFound('Không tìm thấy bác sĩ');

  const limits: DoctorShiftLimits = {
    minPatientsPerShift: input.minPatientsPerShift,
    maxPatientsPerShift: input.maxPatientsPerShift
  };

  return prisma.$transaction(
    async (tx) => {
      const row = await tx.doctor.update({ where: { id }, data: limits, include: DOCTOR_INCLUDE });

      let adjustedCount = 0;
      const skipped: DoctorShiftLimitsResult['skipped'] = [];
      if (input.applyToUpcoming) {
        const upcoming = await tx.doctorSchedule.findMany({
          where: { doctorId: id, scheduleDate: { gte: toDateOnly(getTodayDateString()) } },
          include: SCHEDULE_INCLUDE
        });
        for (const s of upcoming) {
          const target = clampToShiftLimits(s.maxPatients, limits);
          if (target === s.maxPatients) continue;
          if (target < s._count.appointments) {
            skipped.push({
              id: s.id,
              scheduleDate: formatDateOnly(s.scheduleDate),
              session: s.session,
              bookedCount: s._count.appointments,
              maxPatients: s.maxPatients
            });
            continue;
          }
          await tx.doctorSchedule.update({ where: { id: s.id }, data: { maxPatients: target } });
          adjustedCount += 1;
        }
      }

      return { doctor: toDoctorDto(row), adjustedCount, skipped };
    },
    { timeout: 15_000 }
  );
}

/* ---------- Nhật ký kiểm toán phân quyền & thao tác nhạy cảm (Audit Logs) ---------- */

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

export interface ListAuditLogsQuery {
  action?: string;
  entityType?: string;
  userId?: string;
  page?: number;
  limit?: number;
}

export async function listAuditLogs(query: ListAuditLogsQuery = {}): Promise<Paged<AuditLogDto>> {
  const { page, limit, skip } = pageParams(query.page, query.limit);

  const where: Prisma.AuditLogWhereInput = {};
  if (query.action) where.action = { contains: query.action, mode: 'insensitive' };
  if (query.entityType) where.entityType = { contains: query.entityType, mode: 'insensitive' };
  if (query.userId) where.actorUserId = query.userId;

  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: {
        actor: { select: { id: true, fullName: true, email: true, role: true } }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip,
      take: limit
    })
  ]);

  return {
    data: rows.map((r) => ({
      id: r.id,
      userId: r.actorUserId,
      userFullName: r.actor?.fullName ?? null,
      userEmail: r.actor?.email ?? null,
      userRole: r.actor?.role ?? null,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      details:
        r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata)
          ? (r.metadata as Record<string, unknown>)
          : {},
      createdAt: r.createdAt.toISOString()
    })),
    meta: { total, page, limit }
  };
}
