'use client';

import { useEffect, useState, useRef, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, Menu, ChevronDown, Search } from 'lucide-react';
import { currentPeriodLabel } from '@/lib/academic-period';
import { useToday } from '@/lib/hooks/useToday';
import { useApp } from '@/lib/context';
import { CANONICAL_ROLES, selectableRoles, type Role } from '@/lib/types';
import { NAV_ITEMS, canAccess, isRoleAuthorized } from '@/lib/navigation';
import { formatDateTime } from '@/lib/utils';
import AnimatedDropdown from '@/components/ui/AnimatedDropdown';

export { CANONICAL_ROLES };

export const ROLE_LABELS: Record<Role, string> = {
  KAPRODI: 'Kaprodi',
  GKM: 'GKM',
  ADMIN_PRODI: 'Admin Prodi',
  DOSEN: 'Dosen',
  DOSEN_VERIFIKATOR: 'Dosen Verifikator',
  DOSEN_WALI: 'Dosen Wali',
  DOSEN_PEMBINA: 'Dosen Pembina UKM',
  KETUA_KELAS: 'Ketua Kelas',
  MAHASISWA: 'Mahasiswa',
  PENGURUS_HIMPUNAN: 'Pengurus Himpunan',
  KOORDINATOR_KP_PSI_PDLK: 'Koordinator KP / PSI / PDLK',
  PENGELOLA_ADUAN: 'Pengelola Aduan',
  MITRA: 'Mitra (eksternal)',
  KOORDINATOR_KP: 'Koordinator KP',
  KOORDINATOR_PSI: 'Koordinator PSI',
  KOORDINATOR_PDLK: 'Koordinator PDLK',
  PETUGAS_KEKERASAN: 'Petugas Kekerasan (Satgas)',
  KOORD_KP: 'Koordinator KP',
  KOORD_TA: 'Koordinator TA',
  KOORD_MAGANG: 'Koordinator Magang',
  HIMPUNAN: 'Himpunan Mahasiswa',
  MITRA_EKSTERNAL: 'Mitra (eksternal)',
  DOSEN_PENCATAT_PELANGGARAN: 'Dosen Pencatat Pelanggaran',
  DOSEN_PEMBINA_UKM: 'Dosen Pembina UKM',
};

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    setActiveRole,
    notifications,
    unreadCount,
    markAsRead,
    refreshNotifications,
    setMobileSidebarOpen,
  } = useApp();
  const today = useToday();

  const [showNotif, setShowNotif] = useState(false);
  const [showRoles, setShowRoles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const notifBtnRef = useRef<HTMLButtonElement>(null);
  const rolesBtnRef = useRef<HTMLButtonElement>(null);

  // Notifikasi mengikuti pekerjaan yang masih menunggu, jadi dimuat ulang tiap berpindah halaman.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    void refreshNotifications();
  }, [pathname, refreshNotifications]);

  const openNotification = (id: string, link?: string) => {
    markAsRead(id);
    if (link && canAccess(link, user.activeRole)) {
      setShowNotif(false);
      router.push(link);
    }
  };

  const availableRoles = selectableRoles(user.roles, user.activeRole);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => isRoleAuthorized(item.roles, user.activeRole)),
    [user.activeRole]
  );

  const currentPageTitle = useMemo(() => {
    if (pathname === '/dashboard') return 'Dashboard';
    const exact = NAV_ITEMS.find((i) => i.href === pathname);
    if (exact) return exact.title;
    const prefixes = NAV_ITEMS.filter((i) => i.href !== '/dashboard' && pathname?.startsWith(i.href + '/'));
    prefixes.sort((a, b) => b.href.length - a.href.length);
    return prefixes[0]?.category || prefixes[0]?.title || 'Dashboard';
  }, [pathname]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return visibleNavItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          (item.category || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [searchQuery, visibleNavItems]);

  const shortName = (user.nama_lengkap || 'Pengguna').split(',')[0].trim();

  return (
    <div className="sticky top-0 z-30 bg-white lg:bg-blue-600">
      <header className="relative h-16 bg-white lg:rounded-tl-[1.75rem] border-b border-slate-100 flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 shadow-[0_2px_12px_rgba(15,23,42,0.03)] text-slate-800">
        {/* Kiri: Tombol Menu khusus Mobile (< lg) & Judul Halaman */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 -ml-1 rounded-xl hover:bg-slate-100 text-slate-700 transition-colors shrink-0 cursor-pointer"
            aria-label="Buka Menu Navigasi"
          >
            <Menu size={20} />
          </button>

          <span className="font-bold text-slate-900 text-base sm:text-lg tracking-tight truncate">
            {currentPageTitle}
          </span>
        </div>

        {/* Kanan: Kolom Pencarian Cepat, Lonceng Notifikasi, dan Profil + Pemilih Peran */}
        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
          {/* Search Bar bergaya SRMS */}
          <div className="hidden md:block relative">
            <div className="relative">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari modul atau fitur..."
                className="w-48 lg:w-64 h-9 bg-[#F3F5F9] border border-transparent focus:border-blue-200 focus:bg-white rounded-xl pl-9 pr-3.5 text-xs sm:text-sm text-slate-700 placeholder:text-slate-400 outline-none transition-colors"
              />
            </div>

            {searchFocused && searchQuery.trim().length > 0 && (
              <div
                role="listbox"
                aria-label="Hasil pencarian modul atau fitur"
                className="absolute right-0 mt-1.5 w-72 rounded-xl bg-white border border-slate-200 shadow-lg py-1.5 z-50"
              >
                {searchResults.length > 0 ? (
                  searchResults.map((item) => (
                    <button
                      key={item.href}
                      type="button"
                      onMouseDown={() => {
                        setSearchQuery('');
                        router.push(item.href);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-blue-50/70 transition-colors flex flex-col cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-slate-800">{item.title}</span>
                      {item.category && (
                        <span className="text-[11px] text-slate-400">{item.category}</span>
                      )}
                    </button>
                  ))
                ) : (
                  <div className="px-4 py-4 text-center flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-0.5">
                      <Search size={14} />
                    </div>
                    <p className="text-xs font-semibold text-slate-700">
                      Modul/fitur tidak ditemukan
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Tidak ada menu yang cocok dengan &ldquo;{searchQuery.trim()}&rdquo;
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Notifikasi dengan Badge Biru SRMS */}
          <div className="relative">
            <button
              type="button"
              ref={notifBtnRef}
              onClick={() => setShowNotif((prev) => !prev)}
              className="relative w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Lihat Notifikasi"
              aria-haspopup="true"
              aria-expanded={showNotif}
            >
              <Bell size={19} />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 bg-[#2563EB] border-2 border-white rounded-full text-[10px] text-white flex items-center justify-center font-bold">
                  {unreadCount}
                </span>
              )}
            </button>

            <AnimatedDropdown
              open={showNotif}
              onClose={() => setShowNotif(false)}
              triggerRef={notifBtnRef}
              className="w-[min(19.5rem,calc(100vw-2rem))] sm:w-96 overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-slate-800 text-xs uppercase tracking-wider">Notifikasi</h3>
                  <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                    {unreadCount} baru
                  </span>
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-500">Tidak ada pekerjaan yang menunggu Anda</p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => openNotification(n.id, n.tautan)}
                      className={`anime-dropdown-item w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        n.is_dibaca ? 'opacity-65 bg-white hover:bg-slate-50' : 'bg-blue-50/40 hover:bg-blue-50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {!n.is_dibaca && (
                          <div className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-800 truncate">{n.judul}</p>
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 break-words">{n.isi}</p>
                          <p className="text-[11px] text-slate-400 mt-1">{formatDateTime(n.created_at)}</p>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </AnimatedDropdown>
          </div>

          {/* Profil & Pemilih Peran bergaya "Hello, Name / Role ⌄" pada referensi SRMS */}
          <div className="relative">
            <button
              type="button"
              ref={rolesBtnRef}
              onClick={() => setShowRoles((prev) => !prev)}
              className="flex items-center gap-2.5 py-1 pl-1 pr-2 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer text-left"
              title="Ganti Peran Aktif"
              aria-haspopup="true"
              aria-expanded={showRoles}
            >
              <div className="w-9 h-9 rounded-full bg-[#DBEAFE] text-[#1D4ED8] border border-blue-200 flex items-center justify-center font-bold text-sm shrink-0">
                <span>{user.nama_lengkap.charAt(0)}</span>
              </div>
              <div className="hidden sm:flex flex-col justify-center min-w-0">
                <span className="text-xs sm:text-[13px] font-bold text-slate-900 leading-tight truncate max-w-[150px]">
                  Halo, {shortName}
                </span>
                <span className="text-[11px] text-slate-500 font-medium leading-tight mt-0.5 truncate max-w-[150px]">
                  {ROLE_LABELS[user.activeRole] || user.activeRole}
                </span>
              </div>
              <ChevronDown
                size={15}
                className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                  showRoles ? 'rotate-180 text-blue-600' : ''
                }`}
              />
            </button>

            <AnimatedDropdown
              open={showRoles}
              onClose={() => setShowRoles(false)}
              triggerRef={rolesBtnRef}
              className="w-64 py-1.5"
            >
              <div className="px-3.5 py-2 border-b border-slate-100">
                <p className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                  Pilih Peran Aktif
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">{today ? `Semester ${currentPeriodLabel(today)}` : 'Semester berjalan'}</p>
              </div>
              <div className="max-h-72 overflow-y-auto py-1">
                {availableRoles.map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      setActiveRole(role);
                      setShowRoles(false);
                    }}
                    className={`anime-dropdown-item w-full text-left px-3.5 py-2 text-sm transition-colors flex items-center justify-between cursor-pointer ${
                      user.activeRole === role
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{ROLE_LABELS[role] || role}</span>
                    {user.activeRole === role && (
                      <span className="text-xs text-blue-600 font-bold ml-2">✓</span>
                    )}
                  </button>
                ))}
              </div>
            </AnimatedDropdown>
          </div>
        </div>
      </header>
    </div>
  );
}
