import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import {
  CreateBedInput,
  CreateDepartmentInput,
  CreateMedicineInput,
  CreateRoomInput,
  CreateServiceInput,
  ListBedsQuery,
  ListMedicinesQuery,
  ListRoomsQuery,
  ListSchedulesQuery,
  ListServicesQuery,
  ListStaffQuery,
  UpdateBedInput,
  UpdateDepartmentInput,
  UpdateMedicineInput,
  UpdateRoomInput,
  UpdateServiceInput
} from '../schemas/admin.schemas';
import { formatDateOnly, getTodayDateString, toDateOnly } from '../utils/date';
import { badRequest, conflict, notFound } from '../utils/errors';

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

export async function deleteDepartment(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.department.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy chuyên khoa');
  if (existing.isActive) {
    await assertDepartmentCanDeactivate(id);
    await prisma.department.update({ where: { id }, data: { isActive: false } });
  }
  return { deleted: true };
}

export interface RoomDto {
  id: string;
  code: string;
  name: string;
  roomType: string;
  floor: string | null;
  departmentId: string;
  departmentName: string;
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
          departmentId: input.departmentId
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

export async function deleteRoom(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.room.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy phòng');
  if (existing.isActive) {
    await assertRoomCanDeactivate(id);
    await prisma.room.update({ where: { id }, data: { isActive: false } });
  }
  return { deleted: true };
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
          departmentId: room.departmentId, 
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

export async function deleteBed(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.bed.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy giường bệnh');
  if (existing.status === 'OCCUPIED' || existing.currentPatientId !== null) {
    throw conflict('Giường đang có bệnh nhân, không thể xóa');
  }
  await prisma.bed.delete({ where: { id } });
  return { deleted: true };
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
          manufacturer: input.manufacturer ?? null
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
          ...(contraindications !== undefined
            ? { contraindications: contraindications as Prisma.InputJsonValue }
            : {})
        }
      }),
    `Mã thuốc "${input.code}" đã tồn tại`
  );
  return toMedicineDto(row);
}

export async function deleteMedicine(id: string): Promise<{ deleted: boolean }> {
  const existing = await prisma.medicine.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy thuốc');
  if (existing.isActive) {
    await prisma.medicine.update({ where: { id }, data: { isActive: false } });
  }
  return { deleted: true };
}

export interface ServiceDto {
  id: string;
  code: string;
  name: string;
  category: string;
  departmentId: string | null;
  departmentName: string | null;
  unitPrice: number;
  description: string | null;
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
          description: input.description ?? null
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
