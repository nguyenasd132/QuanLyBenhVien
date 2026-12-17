import React, { useMemo } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  CalendarDays,
  FileText,
  LayoutDashboard,
  Pill,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react';
import { AppShell, type NavItem } from '@/components/layout';
import { useAuth } from '@/contexts/AuthContext';
import { useRbac } from '@/lib/rbac';
import { DoctorPacsPage } from '@/pages/doctor/DoctorPacsPage';
import { AdminDashboardPage } from './AdminDashboardPage';
import { AdminAppointmentsPage } from './AdminAppointmentsPage';
import { AdminPatientsPage } from './AdminPatientsPage';
import { AdminStaffPage } from './AdminStaffPage';
import { AdminFacilitiesPage } from './AdminFacilitiesPage';
import { AdminRecordsPage } from './AdminRecordsPage';
import { AdminCatalogPage } from './AdminCatalogPage';
import { AdminReportsPage } from './AdminReportsPage';
import { AdminPermissionsPage } from './AdminPermissionsPage';

export const AdminRoutes: React.FC = () => {
  const { user } = useAuth();
  const { hasPermission } = useRbac();

  const canInputPacs = hasPermission(user, 'PACS_DICOM_INPUT');
  const canReports = hasPermission(user, 'HOSPITAL_REPORTS');

  const adminNavItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      {
        to: '/admin',
        label: 'Tổng quan bệnh viện',
        shortLabel: 'Tổng quan',
        icon: <LayoutDashboard className="h-5 w-5" />,
        end: true,
      },
      {
        to: '/admin/appointments',
        label: 'Lịch hẹn',
        shortLabel: 'Lịch hẹn',
        icon: <CalendarDays className="h-5 w-5" />,
      },
      {
        to: '/admin/patients',
        label: 'Bệnh nhân',
        shortLabel: 'Bệnh nhân',
        icon: <Users className="h-5 w-5" />,
      },
      {
        to: '/admin/staff',
        label: 'Bác sĩ & Điều dưỡng',
        shortLabel: 'Nhân sự',
        icon: <Stethoscope className="h-5 w-5" />,
      },
      {
        to: '/admin/permissions',
        label: 'Phân quyền & Vai trò',
        shortLabel: 'Phân quyền',
        icon: <ShieldCheck className="h-5 w-5" />,
      },
    ];

    if (canInputPacs) {
      items.push({
        to: '/admin/pacs',
        label: 'PACS / DICOM',
        shortLabel: 'PACS',
        icon: <ScanLine className="h-5 w-5" />,
      });
    }

    items.push(
      {
        to: '/admin/facilities',
        label: 'Khoa & Phòng',
        shortLabel: 'Khoa/Phòng',
        icon: <Building2 className="h-5 w-5" />,
      },
      {
        to: '/admin/records',
        label: 'Hồ sơ bệnh án',
        shortLabel: 'Bệnh án',
        icon: <FileText className="h-5 w-5" />,
      }
    );

    if (canReports) {
      items.push(
        {
          to: '/admin/catalog',
          label: 'Danh mục Thuốc & DV',
          shortLabel: 'Danh mục',
          icon: <Pill className="h-5 w-5" />,
        },
        {
          to: '/admin/reports',
          label: 'Báo cáo & Doanh thu',
          shortLabel: 'Báo cáo',
          icon: <BarChart3 className="h-5 w-5" />,
        }
      );
    }

    return items;
  }, [canInputPacs, canReports]);

  const adminMobileNavItems = useMemo<NavItem[]>(
    () => adminNavItems.slice(0, 5),
    [adminNavItems]
  );

  return (
    <AppShell
      portalTitle="Giám đốc Bệnh viện"
      portalSubtitle="Hệ thống Quản trị An Tâm"
      navItems={adminNavItems}
      mobileNavItems={adminMobileNavItems}
    >
      <Routes>
        <Route index element={<AdminDashboardPage />} />
        <Route path="appointments" element={<AdminAppointmentsPage />} />
        <Route path="patients" element={<AdminPatientsPage />} />
        <Route path="staff" element={<AdminStaffPage />} />
        <Route path="permissions" element={<AdminPermissionsPage />} />
        {canInputPacs && <Route path="pacs" element={<DoctorPacsPage />} />}
        <Route path="facilities" element={<AdminFacilitiesPage />} />
        <Route path="records" element={<AdminRecordsPage />} />
        <Route path="records/:recordId" element={<AdminRecordsPage />} />
        {canReports && <Route path="catalog" element={<AdminCatalogPage />} />}
        {canReports && <Route path="reports" element={<AdminReportsPage />} />}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </AppShell>
  );
};
