/**
 * Ánh xạ chuẩn hóa tên lớp Thực thể (<<entity>>) và Điều khiển (<<control>>) sang tiếng Việt không dấu,
 * đồng bộ 1-1 với 20 bảng vật lý trong CSDL PostgreSQL và tài liệu thiết kế hệ thống An Tâm.
 */
import type {
  Appointment,
  AppointmentReview,
  AuditLog,
  Bed,
  Department,
  Doctor,
  DoctorSchedule,
  ImagingStudy,
  Invoice,
  MedicalRecord,
  Medicine,
  Notification,
  Nurse,
  Patient,
  Payment,
  Prescription,
  Room,
  Service,
  StorageAsset,
  User
} from '@prisma/client';

import * as adminService from '../services/admin.service';
import * as appointmentService from '../services/appointment.service';
import * as authService from '../services/auth.service';
import * as bedService from '../services/bed.service';
import * as clinicalWorkflowService from '../services/clinical-workflow.service';
import * as invoiceFormatter from '../services/invoice.formatter';
import * as pacsStorageService from '../services/pacs-storage.service';
import * as patientResultService from '../services/patient-result.service';
import * as paymentService from '../services/payment.service';
import * as recordService from '../services/record.service';
import * as allergyUtil from '../utils/allergy';

// 20 Lớp Thực thể (<<entity>>) tương ứng 20 bảng PostgreSQL
export type TaiKhoan = User;
export type ChuyenKhoa = Department;
export type Phong = Room;
export type GiuongBenh = Bed;
export type BenhNhan = Patient;
export type BacSi = Doctor;
export type DieuDuong = Nurse;
export type LichTrucBacSi = DoctorSchedule;
export type LichHen = Appointment;
export type HoSoBenhAn = MedicalRecord;
export type Thuoc = Medicine;
export type DichVu = Service;
export type DonThuoc = Prescription;
export type HoaDon = Invoice;
export type ThanhToan = Payment;
export type ThongBao = Notification;
export type NhatKyHeThong = AuditLog;
export type DanhGiaLichHen = AppointmentReview;
export type CaChupPacs = ImagingStudy;
export type TepLuuTru = StorageAsset;

// Ánh xạ tên bảng vật lý trong PostgreSQL
export const TEN_BANG_CSDL = {
  TaiKhoan: 'tai_khoan',
  ChuyenKhoa: 'chuyen_khoa',
  Phong: 'phong',
  GiuongBenh: 'giuong_benh',
  BenhNhan: 'benh_nhan',
  BacSi: 'bac_si',
  DieuDuong: 'dieu_duong',
  LichTrucBacSi: 'lich_truc_bac_si',
  LichHen: 'lich_hen',
  HoSoBenhAn: 'ho_so_benh_an',
  Thuoc: 'thuoc',
  DichVu: 'dich_vu',
  DonThuoc: 'don_thuoc',
  HoaDon: 'hoa_don',
  ThanhToan: 'thanh_toan',
  ThongBao: 'thong_bao',
  NhatKyHeThong: 'nhat_ky_he_thong',
  DanhGiaLichHen: 'danh_gia_lich_hen',
  CaChupPacs: 'ca_chup_pacs',
  TepLuuTru: 'tep_luu_tru'
} as const;

// 12 Lớp Điều khiển (<<control>>)
export const DieuKhienXacThuc = authService;
export const DieuKhienDatLich = appointmentService;
export const DieuKhienKetQuaBenhNhan = patientResultService;
export const DieuKhienThanhToan = paymentService;
export const DieuKhienQuyTrinhLamSang = clinicalWorkflowService;
export const DieuKhienGiuongBenh = bedService;
export const DieuKhienKhamBenh = recordService;
export const BoKiemTraDiUng = allergyUtil;
export const BoDinhDangHoaDon = invoiceFormatter;
export const DieuKhienPacsLuuTru = pacsStorageService;
export const DieuKhienQuanTri = adminService;
