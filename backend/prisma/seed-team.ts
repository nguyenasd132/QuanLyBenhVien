import crypto from 'crypto';
import { PrismaClient, Role, SessionType } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Tài khoản thành viên nhóm + dữ liệu demo (ngày demo 18/12/2026).
 * Idempotent: chạy lại nhiều lần không tạo trùng (bỏ qua nếu đã có tài khoản).
 * Dữ liệu được dựng tương đối theo `today` (mặc định = ngày neo của seed chính).
 */

export const TEAM_ACCOUNTS = [
  { tv: 'TV1', role: Role.DIRECTOR, fullName: 'Dương Trung Nguyên', email: 'trungnguyen.admin@antam.vn', phone: '0901500001' },
  { tv: 'TV2', role: Role.PATIENT, fullName: 'Dương Vũ Khánh Duy', email: 'khanhduy.patient@antam.vn', phone: '0901500002' },
  { tv: 'TV3', role: Role.DOCTOR, fullName: 'BS. Phạm Trần Quốc Thịnh', email: 'quocthinh.doctor@antam.vn', phone: '0901500003' },
  { tv: 'TV4', role: Role.NURSE, fullName: 'ĐD. Nguyễn Văn Tuấn', email: 'vantuan.nurse@antam.vn', phone: '0901500004' },
  { tv: 'TV5', role: Role.ADMIN, fullName: 'Châu Kiến Lâm', email: 'kienlam.admin@antam.vn', phone: '0901500005' }
] as const;

function toDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function addDays(dateStr: string, days: number): string {
  const d = toDateOnly(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function vn(dateStr: string, hhmm: string): Date {
  return new Date(`${dateStr}T${hhmm}:00+07:00`);
}

function computeEst(session: SessionType, stt: number, avg = 12): string {
  const start = session === 'MORNING' ? 450 : 810;
  const total = start + (stt - 1) * avg;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

type PayState = 'PAID' | 'PENDING' | 'UNPAID';

interface RxLine {
  code: string;
  qty: number;
  dosage: string;
  frequency: string;
  days: number;
  instructions: string;
}

interface VisitInput {
  patient: { id: string; userId: string; insuranceNumber?: string | null };
  doctor: { id: string; departmentId: string; doctorCode: string; consultationFee: number };
  deptLabel: string;
  dateStr: string;
  session: SessionType;
  status: 'BOOKED' | 'CHECKED_IN' | 'IN_PROGRESS' | 'COMPLETED';
  bookingType?: 'ONLINE' | 'WALK_IN' | 'FOLLOW_UP';
  flow?: 'BY_DEPARTMENT' | 'BY_DOCTOR' | 'BY_DATE';
  complaint: string;
  time?: string; // HH:mm giờ check-in
  priority?: boolean;
  triage?: { sys: number; dia: number; hr: number; temp: number; spo2: number; h: number; w: number; note?: string };
  record?: {
    symptoms: string;
    diagnosis: string;
    icd: string;
    notes: string;
    plan: string;
    exam: string;
    labs?: { code: string; result: string; range?: string }[];
  };
  rx?: { lines: RxLine[]; notes: string };
  hospPay?: PayState;
  rxPay?: PayState;
  method?: 'QR_TRANSFER' | 'COUNTER_CASH';
  bhytRate?: number;
  review?: { reception: number; doctor: number; comment: string };
}

export async function seedTeam(prisma: PrismaClient, today: string): Promise<void> {
  const already = await prisma.user.findUnique({ where: { email: TEAM_ACCOUNTS[0].email } });
  if (already) {
    console.log('Team demo data already exists — skipping.');
    return;
  }

  console.log('Seeding team accounts & demo data...');
  const passwordHash = await bcrypt.hash('123456', 10);

  const deptNoi = await prisma.department.findUniqueOrThrow({ where: { code: 'NOI_TQ' } });
  const deptTim = await prisma.department.findUniqueOrThrow({ where: { code: 'TIM_MACH' } });

  // ---------- Accounts ----------
  await prisma.user.create({
    data: { email: TEAM_ACCOUNTS[0].email, passwordHash, fullName: TEAM_ACCOUNTS[0].fullName, phone: TEAM_ACCOUNTS[0].phone, role: Role.DIRECTOR }
  });
  await prisma.user.create({
    data: { email: TEAM_ACCOUNTS[4].email, passwordHash, fullName: TEAM_ACCOUNTS[4].fullName, phone: TEAM_ACCOUNTS[4].phone, role: Role.ADMIN }
  });

  const roomThinh = await prisma.room.upsert({
    where: { code: 'P-202' },
    update: {},
    create: { code: 'P-202', name: 'Phòng 202', roomType: 'EXAMINATION', floor: 'Tầng 2 - Khu A', departmentId: deptNoi.id }
  });

  const doctorUser = await prisma.user.create({
    data: {
      email: TEAM_ACCOUNTS[2].email,
      passwordHash,
      fullName: TEAM_ACCOUNTS[2].fullName,
      phone: TEAM_ACCOUNTS[2].phone,
      role: Role.DOCTOR,
      doctorProfile: {
        create: {
          doctorCode: 'BS-009',
          departmentId: deptNoi.id,
          roomId: roomThinh.id,
          specialty: 'Nội tổng quát',
          title: 'ThS.BS',
          yearsOfExperience: 13,
          consultationFee: 160000,
          bio: 'Khám và điều trị nội khoa tổng quát, bệnh lý tiêu hóa, tăng huyết áp và đái tháo đường type 2.',
          isOnDuty: true
        }
      }
    },
    include: { doctorProfile: true }
  });
  const docThinh = doctorUser.doctorProfile!;

  const nurseUser = await prisma.user.create({
    data: {
      email: TEAM_ACCOUNTS[3].email,
      passwordHash,
      fullName: TEAM_ACCOUNTS[3].fullName,
      phone: TEAM_ACCOUNTS[3].phone,
      role: Role.NURSE,
      nurseProfile: { create: { nurseCode: 'DD-003', departmentId: deptNoi.id, shift: 'FULL_DAY' } }
    },
    include: { nurseProfile: true }
  });
  const nurseTuan = nurseUser.nurseProfile!;

  const patientUser = await prisma.user.create({
    data: {
      email: TEAM_ACCOUNTS[1].email,
      passwordHash,
      fullName: TEAM_ACCOUNTS[1].fullName,
      phone: TEAM_ACCOUNTS[1].phone,
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08260',
          dateOfBirth: toDateOnly('2003-08-22'),
          gender: 'MALE',
          address: '280 An Dương Vương, Phường 4, Quận 5, TP.HCM',
          nationalId: '079203008260',
          insuranceNumber: 'HS4790826001234',
          bloodType: 'B+',
          allergies: [
            { name: 'Aspirin', severity: 'MODERATE', reaction: 'Nổi mẩn đỏ, ngứa toàn thân' },
            { name: 'Phấn hoa', severity: 'MILD', reaction: 'Hắt hơi, sổ mũi' }
          ],
          chronicConditions: [
            { name: 'Viêm dạ dày mạn tính', diagnosedYear: 2024 },
            { name: 'Viêm mũi dị ứng', diagnosedYear: 2019 }
          ],
          emergencyContact: { name: 'Dương Văn Thành', relationship: 'Cha', phone: '0903555111' }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pDuy = patientUser.patientProfile!;

  // ---------- Reference data ----------
  const meds = new Map((await prisma.medicine.findMany()).map((m) => [m.code, m]));
  const svcs = new Map((await prisma.service.findMany()).map((s) => [s.code, s]));
  const SV = {
    blood: svcs.get('DV-XN-01')!,
    biochem: svcs.get('DV-XN-02')!,
    ecg: svcs.get('DV-CD-01')!,
    abdUs: svcs.get('DV-CD-02')!,
    urine: svcs.get('DV-XN-03')!,
    echo: svcs.get('DV-CD-06')!
  };

  const docNguyen = await prisma.doctor.findUniqueOrThrow({ where: { doctorCode: 'BS-002' } });
  const docHuy = await prisma.doctor.findUnique({ where: { doctorCode: 'BS-003' } });

  const emails = [
    'lan.nguyen', 'hung.tran', 'minhanh.patient', 'anh.vo', 'khang.do', 'phat.huynh', 'thao.bui',
    'ducanh.ngo', 'linh.ly', 'nam.pham', 'thu.nguyen', 'huy.truong', 'duyen.doan', 'khai.luong'
  ].map((e) => `${e}@antam.vn`);
  const pool: Record<string, { id: string; userId: string; insuranceNumber: string | null }> = {};
  for (const em of emails) {
    const u = await prisma.user.findUnique({ where: { email: em }, include: { patientProfile: true } });
    if (u?.patientProfile) pool[em.split('@')[0]] = u.patientProfile;
  }
  const poolList = Object.values(pool);
  if (poolList.length === 0) throw new Error('Seed chính chưa có bệnh nhân mẫu — chạy seed chính trước.');

  // ---------- Doctor schedules for Thịnh (-14 .. +14) ----------
  const schedIds = new Map<string, string>();
  for (let off = -14; off <= 14; off++) {
    const d = addDays(today, off);
    for (const session of ['MORNING', 'AFTERNOON'] as SessionType[]) {
      const s = await prisma.doctorSchedule.create({
        data: {
          doctorId: docThinh.id,
          scheduleDate: toDateOnly(d),
          session,
          startTime: session === 'MORNING' ? '07:30' : '13:30',
          endTime: session === 'MORNING' ? '11:30' : '17:00',
          maxPatients: 20,
          avgMinutesPerPatient: 12,
          isAvailable: true
        }
      });
      schedIds.set(`${docThinh.id}|${d}|${session}`, s.id);
    }
  }

  // ---------- Generic helpers ----------
  const touched = new Set<string>();
  const seq = { appt: 1, rec: 1, rx: 1, inv: 1, pay: 1 };
  const pad = (n: number) => String(n).padStart(4, '0');

  async function nextStt(doctorId: string, dateStr: string, session: SessionType) {
    const agg = await prisma.appointment.aggregate({
      where: { doctorId, appointmentDate: toDateOnly(dateStr), session, status: { not: 'CANCELLED' } },
      _max: { queueNumber: true }
    });
    return (agg._max.queueNumber ?? 0) + 1;
  }

  async function findScheduleId(doctorId: string, dateStr: string, session: SessionType) {
    const key = `${doctorId}|${dateStr}|${session}`;
    if (schedIds.has(key)) return schedIds.get(key)!;
    const s = await prisma.doctorSchedule.findFirst({
      where: { doctorId, scheduleDate: toDateOnly(dateStr), session }
    });
    return s?.id ?? null;
  }

  async function visit(v: VisitInput) {
    const stt = await nextStt(v.doctor.id, v.dateStr, v.session);
    const scheduleId = await findScheduleId(v.doctor.id, v.dateStr, v.session);
    const time = v.time ?? (v.session === 'MORNING' ? '07:40' : '13:40');
    const [hh, mm] = time.split(':').map(Number);
    const plus = (min: number) => {
      const t = hh * 60 + mm + min;
      return vn(v.dateStr, `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
    };
    const reached = (s: string) => ['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].indexOf(s) >= 0;

    const triageData = v.triage
      ? {
          id: crypto.randomUUID(),
          nurseId: nurseTuan.id,
          nurseName: 'ĐD. Nguyễn Văn Tuấn',
          vitals: {
            bloodPressureSystolic: v.triage.sys,
            bloodPressureDiastolic: v.triage.dia,
            heartRate: v.triage.hr,
            temperature: v.triage.temp,
            spo2: v.triage.spo2,
            heightCm: v.triage.h,
            weightKg: v.triage.w,
            bmi: Math.round((v.triage.w / Math.pow(v.triage.h / 100, 2)) * 10) / 10
          },
          checklistData: {
            bhytVerified: true,
            identityVerified: true,
            allergyScreened: true,
            consentSigned: true,
            ...(v.triage.note ? { notes: v.triage.note } : {})
          },
          triageNotes: null,
          recordedAt: plus(4).toISOString()
        }
      : undefined;

    const appt = await prisma.appointment.create({
      data: {
        appointmentCode: `LH-TEAM-${pad(seq.appt++)}`,
        patientId: v.patient.id,
        doctorId: v.doctor.id,
        departmentId: v.doctor.departmentId,
        scheduleId,
        appointmentDate: toDateOnly(v.dateStr),
        session: v.session,
        queueNumber: stt,
        estimatedTime: computeEst(v.session, stt),
        bookingType: v.bookingType ?? 'ONLINE',
        bookingFlow: v.flow ?? 'BY_DEPARTMENT',
        bhytApplied: !!v.bhytRate,
        bhytCoverageRate: v.bhytRate ?? 0,
        visitType: v.bhytRate ? 'BHYT' : 'SERVICE',
        bhytRouting: v.bhytRate ? 'DANG_KY_BAN_DAU' : null,
        bhytCardRate: v.bhytRate ?? 0,
        status: v.status,
        isPriority: !!v.priority,
        chiefComplaint: v.complaint,
        checkedInAt: reached(v.status) ? plus(0) : null,
        startedAt: v.status === 'IN_PROGRESS' || v.status === 'COMPLETED' ? plus(18) : null,
        completedAt: v.status === 'COMPLETED' ? plus(38) : null,
        ...(triageData && reached(v.status) ? { triageData } : {})
      }
    });
    if (scheduleId) touched.add(scheduleId);

    if (v.status !== 'COMPLETED' || !v.record) {
      // Chỉ hóa đơn phí khám cho lịch đã vào khám (để bệnh nhân thấy mục thanh toán)
      if (v.hospPay && v.status !== 'BOOKED') {
        await makeInvoice(v, appt.id, null, 'HOSPITAL_FEE', v.hospPay, plus(40));
      }
      return appt;
    }

    const rec = await prisma.medicalRecord.create({
      data: {
        recordCode: `HS-TEAM-${pad(seq.rec++)}`,
        appointmentId: appt.id,
        patientId: v.patient.id,
        doctorId: v.doctor.id,
        symptoms: v.record.symptoms,
        diagnosis: v.record.diagnosis,
        icdCode: v.record.icd,
        clinicalNotes: v.record.notes,
        treatmentPlan: v.record.plan,
        specialtyResults: {
          examFindings: v.record.exam,
          labOrders: (v.record.labs ?? []).map((l) => {
            const s = svcs.get(l.code)!;
            return { serviceId: s.id, testName: s.name, status: 'COMPLETED', result: l.result, normalRange: l.range ?? '' };
          })
        },
        status: 'PUBLISHED',
        publishedAt: plus(42)
      }
    });

    let rxId: string | null = null;
    let rxTotal = 0;
    let rxItems: any[] = [];
    if (v.rx) {
      rxItems = v.rx.lines.map((l) => {
        const m = meds.get(l.code)!;
        return {
          id: crypto.randomUUID(),
          medicineId: m.id,
          medicineCode: m.code,
          medicineName: m.name,
          genericName: m.genericName,
          unit: m.unit,
          quantity: l.qty,
          dosage: l.dosage,
          frequency: l.frequency,
          durationDays: l.days,
          instructions: l.instructions,
          unitPrice: m.unitPrice,
          lineTotal: l.qty * m.unitPrice
        };
      });
      rxTotal = rxItems.reduce((a, i) => a + i.lineTotal, 0);
      const rxPay = v.rxPay ?? 'PAID';
      const rx = await prisma.prescription.create({
        data: {
          prescriptionCode: `DT-TEAM-${pad(seq.rx++)}`,
          medicalRecordId: rec.id,
          patientId: v.patient.id,
          doctorId: v.doctor.id,
          notes: v.rx.notes,
          allergyWarnings: [],
          items: rxItems,
          totalAmount: rxTotal,
          status: rxPay === 'PAID' ? (v.dateStr < today ? 'DISPENSED' : 'PAID') : 'PENDING_PAYMENT',
          ...(rxPay === 'PAID' && v.dateStr < today
            ? { dispensedByNurseId: nurseTuan.id, dispensedAt: plus(55) }
            : {})
        }
      });
      rxId = rx.id;
    }

    await makeInvoice(v, appt.id, null, 'HOSPITAL_FEE', v.hospPay ?? 'PAID', plus(44), v.record.labs);
    if (rxId) {
      await makeInvoice(v, appt.id, { id: rxId, items: rxItems, total: rxTotal }, 'PRESCRIPTION', v.rxPay ?? 'PAID', plus(50));
    }

    if (v.review) {
      await prisma.appointmentReview.create({
        data: {
          appointmentId: appt.id,
          patientId: v.patient.id,
          doctorId: v.doctor.id,
          receptionRating: v.review.reception,
          doctorRating: v.review.doctor,
          overallRating: Math.round((v.review.reception + v.review.doctor) / 2),
          comment: v.review.comment
        }
      });
    }
    return appt;
  }

  async function makeInvoice(
    v: VisitInput,
    appointmentId: string,
    rx: { id: string; items: any[]; total: number } | null,
    type: 'HOSPITAL_FEE' | 'PRESCRIPTION',
    state: PayState,
    at: Date,
    labs?: { code: string }[]
  ) {
    let items: any[];
    let subtotal: number;
    if (rx) {
      items = rx.items.map((i) => ({
        id: crypto.randomUUID(),
        serviceId: null,
        medicineId: i.medicineId,
        description: `${i.medicineName} (${i.quantity} ${i.unit})`,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        lineTotal: i.lineTotal
      }));
      subtotal = rx.total;
    } else {
      items = [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám ${v.deptLabel} - ${v.doctor.doctorCode}`,
          quantity: 1,
          unitPrice: v.doctor.consultationFee,
          lineTotal: v.doctor.consultationFee
        }
      ];
      for (const l of labs ?? []) {
        const s = svcs.get(l.code)!;
        items.push({
          id: crypto.randomUUID(),
          serviceId: s.id,
          medicineId: null,
          description: s.name,
          quantity: 1,
          unitPrice: s.unitPrice,
          lineTotal: s.unitPrice
        });
      }
      subtotal = items.reduce((a, i) => a + i.lineTotal, 0);
    }
    const discount = !rx && v.bhytRate ? Math.round((subtotal * v.bhytRate) / 100) : 0;
    const total = subtotal - discount;
    const code = `HD-TEAM-${pad(seq.inv++)}`;
    const inv = await prisma.invoice.create({
      data: {
        invoiceCode: code,
        patientId: v.patient.id,
        appointmentId,
        prescriptionId: rx?.id,
        invoiceType: type,
        items,
        subtotal,
        insuranceDiscount: discount,
        totalAmount: total,
        status: state === 'PAID' ? 'PAID' : state === 'PENDING' ? 'PENDING_VERIFICATION' : 'UNPAID',
        paidAt: state === 'PAID' ? at : null
      }
    });
    if (state === 'UNPAID' || total <= 0) return inv;
    const method = v.method ?? 'QR_TRANSFER';
    await prisma.payment.create({
      data: {
        paymentCode: `TT-TEAM-${pad(seq.pay++)}`,
        invoiceId: inv.id,
        patientId: v.patient.id,
        amount: total,
        method: state === 'PENDING' ? 'QR_TRANSFER' : method,
        status: state === 'PAID' ? 'CONFIRMED' : 'PENDING',
        qrReference: (state === 'PENDING' ? 'QR_TRANSFER' : method) === 'QR_TRANSFER' ? `ANTAM-${code}` : null,
        confirmedByNurseId: state === 'PAID' ? nurseTuan.id : null,
        confirmedAt: state === 'PAID' ? at : null,
        notes: state === 'PENDING' ? 'Bệnh nhân vừa chuyển khoản QR, chờ điều dưỡng đối soát' : null
      }
    });
    return inv;
  }

  const D = (n: number) => addDays(today, n);
  const thinh = { ...docThinh };
  const nguyen = { ...docNguyen };

  // ======================================================================
  // A. Khánh Duy (bệnh nhân demo): lịch sử khám + lịch hôm nay + lịch sắp tới
  // ======================================================================
  const duy = { ...pDuy };

  await visit({
    patient: duy, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: D(-10), session: 'MORNING', status: 'COMPLETED',
    flow: 'BY_DEPARTMENT', complaint: 'Đau rát thượng vị, ợ chua sau ăn 1 tuần', time: '07:45', bhytRate: 80,
    triage: { sys: 112, dia: 72, hr: 72, temp: 36.7, spo2: 99, h: 173, w: 64, note: 'Dị ứng Aspirin — không dùng NSAID' },
    record: {
      symptoms: 'Đau rát thượng vị âm ỉ, ợ chua, buồn nôn nhẹ sau bữa ăn',
      diagnosis: 'Viêm dạ dày cấp trên nền viêm dạ dày mạn',
      icd: 'K29.7',
      notes: 'Ấn đau nhẹ thượng vị, bụng mềm, không phản ứng thành bụng',
      plan: 'Ức chế bơm proton 14 ngày, ăn nhỏ nhiều bữa, tránh cà phê và đồ cay. Tái khám sau 2 tuần.',
      exam: 'Tim phổi bình thường, bụng mềm, ấn đau nhẹ vùng thượng vị',
      labs: [{ code: 'DV-CD-02', result: 'Niêm mạc dạ dày dày nhẹ, gan mật tụy bình thường' }]
    },
    rx: {
      notes: 'Uống thuốc trước ăn 30 phút. Tuyệt đối tránh Aspirin và thuốc kháng viêm NSAID.',
      lines: [
        { code: 'TH-014', qty: 14, dosage: '1 viên/ngày', frequency: 'Sáng trước ăn 30 phút', days: 14, instructions: 'Uống nguyên viên với nước lọc' },
        { code: 'TH-010', qty: 14, dosage: '1 viên/ngày', frequency: 'Buổi sáng', days: 14, instructions: 'Hòa tan với 200ml nước' }
      ]
    },
    hospPay: 'PAID', rxPay: 'PAID', method: 'QR_TRANSFER',
    review: { reception: 5, doctor: 5, comment: 'Bác sĩ tư vấn tận tình, quy trình nhanh gọn, điều dưỡng hướng dẫn rất rõ ràng.' }
  });

  await visit({
    patient: duy, doctor: nguyen, deptLabel: 'Tim mạch', dateStr: D(-3), session: 'AFTERNOON', status: 'COMPLETED',
    flow: 'BY_DOCTOR', complaint: 'Hồi hộp, tim đập nhanh khi học khuya', time: '13:50', bhytRate: 80,
    triage: { sys: 118, dia: 76, hr: 96, temp: 36.8, spo2: 99, h: 173, w: 64 },
    record: {
      symptoms: 'Hồi hộp, đánh trống ngực từng cơn ngắn, không đau ngực, không ngất',
      diagnosis: 'Nhịp nhanh xoang do căng thẳng và thiếu ngủ',
      icd: 'R00.0',
      notes: 'Nhịp tim đều 96 l/p, không tiếng thổi, không dấu hiệu suy tim',
      plan: 'Ngủ đủ giấc, hạn chế cà phê và nước tăng lực, theo dõi nhịp tim. Tái khám nếu triệu chứng tăng.',
      exam: 'ECG nhịp xoang 96 l/p, không rối loạn dẫn truyền',
      labs: [{ code: 'DV-CD-01', result: 'Nhịp xoang đều 96 chu kỳ/phút', range: '60 - 100 chu kỳ/phút' }]
    },
    hospPay: 'PAID', method: 'COUNTER_CASH',
    review: { reception: 5, doctor: 4, comment: 'Khám kỹ, giải thích dễ hiểu, không phải kê thuốc không cần thiết.' }
  });

  // Lịch sắp tới
  await visit({
    patient: duy, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: D(3), session: 'MORNING', status: 'BOOKED',
    bookingType: 'FOLLOW_UP', flow: 'BY_DOCTOR', complaint: 'Tái khám theo hẹn sau điều trị dạ dày', bhytRate: 80
  });
  await visit({
    patient: duy, doctor: nguyen, deptLabel: 'Tim mạch', dateStr: D(7), session: 'AFTERNOON', status: 'BOOKED',
    flow: 'BY_DEPARTMENT', complaint: 'Siêu âm tim kiểm tra theo chỉ định', bhytRate: 80
  });

  // ======================================================================
  // B. Bác sĩ Thịnh: hàng đợi hôm nay (sáng + chiều)
  // ======================================================================
  const lan = pool['lan.nguyen'];
  const hung = pool['hung.tran'];
  const thao = pool['thao.bui'];
  const linh = pool['linh.ly'];
  const anhVo = pool['anh.vo'];
  const nam = pool['nam.pham'];
  const thu = pool['thu.nguyen'];
  const huyT = pool['huy.truong'];

  // STT #1 hoàn tất khám — hóa đơn QR chờ đối soát + đơn thuốc chưa thanh toán
  await visit({
    patient: lan, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'MORNING', status: 'COMPLETED',
    flow: 'BY_DOCTOR', complaint: 'Tái khám huyết áp, nhức đầu buổi sáng', time: '07:35',
    triage: { sys: 142, dia: 90, hr: 80, temp: 36.7, spo2: 98, h: 158, w: 57, note: 'Dị ứng Sulfa' },
    record: {
      symptoms: 'Nhức đầu vùng chẩm buổi sáng, hơi choáng khi đứng dậy nhanh',
      diagnosis: 'Tăng huyết áp độ 1 — cần điều chỉnh liều',
      icd: 'I10',
      notes: 'HA 142/90 mmHg, nhịp tim đều, không phù chi',
      plan: 'Đổi sang Losartan 50mg mỗi ngày, giảm muối, đo huyết áp tại nhà. Tái khám sau 4 tuần.',
      exam: 'Tim đều T1 T2 rõ, phổi trong, không phù',
      labs: [{ code: 'DV-XN-02', result: 'Glucose 5.2 mmol/L, Creatinine 78 µmol/L', range: 'Glucose 3.9 - 6.4 mmol/L' }]
    },
    rx: { notes: 'Uống đều mỗi sáng, đo huyết áp tại nhà 2 lần/ngày', lines: [{ code: 'TH-012', qty: 30, dosage: '1 viên/ngày', frequency: 'Buổi sáng', days: 30, instructions: 'Uống sau ăn sáng' }] },
    hospPay: 'PENDING', rxPay: 'UNPAID'
  });

  // STT #2 hoàn tất — đã thanh toán đủ, đơn thuốc chờ điều dưỡng phát thuốc
  await visit({
    patient: hung, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'MORNING', status: 'COMPLETED',
    flow: 'BY_DEPARTMENT', complaint: 'Kiểm tra đường huyết định kỳ, khát nước nhiều', time: '07:38',
    triage: { sys: 130, dia: 82, hr: 82, temp: 36.6, spo2: 98, h: 170, w: 72 },
    record: {
      symptoms: 'Khát nước nhiều, tiểu đêm 2 lần, tê nhẹ đầu ngón chân',
      diagnosis: 'Đái tháo đường type 2 — đường huyết chưa ổn định',
      icd: 'E11.9',
      notes: 'Không loét bàn chân, phản xạ gân xương bình thường',
      plan: 'Chế độ ăn giảm tinh bột, vận động 30 phút/ngày, tái khám kèm HbA1c sau 3 tháng.',
      exam: 'Không dấu thần kinh khu trú, mạch mu chân rõ',
      labs: [
        { code: 'DV-XN-02', result: 'Glucose đói 8.6 mmol/L', range: '3.9 - 6.4 mmol/L' },
        { code: 'DV-XN-03', result: 'Glucose niệu (+), không có protein', range: 'Âm tính' }
      ]
    },
    rx: { notes: 'Dùng thuốc đúng giờ, theo dõi đường huyết tại nhà', lines: [{ code: 'TH-006', qty: 60, dosage: '1 viên x 2 lần/ngày', frequency: 'Sáng và tối', days: 30, instructions: 'Uống trong bữa ăn' }] },
    hospPay: 'PAID', rxPay: 'PAID', method: 'COUNTER_CASH'
  });

  // STT #3 đang khám
  await visit({
    patient: thao, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'MORNING', status: 'IN_PROGRESS',
    flow: 'BY_DEPARTMENT', complaint: 'Đau bụng vùng thượng vị, buồn nôn sau ăn', time: '07:42',
    triage: { sys: 112, dia: 70, hr: 76, temp: 36.8, spo2: 99, h: 160, w: 50 }, hospPay: 'UNPAID'
  });

  // STT #4: Khánh Duy (đã check-in, chờ khám — còn hóa đơn phí khám chưa thanh toán để demo QR)
  const duyToday = await visit({
    patient: duy, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'MORNING', status: 'CHECKED_IN',
    flow: 'BY_DEPARTMENT', complaint: 'Tái khám viêm dạ dày, còn ợ chua nhẹ về đêm', time: '07:50', bhytRate: 80,
    triage: { sys: 114, dia: 74, hr: 74, temp: 36.6, spo2: 99, h: 173, w: 64, note: 'CẢNH BÁO DỊ ỨNG ASPIRIN' },
    hospPay: 'UNPAID'
  });
  // STT #5-#6: đã check-in / còn lại booked
  await visit({
    patient: linh, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'MORNING', status: 'CHECKED_IN',
    flow: 'BY_DATE', complaint: 'Ho kéo dài 1 tuần, đau họng', time: '07:55', priority: true,
    triage: { sys: 118, dia: 76, hr: 84, temp: 37.4, spo2: 98, h: 162, w: 52 }
  });
  await visit({
    patient: anhVo, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'MORNING', status: 'BOOKED',
    flow: 'BY_DATE', complaint: 'Mệt mỏi, chóng mặt, ăn uống kém'
  });

  // Buổi chiều: 3 lịch đã đặt
  await visit({ patient: nam, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'AFTERNOON', status: 'BOOKED', flow: 'BY_DOCTOR', complaint: 'Khám sức khỏe tổng quát định kỳ' });
  await visit({ patient: thu, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'AFTERNOON', status: 'BOOKED', flow: 'BY_DEPARTMENT', complaint: 'Khó tiêu, đầy bụng sau ăn' });
  await visit({ patient: huyT, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: today, session: 'AFTERNOON', status: 'BOOKED', flow: 'BY_DEPARTMENT', complaint: 'Nhức đầu, mất ngủ kéo dài' });

  // Lịch những ngày tới của bác sĩ Thịnh
  for (const [off, who, ses, cc] of [
    [1, lan, 'MORNING', 'Tái khám huyết áp'],
    [1, hung, 'AFTERNOON', 'Lấy kết quả HbA1c'],
    [2, thao, 'MORNING', 'Tái khám dạ dày'],
    [2, nam, 'AFTERNOON', 'Khám sức khỏe định kỳ']
  ] as [number, any, SessionType, string][]) {
    await visit({ patient: who, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr: D(off), session: ses, status: 'BOOKED', flow: 'BY_DOCTOR', complaint: cc });
  }

  // ======================================================================
  // C. Lịch sử 13 ngày của bác sĩ Thịnh (cho thống kê, dashboard, doanh thu)
  // ======================================================================
  const DIAGS: { d: string; icd: string; s: string; med: string; dose: string }[] = [
    { d: 'Viêm họng cấp', icd: 'J02.9', s: 'Đau họng, nuốt vướng, ho khan', med: 'TH-016', dose: '1 viên x 3 lần/ngày' },
    { d: 'Viêm mũi dị ứng', icd: 'J30.4', s: 'Hắt hơi, nghẹt mũi, ngứa mũi', med: 'TH-013', dose: '1 viên/ngày buổi tối' },
    { d: 'Viêm dạ dày', icd: 'K29.7', s: 'Đau thượng vị, ợ chua', med: 'TH-014', dose: '1 viên/ngày trước ăn sáng' },
    { d: 'Tăng huyết áp độ 1', icd: 'I10', s: 'Nhức đầu, chóng mặt nhẹ', med: 'TH-012', dose: '1 viên/ngày buổi sáng' },
    { d: 'Cảm cúm', icd: 'J11.1', s: 'Sốt nhẹ, đau mỏi người, sổ mũi', med: 'TH-002', dose: '1 viên khi sốt trên 38.5°C' },
    { d: 'Rối loạn tiêu hóa', icd: 'K30', s: 'Đầy bụng, khó tiêu, buồn nôn', med: 'TH-014', dose: '1 viên/ngày trước ăn' }
  ];
  const dailyCounts = [4, 5, 6, 5, 7, 4, 6, 8, 7, 9, 8, 10, 7]; // -13 .. -1
  const histPool = [...poolList];
  let hp = 0;
  for (let i = 0; i < 13; i++) {
    const off = i - 13;
    const dateStr = D(off);
    const used = new Set<string>();
    for (let k = 0; k < dailyCounts[i]; k++) {
      const session: SessionType = k % 2 === 0 ? 'MORNING' : 'AFTERNOON';
      let p = histPool[hp++ % histPool.length];
      let guard = 0;
      while (used.has(`${p.id}|${session}`) && guard++ < histPool.length) p = histPool[hp++ % histPool.length];
      used.add(`${p.id}|${session}`);
      const dg = DIAGS[(i + k) % DIAGS.length];
      const withRx = k % 2 === 0;
      await visit({
        patient: p as any, doctor: thinh, deptLabel: 'Nội tổng quát', dateStr, session, status: 'COMPLETED',
        bookingType: k % 4 === 3 ? 'WALK_IN' : 'ONLINE', flow: 'BY_DEPARTMENT',
        complaint: dg.s, time: session === 'MORNING' ? `0${7 + (k % 3)}:${k % 2 ? '45' : '20'}` : `13:${k % 2 ? '50' : '30'}`,
        triage: { sys: 110 + ((i + k) % 5) * 5, dia: 70 + ((i + k) % 4) * 3, hr: 70 + ((i * 3 + k) % 14), temp: 36.5 + ((i + k) % 4) * 0.2, spo2: 98, h: 160 + (k % 5) * 3, w: 52 + (i % 6) * 3 },
        record: {
          symptoms: dg.s, diagnosis: dg.d, icd: dg.icd,
          notes: 'Khám lâm sàng ổn định, không dấu hiệu nặng', plan: 'Điều trị ngoại trú, tái khám nếu triệu chứng không giảm sau 5-7 ngày',
          exam: 'Tim phổi bình thường, bụng mềm'
        },
        ...(withRx ? { rx: { notes: 'Uống thuốc đúng liều, tái khám khi cần', lines: [{ code: dg.med, qty: 10, dosage: dg.dose, frequency: 'Theo chỉ định', days: 10, instructions: 'Uống sau ăn' }] } } : {}),
        hospPay: 'PAID', rxPay: 'PAID', method: k % 3 === 0 ? 'COUNTER_CASH' : 'QR_TRANSFER',
        ...(k % 5 === 0 ? { review: { reception: 5, doctor: 5, comment: 'Dịch vụ tốt, bác sĩ nhiệt tình.' } } : {})
      });
    }
  }

  // Một lịch bị hủy gần đây cho đa dạng trạng thái
  {
    const stt = await nextStt(thinh.id, D(-2), 'MORNING');
    await prisma.appointment.create({
      data: {
        appointmentCode: `LH-TEAM-${pad(seq.appt++)}`,
        patientId: pool['khang.do']?.id ?? poolList[0].id,
        doctorId: thinh.id,
        departmentId: thinh.departmentId,
        scheduleId: schedIds.get(`${thinh.id}|${D(-2)}|MORNING`),
        appointmentDate: toDateOnly(D(-2)),
        session: 'MORNING',
        queueNumber: stt + 20,
        estimatedTime: computeEst('MORNING', stt),
        bookingType: 'ONLINE',
        bookingFlow: 'BY_DOCTOR',
        status: 'CANCELLED',
        chiefComplaint: 'Đau lưng',
        cancelReason: 'Bệnh nhân bận việc đột xuất, hủy lịch'
      }
    });
  }

  // Đồng bộ lastQueueNumber cho các lịch trực bị tác động
  for (const id of touched) {
    const agg = await prisma.appointment.aggregate({ where: { scheduleId: id, status: { not: 'CANCELLED' } }, _max: { queueNumber: true } });
    await prisma.doctorSchedule.update({ where: { id }, data: { lastQueueNumber: agg._max.queueNumber ?? 0 } });
  }

  // ======================================================================
  // D. Thông báo cho các tài khoản thành viên
  // ======================================================================
  const dm = await prisma.appointment.findUnique({ where: { id: duyToday.id } });
  const adminA = await prisma.user.findUniqueOrThrow({ where: { email: TEAM_ACCOUNTS[0].email } });
  const adminB = await prisma.user.findUniqueOrThrow({ where: { email: TEAM_ACCOUNTS[4].email } });
  const lastRec = await prisma.medicalRecord.findFirst({ where: { patientId: pDuy.id }, orderBy: { createdAt: 'desc' } });
  const pendingRx = await prisma.invoice.findFirst({ where: { patientId: lan.id, invoiceType: 'PRESCRIPTION', status: 'UNPAID' } });
  const nowT = new Date();
  await prisma.notification.createMany({
    data: [
      { userId: pDuy.userId, title: `Lịch khám hôm nay • STT #${dm?.queueNumber ?? 4}`, message: 'Bạn đã check-in tại Nội tổng quát (Phòng 202). Vui lòng chờ gọi số, bác sĩ đang khám đến STT #03.', type: 'QUEUE_CALL', payload: { appointmentId: duyToday.id }, isRead: false },
      { userId: pDuy.userId, title: 'Hóa đơn cần thanh toán', message: 'Phí khám Nội tổng quát (BHYT chi trả 80%) đang chờ thanh toán. Quét mã QR tại mục Thanh toán.', type: 'PAYMENT', payload: {}, isRead: false },
      { userId: pDuy.userId, title: 'Có kết quả khám mới', message: 'BS. Trần Thảo Nguyên đã công bố kết quả khám Tim mạch cùng kết quả ECG.', type: 'EXAM_RESULT', payload: { medicalRecordId: lastRec?.id ?? null }, isRead: false },
      { userId: pDuy.userId, title: 'Nhắc lịch tái khám', message: `Bạn có lịch tái khám Nội tổng quát vào ${D(3).split('-').reverse().join('/')} (Buổi sáng).`, type: 'APPOINTMENT', payload: {}, isRead: true, readAt: nowT },
      { userId: doctorUser.id, title: 'Hàng đợi hôm nay', message: 'Bạn có 6 lịch buổi sáng và 3 lịch buổi chiều. Hiện đang khám STT #03.', type: 'SYSTEM', payload: {}, isRead: false },
      { userId: doctorUser.id, title: 'Bệnh nhân có tiền sử dị ứng', message: 'Dương Vũ Khánh Duy (STT #04) dị ứng Aspirin — hệ thống sẽ cảnh báo khi kê đơn.', type: 'SYSTEM', payload: {}, isRead: false },
      { userId: nurseUser.id, title: 'Đối soát thanh toán QR', message: 'Có 1 giao dịch chuyển khoản QR đang chờ đối soát.', type: 'PAYMENT', payload: {}, isRead: false },
      { userId: nurseUser.id, title: 'Đơn thuốc chờ phát', message: 'Bệnh nhân Trần Văn Hùng đã thanh toán, vui lòng phát thuốc tại quầy dược.', type: 'PRESCRIPTION', payload: {}, isRead: false },
      ...(pendingRx ? [{ userId: lan.userId, title: 'Đơn thuốc chờ thanh toán', message: 'Bạn có hóa đơn thuốc chưa thanh toán sau lần khám hôm nay.', type: 'PAYMENT' as const, payload: {}, isRead: false }] : []),
      { userId: adminA.id, title: 'Báo cáo ngày đã sẵn sàng', message: 'Doanh thu và lượt khám hôm nay đã cập nhật trên Dashboard.', type: 'SYSTEM', payload: {}, isRead: false },
      { userId: adminB.id, title: 'Công suất giường bệnh', message: 'Công suất giường hiện ở mức 78%. Khu Nội tổng quát đang tải cao.', type: 'SYSTEM', payload: {}, isRead: false }
    ]
  });

  await prisma.auditLog.createMany({
    data: [
      { actorUserId: nurseUser.id, action: 'CONFIRM_PAYMENT', entityType: 'Payment', entityId: 'team-demo', metadata: { note: 'Đối soát QR phí khám', by: 'ĐD. Nguyễn Văn Tuấn' } },
      { actorUserId: adminA.id, action: 'LOGIN', entityType: 'User', entityId: adminA.id, metadata: { note: 'Đăng nhập quản trị' } },
      { actorUserId: adminB.id, action: 'EXPORT_REPORT', entityType: 'Report', entityId: 'daily-' + today, metadata: { format: 'CSV' } }
    ]
  });

  console.log('Team accounts & demo data seeded: 5 tài khoản (TV1–TV5), lịch sử 13 ngày, hàng đợi ngày', today);
}
