import React, { useMemo } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Building2, Pill, ShieldCheck, Users } from 'lucide-react';
import { AppShell, type NavItem } from '@/components/layout';
import { AdminStaffPage } from './AdminStaffPage';
import { AdminFacilitiesPage } from './AdminFacilitiesPage';
import { AdminCatalogPage } from './AdminCatalogPage';
import { AdminPermissionsPage } from './AdminPermissionsPage';

/**
 * Cổng Quản trị hệ thống: tài khoản nhân viên, phân quyền, khoa, phòng, giường (hạ tầng)
 * và danh mục thuốc, dịch vụ. Không có bảng điều khiển, báo cáo, bệnh án hay thao tác giường.
 */
export const AdminRoutes: React.FC = () => {
  const adminNavItems = useMemo<NavItem[]>(
    () => [
      {
        to: '/admin',
        label: 'Tài khoản nhân viên',
        shortLabel: 'Tài khoản',
        icon: <Users className="h-5 w-5" />,
        end: true,
        group: 'Tổ chức & Nhân sự',
      },
      {
        to: '/admin/permissions',
        label: 'Phân quyền & Vai trò',
        shortLabel: 'Phân quyền',
        icon: <ShieldCheck className="h-5 w-5" />,
        group: 'Tổ chức & Nhân sự',
      },
      {
        to: '/admin/facilities',
        label: 'Khoa, Phòng & Giường',
        shortLabel: 'Khoa/Phòng',
        icon: <Building2 className="h-5 w-5" />,
        group: 'Hạ tầng & Danh mục',
      },
      {
        to: '/admin/catalog',
        label: 'Danh mục Thuốc & DV',
        shortLabel: 'Danh mục',
        icon: <Pill className="h-5 w-5" />,
        group: 'Hạ tầng & Danh mục',
      },
    ],
    []
  );

  return (
    <AppShell
      portalTitle="Quản trị Hệ thống"
      portalSubtitle="Hệ thống Quản trị An Tâm"
      navItems={adminNavItems}
      mobileNavItems={adminNavItems}
    >
      <Routes>
        <Route index element={<AdminStaffPage />} />
        <Route path="staff" element={<Navigate to="/admin" replace />} />
        <Route path="permissions" element={<AdminPermissionsPage />} />
        <Route path="facilities" element={<AdminFacilitiesPage />} />
        <Route path="catalog" element={<AdminCatalogPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </AppShell>
  );
};
