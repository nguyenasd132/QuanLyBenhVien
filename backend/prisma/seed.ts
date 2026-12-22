import crypto from 'crypto';
import { PrismaClient, Role, SessionType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { seedBilling } from './seed-billing';
import { seedOrders } from './seed-orders';
import { seedTeam } from './seed-team';
import { seedToday } from './seed-today';

const prisma = new PrismaClient();

function toDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function getTodayVn(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function addDays(dateStr: string, days: number): string {
  const d = toDateOnly(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function computeEst(session: SessionType, stt: number, avg = 12): string {
  const start = session === 'MORNING' ? 450 : 810;
  const total = start + (stt - 1) * avg;
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

async function main() {
  // Dữ liệu mẫu có nhiều tài khoản (kể cả ADMIN) dùng chung mật khẩu 123456.
  // Khi chạy thật chỉ seed nếu cố ý bật SEED_DEMO=true (ví dụ máy demo đồ án).
  if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO !== 'true') {
    console.log('NODE_ENV=production và SEED_DEMO khác "true": bỏ qua dữ liệu mẫu (tài khoản demo mật khẩu 123456).');
    return;
  }
  if (process.env.SEED_DEMO === 'true' && process.env.NODE_ENV === 'production') {
    console.warn('[SECURITY] Đang nạp dữ liệu demo ở môi trường production: các tài khoản mẫu có mật khẩu 123456.');
  }

  const existingAdmin = await prisma.user.findUnique({
    where: { email: 'admin@antam.vn' }
  });
  if (existingAdmin) {
    console.log('Seed data already exists — skipping seed.');
    await seedTeam(prisma, process.env.SEED_ANCHOR_DATE || getTodayVn());
    await seedBilling(prisma);
    await seedOrders(prisma);
    // CSDL đã seed từ hôm trước: bổ sung lịch hẹn/hóa đơn cho hôm nay để các màn hình không trống
    await seedToday(prisma, getTodayVn());
    return;
  }

  console.log('Seeding An Tâm Hospital & Clinic Management System...');
  const passwordHash = await bcrypt.hash('123456', 10);
  const today = process.env.SEED_ANCHOR_DATE || getTodayVn();

  // 1. Departments (4 primary bed-holding groups + specialized outpatient departments)
  const deptNoi = await prisma.department.create({
    data: {
      code: 'NOI_TQ',
      name: 'Nội tổng quát',
      description: 'Khám và điều trị các bệnh lý nội khoa tổng quát, mãn tính',
      location: 'Tầng 2 - Khu A',
      consultationFee: 150000
    }
  });

  const deptNgoai = await prisma.department.create({
    data: {
      code: 'NGOAI',
      name: 'Ngoại khoa',
      description: 'Phẫu thuật tổng quát, chấn thương chỉnh hình và tiểu phẫu',
      location: 'Tầng 2 - Khu B',
      consultationFee: 180000
    }
  });

  const deptSanNhi = await prisma.department.create({
    data: {
      code: 'SAN_NHI',
      name: 'Sản & Nhi',
      description: 'Chăm sóc sức khỏe phụ nữ, thai sản và nhi khoa nội trú',
      location: 'Tầng 1 - Khu A',
      consultationFee: 170000
    }
  });

  const deptTimMach = await prisma.department.create({
    data: {
      code: 'TIM_MACH',
      name: 'Tim mạch',
      description: 'Chẩn đoán, theo dõi tăng huyết áp, mạch vành, rối loạn nhịp tim',
      location: 'Tầng 3 - Khu A',
      consultationFee: 220000
    }
  });

  const deptNhiKhoa = await prisma.department.create({
    data: {
      code: 'NHI_KHOA',
      name: 'Nhi khoa',
      description: 'Khám và điều trị ngoại trú cho trẻ sơ sinh và trẻ nhỏ',
      location: 'Tầng 1 - Khu B',
      consultationFee: 160000
    }
  });

  const deptDaLieu = await prisma.department.create({
    data: {
      code: 'DA_LIEU',
      name: 'Da liễu',
      description: 'Điều trị các bệnh lý da liễu, dị ứng và chăm sóc da chuyên sâu',
      location: 'Tầng 2 - Khu C',
      consultationFee: 160000
    }
  });

  const deptKhac = await prisma.department.create({
    data: {
      code: 'KHAC',
      name: 'Các khoa khác',
      description: 'Tai Mũi Họng, Mắt, Răng Hàm Mặt và Phục hồi chức năng',
      location: 'Tầng 3 - Khu B',
      consultationFee: 150000
    }
  });

  // 2. Rooms (Examination rooms + Inpatient wards for 200 beds)
  const room201 = await prisma.room.create({
    data: {
      code: 'P-201',
      name: 'Phòng 201',
      roomType: 'EXAMINATION',
      floor: 'Tầng 2',
      departmentId: deptNoi.id
    }
  });
  const room204 = await prisma.room.create({
    data: {
      code: 'P-204',
      name: 'Phòng 204',
      roomType: 'EXAMINATION',
      floor: 'Tầng 2 - Khu A',
      departmentId: deptNoi.id
    }
  });
  const room305 = await prisma.room.create({
    data: {
      code: 'P-305',
      name: 'Phòng 305',
      roomType: 'EXAMINATION',
      floor: 'Tầng 3',
      departmentId: deptTimMach.id
    }
  });
  const room102 = await prisma.room.create({
    data: {
      code: 'P-102',
      name: 'Phòng 102',
      roomType: 'EXAMINATION',
      floor: 'Tầng 1',
      departmentId: deptNhiKhoa.id
    }
  });
  const room205 = await prisma.room.create({
    data: {
      code: 'P-205',
      name: 'Phòng 205',
      roomType: 'EXAMINATION',
      floor: 'Tầng 2',
      departmentId: deptNgoai.id
    }
  });
  const room108 = await prisma.room.create({
    data: {
      code: 'P-108',
      name: 'Phòng 108',
      roomType: 'EXAMINATION',
      floor: 'Tầng 1',
      departmentId: deptSanNhi.id
    }
  });
  const room210 = await prisma.room.create({
    data: {
      code: 'P-210',
      name: 'Phòng 210',
      roomType: 'EXAMINATION',
      floor: 'Tầng 2',
      departmentId: deptDaLieu.id
    }
  });
  const room301 = await prisma.room.create({
    data: {
      code: 'P-301',
      name: 'Phòng 301',
      roomType: 'EXAMINATION',
      floor: 'Tầng 3',
      departmentId: deptKhac.id
    }
  });

  // Inpatient Ward Rooms for 200 beds
  const wardConfigs = [
    { dept: deptNoi, prefix: 'NOI', totalBeds: 60, occupied: 48, maintenance: 2, floor: 'Tầng 4' },
    { dept: deptNgoai, prefix: 'NGOAI', totalBeds: 50, occupied: 42, maintenance: 1, floor: 'Tầng 5' },
    { dept: deptSanNhi, prefix: 'SAN', totalBeds: 50, occupied: 38, maintenance: 1, floor: 'Tầng 6' },
    { dept: deptKhac, prefix: 'KHAC', totalBeds: 40, occupied: 28, maintenance: 1, floor: 'Tầng 7' }
  ];

  // 3. Quản trị hệ thống (ADMIN) và Giám đốc bệnh viện (DIRECTOR)
  await prisma.user.create({
    data: {
      email: 'admin@antam.vn',
      passwordHash,
      fullName: 'Minh Anh',
      phone: '0901000001',
      role: Role.ADMIN
    }
  });
  await prisma.user.create({
    data: {
      email: 'director@antam.vn',
      passwordHash,
      fullName: 'TS.BS Trần Quốc Bảo',
      phone: '0901000002',
      role: Role.DIRECTOR
    }
  });

  // 4. Doctors
  const doctorSeeds = [
    {
      email: 'long.doctor@antam.vn',
      fullName: 'BS. Hoàng Minh Long',
      phone: '0902000001',
      doctorCode: 'BS-001',
      departmentId: deptNoi.id,
      roomId: room201.id,
      specialty: 'Nội tổng quát',
      title: 'ThS.BS',
      yearsOfExperience: 12,
      consultationFee: 150000,
      bio: 'Chuyên gia khám và điều trị các bệnh lý nội khoa, đái tháo đường và rối loạn chuyển hóa.'
    },
    {
      email: 'nguyen.doctor@antam.vn',
      fullName: 'BS. Trần Thảo Nguyên',
      phone: '0902000002',
      doctorCode: 'BS-002',
      departmentId: deptTimMach.id,
      roomId: room305.id,
      specialty: 'Tim mạch',
      title: 'BS.CKII',
      yearsOfExperience: 15,
      consultationFee: 220000,
      bio: 'Điều trị tăng huyết áp, suy tim, bệnh mạch vành và siêu âm tim.'
    },
    {
      email: 'huy.doctor@antam.vn',
      fullName: 'BS. Nguyễn Quốc Huy',
      phone: '0902000003',
      doctorCode: 'BS-003',
      departmentId: deptNhiKhoa.id,
      roomId: room102.id,
      specialty: 'Nhi khoa',
      title: 'ThS.BS',
      yearsOfExperience: 9,
      consultationFee: 160000,
      bio: 'Khám bệnh hô hấp, tiêu hóa trẻ em và tư vấn dinh dưỡng nhi khoa.'
    },
    {
      email: 'minh.doctor@antam.vn',
      fullName: 'BS. Phạm Văn Minh',
      phone: '0902000004',
      doctorCode: 'BS-004',
      departmentId: deptNgoai.id,
      roomId: room205.id,
      specialty: 'Ngoại khoa',
      title: 'BS.CKI',
      yearsOfExperience: 11,
      consultationFee: 180000,
      bio: 'Chẩn đoán ngoại tổng quát, vết thương phần mềm và chấn thương chỉnh hình.'
    },
    {
      email: 'ha.doctor@antam.vn',
      fullName: 'BS. Lê Thị Thu Hà',
      phone: '0902000005',
      doctorCode: 'BS-005',
      departmentId: deptSanNhi.id,
      roomId: room108.id,
      specialty: 'Sản & Nhi',
      title: 'BS.CKII',
      yearsOfExperience: 14,
      consultationFee: 170000,
      bio: 'Theo dõi thai kỳ, chăm sóc sản phụ khoa và sức khỏe trẻ sơ sinh.'
    },
    {
      email: 'tram.doctor@antam.vn',
      fullName: 'BS. Đặng Bảo Trâm',
      phone: '0902000006',
      doctorCode: 'BS-006',
      departmentId: deptDaLieu.id,
      roomId: room210.id,
      specialty: 'Da liễu',
      title: 'ThS.BS',
      yearsOfExperience: 8,
      consultationFee: 160000,
      bio: 'Điều trị viêm da cơ địa, dị ứng da và các bệnh da liễu thường gặp.'
    },
    {
      email: 'tung.doctor@antam.vn',
      fullName: 'BS. Vũ Thanh Tùng',
      phone: '0902000007',
      doctorCode: 'BS-007',
      departmentId: deptKhac.id,
      roomId: room301.id,
      specialty: 'Tai Mũi Họng',
      title: 'BS.CKI',
      yearsOfExperience: 10,
      consultationFee: 150000,
      bio: 'Nội soi Tai Mũi Họng, điều trị viêm xoang và viêm họng mạn tính.'
    },
    {
      email: 'nam.doctor@antam.vn',
      fullName: 'BS. Lê Hoàng Nam',
      phone: '0909100008',
      doctorCode: 'BS-008',
      departmentId: deptNoi.id,
      roomId: room204.id,
      specialty: 'Nội tổng quát',
      title: 'BS.CKI',
      yearsOfExperience: 10,
      consultationFee: 150000,
      bio: 'Khám và điều trị bệnh lý hô hấp, nhiễm khuẩn nội khoa tổng quát tại Phòng 204.'
    }
  ];

  const doctors = [];
  for (const d of doctorSeeds) {
    const user = await prisma.user.create({
      data: {
        email: d.email,
        passwordHash,
        fullName: d.fullName,
        phone: d.phone,
        role: Role.DOCTOR,
        doctorProfile: {
          create: {
            doctorCode: d.doctorCode,
            departmentId: d.departmentId,
            roomId: d.roomId,
            specialty: d.specialty,
            title: d.title,
            yearsOfExperience: d.yearsOfExperience,
            consultationFee: d.consultationFee,
            bio: d.bio,
            isOnDuty: true
          }
        }
      },
      include: { doctorProfile: true }
    });
    doctors.push(user.doctorProfile!);
  }

  // 5. Nurses
  const nurseMaiUser = await prisma.user.create({
    data: {
      email: 'mai.nurse@antam.vn',
      passwordHash,
      fullName: 'ĐD. Phạm Thị Mai',
      phone: '0903000001',
      role: Role.NURSE,
      nurseProfile: {
        create: {
          nurseCode: 'DD-001',
          departmentId: deptNoi.id,
          shift: 'FULL_DAY'
        }
      }
    },
    include: { nurseProfile: true }
  });
  const nurseMai = nurseMaiUser.nurseProfile!;

  await prisma.user.create({
    data: {
      email: 'yen.nurse@antam.vn',
      passwordHash,
      fullName: 'ĐD. Nguyễn Hoàng Yến',
      phone: '0903000002',
      role: Role.NURSE,
      nurseProfile: {
        create: {
          nurseCode: 'DD-002',
          departmentId: deptNgoai.id,
          shift: 'MORNING'
        }
      }
    }
  });

  // 6. Demo & Named Patients
  const patientMinhAnhUser = await prisma.user.create({
    data: {
      email: 'minhanh.patient@antam.vn',
      passwordHash,
      fullName: 'Lê Minh Anh',
      phone: '0909123450',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08250',
          dateOfBirth: toDateOnly('1996-05-14'),
          gender: 'FEMALE',
          address: '120 Nguyễn Văn Cừ, Quận 5, TP.HCM',
          nationalId: '079196008250',
          insuranceNumber: 'DN4790825012345',
          bloodType: 'O+',
          allergies: [
            { name: 'Penicillin', severity: 'SEVERE', reaction: 'Nổi mề đay, khó thở' },
            { name: 'Hải sản giáp xác', severity: 'MILD', reaction: 'Ngứa nhẹ ngoài da' }
          ],
          chronicConditions: [{ name: 'Viêm mũi dị ứng', diagnosedYear: 2021 }],
          emergencyContact: {
            name: 'Lê Văn Hoàng',
            relationship: 'Anh trai',
            phone: '0909111222'
          }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pMinhAnh = patientMinhAnhUser.patientProfile!;

  const pLanUser = await prisma.user.create({
    data: {
      email: 'lan.nguyen@antam.vn',
      passwordHash,
      fullName: 'Nguyễn Thị Lan',
      phone: '0909123445',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08245',
          dateOfBirth: toDateOnly('1984-09-20'),
          gender: 'FEMALE',
          address: '45 Lê Lợi, Quận 1, TP.HCM',
          insuranceNumber: 'GD4790824599881',
          bloodType: 'A+',
          allergies: [{ name: 'Sulfa', severity: 'MODERATE', reaction: 'Phát ban' }],
          chronicConditions: [{ name: 'Tăng huyết áp', diagnosedYear: 2022 }],
          emergencyContact: { name: 'Trần Văn Nam', relationship: 'Chồng', phone: '0908222333' }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pLan = pLanUser.patientProfile!;

  const pHungUser = await prisma.user.create({
    data: {
      email: 'hung.tran@antam.vn',
      passwordHash,
      fullName: 'Trần Văn Hùng',
      phone: '0909123447',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08247',
          dateOfBirth: toDateOnly('1978-02-11'),
          gender: 'MALE',
          address: '88 Điện Biên Phủ, Bình Thạnh, TP.HCM',
          insuranceNumber: 'DN4790824700112',
          bloodType: 'B+',
          allergies: [],
          chronicConditions: [{ name: 'Đái tháo đường type 2', diagnosedYear: 2020 }],
          emergencyContact: { name: 'Trần Thị Hoa', relationship: 'Vợ', phone: '0908333444' }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pHung = pHungUser.patientProfile!;

  const pBaoUser = await prisma.user.create({
    data: {
      email: 'bao.pham@antam.vn',
      passwordHash,
      fullName: 'Phạm Quốc Bảo',
      phone: '0909123448',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08248',
          dateOfBirth: toDateOnly(addDays(today, -8 * 365)),
          gender: 'MALE',
          address: '214 Cách Mạng Tháng 8, Quận 3, TP.HCM',
          insuranceNumber: 'TE1790824800555',
          bloodType: 'O+',
          allergies: [{ name: 'Ibuprofen', severity: 'MODERATE', reaction: 'Đau dạ dày' }],
          chronicConditions: [],
          emergencyContact: {
            name: 'Phạm Minh Tuấn',
            relationship: 'Bố (8 tuổi)',
            phone: '0908444555'
          }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pBao = pBaoUser.patientProfile!;

  // Additional named outpatient/inpatient records
  const extraOutpatients = [
    { code: 'BN-08241', name: 'Võ Thị Ngọc Ánh', email: 'anh.vo@antam.vn', gender: 'FEMALE' as const },
    { code: 'BN-08242', name: 'Đỗ Minh Khang', email: 'khang.do@antam.vn', gender: 'MALE' as const },
    { code: 'BN-08243', name: 'Huỳnh Tấn Phát', email: 'phat.huynh@antam.vn', gender: 'MALE' as const },
    { code: 'BN-08244', name: 'Bùi Thanh Thảo', email: 'thao.bui@antam.vn', gender: 'FEMALE' as const },
    { code: 'BN-08246', name: 'Ngô Đức Anh', email: 'ducanh.ngo@antam.vn', gender: 'MALE' as const },
    { code: 'BN-08249', name: 'Lý Mỹ Linh', email: 'linh.ly@antam.vn', gender: 'FEMALE' as const }
  ];
  const outpatientPool = [pMinhAnh, pLan, pHung, pBao];

  for (const ep of extraOutpatients) {
    const u = await prisma.user.create({
      data: {
        email: ep.email,
        passwordHash,
        fullName: ep.name,
        // Mỗi bệnh nhân một SĐT riêng (tránh đăng nhập OTP nhầm tài khoản)
        phone: `09095${ep.code.replace(/\D/g, '').slice(-5)}`,
        role: Role.PATIENT,
        patientProfile: {
          create: {
            patientCode: ep.code,
            dateOfBirth: toDateOnly('1990-01-15'),
            gender: ep.gender,
            bloodType: 'O+',
            allergies: [],
            chronicConditions: []
          }
        }
      },
      include: { patientProfile: true }
    });
    outpatientPool.push(u.patientProfile!);
  }

  // 6b. Specialized patients for full scenario testing (kept outside outpatientPool)
  const pNamUser = await prisma.user.create({
    data: {
      email: 'nam.pham@antam.vn',
      passwordHash,
      fullName: 'Phạm Hoàng Nam',
      phone: '0909123451',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08251',
          dateOfBirth: toDateOnly('1992-08-19'),
          gender: 'MALE',
          address: '312 Hai Bà Trưng, Quận 1, TP.HCM',
          nationalId: '079092008251',
          insuranceNumber: 'DN4790825100123',
          bloodType: 'A+',
          allergies: [{ name: 'Penicillin', severity: 'SEVERE', reaction: 'Sốc phản vệ, phù mặt' }],
          chronicConditions: [
            { name: 'Loét dạ dày', diagnosedYear: 2023, notes: 'Đang duy trì PPI' }
          ],
          emergencyContact: {
            name: 'Phạm Thị Hương',
            relationship: 'Chị gái',
            phone: '0909555111'
          }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pNam = pNamUser.patientProfile!;

  const pThuUser = await prisma.user.create({
    data: {
      email: 'thu.nguyen@antam.vn',
      passwordHash,
      fullName: 'Nguyễn Minh Thư',
      phone: '0909123452',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08252',
          dateOfBirth: toDateOnly('1998-03-22'),
          gender: 'FEMALE',
          address: '75 Võ Văn Tần, Quận 3, TP.HCM',
          nationalId: '079198008252',
          insuranceNumber: 'SV4790825200234',
          bloodType: 'B+',
          allergies: [{ name: 'Aspirin', severity: 'MODERATE', reaction: 'Khó thở nhẹ' }],
          chronicConditions: [{ name: 'Hen phế quản', diagnosedYear: 2019 }],
          emergencyContact: {
            name: 'Nguyễn Văn Hùng',
            relationship: 'Bố',
            phone: '0909555222'
          }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pThu = pThuUser.patientProfile!;

  const pGiaHuyUser = await prisma.user.create({
    data: {
      email: 'huy.truong@antam.vn',
      passwordHash,
      fullName: 'Trương Gia Huy',
      phone: '0909123453',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08253',
          dateOfBirth: toDateOnly('1972-11-05'),
          gender: 'MALE',
          address: '19 Phan Xích Long, Phú Nhuận, TP.HCM',
          nationalId: '079072008253',
          insuranceNumber: 'DN4790825300345',
          bloodType: 'AB+',
          allergies: [],
          chronicConditions: [
            { name: 'Suy gan nặng', diagnosedYear: 2022 },
            { name: 'Đái tháo đường type 2', diagnosedYear: 2021 }
          ],
          emergencyContact: {
            name: 'Trương Thị Nga',
            relationship: 'Vợ',
            phone: '0909555333'
          }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pGiaHuy = pGiaHuyUser.patientProfile!;

  const pDuyenUser = await prisma.user.create({
    data: {
      email: 'duyen.doan@antam.vn',
      passwordHash,
      fullName: 'Đoàn Thị Mỹ Duyên',
      phone: '0909123454',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08254',
          dateOfBirth: toDateOnly('1995-07-10'),
          gender: 'FEMALE',
          address: '54 Nguyễn Thị Thập, Quận 7, TP.HCM',
          nationalId: '079195008254',
          insuranceNumber: 'GD4790825400777',
          bloodType: 'O+',
          allergies: [],
          chronicConditions: [],
          emergencyContact: {
            name: 'Đoàn Văn Minh',
            relationship: 'Anh trai',
            phone: '0909555444'
          }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pDuyen = pDuyenUser.patientProfile!;

  const pKhaiUser = await prisma.user.create({
    data: {
      email: 'khai.luong@antam.vn',
      passwordHash,
      fullName: 'Lương Quang Khải',
      phone: '0909123455',
      role: Role.PATIENT,
      patientProfile: {
        create: {
          patientCode: 'BN-08255',
          dateOfBirth: toDateOnly('1954-04-30'),
          gender: 'MALE',
          address: '102 Lý Thường Kiệt, Quận 10, TP.HCM',
          nationalId: '079054008255',
          insuranceNumber: 'HT3790825500888',
          bloodType: 'O-',
          allergies: [
            { name: 'Cephalosporin', severity: 'SEVERE', reaction: 'Nổi mẩn toàn thân' }
          ],
          chronicConditions: [
            { name: 'Tăng huyết áp', diagnosedYear: 2018 },
            { name: 'Suy thận nặng', diagnosedYear: 2023 }
          ],
          emergencyContact: {
            name: 'Lương Minh Tuấn',
            relationship: 'Con trai',
            phone: '0909555555'
          }
        }
      }
    },
    include: { patientProfile: true }
  });
  const pKhai = pKhaiUser.patientProfile!;

  // 7. Create 200 Beds across 4 departments (156 OCCUPIED = 78%, 39 AVAILABLE, 5 MAINTENANCE)
  let inpatientSeq = 1;
  const lastNames = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Võ', 'Đặng', 'Bùi', 'Đỗ'];
  const middleNames = ['Văn', 'Thị', 'Minh', 'Quốc', 'Thanh', 'Ngọc', 'Hữu', 'Gia'];
  const firstNames = ['An', 'Bình', 'Châu', 'Dũng', 'Hà', 'Hải', 'Khoa', 'Linh', 'Nam', 'Phương', 'Quân', 'Trang'];

  for (const cfg of wardConfigs) {
    const numWards = Math.ceil(cfg.totalBeds / 10);
    const wardRooms = [];
    for (let w = 1; w <= numWards; w++) {
      const r = await prisma.room.create({
        data: {
          code: `W-${cfg.prefix}-${String(w).padStart(2, '0')}`,
          name: `Khu nội trú ${cfg.dept.name} - P.${w}`,
          roomType: 'INPATIENT_WARD',
          floor: cfg.floor,
          departmentId: cfg.dept.id
        }
      });
      wardRooms.push(r);
    }

    for (let i = 1; i <= cfg.totalBeds; i++) {
      const room = wardRooms[Math.floor((i - 1) / 10)];
      const bedNumber = `${cfg.prefix}-${String(i).padStart(3, '0')}`;
      const isOccupied = i <= cfg.occupied;
      const isMaintenance = !isOccupied && i <= cfg.occupied + cfg.maintenance;

      let currentPatientId: string | null = null;
      let admittedAt: Date | null = null;

      if (isOccupied) {
        const pCode = `BN-NT-${String(inpatientSeq).padStart(4, '0')}`;
        const fullName = `${lastNames[inpatientSeq % lastNames.length]} ${
          middleNames[(inpatientSeq * 3) % middleNames.length]
        } ${firstNames[(inpatientSeq * 7) % firstNames.length]}`;
        const inUser = await prisma.user.create({
          data: {
            email: `inpatient.${inpatientSeq}@antam.vn`,
            passwordHash,
            fullName,
            phone: `091${String(1000000 + inpatientSeq)}`,
            role: Role.PATIENT,
            patientProfile: {
              create: {
                patientCode: pCode,
                dateOfBirth: toDateOnly('1975-06-01'),
                gender: inpatientSeq % 2 === 0 ? 'FEMALE' : 'MALE',
                bloodType: 'O+',
                allergies: [],
                chronicConditions: []
              }
            }
          },
          include: { patientProfile: true }
        });
        currentPatientId = inUser.patientProfile!.id;
        admittedAt = new Date(Date.now() - (inpatientSeq % 7) * 86400000);
        inpatientSeq += 1;
      }

      await prisma.bed.create({
        data: {
          bedNumber,
          roomId: room.id,
          departmentId: cfg.dept.id,
          status: isOccupied ? 'OCCUPIED' : isMaintenance ? 'MAINTENANCE' : 'AVAILABLE',
          currentPatientId,
          admittedAt,
          notes: isMaintenance ? 'Đang bảo trì thiết bị đầu giường' : null,
          assignmentHistory:
            currentPatientId && admittedAt
              ? [
                  {
                    id: crypto.randomUUID(),
                    patientId: currentPatientId,
                    assignedByNurseId: nurseMai.id,
                    action: 'ADMIT',
                    admittedAt: admittedAt.toISOString(),
                    dischargedAt: null,
                    notes: 'Nhập viện nội trú theo chỉ định'
                  }
                ]
              : []
        }
      });
    }
  }

  // 8. Medicines Catalog
  const medData = [
    {
      code: 'TH-001',
      name: 'Amoxicillin 500mg',
      genericName: 'Amoxicillin',
      unit: 'Viên',
      unitPrice: 3500,
      stockQuantity: 1200,
      dosageForm: 'Viên nang cứng',
      manufacturer: 'DHG Pharma',
      contraindications: {
        allergens: ['Penicillin', 'Amoxicillin', 'Beta-lactam'],
        conditions: [],
        warningText: 'Chống chỉ định cho bệnh nhân dị ứng nhóm Penicillin/Beta-lactam'
      }
    },
    {
      code: 'TH-002',
      name: 'Paracetamol 500mg',
      genericName: 'Acetaminophen',
      unit: 'Viên',
      unitPrice: 1500,
      stockQuantity: 2500,
      dosageForm: 'Viên nén',
      manufacturer: 'Traphaco',
      contraindications: {
        allergens: ['Paracetamol'],
        conditions: ['Suy gan nặng'],
        warningText: 'Thận trọng ở người bệnh gan'
      }
    },
    {
      code: 'TH-003',
      name: 'Ibuprofen 400mg',
      genericName: 'Ibuprofen',
      unit: 'Viên',
      unitPrice: 3000,
      stockQuantity: 800,
      dosageForm: 'Viên bao phim',
      manufacturer: 'Imexpharm',
      contraindications: {
        allergens: ['Ibuprofen', 'NSAID', 'Aspirin'],
        conditions: ['Loét dạ dày', 'Tăng huyết áp'],
        warningText: 'Tránh dùng khi dị ứng NSAID hoặc loét dạ dày'
      }
    },
    {
      code: 'TH-004',
      name: 'Azithromycin 250mg',
      genericName: 'Azithromycin',
      unit: 'Viên',
      unitPrice: 8500,
      stockQuantity: 600,
      dosageForm: 'Viên nén bao phim',
      manufacturer: 'Domesco',
      contraindications: {
        allergens: ['Macrolid', 'Azithromycin'],
        conditions: []
      }
    },
    {
      code: 'TH-005',
      name: 'Amlodipine 5mg',
      genericName: 'Amlodipine',
      unit: 'Viên',
      unitPrice: 4000,
      stockQuantity: 1000,
      dosageForm: 'Viên nén',
      manufacturer: 'Stada VN',
      contraindications: {
        allergens: ['Dihydropyridine'],
        conditions: ['Hẹp van động mạch chủ nặng']
      }
    },
    {
      code: 'TH-006',
      name: 'Metformin 850mg',
      genericName: 'Metformin HCl',
      unit: 'Viên',
      unitPrice: 3200,
      stockQuantity: 900,
      dosageForm: 'Viên nén bao phim',
      manufacturer: 'Servier',
      contraindications: {
        allergens: ['Metformin'],
        conditions: ['Suy thận nặng']
      }
    },
    {
      code: 'TH-007',
      name: 'Omeprazole 20mg',
      genericName: 'Omeprazole',
      unit: 'Viên',
      unitPrice: 4500,
      stockQuantity: 1100,
      dosageForm: 'Viên nang bao tan trong ruột',
      manufacturer: 'DHG Pharma',
      contraindications: { allergens: ['Omeprazole'], conditions: [] }
    },
    {
      code: 'TH-008',
      name: 'Loratadine 10mg',
      genericName: 'Loratadine',
      unit: 'Viên',
      unitPrice: 2500,
      stockQuantity: 1500,
      dosageForm: 'Viên nén',
      manufacturer: 'Imexpharm',
      contraindications: { allergens: ['Loratadine'], conditions: [] }
    },
    {
      code: 'TH-009',
      name: 'Cefuroxime 500mg',
      genericName: 'Cefuroxime axetil',
      unit: 'Viên',
      unitPrice: 12000,
      stockQuantity: 700,
      dosageForm: 'Viên nén bao phim',
      manufacturer: 'GSK',
      contraindications: {
        allergens: ['Cephalosporin', 'Penicillin'],
        conditions: [],
        warningText: 'Thận trọng dị ứng chéo với Penicillin'
      }
    },
    {
      code: 'TH-010',
      name: 'Vitamin C 500mg',
      genericName: 'Ascorbic Acid',
      unit: 'Viên',
      unitPrice: 2000,
      stockQuantity: 2000,
      dosageForm: 'Viên sủi',
      manufacturer: 'DHG Pharma',
      contraindications: { allergens: [], conditions: ['Sỏi thận oxalat'] }
    },
    {
      code: 'TH-011',
      name: 'Salbutamol 100mcg (Xịt định liều)',
      genericName: 'Salbutamol',
      unit: 'Ống xịt',
      unitPrice: 95000,
      stockQuantity: 180,
      dosageForm: 'Bình xịt định liều',
      manufacturer: 'GSK',
      contraindications: { allergens: ['Salbutamol'], conditions: ['Rối loạn nhịp tim nặng'] }
    },
    {
      code: 'TH-012',
      name: 'Losartan 50mg',
      genericName: 'Losartan potassium',
      unit: 'Viên',
      unitPrice: 5500,
      stockQuantity: 850,
      dosageForm: 'Viên nén bao phim',
      manufacturer: 'Stada VN',
      contraindications: { allergens: ['Losartan'], conditions: ['Suy thận nặng', 'Thai kỳ'] }
    },
    {
      code: 'TH-013',
      name: 'Cetirizine 10mg',
      genericName: 'Cetirizine HCl',
      unit: 'Viên',
      unitPrice: 2000,
      stockQuantity: 1400,
      dosageForm: 'Viên nén bao phim',
      manufacturer: 'DHG Pharma',
      contraindications: { allergens: ['Cetirizine'], conditions: [] }
    },
    {
      code: 'TH-014',
      name: 'Esomeprazole 40mg',
      genericName: 'Esomeprazole',
      unit: 'Viên',
      unitPrice: 9000,
      stockQuantity: 650,
      dosageForm: 'Viên nang bao tan trong ruột',
      manufacturer: 'AstraZeneca',
      contraindications: { allergens: ['Esomeprazole'], conditions: [] }
    },
    {
      code: 'TH-015',
      name: 'Prednisolone 5mg',
      genericName: 'Prednisolone',
      unit: 'Viên',
      unitPrice: 1800,
      stockQuantity: 15,
      dosageForm: 'Viên nén',
      manufacturer: 'Traphaco',
      contraindications: {
        allergens: ['Corticosteroid'],
        conditions: ['Loét dạ dày', 'Đái tháo đường type 2'],
        warningText: 'Thận trọng bệnh nhân loét dạ dày hoặc tiểu đường'
      }
    },
    {
      code: 'TH-016',
      name: 'Dextromethorphan 15mg (Giảm ho)',
      genericName: 'Dextromethorphan HBr',
      unit: 'viên',
      unitPrice: 2000,
      stockQuantity: 450,
      dosageForm: 'Viên nén',
      manufacturer: 'DHG Pharma',
      contraindications: {
        allergens: [],
        conditions: ['Hen phế quản nặng'],
        warningText: 'Thận trọng khi đang dùng thuốc ức chế MAO'
      }
    }
  ];

  const createdMeds = [];
  for (const m of medData) {
    createdMeds.push(await prisma.medicine.create({ data: m }));
  }

  // 9. Services Catalog
  const svcBlood = await prisma.service.create({
    data: {
      code: 'DV-XN-01',
      name: 'Xét nghiệm công thức máu toàn phần',
      category: 'LAB_TEST',
      departmentId: deptNoi.id,
      unitPrice: 120000,
      description: 'Đánh giá hồng cầu, bạch cầu, tiểu cầu'
    }
  });
  const svcBiochem = await prisma.service.create({
    data: {
      code: 'DV-XN-02',
      name: 'Sinh hóa máu (Đường huyết, Mỡ máu, Gan Thận)',
      category: 'LAB_TEST',
      departmentId: deptNoi.id,
      unitPrice: 250000,
      description: 'Glucose, HbA1c, AST/ALT, Creatinine, Lipid'
    }
  });
  const svcEcg = await prisma.service.create({
    data: {
      code: 'DV-CD-01',
      name: 'Điện tâm đồ (ECG 12 chuyển đạo)',
      category: 'IMAGING',
      departmentId: deptTimMach.id,
      unitPrice: 150000,
      description: 'Kiểm tra nhịp tim và thiếu máu cơ tim'
    }
  });
  await prisma.service.create({
    data: {
      code: 'DV-CD-02',
      name: 'Siêu âm ổ bụng tổng quát',
      category: 'IMAGING',
      departmentId: deptNoi.id,
      unitPrice: 220000,
      description: 'Siêu âm gan, mật, tụy, lách, thận'
    }
  });
  await prisma.service.create({
    data: {
      code: 'DV-CD-03',
      name: 'Chụp X-Quang ngực thẳng',
      category: 'IMAGING',
      departmentId: deptNgoai.id,
      unitPrice: 180000,
      description: 'Đánh giá phổi và lồng ngực'
    }
  });
  await prisma.service.create({
    data: {
      code: 'DV-CD-04',
      name: 'Chụp CT Lồng ngực 64 lát cắt độ phân giải cao (HRCT)',
      category: 'IMAGING',
      departmentId: deptNoi.id,
      unitPrice: 1450000,
      description: 'Chụp cắt lớp vi tính lồng ngực đa lát cắt chuẩn DICOM Orthanc PACS'
    }
  });
  await prisma.service.create({
    data: {
      code: 'DV-CD-05',
      name: 'Chụp Cộng hưởng từ (MRI 1.5T) Sọ não',
      category: 'IMAGING',
      departmentId: deptNoi.id,
      unitPrice: 2200000,
      description: 'Cộng hưởng từ sọ não chuỗi xung T2/FLAIR chuẩn DICOM Orthanc PACS'
    }
  });
  const svcUrine = await prisma.service.create({
    data: {
      code: 'DV-XN-03',
      name: 'Tổng phân tích nước tiểu 10 thông số',
      category: 'LAB_TEST',
      departmentId: deptNoi.id,
      unitPrice: 80000,
      description: 'Tầm soát nhiễm trùng tiết niệu, đái tháo đường, bệnh thận'
    }
  });
  const svcEcho = await prisma.service.create({
    data: {
      code: 'DV-CD-06',
      name: 'Siêu âm tim Doppler màu',
      category: 'IMAGING',
      departmentId: deptTimMach.id,
      unitPrice: 350000,
      description: 'Đánh giá chức năng co bóp, van tim và áp lực động mạch phổi'
    }
  });
  const svcEntEndo = await prisma.service.create({
    data: {
      code: 'DV-TT-01',
      name: 'Nội soi Tai Mũi Họng ống mềm',
      category: 'PROCEDURE',
      departmentId: deptKhac.id,
      unitPrice: 250000,
      description: 'Nội soi vòm mũi họng, xoang và thanh quản'
    }
  });
  const svcWoundCare = await prisma.service.create({
    data: {
      code: 'DV-TT-02',
      name: 'Thay băng & cắt chỉ tiểu phẫu',
      category: 'PROCEDURE',
      departmentId: deptNgoai.id,
      unitPrice: 120000,
      description: 'Chăm sóc vô khuẩn vết thương và cắt chỉ ngoại khoa'
    }
  });
  await prisma.service.create({
    data: {
      code: 'DV-TT-03',
      name: 'Khí dung giãn phế quản',
      category: 'PROCEDURE',
      departmentId: deptNhiKhoa.id,
      unitPrice: 90000,
      description: 'Hỗ trợ thông thoáng đường thở cho bệnh nhân co thắt phế quản'
    }
  });

  // 10. Doctor Schedules (-14 days to +14 days)
  const scheduleMap = new Map<string, string>();
  for (let offset = -14; offset <= 14; offset++) {
    const dateStr = addDays(today, offset);
    const dateObj = toDateOnly(dateStr);
    for (const doc of doctors) {
      for (const session of ['MORNING', 'AFTERNOON'] as SessionType[]) {
        const sched = await prisma.doctorSchedule.create({
          data: {
            doctorId: doc.id,
            scheduleDate: dateObj,
            session,
            startTime: session === 'MORNING' ? '07:30' : '13:30',
            endTime: session === 'MORNING' ? '11:30' : '17:00',
            maxPatients: 20,
            avgMinutesPerPatient: 12,
            lastQueueNumber: 0,
            isAvailable: true
          }
        });
        scheduleMap.set(`${doc.id}|${dateStr}|${session}`, sched.id);
      }
    }
  }

  // 11. Historical Appointments over past 13 days (-13 .. -1) for 7-day comparison chart
  const dailyVolumes: Record<number, number> = {
    [-13]: 10,
    [-12]: 12,
    [-11]: 11,
    [-10]: 14,
    [-9]: 13,
    [-8]: 9,
    [-7]: 12,
    [-6]: 15,
    [-5]: 17,
    [-4]: 16,
    [-3]: 19,
    [-2]: 18,
    [-1]: 14
  };

  let apptSeq = 1;
  const doctorSessionCounters = new Map<string, number>();

  for (let offset = -13; offset <= -1; offset++) {
    const dateStr = addDays(today, offset);
    const count = dailyVolumes[offset] || 12;

    for (let i = 0; i < count; i++) {
      const doc = doctors[i % doctors.length];
      const session: SessionType = i % 2 === 0 ? 'MORNING' : 'AFTERNOON';
      const pat = outpatientPool[(i + Math.abs(offset)) % outpatientPool.length];
      // Prevent duplicate (pat, doc, date, session) by varying doctor or patient
      const key = `${doc.id}|${dateStr}|${session}`;
      const nextStt = (doctorSessionCounters.get(key) || 0) + 1;

      // 1 bệnh nhân chỉ có 1 lịch / bác sĩ / ngày (không phân biệt buổi)
      const already = await prisma.appointment.findFirst({
        where: {
          patientId: pat.id,
          doctorId: doc.id,
          appointmentDate: toDateOnly(dateStr)
        }
      });
      if (already) continue;

      doctorSessionCounters.set(key, nextStt);
      const schedId = scheduleMap.get(key)!;

      await prisma.appointment.create({
        data: {
          appointmentCode: `LH-HIST-${String(apptSeq).padStart(4, '0')}`,
          patientId: pat.id,
          doctorId: doc.id,
          departmentId: doc.departmentId,
          scheduleId: schedId,
          appointmentDate: toDateOnly(dateStr),
          session,
          queueNumber: nextStt,
          estimatedTime: computeEst(session, nextStt),
          bookingType: i % 4 === 0 ? 'WALK_IN' : 'ONLINE',
          bookingFlow: 'BY_DEPARTMENT',
          status: 'COMPLETED',
          chiefComplaint: 'Khám sức khỏe định kỳ và kiểm tra triệu chứng',
          checkedInAt: new Date(`${dateStr}T01:00:00Z`),
          startedAt: new Date(`${dateStr}T01:20:00Z`),
          completedAt: new Date(`${dateStr}T01:40:00Z`)
        }
      });
      apptSeq += 1;
    }
  }

  // 12. Historical completed visit for Lê Minh Anh (with MedicalRecord, Prescription, Paid Invoices)
  const yesterdayStr = addDays(today, -1);
  const docLong = doctors[0];
  const docNguyen = doctors[1];
  const docHuy = doctors[2];

  const maHistKey = `${docLong.id}|${yesterdayStr}|MORNING`;
  const maHistStt = (doctorSessionCounters.get(maHistKey) || 0) + 1;
  doctorSessionCounters.set(maHistKey, maHistStt);

  const maPastAppt = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-2026-0001',
      patientId: pMinhAnh.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: scheduleMap.get(maHistKey)!,
      appointmentDate: toDateOnly(yesterdayStr),
      session: 'MORNING',
      queueNumber: maHistStt,
      estimatedTime: computeEst('MORNING', maHistStt),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DEPARTMENT',
      status: 'COMPLETED',
      chiefComplaint: 'Đau đầu nhẹ, mệt mỏi kéo dài 3 ngày',
      checkedInAt: new Date(Date.now() - 86400000),
      startedAt: new Date(Date.now() - 85500000),
      completedAt: new Date(Date.now() - 84600000),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 118,
          bloodPressureDiastolic: 76,
          heartRate: 74,
          temperature: 36.8,
          spo2: 99,
          heightCm: 162,
          weightKg: 53,
          bmi: 20.2
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true,
          notes: 'Lưu ý dị ứng Penicillin'
        },
        triageNotes: null,
        recordedAt: new Date(Date.now() - 85800000).toISOString()
      }
    }
  });

  const maRecord = await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-2026-0001',
      appointmentId: maPastAppt.id,
      patientId: pMinhAnh.id,
      doctorId: docLong.id,
      symptoms: 'Đau đầu vùng trán, hắt hơi, nghẹt mũi buổi sáng',
      diagnosis: 'Viêm mũi dị ứng kết hợp suy nhược nhẹ',
      icdCode: 'J30.4',
      clinicalNotes: 'Niêm mạc mũi phù nề nhẹ, tim phổi bình thường',
      treatmentPlan: 'Dùng kháng histamin thế hệ 2, bổ sung vitamin C, tránh tác nhân dị ứng',
      specialtyResults: {
        examFindings: 'Họng sạch, không sốt, huyết áp ổn định 118/76 mmHg',
        labOrders: [
          {
            serviceId: svcBlood.id,
            testName: svcBlood.name,
            status: 'COMPLETED',
            result: 'Bình thường (WBC 6.8 G/L)',
            normalRange: '4.0 - 10.0 G/L'
          }
        ]
      },
      status: 'PUBLISHED',
      publishedAt: new Date(Date.now() - 84000000)
    }
  });

  const medPara = createdMeds[1]; // Paracetamol
  const medLoratadine = createdMeds[7]; // Loratadine
  const medVitC = createdMeds[9]; // Vitamin C

  const rxTotal = 10 * medLoratadine.unitPrice + 10 * medVitC.unitPrice;
  const maRx = await prisma.prescription.create({
    data: {
      prescriptionCode: 'DT-2026-0001',
      medicalRecordId: maRecord.id,
      patientId: pMinhAnh.id,
      doctorId: docLong.id,
      notes: 'Uống nhiều nước ấm, tránh thức khuya',
      allergyWarnings: [],
      totalAmount: rxTotal,
      status: 'DISPENSED',
      dispensedByNurseId: nurseMai.id,
      dispensedAt: new Date(Date.now() - 83000000),
      items: [
        {
          id: crypto.randomUUID(),
          medicineId: medLoratadine.id,
          medicineCode: medLoratadine.code,
          medicineName: medLoratadine.name,
          genericName: medLoratadine.genericName,
          unit: medLoratadine.unit,
          quantity: 10,
          dosage: '1 viên/ngày',
          frequency: 'Tối trước khi ngủ',
          durationDays: 10,
          instructions: 'Uống sau ăn',
          unitPrice: medLoratadine.unitPrice,
          lineTotal: 10 * medLoratadine.unitPrice
        },
        {
          id: crypto.randomUUID(),
          medicineId: medVitC.id,
          medicineCode: medVitC.code,
          medicineName: medVitC.name,
          genericName: medVitC.genericName,
          unit: medVitC.unit,
          quantity: 10,
          dosage: '1 viên/ngày',
          frequency: 'Buổi sáng',
          durationDays: 10,
          instructions: 'Hòa tan với 200ml nước',
          unitPrice: medVitC.unitPrice,
          lineTotal: 10 * medVitC.unitPrice
        }
      ]
    }
  });

  // Paid Hospital fee invoice + Paid Prescription invoice for yesterday's visit
  const pastHospTotal = docLong.consultationFee + svcBlood.unitPrice;
  const invPastHosp = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-2026-0001',
      patientId: pMinhAnh.id,
      appointmentId: maPastAppt.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: pastHospTotal,
      insuranceDiscount: 0,
      totalAmount: pastHospTotal,
      status: 'PAID',
      paidAt: new Date(Date.now() - 83500000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Nội tổng quát - ${docLong.doctorCode}`,
          quantity: 1,
          unitPrice: docLong.consultationFee,
          lineTotal: docLong.consultationFee
        },
        {
          id: crypto.randomUUID(),
          serviceId: svcBlood.id,
          medicineId: null,
          description: svcBlood.name,
          quantity: 1,
          unitPrice: svcBlood.unitPrice,
          lineTotal: svcBlood.unitPrice
        }
      ]
    }
  });

  await prisma.payment.create({
    data: {
      paymentCode: 'TT-2026-0001',
      invoiceId: invPastHosp.id,
      patientId: pMinhAnh.id,
      amount: pastHospTotal,
      method: 'QR_TRANSFER',
      status: 'CONFIRMED',
      qrReference: 'ANTAM-HD-2026-0001',
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 83500000)
    }
  });

  const invPastRx = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-2026-0002',
      patientId: pMinhAnh.id,
      appointmentId: maPastAppt.id,
      prescriptionId: maRx.id,
      invoiceType: 'PRESCRIPTION',
      subtotal: rxTotal,
      insuranceDiscount: 0,
      totalAmount: rxTotal,
      status: 'PAID',
      paidAt: new Date(Date.now() - 83200000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medLoratadine.id,
          description: `${medLoratadine.name} (10 ${medLoratadine.unit})`,
          quantity: 10,
          unitPrice: medLoratadine.unitPrice,
          lineTotal: 10 * medLoratadine.unitPrice
        },
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medVitC.id,
          description: `${medVitC.name} (10 ${medVitC.unit})`,
          quantity: 10,
          unitPrice: medVitC.unitPrice,
          lineTotal: 10 * medVitC.unitPrice
        }
      ]
    }
  });

  await prisma.payment.create({
    data: {
      paymentCode: 'TT-2026-0002',
      invoiceId: invPastRx.id,
      patientId: pMinhAnh.id,
      amount: rxTotal,
      method: 'COUNTER_CASH',
      status: 'CONFIRMED',
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 83200000)
    }
  });

  // 13. Today's Appointments (Active workflow across portals!)
  // Doctor Long (Nội tổng quát, Phòng 201) MORNING:
  // STT #1: Nguyễn Thị Lan (COMPLETED -> unpaid prescription ready to pay!)
  // STT #2: Trần Văn Hùng (IN_PROGRESS -> currently being examined!)
  // STT #3: Lê Minh Anh (CHECKED_IN -> next waiting for Doctor Long & Patient upcoming!)
  // STT #4: Võ Thị Ngọc Ánh (BOOKED -> waiting check-in at nurse desk)
  const todayLongMorningKey = `${docLong.id}|${today}|MORNING`;
  const schedLongTodayMorn = scheduleMap.get(todayLongMorningKey)!;

  const apptLanToday = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-001',
      patientId: pLan.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: schedLongTodayMorn,
      appointmentDate: toDateOnly(today),
      session: 'MORNING',
      queueNumber: 1,
      estimatedTime: computeEst('MORNING', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DEPARTMENT',
      status: 'COMPLETED',
      chiefComplaint: 'Tái khám kiểm tra huyết áp định kỳ',
      checkedInAt: new Date(),
      startedAt: new Date(),
      completedAt: new Date(),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 138,
          bloodPressureDiastolic: 86,
          heartRate: 78,
          temperature: 36.7,
          spo2: 98,
          heightCm: 158,
          weightKg: 57,
          bmi: 22.8
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true
        },
        triageNotes: null,
        recordedAt: new Date().toISOString()
      }
    }
  });

  const recLanToday = await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-TODAY-001',
      appointmentId: apptLanToday.id,
      patientId: pLan.id,
      doctorId: docLong.id,
      symptoms: 'Nhức đầu nhẹ vùng chẩm buổi sáng',
      diagnosis: 'Tăng huyết áp độ 1 kiểm soát tương đối ổn',
      icdCode: 'I10',
      clinicalNotes: 'Tiếp tục duy trì thuốc hạ áp, giảm muối',
      treatmentPlan: 'Tái khám sau 1 tháng',
      specialtyResults: {
        examFindings: 'Tim đều T1 T2 rõ',
        labOrders: [{ serviceId: svcBiochem.id, testName: svcBiochem.name, status: 'COMPLETED', result: 'Glucose 5.4 mmol/L' }]
      },
      status: 'PUBLISHED',
      publishedAt: new Date()
    }
  });

  const medAmlo = createdMeds[4]; // Amlodipine 5mg
  const rxLanTotal = 30 * medAmlo.unitPrice;
  const rxLan = await prisma.prescription.create({
    data: {
      prescriptionCode: 'DT-TODAY-001',
      medicalRecordId: recLanToday.id,
      patientId: pLan.id,
      doctorId: docLong.id,
      notes: 'Uống đều mỗi sáng, theo dõi huyết áp tại nhà',
      allergyWarnings: [],
      totalAmount: rxLanTotal,
      status: 'PENDING_PAYMENT',
      items: [
        {
          id: crypto.randomUUID(),
          medicineId: medAmlo.id,
          medicineCode: medAmlo.code,
          medicineName: medAmlo.name,
          genericName: medAmlo.genericName,
          unit: medAmlo.unit,
          quantity: 30,
          dosage: '1 viên/ngày',
          frequency: 'Buổi sáng',
          durationDays: 30,
          instructions: 'Uống sau ăn sáng',
          unitPrice: medAmlo.unitPrice,
          lineTotal: rxLanTotal
        }
      ]
    }
  });

  // Unpaid/Pending Verification Invoices for Cashier demo
  const invLanHosp = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-001',
      patientId: pLan.id,
      appointmentId: apptLanToday.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: docLong.consultationFee + svcBiochem.unitPrice,
      insuranceDiscount: 0,
      totalAmount: docLong.consultationFee + svcBiochem.unitPrice,
      status: 'PENDING_VERIFICATION',
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Nội tổng quát - ${docLong.doctorCode}`,
          quantity: 1,
          unitPrice: docLong.consultationFee,
          lineTotal: docLong.consultationFee
        },
        {
          id: crypto.randomUUID(),
          serviceId: svcBiochem.id,
          medicineId: null,
          description: svcBiochem.name,
          quantity: 1,
          unitPrice: svcBiochem.unitPrice,
          lineTotal: svcBiochem.unitPrice
        }
      ]
    }
  });

  await prisma.payment.create({
    data: {
      paymentCode: 'TT-TODAY-001',
      invoiceId: invLanHosp.id,
      patientId: pLan.id,
      amount: invLanHosp.totalAmount,
      method: 'QR_TRANSFER',
      status: 'PENDING',
      qrReference: `ANTAM-${invLanHosp.invoiceCode}`,
      notes: 'Bệnh nhân vừa chuyển khoản QR, chờ điều dưỡng đối soát'
    }
  });

  await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-002',
      patientId: pLan.id,
      appointmentId: apptLanToday.id,
      prescriptionId: rxLan.id,
      invoiceType: 'PRESCRIPTION',
      subtotal: rxLanTotal,
      insuranceDiscount: 0,
      totalAmount: rxLanTotal,
      status: 'UNPAID',
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medAmlo.id,
          description: `${medAmlo.name} (30 ${medAmlo.unit})`,
          quantity: 30,
          unitPrice: medAmlo.unitPrice,
          lineTotal: rxLanTotal
        }
      ]
    }
  });

  // STT #2 for Doctor Long: Trần Văn Hùng (IN_PROGRESS)
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-002',
      patientId: pHung.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: schedLongTodayMorn,
      appointmentDate: toDateOnly(today),
      session: 'MORNING',
      queueNumber: 2,
      estimatedTime: computeEst('MORNING', 2),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'IN_PROGRESS',
      chiefComplaint: 'Kiểm tra đường huyết và tê bì bàn chân',
      checkedInAt: new Date(),
      startedAt: new Date(),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 130,
          bloodPressureDiastolic: 82,
          heartRate: 80,
          temperature: 36.6,
          spo2: 98,
          heightCm: 170,
          weightKg: 72,
          bmi: 24.9
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true
        },
        triageNotes: 'Bệnh nhân nhịn ăn sáng để xét nghiệm đường huyết',
        recordedAt: new Date().toISOString()
      }
    }
  });

  // STT #3 for Doctor Long: Lê Minh Anh (CHECKED_IN)
  const apptMinhAnhToday = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-003',
      patientId: pMinhAnh.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: schedLongTodayMorn,
      appointmentDate: toDateOnly(today),
      session: 'MORNING',
      queueNumber: 3,
      estimatedTime: computeEst('MORNING', 3),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DEPARTMENT',
      status: 'CHECKED_IN',
      chiefComplaint: 'Ho khan, rát họng nhẹ 2 ngày nay',
      checkedInAt: new Date(),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 115,
          bloodPressureDiastolic: 75,
          heartRate: 76,
          temperature: 37.3,
          spo2: 99,
          heightCm: 162,
          weightKg: 53,
          bmi: 20.2
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true,
          notes: 'CẢNH BÁO DỊ ỨNG PENICILLIN'
        },
        triageNotes: null,
        recordedAt: new Date().toISOString()
      }
    }
  });

  // Unpaid hospital consultation invoice for Lê Minh Anh so Patient Billing page has an unpaid item to demo QR!
  await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-003',
      patientId: pMinhAnh.id,
      appointmentId: apptMinhAnhToday.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: docLong.consultationFee,
      insuranceDiscount: 0,
      totalAmount: docLong.consultationFee,
      status: 'UNPAID',
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Nội tổng quát - ${docLong.doctorCode}`,
          quantity: 1,
          unitPrice: docLong.consultationFee,
          lineTotal: docLong.consultationFee
        }
      ]
    }
  });

  // STT #4 for Doctor Long: Võ Thị Ngọc Ánh (BOOKED)
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-004',
      patientId: outpatientPool[4].id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: schedLongTodayMorn,
      appointmentDate: toDateOnly(today),
      session: 'MORNING',
      queueNumber: 4,
      estimatedTime: computeEst('MORNING', 4),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DATE',
      status: 'BOOKED',
      chiefComplaint: 'Đau dạ dày khi đói'
    }
  });

  // Doctor Nguyên (Tim mạch, Phòng 305) today: STT #1 (BOOKED)
  const todayNguyenKey = `${docNguyen.id}|${today}|MORNING`;
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-005',
      patientId: outpatientPool[5].id,
      doctorId: docNguyen.id,
      departmentId: docNguyen.departmentId,
      scheduleId: scheduleMap.get(todayNguyenKey)!,
      appointmentDate: toDateOnly(today),
      session: 'MORNING',
      queueNumber: 1,
      estimatedTime: computeEst('MORNING', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'CHECKED_IN',
      chiefComplaint: 'Hồi hộp, nhịp tim nhanh khi gắng sức',
      checkedInAt: new Date()
    }
  });

  // Doctor Huy (Nhi khoa, Phòng 102) today: Phạm Quốc Bảo (8 tuổi, BOOKED)
  const todayHuyKey = `${docHuy.id}|${today}|MORNING`;
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-006',
      patientId: pBao.id,
      doctorId: docHuy.id,
      departmentId: docHuy.departmentId,
      scheduleId: scheduleMap.get(todayHuyKey)!,
      appointmentDate: toDateOnly(today),
      session: 'MORNING',
      queueNumber: 1,
      estimatedTime: computeEst('MORNING', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DEPARTMENT',
      status: 'BOOKED',
      chiefComplaint: 'Sốt 38.5°C, ho có đờm (Phạm Quốc Bảo - 8 tuổi)'
    }
  });

  // Also book an appointment for Lê Minh Anh tomorrow afternoon so upcoming list has multiple entries
  const tomorrowStr = addDays(today, 1);
  const tomorrowNguyenKey = `${docNguyen.id}|${tomorrowStr}|AFTERNOON`;
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TMR-001',
      patientId: pMinhAnh.id,
      doctorId: docNguyen.id,
      departmentId: docNguyen.departmentId,
      scheduleId: scheduleMap.get(tomorrowNguyenKey)!,
      appointmentDate: toDateOnly(tomorrowStr),
      session: 'AFTERNOON',
      queueNumber: 1,
      estimatedTime: computeEst('AFTERNOON', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'BOOKED',
      chiefComplaint: 'Đo điện tâm đồ kiểm tra định kỳ'
    }
  });
  doctorSessionCounters.set(tomorrowNguyenKey, 1);
  doctorSessionCounters.set(todayLongMorningKey, 4);
  doctorSessionCounters.set(todayNguyenKey, 1);
  doctorSessionCounters.set(todayHuyKey, 1);

  // 13b. Today's Afternoon & Cross-Department Appointments (Multi-scenario demo data)
  const docMinh = doctors[3];
  const docHa = doctors[4];
  const docTram = doctors[5];
  const docTung = doctors[6];

  const medAzith = createdMeds[3]; // Azithromycin 250mg
  const medMetformin = createdMeds[5]; // Metformin 850mg
  const medLosartan = createdMeds[11]; // Losartan 50mg
  const medCetirizine = createdMeds[12]; // Cetirizine 10mg
  const medEsomeprazole = createdMeds[13]; // Esomeprazole 40mg

  const todayLongAftKey = `${docLong.id}|${today}|AFTERNOON`;
  const schedLongTodayAft = scheduleMap.get(todayLongAftKey)!;

  // STT #1 Afternoon (Doctor Long): Phạm Hoàng Nam (CHECKED_IN, Penicillin + Loét dạ dày -> test TC-05 đỏ + vàng)
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-007',
      patientId: pNam.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: schedLongTodayAft,
      appointmentDate: toDateOnly(today),
      session: 'AFTERNOON',
      queueNumber: 1,
      estimatedTime: computeEst('AFTERNOON', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'CHECKED_IN',
      chiefComplaint: 'Đau thượng vị, ợ chua kèm sốt nhẹ 2 ngày',
      checkedInAt: new Date(),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 124,
          bloodPressureDiastolic: 78,
          heartRate: 76,
          temperature: 36.9,
          spo2: 99,
          heightCm: 172,
          weightKg: 68,
          bmi: 23.0
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true,
          notes: 'CẢNH BÁO: Dị ứng Penicillin + Loét dạ dày'
        },
        triageNotes: 'Bệnh nhân có tiền sử loét dạ dày, chú ý tránh NSAID',
        recordedAt: new Date().toISOString()
      }
    }
  });

  // STT #2 Afternoon (Doctor Long): Lương Quang Khải (WALK_IN ưu tiên, CHECKED_IN)
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-008',
      patientId: pKhai.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: schedLongTodayAft,
      appointmentDate: toDateOnly(today),
      session: 'AFTERNOON',
      queueNumber: 2,
      estimatedTime: computeEst('AFTERNOON', 2),
      bookingType: 'WALK_IN',
      bookingFlow: 'WALK_IN',
      isPriority: true,
      status: 'CHECKED_IN',
      chiefComplaint: 'Chóng mặt, huyết áp tăng vào buổi trưa',
      checkedInAt: new Date(),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 148,
          bloodPressureDiastolic: 90,
          heartRate: 84,
          temperature: 36.7,
          spo2: 97,
          heightCm: 165,
          weightKg: 64,
          bmi: 23.5
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true,
          notes: 'Ưu tiên người cao tuổi (trên 70 tuổi)'
        },
        triageNotes: 'Dị ứng Cephalosporin + Suy thận nặng',
        recordedAt: new Date().toISOString()
      }
    }
  });

  // STT #3 Afternoon (Doctor Long): Trương Gia Huy (BOOKED)
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-009',
      patientId: pGiaHuy.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: schedLongTodayAft,
      appointmentDate: toDateOnly(today),
      session: 'AFTERNOON',
      queueNumber: 3,
      estimatedTime: computeEst('AFTERNOON', 3),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DEPARTMENT',
      status: 'BOOKED',
      chiefComplaint: 'Khám định kỳ men gan & đường huyết'
    }
  });

  // STT #4 Afternoon (Doctor Long): Nguyễn Minh Thư (CANCELLED -> giữ STT #4)
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-010',
      patientId: pThu.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: schedLongTodayAft,
      appointmentDate: toDateOnly(today),
      session: 'AFTERNOON',
      queueNumber: 4,
      estimatedTime: computeEst('AFTERNOON', 4),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DATE',
      status: 'CANCELLED',
      cancelReason: 'Bệnh nhân đổi sang lịch tuần sau',
      chiefComplaint: 'Khó thở nhẹ khi thay đổi thời tiết'
    }
  });
  doctorSessionCounters.set(todayLongAftKey, 4);

  // Doctor Nguyên (Tim mạch) AFTERNOON: Trần Văn Hùng (COMPLETED + PAID Prescription ready to dispense!)
  const todayNguyenAftKey = `${docNguyen.id}|${today}|AFTERNOON`;
  const apptHungCardio = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-011',
      patientId: pHung.id,
      doctorId: docNguyen.id,
      departmentId: docNguyen.departmentId,
      scheduleId: scheduleMap.get(todayNguyenAftKey)!,
      appointmentDate: toDateOnly(today),
      session: 'AFTERNOON',
      queueNumber: 1,
      estimatedTime: computeEst('AFTERNOON', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'COMPLETED',
      chiefComplaint: 'Đau tức ngực nhẹ khi leo cầu thang',
      checkedInAt: new Date(Date.now() - 7200000),
      startedAt: new Date(Date.now() - 6000000),
      completedAt: new Date(Date.now() - 4800000),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 136,
          bloodPressureDiastolic: 84,
          heartRate: 82,
          temperature: 36.7,
          spo2: 98,
          heightCm: 170,
          weightKg: 72,
          bmi: 24.9
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true
        },
        triageNotes: null,
        recordedAt: new Date(Date.now() - 6800000).toISOString()
      }
    }
  });
  doctorSessionCounters.set(todayNguyenAftKey, 1);

  const recHungCardio = await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-TODAY-002',
      appointmentId: apptHungCardio.id,
      patientId: pHung.id,
      doctorId: docNguyen.id,
      symptoms: 'Tức ngực thoáng qua khi gắng sức, không khó thở khi nghỉ',
      diagnosis: 'Theo dõi thiếu máu cơ tim cục bộ mạn ổn định',
      icdCode: 'I20.9',
      clinicalNotes: 'Nhịp tim đều 82 l/p, chưa ghi nhận tiếng thổi bệnh lý',
      treatmentPlan: 'Kiểm soát huyết áp, uống thuốc đều và hạn chế vận động mạnh',
      specialtyResults: {
        examFindings: 'ECG nhịp xoang 82 l/p, ST chênh nhẹ không đặc hiệu',
        labOrders: [
          {
            serviceId: svcEcg.id,
            testName: svcEcg.name,
            status: 'COMPLETED',
            result: 'Nhịp xoang đều 82 chu kỳ/phút',
            normalRange: '60 - 100 chu kỳ/phút'
          }
        ]
      },
      status: 'PUBLISHED',
      publishedAt: new Date(Date.now() - 4600000)
    }
  });

  const rxHungTotal = 30 * medAmlo.unitPrice;
  const rxHung = await prisma.prescription.create({
    data: {
      prescriptionCode: 'DT-TODAY-002',
      medicalRecordId: recHungCardio.id,
      patientId: pHung.id,
      doctorId: docNguyen.id,
      notes: 'Uống cố định vào buổi sáng, tái khám sau 30 ngày',
      allergyWarnings: [],
      totalAmount: rxHungTotal,
      status: 'PAID',
      items: [
        {
          id: crypto.randomUUID(),
          medicineId: medAmlo.id,
          medicineCode: medAmlo.code,
          medicineName: medAmlo.name,
          genericName: medAmlo.genericName,
          unit: medAmlo.unit,
          quantity: 30,
          dosage: '1 viên/ngày',
          frequency: 'Buổi sáng',
          durationDays: 30,
          instructions: 'Uống sau ăn sáng',
          unitPrice: medAmlo.unitPrice,
          lineTotal: rxHungTotal
        }
      ]
    }
  });

  const hungHospTotal = docNguyen.consultationFee + svcEcg.unitPrice;
  const invHungHosp = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-004',
      patientId: pHung.id,
      appointmentId: apptHungCardio.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: hungHospTotal,
      insuranceDiscount: 0,
      totalAmount: hungHospTotal,
      status: 'PAID',
      paidAt: new Date(Date.now() - 4000000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Tim mạch - ${docNguyen.doctorCode}`,
          quantity: 1,
          unitPrice: docNguyen.consultationFee,
          lineTotal: docNguyen.consultationFee
        },
        {
          id: crypto.randomUUID(),
          serviceId: svcEcg.id,
          medicineId: null,
          description: svcEcg.name,
          quantity: 1,
          unitPrice: svcEcg.unitPrice,
          lineTotal: svcEcg.unitPrice
        }
      ]
    }
  });

  await prisma.payment.create({
    data: {
      paymentCode: 'TT-TODAY-002',
      invoiceId: invHungHosp.id,
      patientId: pHung.id,
      amount: hungHospTotal,
      method: 'QR_TRANSFER',
      status: 'CONFIRMED',
      qrReference: `ANTAM-${invHungHosp.invoiceCode}`,
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 4000000)
    }
  });

  const invHungRx = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-005',
      patientId: pHung.id,
      appointmentId: apptHungCardio.id,
      prescriptionId: rxHung.id,
      invoiceType: 'PRESCRIPTION',
      subtotal: rxHungTotal,
      insuranceDiscount: 0,
      totalAmount: rxHungTotal,
      status: 'PAID',
      paidAt: new Date(Date.now() - 3800000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medAmlo.id,
          description: `${medAmlo.name} (30 ${medAmlo.unit})`,
          quantity: 30,
          unitPrice: medAmlo.unitPrice,
          lineTotal: rxHungTotal
        }
      ]
    }
  });

  await prisma.payment.create({
    data: {
      paymentCode: 'TT-TODAY-003',
      invoiceId: invHungRx.id,
      patientId: pHung.id,
      amount: rxHungTotal,
      method: 'COUNTER_CASH',
      status: 'CONFIRMED',
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 3800000)
    }
  });

  // Doctor Minh (Ngoại khoa) MORNING: Đỗ Minh Khang (COMPLETED + BHYT discount + PAID Prescription ready to dispense)
  const todayMinhMornKey = `${docMinh.id}|${today}|MORNING`;
  const apptKhangSurg = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-012',
      patientId: outpatientPool[5].id,
      doctorId: docMinh.id,
      departmentId: docMinh.departmentId,
      scheduleId: scheduleMap.get(todayMinhMornKey)!,
      appointmentDate: toDateOnly(today),
      session: 'MORNING',
      queueNumber: 1,
      estimatedTime: computeEst('MORNING', 1),
      bookingType: 'WALK_IN',
      bookingFlow: 'WALK_IN',
      status: 'COMPLETED',
      chiefComplaint: 'Thay băng & cắt chỉ vết thương bàn tay phải',
      checkedInAt: new Date(Date.now() - 5400000),
      startedAt: new Date(Date.now() - 4500000),
      completedAt: new Date(Date.now() - 3600000),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 120,
          bloodPressureDiastolic: 80,
          heartRate: 72,
          temperature: 36.6,
          spo2: 99,
          heightCm: 171,
          weightKg: 66,
          bmi: 22.6
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true
        },
        triageNotes: null,
        recordedAt: new Date(Date.now() - 5200000).toISOString()
      }
    }
  });
  doctorSessionCounters.set(todayMinhMornKey, 1);

  const recKhangSurg = await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-TODAY-003',
      appointmentId: apptKhangSurg.id,
      patientId: outpatientPool[5].id,
      doctorId: docMinh.id,
      symptoms: 'Vết thương mu bàn tay phải ngày thứ 7 khô ráo, không sưng nề',
      diagnosis: 'Vết thương nông bàn tay phải ổn định sau cắt chỉ',
      icdCode: 'S61.0',
      clinicalNotes: 'Đã cắt chỉ hoàn toàn, mép vết thương liền tốt',
      treatmentPlan: 'Giữ khô 24 giờ, uống thuốc giảm đau nhẹ nếu căng tức',
      specialtyResults: {
        examFindings: 'Không tụ dịch, không mủ',
        labOrders: [
          {
            serviceId: svcWoundCare.id,
            testName: svcWoundCare.name,
            status: 'COMPLETED',
            result: 'Hoàn tất thay băng & cắt chỉ vô khuẩn'
          }
        ],
        admission: {
          required: true,
          status: 'PENDING',
          departmentId: deptNgoai.id,
          departmentName: deptNgoai.name,
          priority: 'NORMAL',
          reason: 'Nhập viện theo dõi vết thương bàn tay phải & thay băng vô khuẩn hằng ngày.',
          requestedAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
          requestedByDoctorId: docMinh.id,
          requestedByDoctorName: 'BS. Phạm Văn Minh'
        }
      },
      status: 'PUBLISHED',
      publishedAt: new Date(Date.now() - 3400000)
    }
  });

  const rxKhangTotal = 15 * medPara.unitPrice + 10 * medVitC.unitPrice;
  const rxKhang = await prisma.prescription.create({
    data: {
      prescriptionCode: 'DT-TODAY-003',
      medicalRecordId: recKhangSurg.id,
      patientId: outpatientPool[5].id,
      doctorId: docMinh.id,
      notes: 'Uống khi đau nhẹ, giữ vết thương sạch',
      allergyWarnings: [],
      totalAmount: rxKhangTotal,
      status: 'PAID',
      items: [
        {
          id: crypto.randomUUID(),
          medicineId: medPara.id,
          medicineCode: medPara.code,
          medicineName: medPara.name,
          genericName: medPara.genericName,
          unit: medPara.unit,
          quantity: 15,
          dosage: '1 viên/lần',
          frequency: 'Khi đau, tối đa 3 lần/ngày',
          durationDays: 5,
          instructions: 'Uống sau ăn',
          unitPrice: medPara.unitPrice,
          lineTotal: 15 * medPara.unitPrice
        },
        {
          id: crypto.randomUUID(),
          medicineId: medVitC.id,
          medicineCode: medVitC.code,
          medicineName: medVitC.name,
          genericName: medVitC.genericName,
          unit: medVitC.unit,
          quantity: 10,
          dosage: '1 viên/ngày',
          frequency: 'Buổi sáng',
          durationDays: 10,
          instructions: 'Pha với 200ml nước',
          unitPrice: medVitC.unitPrice,
          lineTotal: 10 * medVitC.unitPrice
        }
      ]
    }
  });

  const khangHospSubtotal = docMinh.consultationFee + svcWoundCare.unitPrice;
  const khangHospDiscount = 60000;
  const invKhangHosp = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-006',
      patientId: outpatientPool[5].id,
      appointmentId: apptKhangSurg.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: khangHospSubtotal,
      insuranceDiscount: khangHospDiscount,
      totalAmount: khangHospSubtotal - khangHospDiscount,
      status: 'PAID',
      paidAt: new Date(Date.now() - 3000000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Ngoại khoa - ${docMinh.doctorCode}`,
          quantity: 1,
          unitPrice: docMinh.consultationFee,
          lineTotal: docMinh.consultationFee
        },
        {
          id: crypto.randomUUID(),
          serviceId: svcWoundCare.id,
          medicineId: null,
          description: svcWoundCare.name,
          quantity: 1,
          unitPrice: svcWoundCare.unitPrice,
          lineTotal: svcWoundCare.unitPrice
        }
      ]
    }
  });

  await prisma.payment.create({
    data: {
      paymentCode: 'TT-TODAY-004',
      invoiceId: invKhangHosp.id,
      patientId: outpatientPool[5].id,
      amount: invKhangHosp.totalAmount,
      method: 'COUNTER_CASH',
      status: 'CONFIRMED',
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 3000000)
    }
  });

  const khangRxDiscount = 8500;
  const invKhangRx = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-007',
      patientId: outpatientPool[5].id,
      appointmentId: apptKhangSurg.id,
      prescriptionId: rxKhang.id,
      invoiceType: 'PRESCRIPTION',
      subtotal: rxKhangTotal,
      insuranceDiscount: khangRxDiscount,
      totalAmount: rxKhangTotal - khangRxDiscount,
      status: 'PAID',
      paidAt: new Date(Date.now() - 2900000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medPara.id,
          description: `${medPara.name} (15 ${medPara.unit})`,
          quantity: 15,
          unitPrice: medPara.unitPrice,
          lineTotal: 15 * medPara.unitPrice
        },
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medVitC.id,
          description: `${medVitC.name} (10 ${medVitC.unit})`,
          quantity: 10,
          unitPrice: medVitC.unitPrice,
          lineTotal: 10 * medVitC.unitPrice
        }
      ]
    }
  });

  await prisma.payment.create({
    data: {
      paymentCode: 'TT-TODAY-005',
      invoiceId: invKhangRx.id,
      patientId: outpatientPool[5].id,
      amount: invKhangRx.totalAmount,
      method: 'QR_TRANSFER',
      status: 'CONFIRMED',
      qrReference: `ANTAM-${invKhangRx.invoiceCode}`,
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 2900000)
    }
  });

  // Doctor Hà (Sản & Nhi) MORNING: Đoàn Thị Mỹ Duyên (IN_PROGRESS + DRAFT MedicalRecord)
  const todayHaMornKey = `${docHa.id}|${today}|MORNING`;
  const apptDuyenDraft = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-013',
      patientId: pDuyen.id,
      doctorId: docHa.id,
      departmentId: docHa.departmentId,
      scheduleId: scheduleMap.get(todayHaMornKey)!,
      appointmentDate: toDateOnly(today),
      session: 'MORNING',
      queueNumber: 1,
      estimatedTime: computeEst('MORNING', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'IN_PROGRESS',
      chiefComplaint: 'Khám thai định kỳ tuần 16 & tư vấn bổ sung vi chất',
      checkedInAt: new Date(Date.now() - 1800000),
      startedAt: new Date(Date.now() - 900000),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 112,
          bloodPressureDiastolic: 70,
          heartRate: 78,
          temperature: 36.7,
          spo2: 99,
          heightCm: 160,
          weightKg: 54,
          bmi: 21.1
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true
        },
        triageNotes: null,
        recordedAt: new Date(Date.now() - 1500000).toISOString()
      }
    }
  });
  doctorSessionCounters.set(todayHaMornKey, 1);

  await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-TODAY-004',
      appointmentId: apptDuyenDraft.id,
      patientId: pDuyen.id,
      doctorId: docHa.id,
      symptoms: 'Thai phụ tỉnh táo, ăn ngủ bình thường, không phù chân',
      diagnosis: 'Thai 16 tuần phát triển bình thường (Bản nháp chờ siêu âm)',
      icdCode: 'Z34.0',
      clinicalNotes: 'Đang chờ kết quả siêu âm bổ sung trước khi công bố',
      treatmentPlan: 'Bổ sung sắt, acid folic và Vitamin C',
      specialtyResults: { examFindings: 'Tim thai 148 l/p đều rõ', labOrders: [] },
      status: 'DRAFT'
    }
  });

  // Doctor Trâm (Da liễu) AFTERNOON: Lý Mỹ Linh (CHECKED_IN)
  const todayTramAftKey = `${docTram.id}|${today}|AFTERNOON`;
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-014',
      patientId: outpatientPool[9].id,
      doctorId: docTram.id,
      departmentId: docTram.departmentId,
      scheduleId: scheduleMap.get(todayTramAftKey)!,
      appointmentDate: toDateOnly(today),
      session: 'AFTERNOON',
      queueNumber: 1,
      estimatedTime: computeEst('AFTERNOON', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DEPARTMENT',
      status: 'CHECKED_IN',
      chiefComplaint: 'Nổi mẩn đỏ ngứa vùng cánh tay 3 ngày',
      checkedInAt: new Date(),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 114,
          bloodPressureDiastolic: 74,
          heartRate: 75,
          temperature: 36.8,
          spo2: 99,
          heightCm: 159,
          weightKg: 51,
          bmi: 20.2
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true
        },
        triageNotes: null,
        recordedAt: new Date().toISOString()
      }
    }
  });
  doctorSessionCounters.set(todayTramAftKey, 1);

  // Doctor Tùng (Tai Mũi Họng) AFTERNOON: Huỳnh Tấn Phát (COMPLETED + PENDING_VERIFICATION QR & UNPAID Rx)
  const todayTungAftKey = `${docTung.id}|${today}|AFTERNOON`;
  const apptPhatEnt = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-015',
      patientId: outpatientPool[6].id,
      doctorId: docTung.id,
      departmentId: docTung.departmentId,
      scheduleId: scheduleMap.get(todayTungAftKey)!,
      appointmentDate: toDateOnly(today),
      session: 'AFTERNOON',
      queueNumber: 1,
      estimatedTime: computeEst('AFTERNOON', 1),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'COMPLETED',
      chiefComplaint: 'Nghẹt mũi kéo dài, đau vùng xoang trán',
      checkedInAt: new Date(Date.now() - 4200000),
      startedAt: new Date(Date.now() - 3600000),
      completedAt: new Date(Date.now() - 2700000),
      triageData: {
        id: crypto.randomUUID(),
        nurseId: nurseMai.id,
        nurseName: 'ĐD. Phạm Thị Mai',
        vitals: {
          bloodPressureSystolic: 122,
          bloodPressureDiastolic: 78,
          heartRate: 80,
          temperature: 37.5,
          spo2: 98,
          heightCm: 169,
          weightKg: 63,
          bmi: 22.1
        },
        checklistData: {
          bhytVerified: true,
          identityVerified: true,
          allergyScreened: true,
          consentSigned: true
        },
        triageNotes: null,
        recordedAt: new Date(Date.now() - 4000000).toISOString()
      }
    }
  });
  doctorSessionCounters.set(todayTungAftKey, 1);

  const recPhatEnt = await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-TODAY-005',
      appointmentId: apptPhatEnt.id,
      patientId: outpatientPool[6].id,
      doctorId: docTung.id,
      symptoms: 'Nghẹt mũi 2 bên, dịch nhầy đục, đau nhức hốc mũi',
      diagnosis: 'Viêm xoang cấp tính',
      icdCode: 'J01.9',
      clinicalNotes: 'Nội soi mũi xoang thấy niêm mạc cuốn mũi phù nề, khe giữa có dịch',
      treatmentPlan: 'Kháng sinh 6 ngày, kháng histamin và rửa mũi nước muối sinh lý',
      specialtyResults: {
        examFindings: 'Vách ngăn thẳng, họng đỏ nhẹ',
        labOrders: [
          {
            serviceId: svcEntEndo.id,
            testName: svcEntEndo.name,
            status: 'COMPLETED',
            result: 'Phù nề niêm mạc khe giữa hai bên'
          }
        ]
      },
      status: 'PUBLISHED',
      publishedAt: new Date(Date.now() - 2500000)
    }
  });

  const rxPhatTotal = 6 * medAzith.unitPrice + 10 * medCetirizine.unitPrice;
  const rxPhat = await prisma.prescription.create({
    data: {
      prescriptionCode: 'DT-TODAY-004',
      medicalRecordId: recPhatEnt.id,
      patientId: outpatientPool[6].id,
      doctorId: docTung.id,
      notes: 'Uống đủ liều kháng sinh, tránh lạnh',
      allergyWarnings: [],
      totalAmount: rxPhatTotal,
      status: 'PENDING_PAYMENT',
      items: [
        {
          id: crypto.randomUUID(),
          medicineId: medAzith.id,
          medicineCode: medAzith.code,
          medicineName: medAzith.name,
          genericName: medAzith.genericName,
          unit: medAzith.unit,
          quantity: 6,
          dosage: '1 viên/ngày',
          frequency: 'Buổi sáng',
          durationDays: 6,
          instructions: 'Uống trước ăn 1 giờ hoặc sau ăn 2 giờ',
          unitPrice: medAzith.unitPrice,
          lineTotal: 6 * medAzith.unitPrice
        },
        {
          id: crypto.randomUUID(),
          medicineId: medCetirizine.id,
          medicineCode: medCetirizine.code,
          medicineName: medCetirizine.name,
          genericName: medCetirizine.genericName,
          unit: medCetirizine.unit,
          quantity: 10,
          dosage: '1 viên/ngày',
          frequency: 'Buổi tối',
          durationDays: 10,
          instructions: 'Uống trước khi ngủ',
          unitPrice: medCetirizine.unitPrice,
          lineTotal: 10 * medCetirizine.unitPrice
        }
      ]
    }
  });

  const phatHospTotal = docTung.consultationFee + svcEntEndo.unitPrice;
  const invPhatHosp = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-008',
      patientId: outpatientPool[6].id,
      appointmentId: apptPhatEnt.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: phatHospTotal,
      insuranceDiscount: 0,
      totalAmount: phatHospTotal,
      status: 'PENDING_VERIFICATION',
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Tai Mũi Họng - ${docTung.doctorCode}`,
          quantity: 1,
          unitPrice: docTung.consultationFee,
          lineTotal: docTung.consultationFee
        },
        {
          id: crypto.randomUUID(),
          serviceId: svcEntEndo.id,
          medicineId: null,
          description: svcEntEndo.name,
          quantity: 1,
          unitPrice: svcEntEndo.unitPrice,
          lineTotal: svcEntEndo.unitPrice
        }
      ]
    }
  });

  await prisma.payment.create({
    data: {
      paymentCode: 'TT-TODAY-006',
      invoiceId: invPhatHosp.id,
      patientId: outpatientPool[6].id,
      amount: phatHospTotal,
      method: 'QR_TRANSFER',
      status: 'PENDING',
      qrReference: `ANTAM-${invPhatHosp.invoiceCode}`,
      notes: 'Chờ điều dưỡng kiểm tra giao dịch QR'
    }
  });

  await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-TODAY-009',
      patientId: outpatientPool[6].id,
      appointmentId: apptPhatEnt.id,
      prescriptionId: rxPhat.id,
      invoiceType: 'PRESCRIPTION',
      subtotal: rxPhatTotal,
      insuranceDiscount: 0,
      totalAmount: rxPhatTotal,
      status: 'UNPAID',
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medAzith.id,
          description: `${medAzith.name} (6 ${medAzith.unit})`,
          quantity: 6,
          unitPrice: medAzith.unitPrice,
          lineTotal: 6 * medAzith.unitPrice
        },
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medCetirizine.id,
          description: `${medCetirizine.name} (10 ${medCetirizine.unit})`,
          quantity: 10,
          unitPrice: medCetirizine.unitPrice,
          lineTotal: 10 * medCetirizine.unitPrice
        }
      ]
    }
  });

  // Doctor Huy (Nhi khoa): Phạm Quốc Bảo tái khám NGÀY MAI buổi chiều (FOLLOW_UP, BOOKED).
  // Không đặt cùng ngày với lượt khám sáng nay: 1 bệnh nhân chỉ có 1 lịch hiệu lực / bác sĩ / ngày.
  const followUpDate = addDays(today, 1);
  const todayHuyAftKey = `${docHuy.id}|${followUpDate}|AFTERNOON`;
  const baoFollowUpStt = (doctorSessionCounters.get(todayHuyAftKey) || 0) + 1;
  await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-TODAY-016',
      patientId: pBao.id,
      doctorId: docHuy.id,
      departmentId: docHuy.departmentId,
      scheduleId: scheduleMap.get(todayHuyAftKey)!,
      appointmentDate: toDateOnly(followUpDate),
      session: 'AFTERNOON',
      queueNumber: baoFollowUpStt,
      estimatedTime: computeEst('AFTERNOON', baoFollowUpStt),
      bookingType: 'FOLLOW_UP',
      bookingFlow: 'FOLLOW_UP',
      status: 'BOOKED',
      chiefComplaint: 'Tái khám đánh giá đáp ứng điều trị hô hấp'
    }
  });
  doctorSessionCounters.set(todayHuyAftKey, baoFollowUpStt);

  // 13c. Historical Medical Records (2-3 days ago) for rich Patient History & Admin lookup
  const twoDaysAgoStr = addDays(today, -2);
  const threeDaysAgoStr = addDays(today, -3);

  // Visit 2 days ago: Phạm Hoàng Nam + BS. Hoàng Minh Long (AFTERNOON)
  const namHistKey = `${docLong.id}|${twoDaysAgoStr}|AFTERNOON`;
  const namHistStt = (doctorSessionCounters.get(namHistKey) || 0) + 1;
  doctorSessionCounters.set(namHistKey, namHistStt);
  const namPastAppt = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-2026-0002',
      patientId: pNam.id,
      doctorId: docLong.id,
      departmentId: docLong.departmentId,
      scheduleId: scheduleMap.get(namHistKey)!,
      appointmentDate: toDateOnly(twoDaysAgoStr),
      session: 'AFTERNOON',
      queueNumber: namHistStt,
      estimatedTime: computeEst('AFTERNOON', namHistStt),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'COMPLETED',
      chiefComplaint: 'Đau rát thượng vị, buồn nôn sau ăn',
      checkedInAt: new Date(Date.now() - 2 * 86400000),
      startedAt: new Date(Date.now() - 2 * 86400000 + 600000),
      completedAt: new Date(Date.now() - 2 * 86400000 + 1800000)
    }
  });
  const namRecord = await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-2026-0002',
      appointmentId: namPastAppt.id,
      patientId: pNam.id,
      doctorId: docLong.id,
      symptoms: 'Đau tức vùng thượng vị, ợ hơi',
      diagnosis: 'Viêm dạ dày tá tràng mạn ổn định',
      icdCode: 'K29.5',
      clinicalNotes: 'Bệnh nhân dị ứng Penicillin, tránh kê kháng sinh Beta-lactam và NSAID',
      treatmentPlan: 'Duy trì Esomeprazole 14 ngày',
      specialtyResults: {
        examFindings: 'Ấn đau nhẹ thượng vị, bụng mềm',
        labOrders: [
          {
            serviceId: svcUrine.id,
            testName: svcUrine.name,
            status: 'COMPLETED',
            result: 'Các chỉ số nước tiểu bình thường'
          }
        ],
        admission: {
          required: true,
          status: 'PENDING',
          departmentId: deptNoi.id,
          departmentName: deptNoi.name,
          priority: 'URGENT',
          reason: 'Theo dõi đau thượng vị cấp tái phát, cần nhập viện điều trị nội khoa.',
          requestedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
          requestedByDoctorId: docLong.id,
          requestedByDoctorName: 'BS. Hoàng Minh Long'
        }
      },
      status: 'PUBLISHED',
      publishedAt: new Date(Date.now() - 2 * 86400000 + 2400000)
    }
  });
  const namRxTotal = 14 * medEsomeprazole.unitPrice;
  const namRx = await prisma.prescription.create({
    data: {
      prescriptionCode: 'DT-2026-0002',
      medicalRecordId: namRecord.id,
      patientId: pNam.id,
      doctorId: docLong.id,
      notes: 'Uống trước ăn sáng 30 phút',
      allergyWarnings: [],
      totalAmount: namRxTotal,
      status: 'DISPENSED',
      dispensedByNurseId: nurseMai.id,
      dispensedAt: new Date(Date.now() - 2 * 86400000 + 3600000),
      items: [
        {
          id: crypto.randomUUID(),
          medicineId: medEsomeprazole.id,
          medicineCode: medEsomeprazole.code,
          medicineName: medEsomeprazole.name,
          genericName: medEsomeprazole.genericName,
          unit: medEsomeprazole.unit,
          quantity: 14,
          dosage: '1 viên/ngày',
          frequency: 'Buổi sáng',
          durationDays: 14,
          instructions: 'Uống trước ăn sáng 30 phút',
          unitPrice: medEsomeprazole.unitPrice,
          lineTotal: namRxTotal
        }
      ]
    }
  });
  const invNamHosp = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-2026-0003',
      patientId: pNam.id,
      appointmentId: namPastAppt.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: docLong.consultationFee + svcUrine.unitPrice,
      insuranceDiscount: 0,
      totalAmount: docLong.consultationFee + svcUrine.unitPrice,
      status: 'PAID',
      paidAt: new Date(Date.now() - 2 * 86400000 + 3000000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Nội tổng quát - ${docLong.doctorCode}`,
          quantity: 1,
          unitPrice: docLong.consultationFee,
          lineTotal: docLong.consultationFee
        },
        {
          id: crypto.randomUUID(),
          serviceId: svcUrine.id,
          medicineId: null,
          description: svcUrine.name,
          quantity: 1,
          unitPrice: svcUrine.unitPrice,
          lineTotal: svcUrine.unitPrice
        }
      ]
    }
  });
  await prisma.payment.create({
    data: {
      paymentCode: 'TT-2026-0003',
      invoiceId: invNamHosp.id,
      patientId: pNam.id,
      amount: invNamHosp.totalAmount,
      method: 'QR_TRANSFER',
      status: 'CONFIRMED',
      qrReference: `ANTAM-${invNamHosp.invoiceCode}`,
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 2 * 86400000 + 3000000)
    }
  });
  const invNamRx = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-2026-0004',
      patientId: pNam.id,
      appointmentId: namPastAppt.id,
      prescriptionId: namRx.id,
      invoiceType: 'PRESCRIPTION',
      subtotal: namRxTotal,
      insuranceDiscount: 0,
      totalAmount: namRxTotal,
      status: 'PAID',
      paidAt: new Date(Date.now() - 2 * 86400000 + 3200000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medEsomeprazole.id,
          description: `${medEsomeprazole.name} (14 ${medEsomeprazole.unit})`,
          quantity: 14,
          unitPrice: medEsomeprazole.unitPrice,
          lineTotal: namRxTotal
        }
      ]
    }
  });
  await prisma.payment.create({
    data: {
      paymentCode: 'TT-2026-0004',
      invoiceId: invNamRx.id,
      patientId: pNam.id,
      amount: namRxTotal,
      method: 'COUNTER_CASH',
      status: 'CONFIRMED',
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 2 * 86400000 + 3200000)
    }
  });

  // Visit 2 days ago: Nguyễn Minh Thư + BS. Đặng Bảo Trâm (MORNING)
  const thuHistKey = `${docTram.id}|${twoDaysAgoStr}|MORNING`;
  const thuHistStt = (doctorSessionCounters.get(thuHistKey) || 0) + 1;
  doctorSessionCounters.set(thuHistKey, thuHistStt);
  const thuPastAppt = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-2026-0003',
      patientId: pThu.id,
      doctorId: docTram.id,
      departmentId: docTram.departmentId,
      scheduleId: scheduleMap.get(thuHistKey)!,
      appointmentDate: toDateOnly(twoDaysAgoStr),
      session: 'MORNING',
      queueNumber: thuHistStt,
      estimatedTime: computeEst('MORNING', thuHistStt),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DEPARTMENT',
      status: 'COMPLETED',
      chiefComplaint: 'Viêm da dị ứng theo mùa vùng cổ tay',
      checkedInAt: new Date(Date.now() - 2 * 86400000),
      startedAt: new Date(Date.now() - 2 * 86400000 + 600000),
      completedAt: new Date(Date.now() - 2 * 86400000 + 1800000)
    }
  });
  const thuRecord = await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-2026-0003',
      appointmentId: thuPastAppt.id,
      patientId: pThu.id,
      doctorId: docTram.id,
      symptoms: 'Ngứa rát vùng cổ tay hai bên, da khô nhẹ',
      diagnosis: 'Viêm da cơ địa mức độ nhẹ',
      icdCode: 'L20.9',
      clinicalNotes: 'Không bội nhiễm, tránh xà phòng kiềm mạnh',
      treatmentPlan: 'Dùng Cetirizine 10 ngày và dưỡng ẩm',
      specialtyResults: { examFindings: 'Mảng hồng ban rải rác cổ tay', labOrders: [] },
      status: 'PUBLISHED',
      publishedAt: new Date(Date.now() - 2 * 86400000 + 2100000)
    }
  });
  const thuRxTotal = 10 * medCetirizine.unitPrice;
  const thuRx = await prisma.prescription.create({
    data: {
      prescriptionCode: 'DT-2026-0003',
      medicalRecordId: thuRecord.id,
      patientId: pThu.id,
      doctorId: docTram.id,
      notes: 'Uống buổi tối nếu ngứa',
      allergyWarnings: [],
      totalAmount: thuRxTotal,
      status: 'DISPENSED',
      dispensedByNurseId: nurseMai.id,
      dispensedAt: new Date(Date.now() - 2 * 86400000 + 3000000),
      items: [
        {
          id: crypto.randomUUID(),
          medicineId: medCetirizine.id,
          medicineCode: medCetirizine.code,
          medicineName: medCetirizine.name,
          genericName: medCetirizine.genericName,
          unit: medCetirizine.unit,
          quantity: 10,
          dosage: '1 viên/ngày',
          frequency: 'Buổi tối',
          durationDays: 10,
          instructions: 'Uống sau ăn tối',
          unitPrice: medCetirizine.unitPrice,
          lineTotal: thuRxTotal
        }
      ]
    }
  });
  const invThuHosp = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-2026-0005',
      patientId: pThu.id,
      appointmentId: thuPastAppt.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: docTram.consultationFee,
      insuranceDiscount: 0,
      totalAmount: docTram.consultationFee,
      status: 'PAID',
      paidAt: new Date(Date.now() - 2 * 86400000 + 2600000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Da liễu - ${docTram.doctorCode}`,
          quantity: 1,
          unitPrice: docTram.consultationFee,
          lineTotal: docTram.consultationFee
        }
      ]
    }
  });
  await prisma.payment.create({
    data: {
      paymentCode: 'TT-2026-0005',
      invoiceId: invThuHosp.id,
      patientId: pThu.id,
      amount: docTram.consultationFee,
      method: 'COUNTER_CASH',
      status: 'CONFIRMED',
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 2 * 86400000 + 2600000)
    }
  });
  const invThuRx = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-2026-0006',
      patientId: pThu.id,
      appointmentId: thuPastAppt.id,
      prescriptionId: thuRx.id,
      invoiceType: 'PRESCRIPTION',
      subtotal: thuRxTotal,
      insuranceDiscount: 0,
      totalAmount: thuRxTotal,
      status: 'PAID',
      paidAt: new Date(Date.now() - 2 * 86400000 + 2800000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medCetirizine.id,
          description: `${medCetirizine.name} (10 ${medCetirizine.unit})`,
          quantity: 10,
          unitPrice: medCetirizine.unitPrice,
          lineTotal: thuRxTotal
        }
      ]
    }
  });
  await prisma.payment.create({
    data: {
      paymentCode: 'TT-2026-0006',
      invoiceId: invThuRx.id,
      patientId: pThu.id,
      amount: thuRxTotal,
      method: 'QR_TRANSFER',
      status: 'CONFIRMED',
      qrReference: `ANTAM-${invThuRx.invoiceCode}`,
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 2 * 86400000 + 2800000)
    }
  });

  // Visit 3 days ago: Trương Gia Huy + BS. Trần Thảo Nguyên (MORNING)
  const huyHistKey = `${docNguyen.id}|${threeDaysAgoStr}|MORNING`;
  const huyHistStt = (doctorSessionCounters.get(huyHistKey) || 0) + 1;
  doctorSessionCounters.set(huyHistKey, huyHistStt);
  const huyPastAppt = await prisma.appointment.create({
    data: {
      appointmentCode: 'LH-2026-0004',
      patientId: pGiaHuy.id,
      doctorId: docNguyen.id,
      departmentId: docNguyen.departmentId,
      scheduleId: scheduleMap.get(huyHistKey)!,
      appointmentDate: toDateOnly(threeDaysAgoStr),
      session: 'MORNING',
      queueNumber: huyHistStt,
      estimatedTime: computeEst('MORNING', huyHistStt),
      bookingType: 'ONLINE',
      bookingFlow: 'BY_DOCTOR',
      status: 'COMPLETED',
      chiefComplaint: 'Kiểm tra siêu âm tim định kỳ & đường huyết',
      checkedInAt: new Date(Date.now() - 3 * 86400000),
      startedAt: new Date(Date.now() - 3 * 86400000 + 600000),
      completedAt: new Date(Date.now() - 3 * 86400000 + 2400000)
    }
  });
  const huyRecord = await prisma.medicalRecord.create({
    data: {
      recordCode: 'HS-2026-0004',
      appointmentId: huyPastAppt.id,
      patientId: pGiaHuy.id,
      doctorId: docNguyen.id,
      symptoms: 'Không đau ngực, kiểm tra sức khỏe định kỳ bệnh nền',
      diagnosis: 'Tăng huyết áp kèm đái tháo đường type 2 ổn định',
      icdCode: 'I10',
      clinicalNotes: 'Siêu âm tim EF 62%, chức năng tâm thu thất trái bảo tồn',
      treatmentPlan: 'Duy trì Losartan và Metformin hằng ngày, tránh Paracetamol liều cao',
      specialtyResults: {
        examFindings: 'EF 62%, không tràn dịch màng ngoài tim',
        labOrders: [
          {
            serviceId: svcEcho.id,
            testName: svcEcho.name,
            status: 'COMPLETED',
            result: 'EF 62%, van tim đóng mở bình thường',
            normalRange: 'EF >= 55%'
          }
        ]
      },
      status: 'PUBLISHED',
      publishedAt: new Date(Date.now() - 3 * 86400000 + 2700000)
    }
  });
  const huyRxTotal = 30 * medLosartan.unitPrice + 30 * medMetformin.unitPrice;
  const huyRx = await prisma.prescription.create({
    data: {
      prescriptionCode: 'DT-2026-0004',
      medicalRecordId: huyRecord.id,
      patientId: pGiaHuy.id,
      doctorId: docNguyen.id,
      notes: 'Uống đều đặn mỗi ngày, kiêng rượu bia',
      allergyWarnings: [],
      totalAmount: huyRxTotal,
      status: 'DISPENSED',
      dispensedByNurseId: nurseMai.id,
      dispensedAt: new Date(Date.now() - 3 * 86400000 + 3600000),
      items: [
        {
          id: crypto.randomUUID(),
          medicineId: medLosartan.id,
          medicineCode: medLosartan.code,
          medicineName: medLosartan.name,
          genericName: medLosartan.genericName,
          unit: medLosartan.unit,
          quantity: 30,
          dosage: '1 viên/ngày',
          frequency: 'Buổi sáng',
          durationDays: 30,
          instructions: 'Uống vào một giờ cố định mỗi sáng',
          unitPrice: medLosartan.unitPrice,
          lineTotal: 30 * medLosartan.unitPrice
        },
        {
          id: crypto.randomUUID(),
          medicineId: medMetformin.id,
          medicineCode: medMetformin.code,
          medicineName: medMetformin.name,
          genericName: medMetformin.genericName,
          unit: medMetformin.unit,
          quantity: 30,
          dosage: '1 viên/ngày',
          frequency: 'Buổi tối',
          durationDays: 30,
          instructions: 'Uống ngay sau bữa ăn tối',
          unitPrice: medMetformin.unitPrice,
          lineTotal: 30 * medMetformin.unitPrice
        }
      ]
    }
  });
  const invHuyHosp = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-2026-0007',
      patientId: pGiaHuy.id,
      appointmentId: huyPastAppt.id,
      invoiceType: 'HOSPITAL_FEE',
      subtotal: docNguyen.consultationFee + svcEcho.unitPrice,
      insuranceDiscount: 0,
      totalAmount: docNguyen.consultationFee + svcEcho.unitPrice,
      status: 'PAID',
      paidAt: new Date(Date.now() - 3 * 86400000 + 3000000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: null,
          description: `Phí khám Tim mạch - ${docNguyen.doctorCode}`,
          quantity: 1,
          unitPrice: docNguyen.consultationFee,
          lineTotal: docNguyen.consultationFee
        },
        {
          id: crypto.randomUUID(),
          serviceId: svcEcho.id,
          medicineId: null,
          description: svcEcho.name,
          quantity: 1,
          unitPrice: svcEcho.unitPrice,
          lineTotal: svcEcho.unitPrice
        }
      ]
    }
  });
  await prisma.payment.create({
    data: {
      paymentCode: 'TT-2026-0007',
      invoiceId: invHuyHosp.id,
      patientId: pGiaHuy.id,
      amount: invHuyHosp.totalAmount,
      method: 'QR_TRANSFER',
      status: 'CONFIRMED',
      qrReference: `ANTAM-${invHuyHosp.invoiceCode}`,
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 3 * 86400000 + 3000000)
    }
  });
  const invHuyRx = await prisma.invoice.create({
    data: {
      invoiceCode: 'HD-2026-0008',
      patientId: pGiaHuy.id,
      appointmentId: huyPastAppt.id,
      prescriptionId: huyRx.id,
      invoiceType: 'PRESCRIPTION',
      subtotal: huyRxTotal,
      insuranceDiscount: 0,
      totalAmount: huyRxTotal,
      status: 'PAID',
      paidAt: new Date(Date.now() - 3 * 86400000 + 3200000),
      items: [
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medLosartan.id,
          description: `${medLosartan.name} (30 ${medLosartan.unit})`,
          quantity: 30,
          unitPrice: medLosartan.unitPrice,
          lineTotal: 30 * medLosartan.unitPrice
        },
        {
          id: crypto.randomUUID(),
          serviceId: null,
          medicineId: medMetformin.id,
          description: `${medMetformin.name} (30 ${medMetformin.unit})`,
          quantity: 30,
          unitPrice: medMetformin.unitPrice,
          lineTotal: 30 * medMetformin.unitPrice
        }
      ]
    }
  });
  await prisma.payment.create({
    data: {
      paymentCode: 'TT-2026-0008',
      invoiceId: invHuyRx.id,
      patientId: pGiaHuy.id,
      amount: huyRxTotal,
      method: 'COUNTER_CASH',
      status: 'CONFIRMED',
      confirmedByNurseId: nurseMai.id,
      confirmedAt: new Date(Date.now() - 3 * 86400000 + 3200000)
    }
  });

  // Sync lastQueueNumber on all schedules that had seeded appointments
  for (const [key, maxStt] of doctorSessionCounters.entries()) {
    const schedId = scheduleMap.get(key);
    if (schedId) {
      await prisma.doctorSchedule.update({
        where: { id: schedId },
        data: { lastQueueNumber: maxStt }
      });
    }
  }

  // 14. Notifications across roles (Patient, Doctor, Nurse)
  await prisma.notification.createMany({
    data: [
      {
        userId: pMinhAnh.userId,
        title: 'Lịch khám hôm nay • STT #03',
        message: `Bạn đã check-in thành công tại Nội tổng quát (${room201.name}). Bác sĩ đang khám đến STT #02.`,
        type: 'APPOINTMENT',
        payload: { appointmentId: apptMinhAnhToday.id, queueNumber: 3 },
        isRead: false
      },
      {
        userId: pMinhAnh.userId,
        title: `Có kết quả khám mới • ${maRecord.recordCode}`,
        message: 'BS. Hoàng Minh Long đã công bố kết quả khám ngày hôm qua và đơn thuốc.',
        type: 'EXAM_RESULT',
        payload: { medicalRecordId: maRecord.id },
        isRead: false
      },
      {
        userId: pMinhAnh.userId,
        title: 'Hóa đơn cần thanh toán • HD-TODAY-003',
        message: 'Phí khám Nội tổng quát (150.000đ) đang chờ thanh toán.',
        type: 'PAYMENT',
        payload: { amount: 150000 },
        isRead: true,
        readAt: new Date()
      },
      {
        userId: pLan.userId,
        title: `Kết quả khám & đơn thuốc • ${recLanToday.recordCode}`,
        message: 'BS. Hoàng Minh Long đã công bố kết quả khám hôm nay. Bạn có 2 hóa đơn cần thanh toán.',
        type: 'EXAM_RESULT',
        payload: { medicalRecordId: recLanToday.id },
        isRead: false
      },
      {
        userId: pHung.userId,
        title: `Đơn thuốc sẵn sàng nhận • ${rxHung.prescriptionCode}`,
        message: 'Hóa đơn thuốc Tim mạch đã được xác nhận thanh toán. Vui lòng nhận thuốc tại quầy dược.',
        type: 'PRESCRIPTION',
        payload: { prescriptionId: rxHung.id },
        isRead: false
      },
      {
        userId: pNam.userId,
        title: 'Đã check-in buổi Chiều • STT #01',
        message: `Bạn đã tiếp nhận thành công tại ${room201.name} (BS. Hoàng Minh Long).`,
        type: 'APPOINTMENT',
        payload: { queueNumber: 1 },
        isRead: false
      },
      {
        userId: docLong.userId,
        title: 'Cảnh báo hàng đợi buổi Chiều',
        message: 'Có 2 bệnh nhân đã check-in sẵn sàng khám buổi Chiều (bao gồm 1 bệnh nhân ưu tiên và 1 bệnh nhân dị ứng Penicillin).',
        type: 'SYSTEM',
        payload: { session: 'AFTERNOON' },
        isRead: false
      },
      {
        userId: nurseMai.userId,
        title: 'Có 2 giao dịch QR chờ đối soát & 2 đơn thuốc chờ phát',
        message: 'HD-TODAY-001, HD-TODAY-008 đang chờ xác nhận thanh toán; DT-TODAY-002, DT-TODAY-003 đã thanh toán sẵn sàng cấp phát.',
        type: 'PAYMENT',
        payload: { pendingPayments: 2, readyPrescriptions: 2 },
        isRead: false
      }
    ]
  });

  // Seed Orthanc PACS Imaging Studies & MinIO/S3 Storage Assets
  const studyXray = await prisma.imagingStudy.create({
    data: {
      studyCode: 'PACS-20261204-001',
      studyInstanceUid: '1.2.840.113619.2.55.3.20261204.1001',
      orthancStudyId: 'orthanc-dx-chest-8f42a1c9',
      medicalRecordId: recLanToday.id,
      patientId: pMinhAnh.id,
      orderedByDoctorId: docLong.id,
      modality: 'XRAY',
      bodyPart: 'Lồng ngực (Chest PA)',
      title: 'Chụp X-Quang ngực thẳng kỹ thuật số (PA)',
      sliceCount: 1,
      radiologistNote: 'Dày nhẹ thành phế quản cạnh rốn phổi hai bên, nhu mô phổi sáng, bóng tim trong giới hạn bình thường.',
      technicianName: 'BS.CKI Lê Hải Đăng',
      storageBucket: 'antam-medical',
      dicomObjectKey: 'dicom/2026/12/PACS-20261204-001-chest-pa.dcm',
      previewUrl: '/imaging/real-chest-xray.jpg',
      dicomMetadata: {
        aet: 'ANTAM_PACS',
        manufacturer: 'Siemens Healthineers Ysio Max',
        kvp: 118,
        mas: 2.4,
        windowCenter: 2048,
        windowWidth: 4096,
        pixelSpacing: '0.143\\0.143'
      }
    }
  });

  const studyCt = await prisma.imagingStudy.create({
    data: {
      studyCode: 'PACS-20261204-002',
      studyInstanceUid: '1.2.840.113619.2.55.3.20261204.1002',
      orthancStudyId: 'orthanc-ct-thorax-64slice-3b71e0d4',
      medicalRecordId: recLanToday.id,
      patientId: pLan.id,
      orderedByDoctorId: docLong.id,
      modality: 'CT',
      bodyPart: 'Lồng ngực (Thorax HRCT 64 dãy)',
      title: 'Chụp Cắt lớp vi tính (CT) lồng ngực độ phân giải cao 64 lát cắt',
      sliceCount: 64,
      radiologistNote: 'Không thấy đám mờ kính hay nốt đặc bất thường nhu mô phổi hai bên; trung thất không có hạch lớn.',
      technicianName: 'BS.CKI Lê Hải Đăng',
      storageBucket: 'antam-medical',
      dicomObjectKey: 'dicom/2026/12/PACS-20261204-002-ct-thorax-64s.dcm',
      previewUrl: '/imaging/real-chest-ct.jpg',
      dicomMetadata: {
        aet: 'ANTAM_PACS',
        manufacturer: 'GE Revolution EVO 64-Slice',
        kvp: 120,
        mas: 145,
        sliceThicknessMm: 1.25,
        windowCenter: -600,
        windowWidth: 1500
      }
    }
  });

  const studyMri = await prisma.imagingStudy.create({
    data: {
      studyCode: 'PACS-20261204-003',
      studyInstanceUid: '1.2.840.113619.2.55.3.20261204.1003',
      orthancStudyId: 'orthanc-mr-brain-t2flair-9c14d7a2',
      patientId: pHung.id,
      orderedByDoctorId: docLong.id,
      modality: 'MRI',
      bodyPart: 'Sọ não (Brain Axial T2-FLAIR)',
      title: 'Chụp Cộng hưởng từ (MRI 1.5T) sọ não chuỗi xung T1/T2/FLAIR',
      sliceCount: 32,
      radiologistNote: 'Nhu mô đại não và tiểu não tín hiệu đều, hệ thống não thất cân đối, không thấy ổ nhồi máu hay xuất huyết cấp.',
      technicianName: 'ThS.KTV Vũ Minh Đức',
      storageBucket: 'antam-medical',
      dicomObjectKey: 'dicom/2026/12/PACS-20261204-003-mri-brain-flair.dcm',
      previewUrl: '/imaging/real-brain-mri.jpg',
      dicomMetadata: {
        aet: 'ANTAM_PACS',
        manufacturer: 'Philips Ingenia 1.5T',
        fieldStrengthTesla: 1.5,
        sequence: 'T2W_FLAIR_AXIAL',
        trMs: 9000,
        teMs: 110,
        sliceThicknessMm: 4.0,
        windowCenter: 450,
        windowWidth: 900
      }
    }
  });

  await prisma.storageAsset.createMany({
    data: [
      {
        bucket: 'antam-medical',
        objectKey: studyXray.dicomObjectKey,
        originalName: 'PACS-20261204-001-chest-pa.dcm',
        mimeType: 'application/dicom',
        sizeBytes: 14820480,
        category: 'DICOM_STUDY',
        checksumSha256: '4a9f0c82b17d3e6f91c05b28a74e19d3c6b82f01d4a79e52b1c83f60a9d4e21b',
        patientId: pMinhAnh.id,
        imagingStudyId: studyXray.id,
        uploadedByUserId: nurseMai.userId,
        metadata: { orthancStudyId: studyXray.orthancStudyId, modality: 'DX' }
      },
      {
        bucket: 'antam-medical',
        objectKey: studyCt.dicomObjectKey,
        originalName: 'PACS-20261204-002-ct-thorax-64s.dcm',
        mimeType: 'application/dicom',
        sizeBytes: 186432000,
        category: 'DICOM_STUDY',
        checksumSha256: '7c2e91a5d83b40f16e72a9c4b05d81e3f92a64c7d10b85e4a3f71c92d60e48a3',
        patientId: pLan.id,
        imagingStudyId: studyCt.id,
        uploadedByUserId: nurseMai.userId,
        metadata: { orthancStudyId: studyCt.orthancStudyId, modality: 'CT', slices: 64 }
      },
      {
        bucket: 'antam-medical',
        objectKey: studyMri.dicomObjectKey,
        originalName: 'PACS-20261204-003-mri-brain-flair.dcm',
        mimeType: 'application/dicom',
        sizeBytes: 94371840,
        category: 'DICOM_STUDY',
        checksumSha256: '9b1d4e73c60a82f51d39e84b7a02c5f18e63d94a2b70c15f8d4e92a3b61c07f5',
        patientId: pHung.id,
        imagingStudyId: studyMri.id,
        uploadedByUserId: nurseMai.userId,
        metadata: { orthancStudyId: studyMri.orthancStudyId, modality: 'MR', slices: 32 }
      },
      {
        bucket: 'antam-medical',
        objectKey: `einvoices/2026/12/${invPastHosp.invoiceCode}.pdf`,
        originalName: `${invPastHosp.invoiceCode}-einvoice.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 248960,
        category: 'E_INVOICE_PDF',
        checksumSha256: '2e8b5c19a74f30d68c12e9b4a75d03f8c91e62a4b80d37f5e1c94a26b70d83c1',
        patientId: pMinhAnh.id,
        invoiceId: invPastHosp.id,
        uploadedByUserId: nurseMai.userId,
        metadata: { invoiceCode: invPastHosp.invoiceCode, signedByHospitalCA: true }
      },
      {
        bucket: 'antam-medical',
        objectKey: `bhyt/2026/${pMinhAnh.patientCode}-bhyt-card.png`,
        originalName: 'the-bhyt-le-minh-anh.png',
        mimeType: 'image/png',
        sizeBytes: 612480,
        category: 'BHYT_CARD_IMAGE',
        checksumSha256: '5f3a8d21c90e47b62a18d93c4e70b5f19c82d64a3e10b75f9d2c84a1b63e09d4',
        patientId: pMinhAnh.id,
        uploadedByUserId: patientMinhAnhUser.id,
        metadata: { insuranceNumber: pMinhAnh.insuranceNumber, verifiedCoverage: 80 }
      }
    ]
  });

  // Note: Unused variables check
  void svcBlood;

  // 15. Tài khoản thành viên nhóm + dữ liệu demo
  await seedTeam(prisma, today);

  // 16. Thu ngân, danh mục BHYT, đơn giá giường, đợt nội trú & tạm ứng
  await seedBilling(prisma);

  // 17. Y lệnh gắn với người bệnh: điều dưỡng trưởng, phòng thủ thuật, phân công buồng theo ca
  await seedOrders(prisma);

  console.log(
    'Seed completed successfully! (20 tables: 200 beds, 7 doctors, 2 nurses, PACS X-ray/CT/MRI studies & MinIO/S3 assets ready)'
  );
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
