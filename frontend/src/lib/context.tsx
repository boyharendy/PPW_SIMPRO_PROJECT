'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { CANONICAL_ROLES, parseRole, type Role, type Notification } from '@/lib/types';
import { rememberRead } from '@/lib/notifications';
import { authService, dashboardService, ensureRoleSessionData, tokenStorage } from '@/lib/api';
import type { LoginPayload } from '@/lib/types/api';

export interface AuthUser {
  id: string;
  nama_lengkap: string;
  email: string;
  roles: Role[];
  activeRole: Role;
  penanganan_kekerasan?: boolean;
}

export interface RolePersona {
  id: string;
  nama_lengkap: string;
  email: string;
  penanganan_kekerasan: boolean;
}

export const ROLE_PERSONAS: Record<string, RolePersona> = {
  KAPRODI: {
    id: 'a0000000-0000-0000-0000-000000000001',
    nama_lengkap: 'Dr. Ahmad Fauzi, M.T.',
    email: 'kaprodi.si@univ.ac.id',
    penanganan_kekerasan: false,
  },
  GKM: {
    id: 'a0000000-0000-0000-0000-000000000002',
    nama_lengkap: 'Dr. Siti Nurhaliza, M.Kom.',
    email: 'gkm.si@univ.ac.id',
    penanganan_kekerasan: true,
  },
  PENGELOLA_ADUAN: {
    id: 'a0000000-0000-0000-0000-000000000002',
    nama_lengkap: 'Dr. Siti Nurhaliza, M.Kom.',
    email: 'gkm.si@univ.ac.id',
    penanganan_kekerasan: true,
  },
  PETUGAS_KEKERASAN: {
    id: 'a0000000-0000-0000-0000-000000000002',
    nama_lengkap: 'Dr. Siti Nurhaliza, M.Kom.',
    email: 'gkm.si@univ.ac.id',
    penanganan_kekerasan: true,
  },
  ADMIN_PRODI: {
    id: 'a0000000-0000-0000-0000-000000000003',
    nama_lengkap: 'Budi Santoso, S.Kom.',
    email: 'admin.si@univ.ac.id',
    penanganan_kekerasan: false,
  },
  DOSEN: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    penanganan_kekerasan: false,
  },
  DOSEN_VERIFIKATOR: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    penanganan_kekerasan: false,
  },
  DOSEN_WALI: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    penanganan_kekerasan: false,
  },
  DOSEN_PEMBINA: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    penanganan_kekerasan: false,
  },
  KOORDINATOR_KP_PSI_PDLK: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    penanganan_kekerasan: false,
  },
  KOORDINATOR_KP: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    penanganan_kekerasan: false,
  },
  KOORDINATOR_PSI: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    penanganan_kekerasan: false,
  },
  KOORDINATOR_PDLK: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    penanganan_kekerasan: false,
  },
  MAHASISWA: {
    id: 'a0000000-0000-0000-0000-000000000005',
    nama_lengkap: 'Rian Pratama',
    email: 'mhs1@student.univ.ac.id',
    penanganan_kekerasan: false,
  },
  KETUA_KELAS: {
    id: 'a0000000-0000-0000-0000-000000000005',
    nama_lengkap: 'Rian Pratama',
    email: 'mhs1@student.univ.ac.id',
    penanganan_kekerasan: false,
  },
  PENGURUS_HIMPUNAN: {
    id: 'a0000000-0000-0000-0000-000000000005',
    nama_lengkap: 'Rian Pratama',
    email: 'mhs1@student.univ.ac.id',
    penanganan_kekerasan: false,
  },
  HIMPUNAN: {
    id: 'a0000000-0000-0000-0000-000000000005',
    nama_lengkap: 'Rian Pratama',
    email: 'mhs1@student.univ.ac.id',
    penanganan_kekerasan: false,
  },
  MITRA: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Mitra Institusi',
    email: 'mitra@institusi.co.id',
    penanganan_kekerasan: false,
  },
  MITRA_EKSTERNAL: {
    id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Mitra Institusi',
    email: 'mitra@institusi.co.id',
    penanganan_kekerasan: false,
  },
};

function hasViolenceHandlingAccess(role: Role, backendFlag?: boolean): boolean {
  if (typeof backendFlag === 'boolean') {
    return backendFlag;
  }
  const persona = ROLE_PERSONAS[role];
  return persona ? persona.penanganan_kekerasan : false;
}

export function buildUserForRole(role: Role): AuthUser {
  const persona = ROLE_PERSONAS[role] || ROLE_PERSONAS.KAPRODI;
  return {
    id: persona.id,
    nama_lengkap: persona.nama_lengkap,
    email: persona.email,
    roles: [...CANONICAL_ROLES],
    activeRole: role,
    penanganan_kekerasan: persona.penanganan_kekerasan,
  };
}

export const DEFAULT_USER: AuthUser = buildUserForRole('KAPRODI');

interface AppContextType {
  user: AuthUser;
  setActiveRole: (role: Role) => void;
  notifications: Notification[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  refreshNotifications: () => Promise<void>;
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (v: boolean) => void;
  isAuthenticated: boolean;
  isLoadingSession: boolean;
  login: (payload: LoginPayload, options?: Pick<RequestInit, 'redirect'>) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AppContext = createContext<AppContextType | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be inside AppProvider');
  return ctx;
}

export function useUser() {
  const app = useApp();
  return {
    user: {
      ...app.user,
      name: app.user.nama_lengkap,
    },
    currentRole: app.user.activeRole,
    setActiveRole: app.setActiveRole,
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser>(DEFAULT_USER);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(true);
  // Mulai dalam status memuat: halaman dasbor baru dirender setelah peran tersimpan & token
  // peran itu siap, supaya tidak sempat tampil/memanggil API sebagai Kaprodi (peran bawaan).
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(true);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const notifRes = await dashboardService.getNotifications();
      if (Array.isArray(notifRes.data)) {
        setNotifications(notifRes.data);
      }
    } catch {
      // Abaikan bila backend sedang offline
    }
  }, []);

  const syncBackendRoleSession = useCallback(async (role: Role, forceRefresh = false) => {
    tokenStorage.setActiveRole(role);
    if (role === 'MITRA' || role === 'MITRA_EKSTERNAL') {
      tokenStorage.clearTokens();
      setUser(buildUserForRole(role));
      setNotifications([]);
      return;
    }
    const sessionData = await ensureRoleSessionData(role, forceRefresh);
    if (sessionData?.user) {
      setUser({
        id: sessionData.user.id,
        nama_lengkap: sessionData.user.nama_lengkap,
        email: sessionData.user.email,
        roles: [...CANONICAL_ROLES],
        activeRole: role,
        penanganan_kekerasan: hasViolenceHandlingAccess(role, sessionData.user.penanganan_kekerasan),
      });
    } else {
      setUser(buildUserForRole(role));
    }
    await loadNotifications();
  }, [loadNotifications]);

  const refreshSession = useCallback(async () => {
    const saved = tokenStorage.getActiveRole();
    const targetRole = parseRole(saved) || user.activeRole || 'KAPRODI';
    try {
      await syncBackendRoleSession(targetRole, false);
    } finally {
      setIsAuthenticated(true);
      setIsLoadingSession(false);
    }
  }, [syncBackendRoleSession, user.activeRole]);

  useEffect(() => {
    let isMounted = true;

    async function bootstrapSession() {
      const saved = tokenStorage.getActiveRole();
      const targetRole: Role = parseRole(saved) || 'KAPRODI';
      tokenStorage.setActiveRole(targetRole);
      if (targetRole === 'MITRA' || targetRole === 'MITRA_EKSTERNAL') {
        if (isMounted) {
          setUser(buildUserForRole(targetRole));
          setNotifications([]);
          setIsLoadingSession(false);
        }
        return;
      }

      let sessionData: Awaited<ReturnType<typeof ensureRoleSessionData>> = null;
      try {
        sessionData = await ensureRoleSessionData(targetRole, false);
      } catch {
        sessionData = null;
      }
      if (!isMounted) return;

      if (sessionData?.user) {
        setUser({
          id: sessionData.user.id,
          nama_lengkap: sessionData.user.nama_lengkap,
          email: sessionData.user.email,
          roles: [...CANONICAL_ROLES],
          activeRole: targetRole,
          penanganan_kekerasan: hasViolenceHandlingAccess(targetRole, sessionData.user.penanganan_kekerasan),
        });
      } else {
        setUser(buildUserForRole(targetRole));
      }
      setIsLoadingSession(false);

      try {
        const notifRes = await dashboardService.getNotifications();
        if (isMounted && Array.isArray(notifRes.data)) {
          setNotifications(notifRes.data);
        }
      } catch {
        // Abaikan bila endpoint notifikasi tidak merespons
      }
    }

    void bootstrapSession();

    return () => {
      isMounted = false;
    };
  }, []);

  const setActiveRole = useCallback(async (role: Role) => {
    tokenStorage.setActiveRole(role);
    setUser(buildUserForRole(role));
    await syncBackendRoleSession(role, true);
  }, [syncBackendRoleSession]);

  const login = useCallback(async (payload: LoginPayload, options?: Pick<RequestInit, 'redirect'>) => {
    const res = await authService.login(payload, options);
    if (res.data?.user && res.data.tokens?.access_token) {
      const u = res.data.user;
      const activeRole = u.active_role || 'KAPRODI';
      tokenStorage.setActiveRole(activeRole);
      tokenStorage.setTokenRole(activeRole);
      setUser({
        id: u.id,
        nama_lengkap: u.nama_lengkap,
        email: u.email,
        roles: [...CANONICAL_ROLES],
        penanganan_kekerasan: hasViolenceHandlingAccess(activeRole, u.penanganan_kekerasan),
        activeRole,
      });
      setIsAuthenticated(true);
      return;
    }
    throw new Error('API tidak mengembalikan sesi login yang valid.');
  }, []);

  const logout = useCallback(async () => {
    await authService.logout().catch(() => undefined);
    tokenStorage.setActiveRole('KAPRODI');
    setUser(DEFAULT_USER);
    setIsAuthenticated(true);
  }, []);

  const markAsRead = useCallback((id: string) => {
    const target = notifications.find((n) => n.id === id);
    if (target) rememberRead(target);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_dibaca: true } : n))
    );
  }, [notifications]);

  const unreadCount = notifications.filter((n) => !n.is_dibaca).length;

  return (
    <AppContext.Provider
      value={{
        user,
        setActiveRole,
        notifications,
        unreadCount,
        markAsRead,
        refreshNotifications: loadNotifications,
        sidebarOpen,
        setSidebarOpen,
        mobileSidebarOpen,
        setMobileSidebarOpen,
        isAuthenticated,
        isLoadingSession,
        login,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}