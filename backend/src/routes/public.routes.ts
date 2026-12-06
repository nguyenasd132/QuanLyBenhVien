import { Prisma, ServiceCategory, SessionType } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { prisma } from '../config/prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { MedicineContraindications } from '../types';
import {
  addDays,
  computeEstimatedTime,
  formatDateOnly,
  getSessionLabel,
  getTodayDateString,
  toDateOnly
} from '../utils/date';
import { badRequest } from '../utils/errors';
import { sendSuccess } from '../utils/response';

const router = Router();

const VALID_SESSIONS = new Set<string>(Object.values(SessionType));
const VALID_SERVICE_CATEGORIES = new Set<string>(Object.values(ServiceCategory));
const VALID_BOOKING_FLOWS = new Set<string>(['BY_DEPARTMENT', 'BY_DOCTOR', 'BY_DATE']);

function getQueryString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseStrictDate(raw: string, label: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw badRequest(`${label} phải theo định dạng YYYY-MM-DD`);
  }
  const parsed = toDateOnly(raw);
  if (parsed.toISOString().slice(0, 10) !== raw) {
    throw badRequest(`${label} không hợp lệ`);
  }
  return parsed;
}

function asContraindications(
  value: Prisma.JsonValue | null | undefined
): MedicineContraindications {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as unknown as MedicineContraindications;
  }
  return {};
}

router.get(
  '/departments',
  asyncHandler(async (req: Request, res: Response) => {
    const includeInactive = getQueryString(req.query.includeInactive) === 'true';

    const departments = await prisma.department.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: {
        _count: {
          select: {
            doctors: {
              where: {
                user: { isActive: true }
              }
            }
          }
        }
      },
      orderBy: { name: 'asc' }
    });

    const data = departments.map((dept) => ({
      id: dept.id,
      code: dept.code,
      name: dept.name,
      description: dept.description,
      location: dept.location,
      consultationFee: dept.consultationFee,
      isActive: dept.isActive,
      doctorCount: dept._count.doctors
    }));

    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/doctors',
  asyncHandler(async (req: Request, res: Response) => {
    const departmentId = getQueryString(req.query.departmentId);
    const search = getQueryString(req.query.search);
    const onDutyRaw = getQueryString(req.query.onDuty);
    const includeInactive = getQueryString(req.query.includeInactive) === 'true';

    const where: Prisma.DoctorWhereInput = {};

    if (!includeInactive) {
      where.user = { isActive: true };
    }
    if (departmentId) {
      where.departmentId = departmentId;
    }
    if (onDutyRaw === 'true') {
      where.isOnDuty = true;
    } else if (onDutyRaw === 'false') {
      where.isOnDuty = false;
    }
    if (search) {
      where.OR = [
        { doctorCode: { contains: search, mode: 'insensitive' } },
        { specialty: { contains: search, mode: 'insensitive' } },
        { title: { contains: search, mode: 'insensitive' } },
        { user: { fullName: { contains: search, mode: 'insensitive' } } },
        { department: { name: { contains: search, mode: 'insensitive' } } }
      ];
    }

    const doctors = await prisma.doctor.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            avatarUrl: true,
            isActive: true
          }
        },
        department: {
          select: {
            id: true,
            code: true,
            name: true
          }
        },
        room: {
          select: {
            id: true,
            code: true,
            name: true,
            floor: true
          }
        }
      },
      orderBy: [{ isOnDuty: 'desc' }, { doctorCode: 'asc' }]
    });

    const ratingAgg = await prisma.appointmentReview.groupBy({
      by: ['doctorId'],
      where: { doctorId: { in: doctors.map((d) => d.id) } },
      _avg: { doctorRating: true, overallRating: true },
      _count: { _all: true }
    });
    const ratingMap = new Map(
      ratingAgg.map((r) => [
        r.doctorId,
        {
          averageRating:
            r._avg.overallRating !== null
              ? Math.round(r._avg.overallRating * 10) / 10
              : null,
          reviewCount: r._count._all
        }
      ])
    );

    const data = doctors.map((doc) => {
      const rating = ratingMap.get(doc.id);
      return {
        id: doc.id,
        userId: doc.userId,
        doctorCode: doc.doctorCode,
        fullName: doc.user.fullName,
        email: doc.user.email,
        phone: doc.user.phone,
        avatarUrl: doc.user.avatarUrl,
        title: doc.title,
        specialty: doc.specialty,
        bio: doc.bio,
        yearsOfExperience: doc.yearsOfExperience,
        consultationFee: doc.consultationFee,
        isOnDuty: doc.isOnDuty,
        isActive: doc.user.isActive,
        department: doc.department,
        room: doc.room,
        averageRating: rating?.averageRating ?? null,
        reviewCount: rating?.reviewCount ?? 0
      };
    });

    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/schedules/availability',
  asyncHandler(async (req: Request, res: Response) => {
    const flowRaw = getQueryString(req.query.flow);
    const departmentId = getQueryString(req.query.departmentId);
    const doctorId = getQueryString(req.query.doctorId);
    const dateRaw = getQueryString(req.query.date);
    const fromDateRaw = getQueryString(req.query.fromDate);
    const toDateRaw = getQueryString(req.query.toDate);
    const sessionRaw = getQueryString(req.query.session);

    if (flowRaw && !VALID_BOOKING_FLOWS.has(flowRaw)) {
      throw badRequest('Tham số flow phải là BY_DEPARTMENT, BY_DOCTOR hoặc BY_DATE');
    }

    let session: SessionType | undefined;
    if (sessionRaw) {
      if (!VALID_SESSIONS.has(sessionRaw)) {
        throw badRequest('Tham số session phải là MORNING hoặc AFTERNOON');
      }
      session = sessionRaw as SessionType;
    }

    let scheduleDateFilter: Date | Prisma.DateTimeFilter;
    if (dateRaw) {
      scheduleDateFilter = parseStrictDate(dateRaw, 'Ngày khám');
    } else {
      const fromStr = fromDateRaw ?? getTodayDateString();
      const fromDate = parseStrictDate(fromStr, 'Ngày bắt đầu');
      const toStr = toDateRaw ?? addDays(fromStr, 7);
      const toDate = parseStrictDate(toStr, 'Ngày kết thúc');

      if (fromDate > toDate) {
        throw badRequest('Ngày bắt đầu không được lớn hơn ngày kết thúc');
      }
      scheduleDateFilter = { gte: fromDate, lte: toDate };
    }

    const schedules = await prisma.doctorSchedule.findMany({
      where: {
        scheduleDate: scheduleDateFilter,
        ...(session ? { session } : {}),
        ...(doctorId ? { doctorId } : {}),
        doctor: {
          user: { isActive: true },
          ...(departmentId ? { departmentId } : {})
        }
      },
      include: {
        doctor: {
          include: {
            user: { select: { fullName: true } },
            department: { select: { id: true, name: true } },
            room: { select: { name: true } }
          }
        }
      },
      orderBy: [
        { scheduleDate: 'asc' },
        { session: 'asc' },
        { doctor: { doctorCode: 'asc' } }
      ]
    });

    if (schedules.length === 0) {
      return sendSuccess(res, [], 200);
    }

    const doctorIds = Array.from(new Set(schedules.map((s) => s.doctorId)));
    const appointmentStats = await prisma.appointment.groupBy({
      by: ['doctorId', 'appointmentDate', 'session'],
      where: {
        doctorId: { in: doctorIds },
        appointmentDate: scheduleDateFilter,
        ...(session ? { session } : {}),
        status: { not: 'CANCELLED' }
      },
      _count: { _all: true },
      _max: { queueNumber: true }
    });

    const statMap = new Map<string, { bookedCount: number; maxQueueNumber: number }>();
    for (const stat of appointmentStats) {
      const key = `${stat.doctorId}|${formatDateOnly(stat.appointmentDate)}|${stat.session}`;
      statMap.set(key, {
        bookedCount: stat._count._all,
        maxQueueNumber: stat._max.queueNumber ?? 0
      });
    }

    const data = schedules.map((sched) => {
      const scheduleDate = formatDateOnly(sched.scheduleDate);
      const key = `${sched.doctorId}|${scheduleDate}|${sched.session}`;
      const stat = statMap.get(key);
      const bookedCount = stat?.bookedCount ?? 0;
      const remainingSlots = Math.max(0, sched.maxPatients - bookedCount);
      const nextQueueNumber =
        Math.max(sched.lastQueueNumber, stat?.maxQueueNumber ?? 0) + 1;
      const estimatedTime = computeEstimatedTime(
        sched.session,
        nextQueueNumber,
        sched.avgMinutesPerPatient
      );
      const isAvailable = sched.isAvailable && remainingSlots > 0;

      return {
        scheduleId: sched.id,
        doctorId: sched.doctorId,
        doctorName: sched.doctor.user.fullName,
        doctorTitle: sched.doctor.title,
        doctorCode: sched.doctor.doctorCode,
        specialty: sched.doctor.specialty,
        consultationFee: sched.doctor.consultationFee,
        departmentId: sched.doctor.department.id,
        departmentName: sched.doctor.department.name,
        roomName: sched.doctor.room?.name ?? null,
        scheduleDate,
        session: sched.session,
        sessionLabel: getSessionLabel(sched.session),
        startTime: sched.startTime,
        endTime: sched.endTime,
        maxPatients: sched.maxPatients,
        bookedCount,
        remainingSlots,
        nextQueueNumber,
        estimatedTime,
        avgMinutesPerPatient: sched.avgMinutesPerPatient,
        isAvailable
      };
    });

    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/services',
  asyncHandler(async (req: Request, res: Response) => {
    const categoryRaw = getQueryString(req.query.category);
    const departmentId = getQueryString(req.query.departmentId);
    const search = getQueryString(req.query.search);
    const includeInactive = getQueryString(req.query.includeInactive) === 'true';

    let category: ServiceCategory | undefined;
    if (categoryRaw) {
      if (!VALID_SERVICE_CATEGORIES.has(categoryRaw)) {
        throw badRequest(
          'Danh mục dịch vụ phải là CONSULTATION, LAB_TEST, IMAGING hoặc PROCEDURE'
        );
      }
      category = categoryRaw as ServiceCategory;
    }

    const where: Prisma.ServiceWhereInput = {};
    if (!includeInactive) {
      where.isActive = true;
    }
    if (category) {
      where.category = category;
    }
    if (departmentId) {
      where.departmentId = departmentId;
    }
    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
    }

    const services = await prisma.service.findMany({
      where,
      include: {
        department: {
          select: { name: true }
        }
      },
      orderBy: [{ category: 'asc' }, { code: 'asc' }]
    });

    const data = services.map((svc) => ({
      id: svc.id,
      code: svc.code,
      name: svc.name,
      category: svc.category,
      departmentId: svc.departmentId,
      departmentName: svc.department?.name ?? null,
      unitPrice: svc.unitPrice,
      description: svc.description,
      isActive: svc.isActive
    }));

    return sendSuccess(res, data, 200);
  })
);

router.get(
  '/medicines',
  authenticate,
  requireRole('DOCTOR', 'NURSE', 'ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const search = getQueryString(req.query.search);
    const inStockOnly = getQueryString(req.query.inStockOnly) === 'true';
    const includeInactive = getQueryString(req.query.includeInactive) === 'true';

    const where: Prisma.MedicineWhereInput = {};
    if (!includeInactive) {
      where.isActive = true;
    }
    if (inStockOnly) {
      where.stockQuantity = { gt: 0 };
    }
    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { genericName: { contains: search, mode: 'insensitive' } },
        { manufacturer: { contains: search, mode: 'insensitive' } }
      ];
    }

    const medicines = await prisma.medicine.findMany({
      where,
      orderBy: { name: 'asc' }
    });

    const data = medicines.map((med) => ({
      id: med.id,
      code: med.code,
      name: med.name,
      genericName: med.genericName,
      unit: med.unit,
      unitPrice: med.unitPrice,
      stockQuantity: med.stockQuantity,
      dosageForm: med.dosageForm,
      contraindications: asContraindications(med.contraindications),
      manufacturer: med.manufacturer,
      isActive: med.isActive
    }));

    return sendSuccess(res, data, 200);
  })
);

export default router;