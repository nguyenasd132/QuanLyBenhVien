import React, { useMemo } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { BedDouble, CalendarClock, ClipboardCheck, ClipboardList, HeartPulse, Lock, Pill, ShieldCheck } from 'lucide-react';
import { AppShell, type NavItem, type QuickSearchProvider } from '@/components/layout';
import { nurseApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { getRoleGroupMeta, useRbac } from '@/lib/rbac';
import { Card, CardContent } from '@/components/ui';
import { NurseReceptionPage } from './NurseReceptionPage';
import { NursePharmacyPage } from './NursePharmacyPage';
import { NurseBedsPage } from './NurseBedsPage';
import { NurseOrdersPage } from './NurseOrdersPage';
import { NurseBhytPage } from './NurseBhytPage';
import { NurseCarePage } from './NurseCarePage';
import { NurseShiftPage } from './NurseShiftPage';

const NoNurseModulesView: React.FC<{ roleLabel: string }> = ({ roleLabel }) => (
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

export const NurseRoutes: React.FC = () => {
  const { user } = useAuth();
  const { hasPermission, getUserRoleGroup } = useRbac();

  const roleGroup = getUserRoleGroup(user);
  const roleMeta = getRoleGroupMeta(roleGroup);
  const canReception = hasPermission(user, 'RECEPTION_TRIAGE');
  const canOrders = hasPermission(user, 'NURSING_ORDERS');
  const canPharmacy = hasPermission(user, 'PHARMACY_DISPENSING');
  const canBeds = hasPermission(user, 'BED_MANAGEMENT');

  // Quyền bị khóa sẽ ẩn hoàn toàn khỏi sidebar
  const nurseNavItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [];
    if (canReception) {
      items.push({
        to: '/nurse',
        label: 'Tiếp nhận & Sinh hiệu',
        shortLabel: 'Tiếp nhận',
        icon: <ClipboardCheck className="h-5 w-5" />,
        end: true,
      });
      items.push({
        to: '/nurse/bhyt',
        label: 'Đối tượng & tuyến BHYT',
        shortLabel: 'Tuyến BHYT',
        icon: <ShieldCheck className="h-5 w-5" />,
      });
    }
    if (canOrders) {
      items.push({
        to: '/nurse/orders',
        label: 'Y lệnh cần thực hiện',
        shortLabel: 'Y lệnh',
        icon: <ClipboardList className="h-5 w-5" />,
      });
      items.push({
        to: '/nurse/shifts',
        label: 'Phân công buồng theo ca',
        shortLabel: 'Phân công',
        icon: <CalendarClock className="h-5 w-5" />,
      });
    }
    if (canPharmacy) {
      items.push({
        to: '/nurse/pharmacy',
        label: 'Phát thuốc (Quầy dược)',
        shortLabel: 'Phát thuốc',
        icon: <Pill className="h-5 w-5" />,
      });
    }
    if (canOrders || canBeds) {
      items.push({
        to: '/nurse/care',
        label: 'Chăm sóc nội trú & bàn giao ca',
        shortLabel: 'Chăm sóc',
        icon: <HeartPulse className="h-5 w-5" />,
      });
    }
    if (canBeds) {
      items.push({
        to: '/nurse/beds',
        label: 'Quản lý Giường bệnh',
        shortLabel: 'Giường bệnh',
        icon: <BedDouble className="h-5 w-5" />,
      });
    }
    return items;
  }, [canReception, canOrders, canPharmacy, canBeds]);

  const fallbackPath = nurseNavItems[0]?.to || null;

  /** Ctrl + K: tìm người bệnh, mở danh sách tiếp nhận (hoặc y lệnh) đã lọc theo người đó */
  const quickSearch = useMemo<QuickSearchProvider | undefined>(() => {
    if (!canReception && !canOrders) return undefined;
    return {
      label: 'Người bệnh',
      placeholder: 'Tìm người bệnh: tên, mã BN, SĐT, CCCD...',
      search: async (q) => {
        const patients = await nurseApi.getPatients(q);
        return patients.slice(0, 12).map((p) => ({
          id: p.id,
          title: p.fullName,
          subtitle: [p.patientCode, p.phone, p.dateOfBirth?.slice(0, 10).split('-').reverse().join('/')]
            .filter(Boolean)
            .join(' · '),
          tags: [
            ...(p.allergies?.length ? [{ label: 'Có dị ứng', tone: 'rose' as const }] : []),
            ...(p.insuranceNumber ? [{ label: 'BHYT', tone: 'blue' as const }] : []),
          ],
          to: canReception
            ? `/nurse?search=${encodeURIComponent(p.patientCode)}`
            : `/nurse/orders?search=${encodeURIComponent(p.fullName)}`,
        }));
      },
    };
  }, [canReception, canOrders]);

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
      portalTitle="Cổng Điều dưỡng"
      portalSubtitle="Bệnh viện Đa khoa An Tâm"
      navItems={nurseNavItems}
      sidebarFooter={sidebarFooter}
      quickSearch={quickSearch}
    >
      {nurseNavItems.length === 0 ? (
        <NoNurseModulesView roleLabel={roleMeta.label} />
      ) : (
        <Routes>
          <Route
            index
            element={
              canReception ? (
                <NurseReceptionPage />
              ) : fallbackPath ? (
                <Navigate to={fallbackPath} replace />
              ) : (
                <NoNurseModulesView roleLabel={roleMeta.label} />
              )
            }
          />
          {canReception && <Route path="bhyt" element={<NurseBhytPage />} />}
          {canOrders && <Route path="orders" element={<NurseOrdersPage />} />}
          {canOrders && <Route path="shifts" element={<NurseShiftPage />} />}
          {(canOrders || canBeds) && <Route path="care" element={<NurseCarePage />} />}
          {canPharmacy && <Route path="pharmacy" element={<NursePharmacyPage />} />}
          {canBeds && <Route path="beds" element={<NurseBedsPage />} />}
          <Route
            path="*"
            element={
              fallbackPath ? (
                <Navigate to={fallbackPath} replace />
              ) : (
                <NoNurseModulesView roleLabel={roleMeta.label} />
              )
            }
          />
        </Routes>
      )}
    </AppShell>
  );
};
