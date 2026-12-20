import crypto from 'crypto';
import { Prisma, PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Dữ liệu cho luồng tiền mới (chạy được nhiều lần):
 *  - Tài khoản Thu ngân (vai trò CASHIER, Phòng Tài chính Kế toán).
 *  - Danh mục BHYT cho thuốc / dịch vụ, đơn giá ngày giường, hạn thẻ BHYT của bệnh nhân mẫu.
 *  - Đợt điều trị nội trú + phiếu tạm ứng cho các giường đang có người nằm.
 * Các bước "một lần" đánh dấu bằng AuditLog action SEED_BILLING_V1 để không ghi đè chỉnh sửa của Admin.
 */

export const CASHIER_ACCOUNTS = [
  { email: 'thungan.lan@antam.vn', fullName: 'TN. Trần Thị Lan', phone: '0904000001' },
  { email: 'thungan.hung@antam.vn', fullName: 'TN. Võ Minh Hùng', phone: '0904000002' }
] as const;

/** Giá ngày giường nội khoa loại 1, bệnh viện hạng I (Phụ lục II, Thông tư 22/2023/TT-BYT). */
const BHYT_BED_DAILY_RATE = 255_300;
const SERVICE_BED_DAILY_RATE = 300_000;

/** Thuốc / dịch vụ NGOÀI danh mục BHYT (bệnh nhân tự trả). Mọi mã còn lại được BHYT chi trả. */
const NON_BHYT_MEDICINES = new Set(['TH-010']); // Vitamin C: thực phẩm bổ sung
const NON_BHYT_SERVICES = new Set(['DV-TT-02']); // Thay băng & cắt chỉ tiểu phẫu theo yêu cầu

/** Giá BHYT thấp hơn giá dịch vụ của bệnh viện cho một số mã (phần chênh bệnh nhân tự trả). */
const BHYT_PRICE_CAP: Record<string, number> = {
  'DV-XN-01': 90_000,
  'DV-CD-01': 65_000,
  'TH-011': 80_000,
  'TH-014': 7_500
};

const MARKER = 'SEED_BILLING_V1';

function vnDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

function code(prefix: string) {
  return `${prefix}-${vnDate(new Date()).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function seedBilling(prisma: PrismaClient): Promise<void> {
  const passwordHash = await bcrypt.hash('123456', 10);
  for (const acc of CASHIER_ACCOUNTS) {
    await prisma.user.upsert({
      where: { email: acc.email },
      update: {},
      create: { ...acc, passwordHash, role: Role.CASHIER }
    });
  }

  const done = await prisma.auditLog.findFirst({ where: { action: MARKER }, select: { id: true } });
  if (done) return;

  // 1. Danh mục BHYT
  const meds = await prisma.medicine.findMany({ select: { id: true, code: true } });
  for (const m of meds) {
    await prisma.medicine.update({
      where: { id: m.id },
      data: {
        bhytCovered: !NON_BHYT_MEDICINES.has(m.code),
        bhytPrice: BHYT_PRICE_CAP[m.code] ?? null
      }
    });
  }
  const services = await prisma.service.findMany({ select: { id: true, code: true } });
  for (const s of services) {
    await prisma.service.update({
      where: { id: s.id },
      data: {
        bhytCovered: !NON_BHYT_SERVICES.has(s.code),
        bhytPrice: BHYT_PRICE_CAP[s.code] ?? null
      }
    });
  }

  // 2. Đơn giá ngày giường
  await prisma.room.updateMany({
    where: { roomType: 'INPATIENT_WARD' },
    data: { bedDailyRate: SERVICE_BED_DAILY_RATE, bhytBedDailyRate: BHYT_BED_DAILY_RATE }
  });

  // 3. Hạn thẻ BHYT cho bệnh nhân mẫu chưa có (thẻ 1 năm, phần lớn còn hạn; mỗi 7 thẻ có 1 thẻ đã hết hạn để demo)
  const insured = await prisma.patient.findMany({
    where: { insuranceNumber: { not: null }, insuranceValidTo: null },
    select: { id: true },
    orderBy: { patientCode: 'asc' }
  });
  for (let i = 0; i < insured.length; i += 1) {
    const expired = i % 7 === 6;
    await prisma.patient.update({
      where: { id: insured[i].id },
      data: expired
        ? {
            insuranceValidFrom: new Date('2025-12-01T00:00:00Z'),
            insuranceValidTo: new Date('2026-11-30T00:00:00Z')
          }
        : {
            insuranceValidFrom: new Date('2026-07-01T00:00:00Z'),
            insuranceValidTo: new Date('2027-06-30T00:00:00Z')
          }
    });
  }

  // 3b. Nơi đăng ký KCB ban đầu: phần lớn đăng ký tại An Tâm (đúng tuyến), cứ 4 thẻ có 1 thẻ đăng ký trạm y tế phường
  const hospitalCode = process.env.HOSPITAL_BHYT_CODE || '79999';
  const noFacility = await prisma.patient.findMany({
    where: { insuranceNumber: { not: null }, registeredFacilityCode: null },
    select: { id: true },
    orderBy: { patientCode: 'asc' }
  });
  for (let i = 0; i < noFacility.length; i += 1) {
    const elsewhere = i % 4 === 3;
    await prisma.patient.update({
      where: { id: noFacility[i].id },
      data: elsewhere
        ? { registeredFacilityCode: '79024', registeredFacilityName: 'Trạm y tế phường Bến Nghé' }
        : { registeredFacilityCode: hospitalCode, registeredFacilityName: 'Bệnh viện Đa khoa An Tâm' }
    });
  }

  // 4. Đợt nội trú cho giường đang có người nằm
  const cashier = await prisma.user.findUniqueOrThrow({ where: { email: CASHIER_ACCOUNTS[0].email } });
  const occupied = await prisma.bed.findMany({
    where: { status: 'OCCUPIED', currentPatientId: { not: null } },
    include: { room: { select: { name: true, bedDailyRate: true, bhytBedDailyRate: true } } },
    orderBy: { bedNumber: 'asc' }
  });
  let seq = 0;
  for (const bed of occupied) {
    const patientId = bed.currentPatientId!;
    const active = await prisma.inpatientStay.findFirst({
      where: { patientId, status: 'ACTIVE' },
      select: { id: true }
    });
    if (active) continue;
    const admittedAt = bed.admittedAt ?? new Date();
    const deposit = 1_000_000;
    seq += 1;
    await prisma.$transaction(async (tx) => {
      const stay = await tx.inpatientStay.create({
        data: {
          stayCode: code('NT'),
          patientId,
          departmentId: bed.departmentId,
          bhytCoverageRate: 0,
          admittedAt,
          bedSegments: [
            {
              bedId: bed.id,
              bedNumber: bed.bedNumber,
              roomName: bed.room.name,
              dailyRate: bed.room.bedDailyRate,
              bhytDailyRate: bed.room.bhytBedDailyRate,
              from: admittedAt.toISOString(),
              to: null
            }
          ] as unknown as Prisma.InputJsonValue
        }
      });
      // 4 trên 5 bệnh nhân đã nộp tạm ứng; số còn lại chờ thu ngân thu
      const paid = seq % 5 !== 0;
      const invoice = await tx.invoice.create({
        data: {
          invoiceCode: code('TU'),
          patientId,
          invoiceType: 'INPATIENT_DEPOSIT',
          inpatientStayId: stay.id,
          items: [
            {
              id: crypto.randomUUID(),
              serviceId: null,
              medicineId: null,
              description: `Tạm ứng nhập viện • ${stay.stayCode}`,
              quantity: 1,
              unitPrice: deposit,
              lineTotal: deposit,
              bhytCovered: false,
              bhytUnitPrice: null,
              bhytPayAmount: 0
            }
          ] as unknown as Prisma.InputJsonValue,
          subtotal: deposit,
          insuranceDiscount: 0,
          totalAmount: deposit,
          status: paid ? 'PAID' : 'UNPAID',
          paidAt: paid ? admittedAt : null,
          createdAt: admittedAt
        }
      });
      if (paid) {
        await tx.payment.create({
          data: {
            paymentCode: code('TT'),
            invoiceId: invoice.id,
            patientId,
            amount: deposit,
            method: 'COUNTER_CASH',
            status: 'CONFIRMED',
            confirmedByUserId: cashier.id,
            confirmedAt: admittedAt,
            notes: 'Thu tạm ứng nhập viện tại quầy'
          }
        });
      }
    });
  }

  await prisma.auditLog.create({
    data: {
      actorUserId: cashier.id,
      action: MARKER,
      entityType: 'System',
      entityId: 'seed',
      metadata: { stays: seq }
    }
  });
}
