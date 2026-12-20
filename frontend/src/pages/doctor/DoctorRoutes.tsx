import React, { useMemo } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  BedDouble,
  CalendarClock,
  ListOrdered,
  Lock,
  ScanLine,
  Stethoscope,
  Users,
} from 'lucide-react';
import { AppShell, type NavItem } from '@/components/layout';
import { useAuth } from '@/contexts/AuthContext';
import { getRoleGroupMeta, useRbac } from '@/lib/rbac';
import { Card, CardContent } from '@/components/ui';
import { DoctorQueuePage } from './DoctorQueuePage';
import { DoctorExamPage } from './DoctorExamPage';
import { DoctorPatientsPage } from './DoctorPatientsPage';
import { DoctorPacsPage } from './DoctorPacsPage';
import { DoctorSchedulePage } from './DoctorSchedulePage';
import { DoctorInpatientPage } from './DoctorInpatientPage';

const NoDoctorModulesView: React.FC<{ roleLabel: string }> = ({ roleLabel }) => (
  <div className="max-w-lg mx-auto py-12">
    <Card className="border-slate-200">
      <CardContent className="p-8 text-center space-y-3">
        <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900">
          Chưa có phân hệ nào được cấp quyền
        </h2>
        <p className="text-sm text-slate-500">
          Nhóm vai trò <strong>{roleLabel}</strong> hiện chưa được bật quyền hiển thị mục nào. Vui lòng liên hệ Giám đốc Bệnh viện để cấu hình tại mục <strong>Phân quyền &amp; Vai trò</strong>.
        </p>
      </CardContent>
    </Card>
  </div>
);

export const DoctorRoutes: React.FC = () => {
  const { user } = useAuth();
  const { hasPermission, getUserRoleGroup } = useRbac();

  const roleGroup = getUserRoleGroup(user);
  const roleMeta = getRoleGroupMeta(roleGroup);

  const canQueue = hasPermission(user, 'DOCTOR_QUEUE');
  const canExam = hasPermission(user, 'CLINICAL_EXAM');
  const canMyPatients = hasPermission(user, 'MY_PATIENTS');
  const canInputPacs = hasPermission(user, 'PACS_DICOM_INPUT');
  const canSchedule = hasPermission(user, 'DOCTOR_SCHEDULE');

  // Chỉ hiển thị các mục đã được cấp quyền (quyền bị khóa sẽ ẩn hoàn toàn)
  const doctorNavItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [];
    if (canQueue) {
      items.push({
        to: '/doctor',
        label: 'Hàng đợi khám',
        shortLabel: 'Hàng đợi',
        icon: <ListOrdered className="h-5 w-5" />,
        end: true,
      });
    }
    if (canExam) {
      items.push({
        to: '/doctor/exam',
        label: 'Khám bệnh & Kê đơn',
        shortLabel: 'Khám bệnh',
        icon: <Stethoscope className="h-5 w-5" />,
      });
    }
    if (canMyPatients) {
      items.push({
        to: '/doctor/patients',
        label: 'Bệnh nhân của tôi',
        shortLabel: 'Bệnh nhân',
        icon: <Users className="h-5 w-5" />,
      });
    }
    if (canExam || canMyPatients) {
      items.push({
        to: '/doctor/inpatient',
        label: 'Điều trị nội trú & giấy tờ',
        shortLabel: 'Nội trú',
        icon: <BedDouble className="h-5 w-5" />,
      });
    }
    if (canInputPacs) {
      items.push({
        to: '/doctor/pacs',
        label: 'PACS / DICOM',
        shortLabel: 'PACS',
        icon: <ScanLine className="h-5 w-5" />,
        badge: 'CLS/CK',
      });
    }
    if (canSchedule) {
      items.push({
        to: '/doctor/schedules',
        label: 'Lịch làm việc',
        shortLabel: 'Lịch trực',
        icon: <CalendarClock className="h-5 w-5" />,
      });
    }
    return items;
  }, [canQueue, canExam, canMyPatients, canInputPacs, canSchedule]);

  const fallbackPath = doctorNavItems[0]?.to || null;

  const sidebarFooter = (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs space-y-1">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        Phân quyền bởi Giám đốc BV
      </div>
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${roleMeta.badgeClass}`}
      >
        {roleMeta.shortLabel}
      </span>
    </div>
  );

  return (
    <AppShell
      portalTitle="Cổng Bác sĩ"
      portalSubtitle="Bệnh viện Đa khoa An Tâm"
      navItems={doctorNavItems}
      sidebarFooter={sidebarFooter}
    >
      {doctorNavItems.length === 0 ? (
        <NoDoctorModulesView roleLabel={roleMeta.label} />
      ) : (
        <Routes>
          <Route
            index
            element={
              canQueue ? (
                <DoctorQueuePage />
              ) : fallbackPath ? (
                <Navigate to={fallbackPath} replace />
              ) : (
                <NoDoctorModulesView roleLabel={roleMeta.label} />
              )
            }
          />
          {canExam && (
            <>
              <Route path="exam" element={<DoctorExamPage />} />
              <Route path="exam/:appointmentId" element={<DoctorExamPage />} />
            </>
          )}
          {canMyPatients && <Route path="patients" element={<DoctorPatientsPage />} />}
          {(canExam || canMyPatients) && <Route path="inpatient" element={<DoctorInpatientPage />} />}
          {canInputPacs && <Route path="pacs" element={<DoctorPacsPage />} />}
          {canSchedule && <Route path="schedules" element={<DoctorSchedulePage />} />}
          <Route
            path="*"
            element={
              fallbackPath ? (
                <Navigate to={fallbackPath} replace />
              ) : (
                <NoDoctorModulesView roleLabel={roleMeta.label} />
              )
            }
          />
        </Routes>
      )}
    </AppShell>
  );
};
