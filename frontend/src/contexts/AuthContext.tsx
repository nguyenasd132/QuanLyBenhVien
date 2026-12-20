import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AuthUserDto, Role } from '@/types';
import {
  authApi,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
  type RegisterPayload,
} from '@/lib/api';

export interface DemoAccountInfo {
  role: Role;
  roleLabel: string;
  name: string;
  email: string;
  password: string;
  note: string;
}

export const DEMO_ACCOUNTS: DemoAccountInfo[] = [
  {
    role: 'DIRECTOR',
    roleLabel: 'Giám đốc • TV1',
    name: 'Dương Trung Nguyên',
    email: 'trungnguyen.admin@antam.vn',
    password: '123456',
    note: 'Nhóm trưởng • Bảng điều khiển, báo cáo, lịch bác sĩ & nhật ký',
  },
  {
    role: 'PATIENT',
    roleLabel: 'Bệnh nhân • TV2',
    name: 'Dương Vũ Khánh Duy',
    email: 'khanhduy.patient@antam.vn',
    password: '123456',
    note: 'BN-08260 • Cổng sức khỏe: đặt lịch, kết quả, thanh toán',
  },
  {
    role: 'DOCTOR',
    roleLabel: 'Bác sĩ • TV3',
    name: 'BS. Phạm Trần Quốc Thịnh',
    email: 'quocthinh.doctor@antam.vn',
    password: '123456',
    note: 'BS-009 • Nội tổng quát • Khám bệnh & kê đơn',
  },
  {
    role: 'NURSE',
    roleLabel: 'Điều dưỡng • TV4',
    name: 'ĐD. Nguyễn Văn Tuấn',
    email: 'vantuan.nurse@antam.vn',
    password: '123456',
    note: 'DD-003 • Tiếp nhận, Y lệnh, Phát thuốc & Giường bệnh',
  },
  {
    role: 'CASHIER',
    roleLabel: 'Thu ngân',
    name: 'TN. Trần Thị Lan',
    email: 'thungan.lan@antam.vn',
    password: '123456',
    note: 'Phòng Tài chính Kế toán • Thu viện phí, CLS, tạm ứng & quyết toán nội trú',
  },
  {
    role: 'ADMIN',
    roleLabel: 'Quản trị hệ thống • TV5',
    name: 'Châu Kiến Lâm',
    email: 'kienlam.admin@antam.vn',
    password: '123456',
    note: 'Tài khoản nhân viên, khoa phòng, giường & danh mục',
  },
];

interface AuthContextValue {
  user: AuthUserDto | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<AuthUserDto>;
  loginWithOtp: (phone: string, otp: string) => Promise<AuthUserDto>;
  register: (payload: RegisterPayload) => Promise<AuthUserDto>;
  logout: () => void;
  refreshUser: () => Promise<AuthUserDto | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function getRoleHomePath(role: Role): string {
  switch (role) {
    case 'PATIENT':
      return '/patient';
    case 'DOCTOR':
      return '/doctor';
    case 'NURSE':
      return '/nurse';
    case 'ADMIN':
      return '/admin';
    case 'DIRECTOR':
      return '/director';
    case 'CASHIER':
      return '/cashier';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const logout = useCallback(() => {
    if (getStoredToken()) {
      // Thu hồi token trên máy chủ (không chờ, không chặn đăng xuất nếu mạng lỗi)
      void authApi.logout().catch(() => undefined);
    }
    setStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const refreshUser = useCallback(async () => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setUser(null);
      setToken(null);
      setIsLoading(false);
      return null;
    }
    try {
      const res = await authApi.me();
      setUser(res.user);
      setToken(activeToken);
      return res.user;
    } catch {
      logout();
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    if (getStoredToken()) {
      void refreshUser();
    } else {
      setIsLoading(false);
    }
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authApi.login(email, password);
    setStoredToken(res.token);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const loginWithOtp = useCallback(async (phone: string, otp: string) => {
    const res = await authApi.verifyOtp(phone, otp);
    setStoredToken(res.token);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const res = await authApi.register(payload);
    setStoredToken(res.token);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      isAuthenticated: Boolean(user && token),
      login,
      loginWithOtp,
      register,
      logout,
      refreshUser,
    }),
    [user, token, isLoading, login, loginWithOtp, register, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
