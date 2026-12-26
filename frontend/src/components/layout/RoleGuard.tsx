'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useApp } from '@/lib/context';
import { canAccess } from '@/lib/navigation';
import { roleForPath } from '@/lib/role-access';

/**
 * Menjaga halaman menurut peran akun. Bila akun memegang beberapa peran, peran yang cocok
 * untuk halaman itu dipakai otomatis sebelum isinya dimuat.
 */
export default function RoleGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, isLoadingSession, switchOwnRole } = useApp();
  const handledPath = useRef<string | null>(null);
  const [failedPath, setFailedPath] = useState<string | null>(null);

  const role = isLoadingSession ? null : roleForPath(pathname, user);
  const needed = role !== null && role !== user.activeRole ? role : null;

  useEffect(() => {
    if (isLoadingSession) return;
    const apply = async () => {
      if (needed && !(await switchOwnRole(needed))) setFailedPath(pathname);
    };
    // Hanya saat halaman baru dibuka. Bila perannya berpindah ketika halaman ini tetap terbuka
    // (misalnya dari tab lain), tunggu sampai tab ini dipakai lagi supaya dua tab tidak saling berebut.
    if (handledPath.current !== pathname) {
      handledPath.current = pathname;
      void apply();
      return;
    }
    if (!needed) return;
    const resume = () => void apply();
    window.addEventListener('focus', resume, { once: true });
    window.addEventListener('pointerdown', resume, { once: true });
    return () => {
      window.removeEventListener('focus', resume);
      window.removeEventListener('pointerdown', resume);
    };
  }, [isLoadingSession, needed, pathname, switchOwnRole]);

  if (isLoadingSession || (needed && failedPath !== pathname)) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  // Bila perpindahan gagal, halaman tetap tampil selama peran yang sekarang juga berhak.
  if (role === null || (needed && !canAccess(pathname, user.activeRole))) {
    return (
      <div className="mx-auto my-12 max-w-xl rounded-2xl border border-red-200 bg-white p-6 sm:p-8 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-red-100 p-3 text-red-600">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <div className="flex-1 space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700 border border-red-200">
              403 FORBIDDEN
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Akses Ditolak (Hak Akses Terbatas)
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Akun Anda tidak memiliki wewenang untuk membuka halaman ini.
            </p>
            <p className="text-xs text-slate-500">
              Bila Anda seharusnya memiliki akses, hubungi Admin Prodi.
            </p>
            <div className="pt-3">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors shadow-xs"
              >
                <ArrowLeft className="h-4 w-4" />
                Kembali ke Dashboard Utama
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
