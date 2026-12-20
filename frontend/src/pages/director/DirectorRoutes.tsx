import React, { useMemo } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { BarChart3, CalendarDays, LayoutDashboard, ScrollText } from 'lucide-react';
import { AppShell, type NavItem } from '@/components/layout';
import { DirectorDashboardPage } from './DirectorDashboardPage';
import { DirectorReportsPage } from './DirectorReportsPage';
import { DirectorSchedulesPage } from './DirectorSchedulesPage';
import { DirectorAuditLogsPage } from './DirectorAuditLogsPage';

/**
 * Cổng Giám đốc bệnh viện: bảng điều khiển, báo cáo số liệu tổng hợp, lịch bác sĩ và nhật ký.
 * Không có màn hình xem chi tiết bệnh án hay thao tác nghiệp vụ hằng ngày.
 */
export const DirectorRoutes: React.FC = () => {
  const navItems = useMemo<NavItem[]>(
    () => [
      {
        to: '/director',
        label: 'Tổng quan bệnh viện',
        shortLabel: 'Tổng quan',
        icon: <LayoutDashboard className="h-5 w-5" />,
        end: true,
        group: 'Điều hành',
      },
      {
        to: '/director/reports',
        label: 'Báo cáo & Doanh thu',
        shortLabel: 'Báo cáo',
        icon: <BarChart3 className="h-5 w-5" />,
        group: 'Điều hành',
      },
      {
        to: '/director/schedules',
        label: 'Lịch bác sĩ',
        shortLabel: 'Lịch BS',
        icon: <CalendarDays className="h-5 w-5" />,
        group: 'Điều hành',
      },
      {
        to: '/director/audit-logs',
        label: 'Nhật ký hệ thống',
        shortLabel: 'Nhật ký',
        icon: <ScrollText className="h-5 w-5" />,
        group: 'Giám sát',
      },
    ],
    []
  );

  return (
    <AppShell
      portalTitle="Giám đốc Bệnh viện"
      portalSubtitle="Điều hành Bệnh viện An Tâm"
      navItems={navItems}
      mobileNavItems={navItems}
    >
      <Routes>
        <Route index element={<DirectorDashboardPage />} />
        <Route path="reports" element={<DirectorReportsPage />} />
        <Route path="schedules" element={<DirectorSchedulesPage />} />
        <Route path="audit-logs" element={<DirectorAuditLogsPage />} />
        <Route path="*" element={<Navigate to="/director" replace />} />
      </Routes>
    </AppShell>
  );
};
