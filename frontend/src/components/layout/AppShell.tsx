import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  ChevronRight,
  HeartPulse,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAuth } from '@/contexts/AuthContext';
import { notificationsApi } from '@/lib/api';
import type { NotificationDto, Role } from '@/types';
import { formatDateTimeVN } from '@/lib/format';

export interface NavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon: React.ReactNode;
  end?: boolean;
  badge?: string | number;
  group?: string;
}

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface AppShellProps {
  portalTitle: string;
  portalSubtitle?: string;
  navItems: NavItem[];
  mobileNavItems?: NavItem[];
  breadcrumbs?: BreadcrumbItem[];
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  onSearchSubmit?: (value: string) => void;
  headerActions?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  children: React.ReactNode;
}

const roleBadgeLabels: Record<Role, string> = {
  PATIENT: 'Bệnh nhân',
  DOCTOR: 'Bác sĩ',
  NURSE: 'Điều dưỡng',
  ADMIN: 'Giám đốc BV',
};

export const AppShell: React.FC<AppShellProps> = ({
  portalTitle,
  portalSubtitle = 'Bệnh viện Đa khoa An Tâm',
  navItems,
  mobileNavItems,
  breadcrumbs,
  searchPlaceholder = 'Tìm kiếm nhanh...',
  searchValue,
  onSearchChange,
  onSearchSubmit,
  headerActions,
  sidebarFooter,
  children,
}) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('antam_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [notifOpen, setNotifOpen] = useState(false);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('antam_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [localSearch, setLocalSearch] = useState(searchValue || '');

  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (searchValue !== undefined) {
      setLocalSearch(searchValue);
    }
  }, [searchValue]);

  const loadNotifications = async () => {
    if (!user) return;
    try {
      const data = await notificationsApi.list({ limit: 12 });
      setNotifications(data.items || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore background notification fetch error
    }
  };

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [user?.id]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
      if (userRef.current && !userRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const resolveNotificationTarget = (n: NotificationDto): string => {
    const payload = (n.payload && typeof n.payload === 'object' ? n.payload : {}) as Record<
      string,
      unknown
    >;
    const directUrl =
      typeof payload.url === 'string'
        ? payload.url
        : typeof payload.path === 'string'
          ? payload.path
          : null;
    if (directUrl && directUrl.startsWith('/')) {
      return directUrl;
    }

    const appointmentId =
      typeof payload.appointmentId === 'string' && payload.appointmentId
        ? payload.appointmentId
        : null;
    const text = `${n.title || ''} ${n.message || ''} ${n.type || ''}`.toLowerCase();

    if (user?.role === 'DOCTOR') {
      if (appointmentId) return `/doctor/exam/${appointmentId}`;
      if (text.includes('pacs') || text.includes('dicom')) return '/doctor/pacs';
      if (text.includes('hàng đợi') || text.includes('tiếp nhận') || text.includes('check-in')) {
        return '/doctor';
      }
      return '/doctor/exam';
    }

    if (user?.role === 'NURSE') {
      if (text.includes('y lệnh') || text.includes('theo dõi') || text.includes('hạ sốt')) {
        return '/nurse/orders';
      }
      if (
        text.includes('hóa đơn') ||
        text.includes('thanh toán') ||
        text.includes('vietqr') ||
        text.includes('thuốc')
      ) {
        return '/nurse/cashier';
      }
      if (text.includes('giường') || text.includes('nhập viện')) return '/nurse/beds';
      return '/nurse';
    }

    if (user?.role === 'PATIENT') {
      if (text.includes('hóa đơn') || text.includes('thanh toán') || text.includes('vietqr')) {
        return '/patient/billing';
      }
      if (
        text.includes('kết quả') ||
        text.includes('bệnh án') ||
        text.includes('đơn thuốc') ||
        text.includes('cđha') ||
        text.includes('cls')
      ) {
        return '/patient/records';
      }
      if (text.includes('lịch hẹn') || text.includes('stt') || text.includes('tái khám')) {
        return '/patient/appointments';
      }
      return '/patient';
    }

    if (user?.role === 'ADMIN') {
      if (text.includes('pacs') || text.includes('dicom')) return '/admin/pacs';
      if (text.includes('bệnh án')) return '/admin/records';
      if (text.includes('lịch hẹn')) return '/admin/appointments';
      return '/admin';
    }

    return '/';
  };

  const handleNotificationClick = (n: NotificationDto) => {
    if (!n.isRead) void handleMarkRead(n.id);
    setNotifOpen(false);
    const target = resolveNotificationTarget(n);
    navigate(target);
  };

  const handleMarkRead = async (id: string) => {
    try {
      await notificationsApi.markRead(id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, isRead: true } : item))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const initials = (user?.fullName || 'AT')
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const bottomTabs = (mobileNavItems || navItems).slice(0, 5);

  const renderNavLinkItem = (item: NavItem, isMobile: boolean, collapsed: boolean) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      title={collapsed ? item.label : undefined}
      onClick={() => isMobile && setMobileMenuOpen(false)}
      className={({ isActive }) =>
        cn(
          'flex items-center rounded-xl text-sm font-semibold transition-all border',
          collapsed ? 'justify-center px-2 py-2.5' : 'justify-between gap-3 px-3.5 py-2.5',
          isActive
            ? 'bg-[#DCEAFB] text-[#15458E] border-[#9EC0EC] shadow-soft'
            : 'border-transparent text-slate-700 hover:bg-[#EDF3FB] hover:text-slate-900'
        )
      }
    >
      <span className={cn('flex items-center min-w-0', !collapsed && 'gap-3')}>
        <span className="shrink-0">{item.icon}</span>
        {!collapsed && <span className="truncate">{item.label}</span>}
      </span>
      {!collapsed && item.badge !== undefined && item.badge !== null && (
        <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#1D5BB8] text-white shrink-0">
          {item.badge}
        </span>
      )}
    </NavLink>
  );

  const renderNavLinks = (isMobile = false, collapsed = false) => {
    const hasGroups = navItems.some((item) => Boolean(item.group));

    if (!hasGroups) {
      return (
        <nav className={cn('flex-1 py-4 space-y-1 overflow-y-auto scrollbar-thin', collapsed ? 'px-2' : 'px-3')}>
          {navItems.map((item) => renderNavLinkItem(item, isMobile, collapsed))}
        </nav>
      );
    }

    const groupedNavItems: Array<{ group?: string; items: NavItem[] }> = [];
    for (const item of navItems) {
      const lastGroup = groupedNavItems[groupedNavItems.length - 1];
      if (lastGroup && lastGroup.group === item.group) {
        lastGroup.items.push(item);
      } else {
        groupedNavItems.push({ group: item.group, items: [item] });
      }
    }

    return (
      <nav className={cn('flex-1 py-4 space-y-1 overflow-y-auto scrollbar-thin', collapsed ? 'px-2' : 'px-3')}>
        {groupedNavItems.map((section, groupIdx) => (
          <React.Fragment key={`${section.group || 'ungrouped'}-${groupIdx}`}>
            {collapsed ? (
              groupIdx > 0 && <div className="border-t border-[#E2EBF6] my-2 mx-2" role="separator" />
            ) : (
              section.group && (
                <div
                  className={cn(
                    'text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3.5 pb-1 select-none',
                    groupIdx === 0 ? 'pt-1' : 'pt-3'
                  )}
                >
                  {section.group}
                </div>
              )
            )}
            {section.items.map((item) => renderNavLinkItem(item, isMobile, collapsed))}
          </React.Fragment>
        ))}
      </nav>
    );
  };

  return (
    <div className="min-h-screen bg-[#EEF4FB] text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside
        className={cn(
          'no-print hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-[#C7D6EA] z-30 transition-all duration-200',
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64 xl:w-72'
        )}
      >
        <div
          className={cn(
            'h-16 border-b border-[#C7D6EA] flex items-center shrink-0',
            sidebarCollapsed ? 'justify-center px-2' : 'px-5 gap-3'
          )}
        >
          <Link to="/" className="flex items-center gap-3 min-w-0" title="An Tâm">
            <div className="h-10 w-10 rounded-xl bg-[#1D5BB8] text-white flex items-center justify-center shadow-sm shrink-0">
              <HeartPulse className="h-5 w-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="text-base font-extrabold text-slate-900 leading-tight truncate">
                  An Tâm
                </p>
                <p className="text-[11px] font-medium text-slate-600 truncate">{portalSubtitle}</p>
              </div>
            )}
          </Link>
        </div>

        <div className={cn('pt-4 pb-1', sidebarCollapsed ? 'px-2 flex justify-center' : 'px-4')}>
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title="Mở rộng thanh điều hướng"
              aria-label="Mở rộng thanh điều hướng"
              className="h-9 w-9 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] text-[#15458E] hover:bg-[#DCEAFB] flex items-center justify-center transition-colors"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          ) : (
            <div className="px-3 py-1.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA] flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#15458E] truncate">{portalTitle}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                {user && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700 border border-[#C7D6EA]">
                    {roleBadgeLabels[user.role]}
                  </span>
                )}
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  title="Thu gọn thanh điều hướng"
                  aria-label="Thu gọn thanh điều hướng"
                  className="h-9 w-9 rounded-xl text-slate-600 hover:text-[#15458E] hover:bg-white flex items-center justify-center transition-colors shrink-0"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {renderNavLinks(false, sidebarCollapsed)}

        <div className={cn('border-t border-[#C7D6EA] space-y-2 shrink-0', sidebarCollapsed ? 'p-2' : 'p-3')}>
          {!sidebarCollapsed && sidebarFooter}
          {user &&
            (sidebarCollapsed ? (
              <div className="flex flex-col items-center gap-2 py-1">
                <div
                  title={`${user.fullName} (${user.email})`}
                  className="h-9 w-9 rounded-full bg-[#DCEAFB] text-[#15458E] border border-[#9EC0EC] font-bold text-xs flex items-center justify-center"
                >
                  {initials}
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Đăng xuất"
                  aria-label="Đăng xuất"
                  className="h-9 w-9 rounded-xl text-slate-600 hover:text-rose-700 hover:bg-rose-100 flex items-center justify-center transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-full bg-[#DCEAFB] text-[#15458E] border border-[#9EC0EC] font-bold text-xs flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{user.fullName}</p>
                    <p className="text-[11px] text-slate-600 truncate">{user.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Đăng xuất"
                  aria-label="Đăng xuất"
                  className="h-9 w-9 rounded-xl text-slate-600 hover:text-rose-700 hover:bg-rose-100 flex items-center justify-center transition-colors shrink-0"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ))}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-[#C7D6EA] shadow-2xl z-10">
            <div className="h-16 px-4 border-b border-[#C7D6EA] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-[#1D5BB8] text-white flex items-center justify-center">
                  <HeartPulse className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-slate-900">An Tâm</p>
                  <p className="text-[11px] text-slate-600">{portalTitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="h-9 w-9 rounded-xl text-slate-600 hover:bg-[#EDF3FB] flex items-center justify-center transition-colors"
                aria-label="Đóng menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(true)}
            {user && (
              <div className="p-3 border-t border-[#C7D6EA]">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-rose-700 bg-rose-100/80 border border-rose-300 hover:bg-rose-100 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  Đăng xuất
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 transition-all duration-200',
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64 xl:pl-72'
        )}
      >
        {/* Top Header */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-[#C7D6EA] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden h-9 w-9 rounded-xl text-slate-700 hover:bg-[#EDF3FB] border border-[#9FB5D0] flex items-center justify-center transition-colors"
              aria-label="Mở menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="lg:hidden flex items-center gap-2 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-[#1D5BB8] text-white flex items-center justify-center shrink-0">
                <HeartPulse className="h-4 w-4" />
              </div>
              <span className="font-extrabold text-sm text-slate-900 truncate">An Tâm</span>
            </div>

            {breadcrumbs && breadcrumbs.length > 0 ? (
              <nav className="hidden md:flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />}
                    {crumb.to ? (
                      <Link
                        to={crumb.to}
                        className="text-slate-600 hover:text-[#1D5BB8] font-medium truncate"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span className="font-bold text-slate-900 truncate">{crumb.label}</span>
                    )}
                  </React.Fragment>
                ))}
              </nav>
            ) : (
              <div className="hidden md:block">
                <h1 className="text-sm font-bold text-slate-900">{portalTitle}</h1>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {(onSearchChange || onSearchSubmit) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSearchSubmit?.(localSearch);
                }}
                className="hidden sm:flex items-center relative w-52 md:w-64"
              >
                <Search className="h-4 w-4 text-slate-500 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => {
                    setLocalSearch(e.target.value);
                    onSearchChange?.(e.target.value);
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#9FB5D0] bg-[#EDF3FB] text-xs sm:text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#1D5BB8]"
                />
              </form>
            )}

            {headerActions}

            {/* Notification Bell Popover */}
            {user && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    if (!notifOpen) void loadNotifications();
                  }}
                  className="relative h-9 w-9 rounded-xl border border-[#9FB5D0] bg-white hover:bg-[#EDF3FB] text-slate-700 flex items-center justify-center transition-colors"
                  aria-label="Thông báo"
                >
                  <Bell className="h-4 w-4 sm:h-5 sm:w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-[#C7D6EA] shadow-xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-[#C7D6EA] flex items-center justify-between bg-[#EDF3FB]">
                      <div>
                        <p className="text-sm font-bold text-slate-900">Thông báo</p>
                        <p className="text-[11px] text-slate-600">
                          {unreadCount > 0 ? `${unreadCount} chưa đọc` : 'Đã đọc tất cả'}
                        </p>
                      </div>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D5BB8] hover:underline"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Đọc tất cả
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#C7D6EA]">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-600">
                          Chưa có thông báo mới.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleNotificationClick(n)}
                            className={cn(
                              'w-full text-left px-4 py-3 hover:bg-[#EDF3FB] transition-colors flex items-start gap-2.5 group',
                              !n.isRead && 'bg-[#DCEAFB]/55'
                            )}
                          >
                            <span
                              className={cn(
                                'mt-1.5 h-2 w-2 rounded-full shrink-0',
                                n.isRead ? 'bg-slate-300' : 'bg-[#1D5BB8]'
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-900 group-hover:text-[#1D5BB8] transition-colors">
                                {n.title}
                              </p>
                              <p className="text-xs text-slate-700 mt-0.5 line-clamp-2">{n.message}</p>
                              <p className="text-[11px] text-slate-600 mt-1 flex items-center justify-between">
                                <span>{formatDateTimeVN(n.createdAt)}</span>
                                <span className="text-[#1D5BB8] font-semibold opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-0.5">
                                  Xem ngay <ChevronRight className="h-3 w-3" />
                                </span>
                              </p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* User Avatar Menu */}
            {user && (
              <div className="relative" ref={userRef}>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((o) => !o)}
                  className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl border border-[#9FB5D0] bg-white hover:bg-[#EDF3FB] transition-colors"
                >
                  <div className="h-7 w-7 rounded-lg bg-[#DCEAFB] text-[#15458E] text-xs font-bold flex items-center justify-center">
                    {initials}
                  </div>
                  <span className="hidden md:inline text-xs font-semibold text-slate-800 max-w-[120px] truncate">
                    {user.fullName}
                  </span>
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl border border-[#C7D6EA] shadow-xl py-2 z-50">
                    <div className="px-4 py-2 border-b border-[#C7D6EA]">
                      <p className="text-xs font-bold text-slate-900 truncate">{user.fullName}</p>
                      <p className="text-[11px] text-slate-600 truncate">{user.email}</p>
                    </div>
                    {user.role === 'PATIENT' && (
                      <Link
                        to="/patient/profile"
                        className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-[#EDF3FB]"
                      >
                        <UserIcon className="h-4 w-4 text-slate-600" />
                        Hồ sơ sức khỏe
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <LogOut className="h-4 w-4" />
                      Đăng xuất
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Mobile Bottom Tab Navigation */}
        {bottomTabs.length > 0 && (
          <nav
            className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-[#C7D6EA] px-1 py-1.5 grid gap-1"
            style={{ gridTemplateColumns: `repeat(${bottomTabs.length}, minmax(0, 1fr))` }}
          >
          {bottomTabs.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-xl text-[10px] font-semibold transition-colors',
                  isActive ? 'text-[#15458E] bg-[#DCEAFB]' : 'text-slate-600 hover:text-slate-900'
                )
              }
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="truncate max-w-full">{item.shortLabel || item.label}</span>
            </NavLink>
          ))}
        </nav>
        )}
      </div>
    </div>
  );
};
