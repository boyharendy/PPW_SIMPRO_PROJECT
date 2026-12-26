'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import type { Role } from '@/lib/types';
import { SESSION_ENDED_EVENT, SIGNED_OUT_KEY, TOKEN_ROLE_KEY, authService, tokenStorage, userService } from '@/lib/api';
import type { LoginPayload, UserSession } from '@/lib/types/api';

export interface AuthUser {
  id: string;
  nama_lengkap: string;
  email: string;
  roles: Role[];
  activeRole: Role;
  penanganan_kekerasan?: boolean;
}

/** Isi sementara sebelum sesi terbaca; dasbor belum ditampilkan selama itu. */
export const DEFAULT_USER: AuthUser = { id: '', nama_lengkap: '', email: '', roles: [], activeRole: 'MAHASISWA' };

/** Pengguna dari sesi login: hanya peran yang benar-benar dimilikinya. */
function userFromLogin(session: UserSession): AuthUser {
  return {
    id: session.id,
    nama_lengkap: session.nama_lengkap,
    email: session.email,
    roles: session.roles,
    activeRole: session.active_role,
    penanganan_kekerasan: Boolean(session.penanganan_kekerasan),
  };
}

interface AppContextType {
  user: AuthUser;
  /** Dipakai penjaga halaman untuk memakai peran lain di akun ini; false bila gagal, misalnya peran itu sudah dicabut. */
  switchOwnRole: (role: Role) => Promise<boolean>;
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (v: boolean) => void;
  isAuthenticated: boolean;
  isLoadingSession: boolean;
  isSignedOut: boolean;
  /** Pesan sesi yang perlu dilihat pengguna, misalnya sesi berakhir atau gagal pindah peran. */
  sessionMessage: string | null;
  dismissSessionMessage: () => void;
  /** Tanpa `remember`, pengguna harus masuk lagi setelah peramban ditutup. */
  login: (payload: LoginPayload, remember: boolean) => Promise<void>;
  logout: () => Promise<void>;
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
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser>(DEFAULT_USER);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(true);
  // Mulai dalam status memuat: halaman dasbor baru dirender setelah peran tersimpan & token
  // peran itu siap, supaya tidak sempat tampil/memanggil API sebagai Kaprodi (peran bawaan).
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(true);
  const [isSignedOut, setIsSignedOut] = useState<boolean>(false);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const applyLoginUser = useCallback((session: UserSession) => {
    tokenStorage.setTokenRole(session.active_role);
    const next = userFromLogin(session);
    const seesFlag = next.activeRole === 'PENGELOLA_ADUAN' || next.activeRole === 'PETUGAS_KEKERASAN';
    // Sesi hanya membawa mandat aduan sensitif saat peran pengelolanya dipakai; di luar itu nilai terakhir dipertahankan.
    setUser((prev) => (seesFlag || prev.id !== next.id ? next : { ...next, penanganan_kekerasan: prev.penanganan_kekerasan }));
    setIsAuthenticated(true);
    if (!seesFlag && next.roles.includes('PENGELOLA_ADUAN')) {
      void userService.getMyProfile().then(({ data }) => {
        setUser((prev) => (prev.id === data.id ? { ...prev, penanganan_kekerasan: Boolean(data.penanganan_kekerasan) } : prev));
      }).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function bootstrapSession() {
      if (tokenStorage.isSignedOut()) {
        setIsSignedOut(true);
        setIsLoadingSession(false);
        return;
      }
      if (tokenStorage.isLoginSession()) {
        try {
          const { data } = await authService.getMe();
          if (!isMounted) return;
          applyLoginUser(data);
        } catch {
          if (!isMounted) return;
          // Sesi yang ditolak server sudah diberi pesan sendiri lewat SESSION_ENDED_EVENT.
          setSessionMessage((prev) => prev ?? 'Server belum dapat dihubungi. Muat ulang halaman ini beberapa saat lagi.');
          setIsSignedOut(true);
        }
        if (isMounted) setIsLoadingSession(false);
        return;
      }
      // Belum pernah masuk di perangkat ini, atau masih menyimpan sesi lama tanpa login.
      tokenStorage.clearTokens();
      setIsSignedOut(true);
      setIsLoadingSession(false);
    }

    void bootstrapSession();

    return () => {
      isMounted = false;
    };
  }, [applyLoginUser]);

  // Masuk, keluar, dan perpindahan peran berlaku untuk semua tab.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIGNED_OUT_KEY) {
        if (event.newValue === '1') setIsSignedOut(true);
        else window.location.reload();
      } else if (event.key === TOKEN_ROLE_KEY && event.newValue) {
        void authService.getMe().then(({ data }) => applyLoginUser(data)).catch(() => undefined);
      }
    };
    const onSessionEnded = () => {
      setSessionMessage('Sesi Anda sudah berakhir. Silakan masuk lagi.');
      setIsSignedOut(true);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    };
  }, [applyLoginUser]);

  const switchOwnRole = useCallback(async (role: Role) => {
    try {
      const { data } = await authService.switchRole(role);
      setSessionMessage(null);
      applyLoginUser(data.user);
      return true;
    } catch {
      setSessionMessage('Halaman ini belum bisa dibuka. Coba lagi beberapa saat.');
      return false;
    }
  }, [applyLoginUser]);

  const login = useCallback(async (payload: LoginPayload, remember: boolean) => {
    const res = await authService.login(payload);
    if (res.data?.user && res.data.tokens?.access_token) {
      tokenStorage.setLoginSession(remember);
      applyLoginUser(res.data.user);
      tokenStorage.setSignedOut(false);
      setSessionMessage(null);
      setIsSignedOut(false);
      return;
    }
    throw new Error('API tidak mengembalikan sesi login yang valid.');
  }, [applyLoginUser]);

  const logout = useCallback(async () => {
    // Ditandai lebih dulu supaya permintaan yang sedang berjalan tidak memunculkan pesan sesi berakhir.
    tokenStorage.setSignedOut(true);
    await authService.logout().catch(() => undefined);
    setUser(DEFAULT_USER);
    setSessionMessage(null);
    setIsAuthenticated(true);
    setIsSignedOut(true);
  }, []);

  const dismissSessionMessage = useCallback(() => setSessionMessage(null), []);

  return (
    <AppContext.Provider
      value={{
        user,
        switchOwnRole,
        sidebarOpen,
        setSidebarOpen,
        mobileSidebarOpen,
        setMobileSidebarOpen,
        isAuthenticated,
        isLoadingSession,
        isSignedOut,
        sessionMessage,
        dismissSessionMessage,
        login,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}