import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  CheckCheck,
  ChevronRight,
  HeartPulse,
  LogOut,
  Menu,
  Search,
  User as UserIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { HeaderQuickSearch, type QuickSearchProvider } from "./QuickSearchPalette";
import { useAuth } from "@/contexts/AuthContext";
import { notificationsApi } from "@/lib/api";
import type { NotificationDto, Role } from "@/types";
import { formatDateTimeVN } from "@/lib/format";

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
  /** Tìm nhanh (Ctrl + K): tra cứu riêng của cổng, ví dụ người bệnh */
  quickSearch?: QuickSearchProvider;
  children: React.ReactNode;
}

/** Một nhịp chuyển động chung cho thanh trái và nội dung */
const NAV_ANIM_MS = 280;
const NAV_EASE = "cubic-bezier(0.2, 0, 0, 1)";

const WIDE_QUERY = "(min-width: 1280px)";
const SIDEBAR_FULL = "lg:pl-[240px]";
const SIDEBAR_MINI = "lg:pl-[76px]";

const roleBadgeLabels: Record<Role, string> = {
  PATIENT: "Bệnh nhân",
  DOCTOR: "Bác sĩ",
  NURSE: "Điều dưỡng",
  ADMIN: "Quản trị HT",
  CASHIER: "Thu ngân",
  DIRECTOR: "Giám đốc BV",
};

export const AppShell: React.FC<AppShellProps> = ({
  portalTitle,
  portalSubtitle = "Bệnh viện Đa khoa An Tâm",
  navItems,
  mobileNavItems,
  breadcrumbs,
  searchPlaceholder = "Tìm kiếm nhanh...",
  searchValue,
  onSearchChange,
  onSearchSubmit,
  headerActions,
  sidebarFooter,
  quickSearch,
  children,
}) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("antam_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [notifOpen, setNotifOpen] = useState(false);

  /** Màn hình rộng (≥ 1280px): ☰ đẩy nội dung giữa thanh đầy đủ và thanh thu gọn.
   *  Màn hình hẹp hơn: luôn là thanh thu gọn, ☰ mở thanh đầy đủ dạng ngăn kéo đè lên nội dung. */
  const [isWide, setIsWide] = useState<boolean>(() =>
    typeof window === "undefined"
      ? true
      : window.matchMedia(WIDE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(WIDE_QUERY);
    const onChange = () => setIsWide(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("antam_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };
  const miniRail = sidebarCollapsed || !isWide;

  /**
   * Thu gọn thanh trái thì phóng to đều cả trang (như YouTube) thay vì kéo giãn chiều ngang:
   * tỉ lệ = bề rộng khi thu gọn / bề rộng khi mở rộng, nên bố cục giữ nguyên tỉ lệ, chỉ to hơn.
   */
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window === "undefined" ? 1920 : window.innerWidth,
  );
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const contentZoom =
    isWide && sidebarCollapsed
      ? Math.min(1.12, Math.round(((viewportWidth - 76) / (viewportWidth - 240)) * 1000) / 1000)
      : 1;

  /**
   * Hiệu ứng thu/mở kiểu FLIP: bố cục mới (lề + độ phóng to) được áp dụng ngay một lần,
   * rồi phần nội dung chạy từ vị trí/kích thước cũ sang mới bằng transform (GPU),
   * không tính lại bố cục mỗi khung hình nên không bị giật.
   */
  const mainRef = useRef<HTMLElement>(null);
  const contentWrapRef = useRef<HTMLDivElement>(null);
  const flipRef = useRef<{ rect: DOMRect; zoom: number } | null>(null);
  useLayoutEffect(() => {
    const flip = flipRef.current;
    flipRef.current = null;
    const wrap = contentWrapRef.current;
    const main = mainRef.current;
    if (!flip || !wrap || !main) return;

    // Giữ phần nội dung đang ở giữa màn hình vẫn ở giữa sau khi đổi độ phóng to
    const vh = window.innerHeight;
    const ratio = contentZoom / flip.zoom;
    const mainTopDoc = flip.rect.top + window.scrollY;
    const centerDoc = window.scrollY + vh / 2;
    if (ratio !== 1 && centerDoc > mainTopDoc) {
      window.scrollTo(0, (centerDoc - mainTopDoc) * ratio + mainTopDoc - vh / 2);
    }

    const after = main.getBoundingClientRect();
    if (!after.width) return;
    const scale = flip.rect.width / after.width;
    const dx = flip.rect.left - after.left;
    if (Math.abs(dx) < 0.5 && Math.abs(scale - 1) < 0.001) return;
    const wrapRect = wrap.getBoundingClientRect();

    wrap.style.transition = "none";
    wrap.style.willChange = "transform";
    wrap.style.transformOrigin = `${after.left - wrapRect.left}px ${vh / 2 - wrapRect.top}px`;
    wrap.style.transform = `translateX(${dx}px) scale(${scale})`;
    void wrap.offsetWidth; // chốt khung hình đầu trước khi chạy
    const raf = requestAnimationFrame(() => {
      wrap.style.transition = `transform ${NAV_ANIM_MS}ms ${NAV_EASE}`;
      wrap.style.transform = "";
    });
    const cleanup = () => {
      wrap.style.transition = "";
      wrap.style.willChange = "";
      wrap.style.transformOrigin = "";
    };
    const timer = window.setTimeout(cleanup, NAV_ANIM_MS + 60);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      wrap.style.transform = "";
      cleanup();
    };
  }, [contentZoom, miniRail]);

  const handleMenuButton = () => {
    if (isWide) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (mainRef.current && !reduceMotion) {
        flipRef.current = { rect: mainRef.current.getBoundingClientRect(), zoom: contentZoom };
      }
      toggleSidebarCollapsed();
    }
    else setMobileMenuOpen((o) => !o);
  };

  // Esc đóng ngăn kéo điều hướng
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && setMobileMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);

  // Lên màn hình rộng thì đóng ngăn kéo
  useEffect(() => {
    if (isWide) setMobileMenuOpen(false);
  }, [isWide]);

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [localSearch, setLocalSearch] = useState(searchValue || "");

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
      if (
        notifRef.current &&
        !notifRef.current.contains(event.target as Node)
      ) {
        setNotifOpen(false);
      }
      if (userRef.current && !userRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const resolveNotificationTarget = (n: NotificationDto): string => {
    const payload = (
      n.payload && typeof n.payload === "object" ? n.payload : {}
    ) as Record<string, unknown>;
    const directUrl =
      typeof payload.url === "string"
        ? payload.url
        : typeof payload.path === "string"
          ? payload.path
          : null;
    if (directUrl && directUrl.startsWith("/")) {
      return directUrl;
    }

    const appointmentId =
      typeof payload.appointmentId === "string" && payload.appointmentId
        ? payload.appointmentId
        : null;
    const text =
      `${n.title || ""} ${n.message || ""} ${n.type || ""}`.toLowerCase();

    if (user?.role === "DOCTOR") {
      if (appointmentId) return `/doctor/exam/${appointmentId}`;
      if (text.includes("pacs") || text.includes("dicom"))
        return "/doctor/pacs";
      if (
        text.includes("hàng đợi") ||
        text.includes("tiếp nhận") ||
        text.includes("check-in")
      ) {
        return "/doctor";
      }
      return "/doctor/exam";
    }

    if (user?.role === "NURSE") {
      if (
        text.includes("y lệnh") ||
        text.includes("theo dõi") ||
        text.includes("hạ sốt")
      ) {
        return "/nurse/orders";
      }
      if (
        text.includes("hóa đơn") ||
        text.includes("thanh toán") ||
        text.includes("vietqr") ||
        text.includes("thuốc")
      ) {
        return "/nurse/pharmacy";
      }
      if (text.includes("giường") || text.includes("nhập viện"))
        return "/nurse/beds";
      return "/nurse";
    }

    if (user?.role === "CASHIER") {
      if (
        text.includes("nội trú") ||
        text.includes("tạm ứng") ||
        text.includes("quyết toán")
      ) {
        return "/cashier/inpatient";
      }
      return "/cashier";
    }

    if (user?.role === "PATIENT") {
      if (
        text.includes("hóa đơn") ||
        text.includes("thanh toán") ||
        text.includes("vietqr")
      ) {
        return "/patient/billing";
      }
      if (
        text.includes("kết quả") ||
        text.includes("bệnh án") ||
        text.includes("đơn thuốc") ||
        text.includes("cđha") ||
        text.includes("cls")
      ) {
        return "/patient/records";
      }
      if (
        text.includes("lịch hẹn") ||
        text.includes("stt") ||
        text.includes("tái khám")
      ) {
        return "/patient/appointments";
      }
      return "/patient";
    }

    if (user?.role === "ADMIN") {
      return "/admin";
    }

    if (user?.role === "DIRECTOR") {
      if (text.includes("lịch")) return "/director/schedules";
      if (text.includes("báo cáo") || text.includes("doanh thu")) return "/director/reports";
      return "/director";
    }

    return "/";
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
        prev.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifications((prev) =>
        prev.map((item) => ({ ...item, isRead: true })),
      );
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const initials = (user?.fullName || "AT")
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const bottomTabs = (mobileNavItems || navItems).slice(0, 5);

  const groupedNavItems = (() => {
    const sections: Array<{ group?: string; items: NavItem[] }> = [];
    for (const item of navItems) {
      const last = sections[sections.length - 1];
      if (last && last.group === item.group) last.items.push(item);
      else sections.push({ group: item.group, items: [item] });
    }
    return sections;
  })();

  /** Mục đầy đủ: biểu tượng + nhãn trên một hàng (thanh trái mở rộng kiểu YouTube) */
  const renderFullItem = (item: NavItem, closeOnClick: boolean) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      onClick={() => closeOnClick && setMobileMenuOpen(false)}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-4 h-10 px-3 rounded-xl text-sm transition-colors",
          isActive
            ? "bg-[#DCEAFB] text-[#15458E] font-bold"
            : "text-slate-700 font-medium hover:bg-[#EDF3FB] hover:text-slate-900",
        )
      }
    >
      <span className="shrink-0 flex [&>svg]:h-5 [&>svg]:w-5">{item.icon}</span>
      <span className="truncate flex-1">{item.label}</span>
      {item.badge !== undefined && item.badge !== null && (
        <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#1D5BB8] text-white shrink-0">
          {item.badge}
        </span>
      )}
    </NavLink>
  );

  const renderFullNav = (closeOnClick: boolean) => (
    <nav
      className="flex-1 overflow-y-auto scrollbar-thin px-3 py-3"
      aria-label="Điều hướng chính"
    >
      {groupedNavItems.map((section, idx) => (
        <div
          key={`${section.group || "nav"}-${idx}`}
          className={cn(
            "space-y-0.5",
            idx > 0 && "mt-3 pt-3 border-t border-[#E2EBF6]",
          )}
        >
          {section.group && (
            <div className="px-3 pb-1.5 text-[13px] font-bold text-slate-900 select-none">
              {section.group}
            </div>
          )}
          {section.items.map((item) => renderFullItem(item, closeOnClick))}
        </div>
      ))}
    </nav>
  );

  /** Mục thu gọn: biểu tượng ở trên, nhãn ngắn bên dưới (mini guide của YouTube) */
  const renderMiniItem = (item: NavItem) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      title={item.label}
      className={({ isActive }) =>
        cn(
          "flex flex-col items-center justify-center gap-1 w-full py-2 rounded-xl text-[10px] leading-tight transition-colors",
          isActive
            ? "text-[#15458E] font-bold"
            : "text-slate-600 font-medium hover:bg-[#EDF3FB] hover:text-slate-900",
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              "relative flex items-center justify-center h-8 w-12 rounded-full transition-colors [&>svg]:h-5 [&>svg]:w-5",
              isActive && "bg-[#DCEAFB]",
            )}
          >
            {item.icon}
            {item.badge !== undefined && item.badge !== null && (
              <span className="absolute -top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#1D5BB8] text-white text-[9px] font-bold flex items-center justify-center">
                {item.badge}
              </span>
            )}
          </span>
          <span className="max-w-full px-1 truncate text-center">
            {item.shortLabel || item.label}
          </span>
        </>
      )}
    </NavLink>
  );

  const userCard = user && (
    <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#EDF3FB] border border-[#C7D6EA]">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="h-9 w-9 rounded-full bg-[#DCEAFB] text-[#15458E] border border-[#9EC0EC] font-bold text-xs flex items-center justify-center shrink-0">
          {initials}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-900 truncate">
            {user.fullName}
          </p>
          <p className="text-[11px] text-slate-600 truncate">
            {roleBadgeLabels[user.role]}
          </p>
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
  );

  const menuButton = (
    onClick: () => void,
    label: string,
    expanded: boolean,
  ) => (
    <button
      type="button"
      onClick={onClick}
      className="h-10 w-10 rounded-full text-slate-700 hover:bg-[#EDF3FB] active:bg-[#DCEAFB] flex items-center justify-center transition-colors shrink-0"
      aria-label={label}
      aria-expanded={expanded}
      title={label}
    >
      <Menu className="h-5 w-5" />
    </button>
  );

  const brand = (
    <Link
      to="/"
      className="flex items-center gap-2.5 min-w-0 shrink-0"
      title={`An Tâm · ${portalSubtitle}`}
    >
      <div className="h-9 w-9 rounded-xl bg-[#1D5BB8] text-white flex items-center justify-center shadow-sm shrink-0">
        <HeartPulse className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-[15px] font-extrabold text-slate-900 leading-tight">
          An Tâm
        </p>
        <p className="text-[11px] font-medium text-slate-600 leading-tight truncate max-w-[150px]">
          {portalTitle}
        </p>
      </div>
    </Link>
  );

  return (
    <div className="min-h-screen bg-[#EEF4FB] text-slate-900">
      {/* Thanh trên cùng trải hết chiều ngang: nút ☰ và logo ở góc trái như YouTube */}
      <header className="no-print sticky top-0 z-40 h-16 bg-white/95 backdrop-blur border-b border-[#C7D6EA] px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {menuButton(
            handleMenuButton,
            isWide && !sidebarCollapsed
              ? "Thu gọn thanh điều hướng"
              : "Mở thanh điều hướng",
            isWide ? !sidebarCollapsed : mobileMenuOpen,
          )}
          <div className="hidden sm:block">{brand}</div>
          <div className="sm:hidden h-8 w-8 rounded-lg bg-[#1D5BB8] text-white flex items-center justify-center shrink-0">
            <HeartPulse className="h-4 w-4" />
          </div>

          <span
            className="hidden md:block h-6 w-px bg-[#C7D6EA] mx-1 shrink-0"
            aria-hidden
          />

          {breadcrumbs && breadcrumbs.length > 0 ? (
            <nav className="hidden md:flex items-center gap-1.5 text-xs sm:text-sm min-w-0">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb.label}-${idx}`}>
                  {idx > 0 && (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  )}
                  {crumb.to ? (
                    <Link
                      to={crumb.to}
                      className="text-slate-600 hover:text-[#1D5BB8] font-medium truncate"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-bold text-slate-900 truncate">
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          ) : (
            <div className="hidden md:block">
              <h1 className="text-sm font-bold text-slate-900">
                {portalTitle}
              </h1>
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

          {!(onSearchChange || onSearchSubmit) && (
            <div className="hidden sm:block w-64 md:w-80 lg:w-96">
              <HeaderQuickSearch navItems={navItems} provider={quickSearch} />
            </div>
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
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-[#C7D6EA] shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-[#C7D6EA] flex items-center justify-between bg-[#EDF3FB]">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Thông báo
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {unreadCount > 0
                          ? `${unreadCount} chưa đọc`
                          : "Đã đọc tất cả"}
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
                            "w-full text-left px-4 py-3 hover:bg-[#EDF3FB] transition-colors flex items-start gap-2.5 group",
                            !n.isRead && "bg-[#DCEAFB]/55",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-1.5 h-2 w-2 rounded-full shrink-0",
                              n.isRead ? "bg-slate-300" : "bg-[#1D5BB8]",
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 group-hover:text-[#1D5BB8] transition-colors">
                              {n.title}
                            </p>
                            <p className="text-xs text-slate-700 mt-0.5 line-clamp-2">
                              {n.message}
                            </p>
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
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {user.fullName}
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">
                      {user.email}
                    </p>
                  </div>
                  {user.role === "PATIENT" && (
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


      {/* Thanh trái cố định dưới thanh trên cùng: đầy đủ (240px) hoặc thu gọn (76px) */}
      <aside
        aria-label="Thanh điều hướng"
        className={cn(
          "no-print hidden lg:flex flex-col fixed left-0 top-16 bottom-0 z-30 overflow-hidden bg-white border-r border-[#C7D6EA] [contain:layout_paint] transition-[width] duration-[280ms] ease-[cubic-bezier(0.2,0,0,1)]",
          miniRail ? "w-[76px]" : "w-[240px]",
        )}
      >
        {miniRail ? (
          <div key="mini" className="antam-nav-fade flex-1 min-h-0 w-[76px] flex flex-col">
            <nav
              className="flex-1 overflow-y-auto scrollbar-thin px-1.5 py-2 space-y-0.5"
              aria-label="Điều hướng chính"
            >
              {navItems.map(renderMiniItem)}
            </nav>
            {user && (
              <div className="px-1.5 py-2 border-t border-[#E2EBF6]">
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Đăng xuất"
                  className="flex flex-col items-center justify-center gap-1 w-full py-2 rounded-xl text-[10px] font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                >
                  <span className="flex items-center justify-center h-8 w-12">
                    <LogOut className="h-5 w-5" />
                  </span>
                  Đăng xuất
                </button>
              </div>
            )}
          </div>
        ) : (
          <div key="full" className="antam-nav-fade flex-1 min-h-0 w-[240px] flex flex-col">
            {renderFullNav(false)}
            <div className="p-3 border-t border-[#C7D6EA] space-y-2 shrink-0">
              {sidebarFooter}
              {userCard}
            </div>
          </div>
        )}
      </aside>

      {/* Ngăn kéo điều hướng đầy đủ đè lên nội dung (màn hình < 1280px) */}
      {!isWide && (
        <div
          className={cn(
            "no-print fixed inset-0 z-50 xl:hidden transition-[visibility] duration-[280ms]",
            mobileMenuOpen ? "visible" : "invisible",
          )}
          aria-hidden={!mobileMenuOpen}
        >
          <div
            className={cn(
              "absolute inset-0 bg-slate-900/40 transition-opacity duration-[280ms]",
              mobileMenuOpen ? "opacity-100" : "opacity-0",
            )}
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            className={cn(
              "relative w-[260px] max-w-[85vw] h-full bg-white flex flex-col shadow-2xl transition-transform duration-[280ms] ease-[cubic-bezier(0.2,0,0,1)]",
              mobileMenuOpen ? "translate-x-0" : "-translate-x-full",
            )}
          >
            <div className="h-16 px-3 sm:px-4 border-b border-[#C7D6EA] flex items-center gap-2 sm:gap-3 shrink-0">
              {menuButton(
                () => setMobileMenuOpen(false),
                "Đóng thanh điều hướng",
                true,
              )}
              {brand}
            </div>
            {renderFullNav(true)}
            {user && mobileMenuOpen && (
              <div className="p-3 border-t border-[#C7D6EA] shrink-0">
                {userCard}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Nội dung: thanh trái thu gọn thì nội dung phóng to đều để lấp chỗ trống */}
      <div
        className={cn(
          "flex flex-col min-w-0 min-h-[calc(100vh-4rem)]",
          miniRail ? SIDEBAR_MINI : SIDEBAR_FULL,
        )}
      >
        <div ref={contentWrapRef} className="flex-1 flex flex-col">
          <main
            ref={mainRef}
            className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 w-full max-w-[1440px] mx-auto"
            style={contentZoom !== 1 ? { zoom: contentZoom } : undefined}
          >
            {children}
          </main>
        </div>

        {/* Mobile Bottom Tab Navigation */}
        {bottomTabs.length > 0 && (
          <nav
            className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-[#C7D6EA] px-1 py-1.5 grid gap-1"
            style={{
              gridTemplateColumns: `repeat(${bottomTabs.length}, minmax(0, 1fr))`,
            }}
          >
            {bottomTabs.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-xl text-[10px] font-semibold transition-colors",
                    isActive
                      ? "text-[#15458E] bg-[#DCEAFB]"
                      : "text-slate-600 hover:text-slate-900",
                  )
                }
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate max-w-full">
                  {item.shortLabel || item.label}
                </span>
              </NavLink>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
};
