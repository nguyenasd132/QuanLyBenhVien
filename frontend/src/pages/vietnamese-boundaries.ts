/**
 * Ánh xạ chuẩn hóa 29 lớp Biên (<<boundary>>) phía Giao diện sang tiếng Việt không dấu,
 * đồng bộ 1-1 với mô hình phân tích BCE và sơ đồ điều hướng của Hệ thống Bệnh viện An Tâm.
 */
export { LoginPage as TrangDangNhap } from './auth/LoginPage';
export { RegisterPage as TrangDangKy } from './auth/RegisterPage';
export { DoctorsDirectoryView as TrangDanhMucBacSi } from './public/DoctorsDirectoryPage';
export { HelpCenterView as TrangTroGiup } from './public/HelpCenterPage';

export { PatientHomePage as TrangChuBenhNhan } from './patient/PatientHomePage';
export { BookingWizardPage as TrangDatLichKham } from './patient/BookingWizardPage';
export { MyAppointmentsPage as TrangLichHenBenhNhan } from './patient/MyAppointmentsPage';
export { HealthProfilePage as TrangHoSoSucKhoe } from './patient/HealthProfilePage';
export { ExamResultsPage as TrangKetQuaKham } from './patient/ExamResultsPage';
export { BillingPage as TrangThanhToan } from './patient/BillingPage';

export { NurseReceptionPage as TrangTiepNhanSinhHieu } from './nurse/NurseReceptionPage';
export { NurseClsPage as TrangPhongCls } from './nurse/NurseClsPage';
export { NurseOrdersPage as TrangYLenhDieuDuong } from './nurse/NurseOrdersPage';
export { NurseCashierPage as TrangThuNganPhatThuoc } from './nurse/NurseCashierPage';
export { NurseBedsPage as TrangQuanLyGiuong } from './nurse/NurseBedsPage';

export { DoctorQueuePage as TrangHangDoiBacSi } from './doctor/DoctorQueuePage';
export { DoctorExamPage as TrangKhamBenhKeDon } from './doctor/DoctorExamPage';
export { DoctorSchedulePage as TrangLichTrucBacSi } from './doctor/DoctorSchedulePage';

export { AdminDashboardPage as TrangTongQuanGiamDoc } from './admin/AdminDashboardPage';
export { AdminFacilitiesPage as TrangCoSoVatChat } from './admin/AdminFacilitiesPage';
export { AdminStaffPage as TrangNhanSuLichTruc } from './admin/AdminStaffPage';
export { AdminCatalogPage as TrangDanhMucThuocDichVu } from './admin/AdminCatalogPage';
export { AdminAppointmentsPage as TrangLichHenToanVien } from './admin/AdminAppointmentsPage';
export { AdminPatientsPage as TrangBenhNhanToanVien } from './admin/AdminPatientsPage';
export { AdminRecordsPage as TrangBenhAnToanVien } from './admin/AdminRecordsPage';
export { AdminReportsPage as TrangBaoCaoDoanhThu } from './admin/AdminReportsPage';

export { DicomPacsViewerModal as TrinhXemDicomPacs } from '@/components/imaging/DicomPacsViewerModal';
export { ClinicalReportFormModal as PhieuKetQuaCls } from '@/components/imaging/ClinicalReportFormModal';
