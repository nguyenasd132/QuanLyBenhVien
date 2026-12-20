import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { BedDouble, ClipboardCheck, Receipt } from 'lucide-react';
import { AppShell, type NavItem, type QuickSearchProvider, type QuickSearchResult } from '@/components/layout';
import { cashierApi } from '@/lib/api';
import { CashierPaymentsPage } from './CashierPaymentsPage';
import { CashierInpatientPage } from './CashierInpatientPage';
import { CashierShiftPage } from './CashierShiftPage';

/** Ctrl + K: tìm người bệnh rồi mở thẳng phiếu cần thu hoặc đợt nội trú */
const cashierQuickSearch: QuickSearchProvider = {
  label: 'Người bệnh',
  placeholder: 'Tìm người bệnh: tên, mã BN, SĐT, CCCD, số thẻ BHYT...',
  search: async (q) => {
    const patients = await cashierApi.searchPatients(q);
    return patients.flatMap<QuickSearchResult>((p) => {
      const subtitle = [p.patientCode, p.phone, p.insuranceNumber && `BHYT ${p.insuranceNumber}`]
        .filter(Boolean)
        .join(' · ');
      const search = encodeURIComponent(p.patientCode);
      const rows: QuickSearchResult[] = [
        {
          id: p.id,
          title: p.fullName,
          subtitle,
          tags: [
            ...(p.unpaidInvoiceCount > 0
              ? [{ label: `${p.unpaidInvoiceCount} phiếu chưa thu`, tone: 'amber' as const }]
              : [{ label: 'Không nợ phí', tone: 'emerald' as const }]),
            ...(p.bhytValid ? [{ label: `BHYT ${p.bhytCoverageRate}%`, tone: 'blue' as const }] : []),
          ],
          to: p.unpaidInvoiceCount > 0 ? `/cashier?search=${search}` : `/cashier?search=${search}&status=ALL`,
        },
      ];
      if (p.activeStay) {
        rows.push({
          id: `${p.id}:stay`,
          title: `${p.fullName} · Nội trú ${p.activeStay.stayCode}`,
          subtitle: p.activeStay.departmentName,
          tags: [{ label: 'Tạm ứng, quyết toán', tone: 'violet' }],
          to: `/cashier/inpatient?search=${encodeURIComponent(p.activeStay.stayCode)}`,
        });
      }
      return rows;
    });
  },
};

const cashierNavItems: NavItem[] = [
  {
    to: '/cashier',
    label: 'Thu tiền & Xác nhận thanh toán',
    shortLabel: 'Thu tiền',
    icon: <Receipt className="h-5 w-5" />,
    end: true,
  },
  {
    to: '/cashier/inpatient',
    label: 'Tạm ứng & Quyết toán nội trú',
    shortLabel: 'Nội trú',
    icon: <BedDouble className="h-5 w-5" />,
  },
  {
    to: '/cashier/shift',
    label: 'Kết ca & Đối soát',
    shortLabel: 'Kết ca',
    icon: <ClipboardCheck className="h-5 w-5" />,
  },
];

/** Cổng Thu ngân — Phòng Tài chính Kế toán (vai trò CASHIER). */
export const CashierRoutes: React.FC = () => (
  <AppShell
    portalTitle="Cổng Thu ngân"
    portalSubtitle="Phòng Tài chính Kế toán • BV An Tâm"
    navItems={cashierNavItems}
    quickSearch={cashierQuickSearch}
  >
    <Routes>
      <Route index element={<CashierPaymentsPage />} />
      <Route path="inpatient" element={<CashierInpatientPage />} />
      <Route path="shift" element={<CashierShiftPage />} />
      <Route path="*" element={<Navigate to="/cashier" replace />} />
    </Routes>
  </AppShell>
);
