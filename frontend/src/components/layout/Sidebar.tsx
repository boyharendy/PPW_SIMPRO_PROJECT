'use client';

import { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useApp } from '@/lib/context';
import { animate, remove } from 'animejs';
import { NAV_ITEMS, isRoleAuthorized } from '@/lib/navigation';
import type { NavItem, BusinessTrip, Complaint, RpsSubmission, Publication } from '@/lib/types';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockBusinessTrips,
  mockComplaints,
  mockRpsSubmissions,
  mockPublications,
} from '@/lib/mock-data';
import AnimatedSimproLogo from '@/components/Logo/AnimatedSimproLogo';
import AnimatedCollapse from '@/components/ui/AnimatedCollapse';
import { CANONICAL_ROLES, ROLE_LABELS } from '@/components/layout/Header';
import {
  LayoutDashboard, FileCheck, Wallet, SmilePlus, FileText,
  GraduationCap, Users, BookOpen, Handshake, Settings,
  ChevronDown, Plane, BookCheck, ClipboardCheck,
  MessageSquareHeart, ShieldAlert, FileSpreadsheet, PieChart,
  ExternalLink, Layers, Award, Clock, Compass, Calendar, FileBadge
} from 'lucide-react';

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  SmilePlus,
  FileText,
  Handshake,
  BookOpen,
  FileCheck,
  ClipboardCheck,
  PieChart,
  Plane,
  FileSpreadsheet,
  Wallet,
  BookCheck,
  GraduationCap,
  MessageSquareHeart,
  ShieldAlert,
  Settings,
  Users,
  Award,
  Clock,
  Compass,
  Calendar,
  FileBadge,
  Layers,
};

const categoryIconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  'Utama': LayoutDashboard,
  'Laporan Perwalian': Users,
  'Beasiswa & Jam Karya': Clock,
  'Pelanggaran & Sanksi': ShieldAlert,
  'Unit Kegiatan Mahasiswa': Compass,
  'Program Kerja Himpunan': Calendar,
  'Sertifikat Mahasiswa': FileBadge,
  'Kepuasan Mitra': SmilePlus,
  'Publikasi': BookOpen,
  'Perjalanan Dinas': Plane,
  'Anggaran & RKA': Wallet,
  'Mutu Pembelajaran': BookCheck,
  'Layanan Aduan': MessageSquareHeart,
  'Pengaturan': Settings,
};

const subscribeNoop = () => () => {};

export default function Sidebar() {
  const pathname = usePathname();
  const { user, setActiveRole, sidebarOpen, setSidebarOpen, mobileSidebarOpen, setMobileSidebarOpen } = useApp();
  const isHydrated = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [isDesktop, setIsDesktop] = useState(true);
  const [mobileRolePickerOpen, setMobileRolePickerOpen] = useState(false);

  const availableRoles = (user?.roles && user.roles.length > 0)
    ? CANONICAL_ROLES.filter((r) => user.roles.includes(r))
    : [user.activeRole];

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const syncViewport = () => {
      setIsDesktop(mq.matches);
      if (mq.matches) {
        setMobileSidebarOpen(false);
        setMobileRolePickerOpen(false);
      }
    };
    syncViewport();
    mq.addEventListener('change', syncViewport);
    return () => mq.removeEventListener('change', syncViewport);
  }, [setMobileSidebarOpen]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileSidebarOpen, setMobileSidebarOpen]);

  const isExpanded = isDesktop ? sidebarOpen : true;

  const visibleItems = NAV_ITEMS.filter(item =>
    isRoleAuthorized(item.roles, user.activeRole)
  );

  const categories = Array.from(new Set(visibleItems.map(item => item.category || 'Lainnya')));

  const activeItemHref = (() => {
    const exact = visibleItems.find((item) => item.href === pathname);
    if (exact) return exact.href;

    const prefixMatches = visibleItems.filter((item) => {
      if (item.href === '/dashboard') {
        return pathname === '/dashboard';
      }
      return pathname.startsWith(item.href + '/');
    });

    if (prefixMatches.length > 0) {
      prefixMatches.sort((a, b) => b.href.length - a.href.length);
      return prefixMatches[0].href;
    }

    return null;
  })();

  const [visitedPages, setVisitedPages] = useState<Set<string>>(() =>
    activeItemHref ? new Set([activeItemHref]) : new Set()
  );
  const [prevActiveHref, setPrevActiveHref] = useState<string | null>(activeItemHref);
  const [, setStorageVersion] = useState(0);

  if (activeItemHref !== prevActiveHref) {
    setPrevActiveHref(activeItemHref);
    if (activeItemHref && !visitedPages.has(activeItemHref)) {
      const next = new Set(visitedPages);
      next.add(activeItemHref);
      setVisitedPages(next);
    }
  }

  useEffect(() => {
    const handleStorageChange = () => setStorageVersion((v) => v + 1);
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('simpro_storage_change', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('simpro_storage_change', handleStorageChange);
    };
  }, []);

  const getItemBadge = (item: NavItem): number => {
    if (!isHydrated || item.href === activeItemHref || visitedPages.has(item.href)) return 0;

    if (item.href === '/dashboard/perjalanan-dinas/persetujuan') {
      const trips = storageSync.get<BusinessTrip[]>(STORAGE_KEYS.TRIPS, mockBusinessTrips);
      return trips.filter((t) => t.status === 'DIAJUKAN').length;
    }
    if (item.href === '/dashboard/kelola/aduan') {
      const complaints = storageSync.get<Complaint[]>(STORAGE_KEYS.COMPLAINTS, mockComplaints);
      return complaints.filter((c) => !c.is_sensitif && c.status === 'DITERIMA').length;
    }
    if (item.href === '/dashboard/kelola/aduan/sensitif') {
      const complaints = storageSync.get<Complaint[]>(STORAGE_KEYS.COMPLAINTS, mockComplaints);
      return complaints.filter((c) => c.is_sensitif && (c.status === 'DITERIMA' || c.status === 'DIVERIFIKASI')).length;
    }
    if (item.href === '/dashboard/rps/review-saya') {
      const rps = storageSync.get<RpsSubmission[]>(STORAGE_KEYS.RPS_SUBMISSIONS, mockRpsSubmissions);
      return rps.filter((r) => r.status === 'DIAJUKAN' || r.status === 'DIREVIEW').length;
    }
    if (item.href === '/dashboard/publikasi/verifikasi') {
      const verifs = storageSync.get<Array<{ status?: string }>>(STORAGE_KEYS.PUBLICATION_VERIFICATIONS, []);
      if (verifs && verifs.length > 0) {
        return verifs.filter((v) => v.status === 'MENUNGGU').length;
      }
      const pubs = storageSync.get<Publication[]>(STORAGE_KEYS.PUBLICATIONS, mockPublications);
      return pubs.filter((p) => p.status_verifikasi === 'MENUNGGU').length;
    }

    return item.badge || 0;
  };

  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    categories.forEach((cat) => {
      const catItems = visibleItems.filter((i) => (i.category || 'Lainnya') === cat);
      if (catItems.some((item) => item.href === activeItemHref)) {
        initial[cat] = true;
      }
    });
    return initial;
  });

  const [prevOpenHref, setPrevOpenHref] = useState<string | null>(activeItemHref);
  if (activeItemHref !== prevOpenHref) {
    setPrevOpenHref(activeItemHref);
    const activeCat = categories.find((cat) =>
      visibleItems
        .filter((i) => (i.category || 'Lainnya') === cat)
        .some((item) => item.href === activeItemHref)
    );
    if (activeCat && !openCategories[activeCat]) {
      setOpenCategories((prev) => ({ ...prev, [activeCat]: true }));
    }
  }

  const toggleCategory = (cat: string) => {
    if (isDesktop && !sidebarOpen) {
      setSidebarOpen(true);
      setOpenCategories((prev) => ({ ...prev, [cat]: true }));
      return;
    }
    setOpenCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    if (isExpanded) {
      remove('.simpro-nav-text-container');
      remove('.simpro-nav-badge');
      remove('.simpro-nav-public-block');

      animate('.simpro-nav-text-container', {
        maxWidth: [0, 180],
        opacity: [0, 1],
        translateX: [-6, 0],
        duration: 380,
        delay: 80,
        ease: 'outCubic',
      });

      animate('.simpro-nav-badge', {
        opacity: [0, 1],
        scale: [0.7, 1],
        duration: 250,
        delay: 180,
        ease: 'outBack(1.2)',
      });

      animate('.simpro-nav-public-block', {
        maxHeight: [0, 140],
        opacity: [0, 1],
        duration: 350,
        delay: 100,
        ease: 'outCubic',
      });
    } else {
      remove('.simpro-nav-text-container');
      remove('.simpro-nav-badge');
      remove('.simpro-nav-public-block');

      animate('.simpro-nav-text-container', {
        maxWidth: [180, 0],
        opacity: [1, 0],
        translateX: [0, -6],
        duration: 200,
        ease: 'outQuad',
      });

      animate('.simpro-nav-badge', {
        opacity: [1, 0],
        scale: [1, 0.7],
        duration: 150,
        ease: 'outQuad',
      });

      animate('.simpro-nav-public-block', {
        maxHeight: [140, 0],
        opacity: [1, 0],
        duration: 200,
        ease: 'outQuad',
      });
    }
  }, [isExpanded]);

  return (
    <>
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/45 z-40 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Navigasi Utama"
        className={`
          fixed top-0 left-0 z-50 h-dvh lg:h-screen
          bg-blue-600
          transition-[width,transform] duration-300 lg:duration-500 ease-out
          flex flex-col shadow-xl
          w-64 ${sidebarOpen ? 'lg:w-64' : 'lg:w-20'}
          lg:relative
          ${mobileSidebarOpen ? 'translate-x-0 pointer-events-auto' : '-translate-x-full pointer-events-none lg:translate-x-0 lg:pointer-events-auto'}
        `}
      >
        <AnimatedSimproLogo
          collapsed={!isExpanded}
          onToggleCollapse={(nextCollapsed) => setSidebarOpen(!nextCollapsed)}
          onMobileClose={() => setMobileSidebarOpen(false)}
        />

        <div className="flex-1 bg-white rounded-t-[1.5rem] lg:rounded-t-[1.5rem] flex flex-col pt-4 lg:pt-5 overflow-hidden relative shadow-[0_-8px_15px_-3px_rgba(0,0,0,0.08)]">
          <div className="lg:hidden px-3 pb-3 mb-2 border-b border-slate-100 space-y-2 shrink-0">
            <div className="flex items-center gap-2 rounded-full bg-slate-50 border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">Semester Ganjil 2024/2025</span>
            </div>
            <div>
              <button
                type="button"
                onClick={() => setMobileRolePickerOpen((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                aria-expanded={mobileRolePickerOpen}
              >
                <span className="truncate">
                  <span className="text-slate-500 font-normal">Peran: </span>
                  {ROLE_LABELS[user.activeRole] || user.activeRole}
                </span>
                <ChevronDown
                  size={14}
                  className={`text-slate-500 shrink-0 transition-transform duration-200 ${
                    mobileRolePickerOpen ? 'rotate-180 text-blue-600' : ''
                  }`}
                />
              </button>
              <AnimatedCollapse open={mobileRolePickerOpen} duration={200}>
                <div className="mt-1.5 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 divide-y divide-slate-50">
                  {availableRoles.map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        setActiveRole(role);
                        setMobileRolePickerOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between ${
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
              </AnimatedCollapse>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 space-y-1 custom-scrollbar">
            {categories.map((cat) => {
              const catItems = visibleItems.filter((i) => (i.category || 'Lainnya') === cat);
              if (catItems.length === 0) return null;

              if (cat === 'Utama') {
                const mainItem = catItems[0];
                const isActive = mainItem.href === activeItemHref;
                const MainIcon = iconMap[mainItem.icon] || LayoutDashboard;

                return (
                  <Link
                    key={mainItem.href}
                    href={mainItem.href}
                    onClick={() => {
                      if (!isDesktop) setMobileSidebarOpen(false);
                    }}
                    className={`
                      group flex items-center px-3.5 py-2.5 rounded-xl text-sm font-semibold
                      transition-colors duration-150 mb-1.5 overflow-hidden
                      ${isActive
                        ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_-2px_rgba(37,99,235,0.35)]'
                        : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50'
                      }
                    `}
                    title={!isExpanded ? mainItem.title : undefined}
                  >
                    <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                      <MainIcon
                        className={`w-4 h-4 transition-colors ${
                          isActive ? 'text-white' : 'text-slate-500 group-hover:text-blue-600'
                        }`}
                      />
                    </div>
                    <div
                      className="simpro-nav-text-container flex-1 min-w-0 flex items-center justify-between ml-2.5 overflow-hidden whitespace-nowrap"
                      style={{
                        maxWidth: isExpanded ? '180px' : '0px',
                        opacity: isExpanded ? 1 : 0,
                      }}
                    >
                      <span className="truncate">{mainItem.title}</span>
                    </div>
                  </Link>
                );
              }

              const CategoryIcon = categoryIconMap[cat] || Layers;
              const isCatOpen = !!openCategories[cat];
              const isChildActive = catItems.some((item) => item.href === activeItemHref);
              const totalCategoryBadge = catItems.reduce((sum, item) => sum + getItemBadge(item), 0);

              return (
                <div key={cat} className="space-y-0.5 mb-1">
                  <button
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`
                      w-full flex items-center px-3.5 py-2.5 rounded-xl text-sm font-medium
                      transition-colors duration-150 text-left cursor-pointer overflow-hidden
                      ${isChildActive
                        ? 'text-blue-700 bg-blue-50/80 font-semibold'
                        : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50'
                      }
                    `}
                    title={!isExpanded ? cat : undefined}
                    aria-expanded={isCatOpen}
                  >
                    <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                      <CategoryIcon
                        className={`w-4 h-4 transition-colors ${
                          isChildActive ? 'text-blue-600' : 'text-slate-500'
                        }`}
                      />
                    </div>

                    <div
                      className="simpro-nav-text-container flex-1 min-w-0 flex items-center justify-between ml-2.5 overflow-hidden whitespace-nowrap"
                      style={{
                        maxWidth: isExpanded ? '180px' : '0px',
                        opacity: isExpanded ? 1 : 0,
                      }}
                    >
                      <span className="truncate">{cat}</span>
                      <div className="flex items-center gap-1.5 ml-2 flex-shrink-0">
                        {!isCatOpen && totalCategoryBadge > 0 && (
                          <span className="simpro-nav-badge bg-blue-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                            {totalCategoryBadge}
                          </span>
                        )}
                        <ChevronDown
                          size={15}
                          className={`text-slate-400 transition-transform duration-200 ${
                            isCatOpen ? 'rotate-180 text-blue-600' : ''
                          }`}
                        />
                      </div>
                    </div>
                  </button>

                  <AnimatedCollapse open={isExpanded && isCatOpen} duration={220}>
                    <div className="mt-0.5 mb-1 space-y-0.5 pl-2 pr-0.5 py-0.5">
                      {catItems.map((item) => {
                        const Icon = iconMap[item.icon] || LayoutDashboard;
                        const isExactActive = item.href === activeItemHref;
                        const itemBadge = getItemBadge(item);

                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => {
                              if (!isDesktop) setMobileSidebarOpen(false);
                            }}
                            className={`
                              anime-collapse-item group flex items-center px-3 py-2 rounded-xl text-sm font-medium
                              transition-colors duration-150 cursor-pointer overflow-hidden
                              ${isExactActive
                                ? 'bg-[#2563EB] text-white font-semibold shadow-xs'
                                : 'text-slate-600 hover:text-blue-600 hover:bg-slate-100/70'
                              }
                            `}
                            title={item.title}
                          >
                            <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                              <Icon
                                className={`w-4 h-4 transition-colors ${
                                  isExactActive ? 'text-white' : 'text-slate-400 group-hover:text-blue-600'
                                }`}
                              />
                            </div>
                            <div className="flex-1 min-w-0 ml-2.5 flex items-center justify-between overflow-hidden whitespace-nowrap">
                              <span className="leading-snug text-left truncate flex-1">
                                {item.title}
                              </span>
                              {itemBadge > 0 && (
                                <span
                                  className={`ml-1.5 flex-shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${
                                    isExactActive ? 'bg-white text-blue-600' : 'bg-blue-600 text-white'
                                  }`}
                                >
                                  {itemBadge}
                                </span>
                              )}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </AnimatedCollapse>
                </div>
              );
            })}

            <div
              className="simpro-nav-public-block overflow-hidden transition-none border-t border-slate-100 mt-2"
              style={{
                maxHeight: isExpanded ? '140px' : '0px',
                opacity: isExpanded ? 1 : 0,
                borderTopWidth: isExpanded ? '1px' : '0px',
              }}
            >
              <div className="pt-2.5 space-y-1">
                <p className="px-3.5 text-xs font-bold uppercase tracking-wider text-slate-400 mb-1 whitespace-nowrap overflow-hidden">
                  Akses Publik (Non-Login)
                </p>
                <Link
                  href="/mitra/isi/tok-telkom-2025"
                  onClick={() => {
                    if (!isDesktop) setMobileSidebarOpen(false);
                  }}
                  className="flex items-center px-3.5 py-2 text-sm text-slate-600 hover:text-blue-600 hover:bg-slate-50 rounded-xl transition-colors overflow-hidden whitespace-nowrap"
                  target="_blank"
                  title={!isExpanded ? 'Kuesioner Mitra (Demo)' : undefined}
                >
                  <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                    <ExternalLink className="w-4 h-4 text-slate-400" />
                  </div>
                  <span className="ml-2.5 truncate">Kuesioner Mitra (Demo)</span>
                </Link>
                <Link
                  href="/aduan/lacak"
                  onClick={() => {
                    if (!isDesktop) setMobileSidebarOpen(false);
                  }}
                  className="flex items-center px-3.5 py-2 text-sm text-slate-600 hover:text-blue-600 hover:bg-slate-50 rounded-xl transition-colors overflow-hidden whitespace-nowrap"
                  target="_blank"
                  title={!isExpanded ? 'Lacak Tiket Aduan' : undefined}
                >
                  <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                    <ExternalLink className="w-4 h-4 text-slate-400" />
                  </div>
                  <span className="ml-2.5 truncate">Lacak Tiket Aduan</span>
                </Link>
              </div>
            </div>
          </nav>
        </div>
      </aside>
    </>
  );
}
