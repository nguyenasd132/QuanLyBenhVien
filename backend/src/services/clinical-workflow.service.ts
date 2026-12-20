import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import {
  LabMetricItem,
  LabOrderItem,
  NursingOrderItem,
  SpecialtyResultsData,
  TriageDataJson,
  VitalsData,
  VitalsHistoryEntry
} from '../types';
import { computeEstimatedTime, formatDateOnly, getTodayDateString, toDateOnly } from '../utils/date';
import { badRequest, conflict, notFound } from '../utils/errors';
import { parseSpecialtyResults, parseTriageData } from './record.formatter';
import {
  assertClsOrdersPaid,
  ClsPaymentState,
  clsPaymentState,
  getClsBillingMap,
  lookupClsBilling
} from './billing.service';

export const clinicsLoadQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có định dạng YYYY-MM-DD')
    .optional(),
  session: z.enum(['MORNING', 'AFTERNOON']).optional(),
  departmentId: z.string().trim().optional()
});

export const routeAppointmentSchema = z.object({
  doctorId: z.string().uuid('doctorId phải là UUID hợp lệ')
});

export const listClsOrdersQuerySchema = z.object({
  status: z.enum(['ALL', 'PENDING', 'ORDERED', 'IN_PROGRESS', 'COMPLETED']).optional(),
  category: z.enum(['ALL', 'LAB_TEST', 'IMAGING', 'PROCEDURE']).optional(),
  search: z.string().trim().optional()
});

const labMetricSchema = z.object({
  name: z.string().trim().min(1).max(120),
  value: z.string().trim().min(1).max(120),
  unit: z.string().trim().max(50).optional(),
  normalRange: z.string().trim().max(120).optional(),
  flag: z.enum(['NORMAL', 'HIGH', 'LOW']).optional()
});

export const submitClsResultSchema = z.object({
  status: z.enum(['IN_PROGRESS', 'COMPLETED']).optional().default('COMPLETED'),
  result: z.string().trim().max(2000).optional(),
  normalRange: z.string().trim().max(200).optional(),
  unit: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(1000).optional(),
  imageUrl: z.string().trim().max(2_000_000).optional(),
  imageCaption: z.string().trim().max(300).optional(),
  metrics: z.array(labMetricSchema).max(30).optional()
});

export const listNursingOrdersQuerySchema = z.object({
  status: z.enum(['ALL', 'PENDING', 'COMPLETED']).optional(),
  search: z.string().trim().optional()
});

export const executeNursingOrderSchema = z.object({
  orderId: z.string().trim().optional(),
  followUpVitals: z
    .object({
      temperature: z.coerce.number().min(30).max(45).optional(),
      bloodPressureSystolic: z.coerce.number().positive().optional(),
      bloodPressureDiastolic: z.coerce.number().positive().optional(),
      heartRate: z.coerce.number().positive().optional(),
      spo2: z.coerce.number().min(0).max(100).optional(),
      respiratoryRate: z.coerce.number().positive().optional()
    })
    .optional(),
  followUpTemperature: z.coerce.number().min(30).max(45).optional(),
  executionNotes: z.string().trim().max(1000).optional(),
  completeVisit: z.boolean().optional().default(true)
});

export interface ClinicLoadDto {
  doctorId: string;
  doctorCode: string;
  doctorName: string;
  doctorTitle: string | null;
  specialty: string;
  departmentId: string;
  departmentName: string;
  roomId: string | null;
  roomName: string | null;
  floor: string | null;
  waitingCount: number;
  inProgressCount: number;
  completedCount: number;
  totalCount: number;
  maxPatients: number;
  isAvailable: boolean;
  loadStatus: 'LOW' | 'MEDIUM' | 'HIGH';
}

export async function getClinicsLoad(
  query: z.infer<typeof clinicsLoadQuerySchema>
): Promise<ClinicLoadDto[]> {
  const dateStr = query.date || getTodayDateString();
  const dateObj = toDateOnly(dateStr);

  const doctors = await prisma.doctor.findMany({
    where: {
      user: { isActive: true },
      ...(query.departmentId ? { departmentId: query.departmentId } : {})
    },
    include: {
      user: { select: { fullName: true } },
      department: { select: { id: true, name: true } },
      room: { select: { id: true, name: true, floor: true } },
      schedules: {
        where: {
          scheduleDate: dateObj,
          ...(query.session ? { session: query.session } : {})
        }
      }
    },
    orderBy: [{ doctorCode: 'asc' }]
  });

  if (doctors.length === 0) return [];

  const grouped = await prisma.appointment.groupBy({
    by: ['doctorId', 'status'],
    where: {
      doctorId: { in: doctors.map((d) => d.id) },
      appointmentDate: dateObj,
      ...(query.session ? { session: query.session } : {}),
      status: { in: ['BOOKED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'] }
    },
    _count: { _all: true }
  });

  const statsByDoc = new Map<
    string,
    { waiting: number; inProgress: number; completed: number }
  >();
  for (const row of grouped) {
    const cur = statsByDoc.get(row.doctorId) || { waiting: 0, inProgress: 0, completed: 0 };
    if (row.status === 'BOOKED' || row.status === 'CHECKED_IN') cur.waiting += row._count._all;
    else if (row.status === 'IN_PROGRESS') cur.inProgress += row._count._all;
    else if (row.status === 'COMPLETED') cur.completed += row._count._all;
    statsByDoc.set(row.doctorId, cur);
  }

  return doctors
    .map((doc): ClinicLoadDto => {
      const s = statsByDoc.get(doc.id) || { waiting: 0, inProgress: 0, completed: 0 };
      const maxPatients = doc.schedules.reduce((acc, sc) => acc + sc.maxPatients, 0) || 20;
      const isAvailable =
        doc.schedules.length === 0 ? true : doc.schedules.some((sc) => sc.isAvailable);
      const loadStatus: 'LOW' | 'MEDIUM' | 'HIGH' =
        s.waiting >= 6 ? 'HIGH' : s.waiting >= 3 ? 'MEDIUM' : 'LOW';
      return {
        doctorId: doc.id,
        doctorCode: doc.doctorCode,
        doctorName: doc.user.fullName,
        doctorTitle: doc.title,
        specialty: doc.specialty,
        departmentId: doc.departmentId,
        departmentName: doc.department.name,
        roomId: doc.room?.id ?? null,
        roomName: doc.room?.name ?? null,
        floor: doc.room?.floor ?? null,
        waitingCount: s.waiting,
        inProgressCount: s.inProgress,
        completedCount: s.completed,
        totalCount: s.waiting + s.inProgress + s.completed,
        maxPatients,
        isAvailable,
        loadStatus
      };
    })
    .sort((a, b) => a.waitingCount - b.waitingCount || a.doctorCode.localeCompare(b.doctorCode));
}

export async function routeAppointmentInTx(
  tx: Prisma.TransactionClient,
  appointmentId: string,
  targetDoctorId: string
): Promise<{
  appointmentId: string;
  doctorId: string;
  doctorName: string;
  departmentName: string;
  roomName: string | null;
  queueNumber: number;
  waitingPosition: number;
}> {
  const existing = await tx.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      patient: { include: { user: { select: { id: true, fullName: true } } } },
      doctor: { include: { user: { select: { fullName: true } }, room: { select: { name: true } } } },
      department: { select: { name: true } }
    }
  });
  if (!existing) throw notFound('Không tìm thấy lịch hẹn cần phân luồng');
  if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED' || existing.status === 'NO_SHOW') {
    throw conflict(`Không thể phân luồng lịch hẹn đang ở trạng thái ${existing.status}`);
  }

  const targetDoctor = await tx.doctor.findUnique({
    where: { id: targetDoctorId },
    include: {
      user: { select: { fullName: true, isActive: true } },
      department: { select: { id: true, name: true, isActive: true } },
      room: { select: { id: true, name: true } }
    }
  });
  if (!targetDoctor || !targetDoctor.user.isActive) {
    throw notFound('Không tìm thấy bác sĩ đích hoặc bác sĩ không còn hoạt động');
  }
  if (!targetDoctor.department.isActive) {
    throw conflict('Chuyên khoa của phòng khám đích hiện không hoạt động');
  }

  let finalQueueNumber = existing.queueNumber;
  if (existing.doctorId !== targetDoctorId) {
    const duplicate = await tx.appointment.findFirst({
      where: {
        id: { not: existing.id },
        patientId: existing.patientId,
        doctorId: targetDoctorId,
        appointmentDate: existing.appointmentDate,
        session: existing.session,
        status: { not: 'CANCELLED' }
      },
      select: { id: true, appointmentCode: true }
    });
    if (duplicate) {
      throw conflict(
        `Bệnh nhân đã có lịch hẹn khác (${duplicate.appointmentCode}) tại phòng của ${targetDoctor.user.fullName} trong buổi này`
      );
    }

    const startTime = existing.session === 'MORNING' ? '07:30' : '13:30';
    const endTime = existing.session === 'MORNING' ? '11:30' : '17:00';
    const ensuredSchedule = await tx.doctorSchedule.upsert({
      where: {
        doctorId_scheduleDate_session: {
          doctorId: targetDoctorId,
          scheduleDate: existing.appointmentDate,
          session: existing.session
        }
      },
      update: {},
      create: {
        doctorId: targetDoctorId,
        scheduleDate: existing.appointmentDate,
        session: existing.session,
        startTime,
        endTime,
        maxPatients: 20,
        avgMinutesPerPatient: 12,
        lastQueueNumber: 0,
        isAvailable: true
      }
    });

    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        avg_minutes_per_patient: number;
        last_queue_number: number;
        is_available: boolean;
      }>
    >`
      SELECT id, avg_minutes_per_patient, last_queue_number, is_available
      FROM lich_truc_bac_si
      WHERE id = ${ensuredSchedule.id}
      FOR UPDATE
    `;
    const sched = lockedRows[0];
    if (!sched?.is_available) {
      throw conflict('Buổi khám của phòng đích hiện đang tạm ngưng nhận bệnh nhân');
    }

    const maxAgg = await tx.appointment.aggregate({
      where: {
        doctorId: targetDoctorId,
        appointmentDate: existing.appointmentDate,
        session: existing.session
      },
      _max: { queueNumber: true }
    });
    finalQueueNumber = Math.max(sched.last_queue_number, maxAgg._max.queueNumber ?? 0) + 1;
    const estimatedTime = computeEstimatedTime(
      existing.session,
      finalQueueNumber,
      sched.avg_minutes_per_patient || 12
    );

    await tx.doctorSchedule.update({
      where: { id: sched.id },
      data: { lastQueueNumber: finalQueueNumber }
    });

    await tx.appointment.update({
      where: { id: existing.id },
      data: {
        doctorId: targetDoctorId,
        departmentId: targetDoctor.departmentId,
        scheduleId: sched.id,
        queueNumber: finalQueueNumber,
        estimatedTime,
        clinicalStage: 'WAITING_DOCTOR',
        status: existing.status === 'BOOKED' ? 'CHECKED_IN' : existing.status,
        checkedInAt: existing.checkedInAt ?? new Date()
      }
    });
  } else {
    await tx.appointment.update({
      where: { id: existing.id },
      data: {
        clinicalStage: 'WAITING_DOCTOR',
        status: existing.status === 'BOOKED' ? 'CHECKED_IN' : existing.status,
        checkedInAt: existing.checkedInAt ?? new Date()
      }
    });
  }

  const queuedInTarget = await tx.appointment.findMany({
    where: {
      doctorId: targetDoctorId,
      appointmentDate: existing.appointmentDate,
      session: existing.session,
      status: { in: ['BOOKED', 'CHECKED_IN'] }
    },
    select: { id: true },
    orderBy: [{ isPriority: 'desc' }, { queueNumber: 'asc' }]
  });
  const idx = queuedInTarget.findIndex((a) => a.id === existing.id);
  const waitingPosition = idx >= 0 ? idx + 1 : queuedInTarget.length + 1;
  const roomLabel = targetDoctor.room?.name || 'Phòng khám';
  const sttStr = `#${String(finalQueueNumber).padStart(2, '0')}`;

  await tx.notification.create({
    data: {
      userId: existing.patient.user.id,
      type: 'QUEUE_CALL',
      title: `Mời bạn đến ${roomLabel} – ${targetDoctor.user.fullName} (Vị trí chờ: số ${waitingPosition})`,
      message: `Mời bạn đến ${roomLabel} – ${targetDoctor.user.fullName} (${targetDoctor.department.name}) • Vị trí chờ: số ${waitingPosition} • STT ${sttStr}.`,
      payload: {
        appointmentId: existing.id,
        appointmentCode: existing.appointmentCode,
        doctorId: targetDoctor.id,
        doctorName: targetDoctor.user.fullName,
        roomName: roomLabel,
        queueNumber: finalQueueNumber,
        waitingPosition
      }
    }
  });

  return {
    appointmentId: existing.id,
    doctorId: targetDoctor.id,
    doctorName: targetDoctor.user.fullName,
    departmentName: targetDoctor.department.name,
    roomName: targetDoctor.room?.name ?? null,
    queueNumber: finalQueueNumber,
    waitingPosition
  };
}

export interface ClsOrderTicketDto {
  /** Trạng thái thu tiền CLS: PAID / UNPAID (chưa được thực hiện) / INPATIENT_ACCOUNT / NOT_BILLED */
  paymentStatus: ClsPaymentState;
  invoiceCode: string | null;
  recordId: string;
  recordCode: string;
  orderKey: string;
  orderIndex: number;
  appointmentId: string;
  appointmentCode: string;
  appointmentDate: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  doctorId: string;
  doctorName: string;
  departmentName: string;
  serviceId: string | null;
  testName: string;
  category: string;
  status: 'ORDERED' | 'IN_PROGRESS' | 'COMPLETED';
  result: string;
  normalRange: string;
  unit: string;
  notes: string;
  orderedAt: string | null;
  completedAt: string | null;
  technicianName: string | null;
  imageUrl: string | null;
  imageCaption: string | null;
  metrics: LabMetricItem[];
}

export async function listClsOrders(
  query: z.infer<typeof listClsOrdersQuerySchema>
): Promise<ClsOrderTicketDto[]> {
  const records = await prisma.medicalRecord.findMany({
    take: 150,
    orderBy: [{ updatedAt: 'desc' }],
    include: {
      appointment: { select: { appointmentCode: true, appointmentDate: true } },
      patient: { include: { user: { select: { fullName: true, phone: true } } } },
      doctor: {
        include: {
          user: { select: { fullName: true } },
          department: { select: { name: true } }
        }
      }
    }
  });

  const statusFilter = query.status || 'ALL';
  const categoryFilter = query.category || 'ALL';
  const q = query.search?.trim().toLowerCase() || '';

  const billing = await getClsBillingMap(
    prisma,
    records.map((r) => r.appointmentId)
  );
  const tickets: ClsOrderTicketDto[] = [];
  for (const rec of records) {
    const spec = parseSpecialtyResults(rec.specialtyResults);
    const labOrders = spec.labOrders ?? [];
    if (labOrders.length === 0) continue;

    labOrders.forEach((order, index) => {
      const cat = order.category || 'LAB_TEST';
      if (categoryFilter !== 'ALL' && cat !== categoryFilter) return;

      if (statusFilter === 'PENDING') {
        if (order.status === 'COMPLETED') return;
      } else if (statusFilter !== 'ALL' && order.status !== statusFilter) {
        return;
      }

      if (q) {
        const hay = [
          rec.recordCode,
          rec.appointment.appointmentCode,
          rec.patient.patientCode,
          rec.patient.user.fullName,
          order.testName,
          rec.doctor.user.fullName
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return;
      }

      const bill = lookupClsBilling(billing, rec.appointmentId, order.id);
      tickets.push({
        paymentStatus: clsPaymentState(bill),
        invoiceCode: bill?.invoiceCode ?? null,
        recordId: rec.id,
        recordCode: rec.recordCode,
        orderKey: order.id || String(index),
        orderIndex: index,
        appointmentId: rec.appointmentId,
        appointmentCode: rec.appointment.appointmentCode,
        appointmentDate: formatDateOnly(rec.appointment.appointmentDate),
        patientId: rec.patientId,
        patientCode: rec.patient.patientCode,
        patientName: rec.patient.user.fullName,
        patientPhone: rec.patient.user.phone,
        doctorId: rec.doctorId,
        doctorName: rec.doctor.user.fullName,
        departmentName: rec.doctor.department.name,
        serviceId: order.serviceId ?? null,
        testName: order.testName,
        category: cat,
        status: order.status,
        result: order.result ?? '',
        normalRange: order.normalRange ?? '',
        unit: order.unit ?? '',
        notes: order.notes ?? '',
        orderedAt: order.orderedAt ?? rec.createdAt.toISOString(),
        completedAt: order.completedAt ?? null,
        technicianName: order.technicianName ?? null,
        imageUrl: order.imageUrl ?? null,
        imageCaption: order.imageCaption ?? null,
        metrics: Array.isArray(order.metrics) ? order.metrics : []
      });
    });
  }

  return tickets.sort((a, b) => {
    const rank = (s: string) => (s === 'COMPLETED' ? 1 : 0);
    if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
    return (b.orderedAt || '').localeCompare(a.orderedAt || '');
  });
}

export async function submitClsResult(
  nurseUserId: string,
  recordId: string,
  orderKey: string,
  input: z.infer<typeof submitClsResultSchema>
): Promise<{
  ticket: ClsOrderTicketDto;
  allCompleted: boolean;
}> {
  const nurseUser = await prisma.user.findUnique({
    where: { id: nurseUserId },
    select: { fullName: true }
  });
  const technicianName = nurseUser?.fullName || 'Kỹ thuật viên CLS';

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM ho_so_benh_an WHERE id = ${recordId} FOR UPDATE`;
    const record = await tx.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        appointment: { select: { id: true, appointmentCode: true, appointmentDate: true } },
        patient: { include: { user: { select: { fullName: true, phone: true } } } },
        doctor: {
          include: {
            user: { select: { id: true, fullName: true } },
            department: { select: { name: true } }
          }
        }
      }
    });
    if (!record) throw notFound('Không tìm thấy hồ sơ khám chứa phiếu cận lâm sàng');

    const spec: SpecialtyResultsData = parseSpecialtyResults(record.specialtyResults);
    const labOrders: LabOrderItem[] = [...(spec.labOrders ?? [])];
    if (labOrders.length === 0) {
      throw badRequest('Hồ sơ chưa có chỉ định cận lâm sàng nào');
    }

    let targetIndex = labOrders.findIndex((o) => o.id && o.id === orderKey);
    if (targetIndex === -1 && /^\d+$/.test(orderKey)) {
      const idx = Number(orderKey);
      if (idx >= 0 && idx < labOrders.length) targetIndex = idx;
    }
    if (targetIndex === -1) {
      throw notFound(`Không tìm thấy chỉ định cận lâm sàng (${orderKey})`);
    }

    const nowIso = new Date().toISOString();
    const prev = labOrders[targetIndex];
    if (prev.status !== 'COMPLETED') {
      await assertClsOrdersPaid(tx, record.appointmentId, [prev]);
    }
    const nextItem: LabOrderItem = {
      ...prev,
      id: prev.id || `${record.id}-cls-${targetIndex + 1}`,
      status: input.status ?? 'COMPLETED',
      result: input.result !== undefined ? input.result : prev.result || 'Đã có kết quả',
      normalRange: input.normalRange !== undefined ? input.normalRange : prev.normalRange,
      unit: input.unit !== undefined ? input.unit : prev.unit,
      notes: input.notes !== undefined ? input.notes : prev.notes,
      imageUrl: input.imageUrl !== undefined ? input.imageUrl : prev.imageUrl,
      imageCaption: input.imageCaption !== undefined ? input.imageCaption : prev.imageCaption,
      metrics: input.metrics !== undefined ? input.metrics : prev.metrics,
      technicianName,
      completedAt: (input.status ?? 'COMPLETED') === 'COMPLETED' ? nowIso : prev.completedAt
    };
    labOrders[targetIndex] = nextItem;

    const updatedSpecialty: SpecialtyResultsData = {
      ...spec,
      labOrders
    };

    await tx.medicalRecord.update({
      where: { id: record.id },
      data: { specialtyResults: updatedSpecialty as unknown as Prisma.InputJsonValue }
    });

    const allCompleted = labOrders.every((o) => o.status === 'COMPLETED');
    await tx.appointment.update({
      where: { id: record.appointmentId },
      data: { clinicalStage: allCompleted ? 'CLS_READY' : 'WAITING_CLS' }
    });

    if (nextItem.status === 'COMPLETED') {
      await tx.notification.create({
        data: {
          userId: record.doctor.user.id,
          type: 'EXAM_RESULT',
          title: allCompleted
            ? `Đã có kết quả CLS • ${record.patient.user.fullName}`
            : `Đã có kết quả ${nextItem.testName} • ${record.patient.user.fullName}`,
          message: `Phòng Cận lâm sàng đã trả kết quả "${nextItem.testName}" cho bệnh nhân ${record.patient.user.fullName} (${record.patient.patientCode}). Kết quả: ${nextItem.result || 'Xem chi tiết'}.`,
          payload: {
            kind: 'CLS_READY',
            medicalRecordId: record.id,
            recordCode: record.recordCode,
            appointmentId: record.appointmentId,
            orderKey: nextItem.id || String(targetIndex),
            allCompleted
          }
        }
      });
    }

    const ticketBilling = lookupClsBilling(
      await getClsBillingMap(tx, [record.appointmentId]),
      record.appointmentId,
      nextItem.id
    );
    const ticket: ClsOrderTicketDto = {
      paymentStatus: clsPaymentState(ticketBilling),
      invoiceCode: ticketBilling?.invoiceCode ?? null,
      recordId: record.id,
      recordCode: record.recordCode,
      orderKey: nextItem.id || String(targetIndex),
      orderIndex: targetIndex,
      appointmentId: record.appointmentId,
      appointmentCode: record.appointment.appointmentCode,
      appointmentDate: formatDateOnly(record.appointment.appointmentDate),
      patientId: record.patientId,
      patientCode: record.patient.patientCode,
      patientName: record.patient.user.fullName,
      patientPhone: record.patient.user.phone,
      doctorId: record.doctorId,
      doctorName: record.doctor.user.fullName,
      departmentName: record.doctor.department.name,
      serviceId: nextItem.serviceId ?? null,
      testName: nextItem.testName,
      category: nextItem.category || 'LAB_TEST',
      status: nextItem.status,
      result: nextItem.result ?? '',
      normalRange: nextItem.normalRange ?? '',
      unit: nextItem.unit ?? '',
      notes: nextItem.notes ?? '',
      orderedAt: nextItem.orderedAt ?? record.createdAt.toISOString(),
      completedAt: nextItem.completedAt ?? null,
      technicianName,
      imageUrl: nextItem.imageUrl ?? null,
      imageCaption: nextItem.imageCaption ?? null,
      metrics: Array.isArray(nextItem.metrics) ? nextItem.metrics : []
    };

    return { ticket, allCompleted };
  });
}

/**
 * Mô phỏng hệ thống LIS / PACS (KTV Xét nghiệm & BS CĐHA) trả toàn bộ kết quả CLS
 * đang chờ của bệnh án về trực tiếp màn hình Bác sĩ.
 */
export async function receiveSimulatedClsResults(
  doctorUserId: string,
  recordId: string
): Promise<{
  recordId: string;
  labOrders: LabOrderItem[];
  clinicalStage: string;
}> {
  return prisma.$transaction(async (tx) => {
    const doctor = await tx.doctor.findUnique({
      where: { userId: doctorUserId },
      select: { id: true, userId: true }
    });
    if (!doctor) throw notFound('Không tìm thấy hồ sơ bác sĩ');

    const record = await tx.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        patient: { include: { user: { select: { fullName: true } } } },
        appointment: { select: { id: true, appointmentCode: true } }
      }
    });
    if (!record) throw notFound('Không tìm thấy hồ sơ khám chứa phiếu cận lâm sàng');
    if (record.doctorId !== doctor.id) {
      throw conflict('Bệnh án này không thuộc bác sĩ hiện tại');
    }

    const spec: SpecialtyResultsData = parseSpecialtyResults(record.specialtyResults);
    const labOrders: LabOrderItem[] = [...(spec.labOrders ?? [])];
    if (labOrders.length === 0) {
      throw badRequest('Hồ sơ chưa có chỉ định cận lâm sàng nào để nhận kết quả');
    }

    await assertClsOrdersPaid(
      tx,
      record.appointment.id,
      labOrders.filter((o) => o.status !== 'COMPLETED')
    );

    const nowIso = new Date().toISOString();
    const updatedOrders: LabOrderItem[] = labOrders.map((order, idx) => {
      if (order.status === 'COMPLETED') return order;
      const lowerName = `${order.testName || ''} ${order.category || ''}`.toLowerCase();
      if (lowerName.includes('x-quang') || lowerName.includes('xquang') || order.category === 'IMAGING') {
        return {
          ...order,
          id: order.id || `${record.id}-cls-${idx + 1}`,
          status: 'COMPLETED',
          result:
            'Dày thành phế quản hai bên, tăng đậm nhánh phế huyết quản vùng rốn phổi. Chưa thấy tổn thương đông đặc nhu mô hay tràn dịch màng phổi.',
          normalRange: 'Nhu mô phổi sáng đều',
          unit: '',
          notes: 'Bác sĩ CĐHA đã đọc phim và ký trả kết quả qua hệ thống PACS.',
          imageUrl: '/xray-chest-sample.svg',
          imageCaption: 'Phim Chụp X-Quang ngực thẳng (PA) — Khoa CĐHA',
          metrics: [
            {
              name: 'Nhu mô phổi & Phế quản',
              value: 'Dày thành phế quản 2 bên',
              normalRange: 'Sáng đều',
              flag: 'HIGH'
            },
            {
              name: 'Màng phổi & Bóng tim',
              value: 'Bình thường, không tràn dịch',
              normalRange: 'Bình thường',
              flag: 'NORMAL'
            }
          ],
          technicianName: 'BS. CĐHA Nguyễn Minh Khoa (PACS)',
          completedAt: nowIso
        };
      }
      if (lowerName.includes('máu') || lowerName.includes('huyết') || order.category === 'LAB_TEST') {
        return {
          ...order,
          id: order.id || `${record.id}-cls-${idx + 1}`,
          status: 'COMPLETED',
          result: 'Bạch cầu tăng nhẹ (WBC 12.8 G/L, Neu 76%), gợi ý nhiễm khuẩn hô hấp cấp.',
          normalRange: '4.0 - 10.0',
          unit: 'G/L',
          notes: 'Khoa Xét nghiệm đã duyệt và trả kết quả tự động qua hệ thống LIS.',
          metrics: [
            { name: 'WBC (Bạch cầu)', value: '12.8', unit: 'G/L', normalRange: '4.0 - 10.0', flag: 'HIGH' },
            { name: 'NEU% (Bạch cầu trung tính)', value: '76.2', unit: '%', normalRange: '45.0 - 75.0', flag: 'HIGH' },
            { name: 'RBC (Hồng cầu)', value: '4.65', unit: 'T/L', normalRange: '4.0 - 5.2', flag: 'NORMAL' },
            { name: 'HGB (Huyết sắc tố)', value: '134', unit: 'g/L', normalRange: '120 - 160', flag: 'NORMAL' },
            { name: 'PLT (Tiểu cầu)', value: '268', unit: 'G/L', normalRange: '150 - 400', flag: 'NORMAL' }
          ],
          technicianName: 'KTV. Xét nghiệm Trần Văn Hùng (LIS)',
          completedAt: nowIso
        };
      }
      return {
        ...order,
        id: order.id || `${record.id}-cls-${idx + 1}`,
        status: 'COMPLETED',
        result: 'Đã thực hiện cận lâm sàng — chỉ số trong giới hạn cho phép.',
        notes: 'Khoa Cận lâm sàng đã duyệt và trả kết quả.',
        technicianName: 'Khoa Cận lâm sàng (LIS/PACS)',
        completedAt: nowIso
      };
    });

    await tx.medicalRecord.update({
      where: { id: record.id },
      data: {
        specialtyResults: {
          ...spec,
          labOrders: updatedOrders
        } as unknown as Prisma.InputJsonValue
      }
    });

    await tx.appointment.update({
      where: { id: record.appointmentId },
      data: { clinicalStage: 'CLS_READY' }
    });

    await tx.notification.create({
      data: {
        userId: doctor.userId,
        type: 'EXAM_RESULT',
        title: `Đã có kết quả CLS • ${record.patient.user.fullName}`,
        message: `Hệ thống LIS/PACS đã trả đầy đủ ${updatedOrders.length} kết quả cận lâm sàng cho hồ sơ ${record.appointment.appointmentCode}.`,
        payload: {
          kind: 'CLS_READY',
          medicalRecordId: record.id,
          recordCode: record.recordCode,
          appointmentId: record.appointmentId,
          allCompleted: true
        }
      }
    });

    return {
      recordId: record.id,
      labOrders: updatedOrders,
      clinicalStage: 'CLS_READY'
    };
  });
}

export interface NursingOrderTicketDto {
  recordId: string;
  recordCode: string;
  appointmentId: string;
  appointmentCode: string;
  appointmentDate: string;
  appointmentStatus: string;
  clinicalStage: string | null;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  doctorName: string;
  departmentName: string;
  diagnosis: string;
  initialVitals: VitalsData | null;
  vitalsHistory: VitalsHistoryEntry[];
  nursingOrders: NursingOrderItem[];
  invoicePaidCount: number;
  invoiceTotalCount: number;
}

export async function listNursingOrders(
  query: z.infer<typeof listNursingOrdersQuerySchema>
): Promise<NursingOrderTicketDto[]> {
  const records = await prisma.medicalRecord.findMany({
    take: 150,
    orderBy: [{ updatedAt: 'desc' }],
    include: {
      appointment: {
        select: {
          appointmentCode: true,
          appointmentDate: true,
          status: true,
          clinicalStage: true,
          triageData: true,
          invoices: { select: { status: true } }
        }
      },
      patient: { include: { user: { select: { fullName: true, phone: true } } } },
      doctor: {
        include: {
          user: { select: { fullName: true } },
          department: { select: { name: true } }
        }
      }
    }
  });

  const statusFilter = query.status || 'ALL';
  const q = query.search?.trim().toLowerCase() || '';
  const tickets: NursingOrderTicketDto[] = [];

  for (const rec of records) {
    const spec = parseSpecialtyResults(rec.specialtyResults);
    const nursingOrders = spec.nursingOrders ?? [];
    if (nursingOrders.length === 0) continue;

    const hasPending = nursingOrders.some((o) => o.status === 'PENDING');
    if (statusFilter === 'PENDING' && !hasPending) continue;
    if (statusFilter === 'COMPLETED' && hasPending) continue;

    if (q) {
      const hay = [
        rec.recordCode,
        rec.appointment.appointmentCode,
        rec.patient.patientCode,
        rec.patient.user.fullName,
        rec.diagnosis,
        nursingOrders.map((o) => o.title).join(' ')
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) continue;
    }

    const triage = parseTriageData(rec.appointment.triageData);
    const invs = rec.appointment.invoices.filter((i) => i.status !== 'CANCELLED');

    tickets.push({
      recordId: rec.id,
      recordCode: rec.recordCode,
      appointmentId: rec.appointmentId,
      appointmentCode: rec.appointment.appointmentCode,
      appointmentDate: formatDateOnly(rec.appointment.appointmentDate),
      appointmentStatus: rec.appointment.status,
      clinicalStage: rec.appointment.clinicalStage,
      patientId: rec.patientId,
      patientCode: rec.patient.patientCode,
      patientName: rec.patient.user.fullName,
      patientPhone: rec.patient.user.phone,
      doctorName: rec.doctor.user.fullName,
      departmentName: rec.doctor.department.name,
      diagnosis: rec.diagnosis,
      initialVitals: triage?.vitals ?? null,
      vitalsHistory: triage?.vitalsHistory ?? [],
      nursingOrders,
      invoicePaidCount: invs.filter((i) => i.status === 'PAID').length,
      invoiceTotalCount: invs.length
    });
  }

  return tickets.sort((a, b) => {
    const aPend = a.nursingOrders.some((o) => o.status === 'PENDING') ? 0 : 1;
    const bPend = b.nursingOrders.some((o) => o.status === 'PENDING') ? 0 : 1;
    return aPend - bPend;
  });
}

export async function executeNursingOrder(
  nurseUserId: string,
  recordId: string,
  input: z.infer<typeof executeNursingOrderSchema>
): Promise<NursingOrderTicketDto> {
  const nurse = await prisma.nurse.findUnique({
    where: { userId: nurseUserId },
    include: { user: { select: { fullName: true } } }
  });
  const nurseName = nurse?.user.fullName || 'Điều dưỡng';

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM ho_so_benh_an WHERE id = ${recordId} FOR UPDATE`;

    const record = await tx.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        appointment: {
          select: {
            id: true,
            appointmentCode: true,
            status: true,
            startedAt: true,
            triageData: true
          }
        },
        patient: { select: { id: true, userId: true, patientCode: true, user: { select: { fullName: true } } } }
      }
    });
    if (!record) throw notFound('Không tìm thấy hồ sơ y lệnh điều dưỡng');

    const spec = parseSpecialtyResults(record.specialtyResults);
    const nursingOrders = [...(spec.nursingOrders ?? [])];
    if (nursingOrders.length === 0) {
      throw badRequest('Hồ sơ này không có y lệnh điều dưỡng cần thực hiện');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const measuredTemp =
      input.followUpVitals?.temperature ?? input.followUpTemperature ?? null;

    let updatedCount = 0;
    const nextOrders: NursingOrderItem[] = nursingOrders.map((ord) => {
      if (input.orderId ? ord.id === input.orderId : ord.status === 'PENDING') {
        updatedCount += 1;
        return {
          ...ord,
          status: 'COMPLETED',
          completedAt: nowIso,
          completedByNurseName: nurseName,
          executionNotes: input.executionNotes ?? ord.executionNotes ?? 'Đã thực hiện theo y lệnh bác sĩ',
          followUpTemperature: measuredTemp ?? ord.followUpTemperature ?? null
        };
      }
      return ord;
    });

    if (updatedCount === 0 && input.orderId) {
      throw notFound(`Không tìm thấy y lệnh (${input.orderId})`);
    }

    await tx.medicalRecord.update({
      where: { id: record.id },
      data: {
        specialtyResults: {
          ...spec,
          nursingOrders: nextOrders
        } as unknown as Prisma.InputJsonValue
      }
    });

    const prevTriage = parseTriageData(record.appointment.triageData);
    const nextVitals: VitalsData = {
      ...(prevTriage?.vitals || {}),
      ...(input.followUpVitals || {}),
      ...(measuredTemp !== null ? { temperature: measuredTemp } : {})
    };
    const nextHistory: VitalsHistoryEntry[] = [
      ...(prevTriage?.vitalsHistory || []),
      {
        recordedAt: nowIso,
        recordedByName: nurseName,
        note: input.executionNotes || 'Đo lại sinh hiệu sau thực hiện y lệnh theo dõi 30 phút',
        vitals: {
          ...(input.followUpVitals || {}),
          ...(measuredTemp !== null ? { temperature: measuredTemp } : {})
        }
      }
    ];
    const updatedTriage: TriageDataJson = {
      id: prevTriage?.id || record.appointmentId,
      nurseId: prevTriage?.nurseId || nurse?.id || nurseUserId,
      nurseName: prevTriage?.nurseName || nurseName,
      vitals: nextVitals,
      vitalsHistory: nextHistory,
      checklistData: prevTriage?.checklistData || {
        bhytVerified: true,
        identityVerified: true,
        allergyScreened: true,
        consentSigned: true
      },
      triageNotes: prevTriage?.triageNotes ?? null,
      recordedAt: prevTriage?.recordedAt || nowIso
    };

    const allCompleted = nextOrders.every((o) => o.status === 'COMPLETED');
    const shouldComplete = allCompleted && input.completeVisit !== false;

    await tx.appointment.update({
      where: { id: record.appointmentId },
      data: {
        triageData: updatedTriage as unknown as Prisma.InputJsonValue,
        ...(shouldComplete
          ? {
              status: 'COMPLETED',
              completedAt: now,
              startedAt: record.appointment.startedAt ?? now,
              clinicalStage: 'COMPLETED'
            }
          : {})
      }
    });

    if (shouldComplete) {
      await tx.notification.create({
        data: {
          userId: record.patient.userId,
          type: 'SYSTEM',
          title: `Hoàn tất quy trình khám • ${record.appointment.appointmentCode}`,
          message: `Điều dưỡng ${nurseName} đã hoàn tất y lệnh theo dõi${measuredTemp !== null ? ` (nhiệt độ kiểm tra lại: ${measuredTemp}°C)` : ''}. Hồ sơ khám của bạn đã chuyển sang trạng thái Hoàn tất.`,
          payload: {
            appointmentId: record.appointmentId,
            medicalRecordId: record.id,
            followUpTemperature: measuredTemp,
            status: 'COMPLETED'
          }
        }
      });
    }
  });

  const allTickets = await listNursingOrders({ status: 'ALL' });
  const updated = allTickets.find((t) => t.recordId === recordId);
  if (!updated) throw notFound('Không tìm thấy hồ sơ y lệnh sau cập nhật');
  return updated;
}
