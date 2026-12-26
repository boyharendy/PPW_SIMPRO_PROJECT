'use client';

import { useState, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, Search } from 'lucide-react';
import { useApp } from '@/lib/context';
import { CANONICAL_ROLES } from '@/lib/types';
import { ROLE_LABELS } from '@/lib/role-labels';
import { NAV_ITEMS, PROFILE_HREF } from '@/lib/navigation';
import { accountNavItems } from '@/lib/role-access';
import AccountMenu from '@/components/layout/AccountMenu';
import NotificationBell from '@/components/layout/NotificationBell';

export { CANONICAL_ROLES, ROLE_LABELS };

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, setMobileSidebarOpen } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const visibleNavItems = useMemo(() => accountNavItems(user), [user]);

  const currentPageTitle = useMemo(() => {
    if (pathname === '/dashboard') return 'Dashboard';
    if (pathname === PROFILE_HREF) return 'Profil Saya';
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

        {/* Kanan: Kolom Pencarian Cepat, Lonceng Notifikasi, dan Menu Akun */}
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

          <NotificationBell />

          <AccountMenu />
        </div>
      </header>
    </div>
  );
}
