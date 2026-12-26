'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@/components/layout/RoleLink';
import { SrmsStatCard, SrmsWelcomeBanner } from '@/components/srms/SrmsComponents';
import { SrmsAcademicCalendar, SrmsAchievementBars, SrmsQuickAccess } from '@/components/srms/SrmsDashboardWidgets';
import { dashboardSubtitle, getRoleShortcuts } from '@/components/dashboard/dashboard-role-config';
import {
  achievementRows,
  headlineCards,
  mergeTasks,
  metricText,
  otherMetrics,
} from '@/components/dashboard/dashboard-summary';
import { metricStyle } from '@/components/dashboard/metric-style';
import SummarySection from '@/components/dashboard/SummarySection';
import TaskBoard from '@/components/dashboard/TaskBoard';
import { useDashboardOverview } from '@/components/dashboard/useDashboardOverview';
import { useUser } from '@/lib/context';
import { useToday } from '@/lib/hooks/useToday';
import { canAccess } from '@/lib/navigation';
import { mainRole } from '@/lib/held-roles';

const CARD_COLS: Record<number, string> = {
  1: '',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 xl:grid-cols-4',
};

export default function DashboardPage() {
  const router = useRouter();
  const { user, currentRole } = useUser();
  const role = mainRole(user.roles, currentRole);
  const today = useToday();
  const isPglK =
    (role === 'PENGELOLA_ADUAN' && Boolean(user.penanganan_kekerasan)) ||
    role === 'PETUGAS_KEKERASAN';
  const { overviews, loading, failed, reload } = useDashboardOverview(user.id, role);

  const shortcuts = useMemo(() => getRoleShortcuts(role, isPglK), [role, isPglK]);
  const tasks = useMemo(() => mergeTasks(overviews), [overviews]);
  const cards = headlineCards(overviews[0]);
  const others = otherMetrics(overviews);
  const achievements = achievementRows(overviews[0]);
  const problems = [...new Set(overviews.flatMap((o) => (o.problem ? [o.problem] : [])))];

  const open = (href: string) => router.push(href);

  return (
    <div className="space-y-5 min-w-0">
      <SrmsWelcomeBanner
        userName={user.nama_lengkap}
        subtitle={dashboardSubtitle(role)}
      />

      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <span>Tugas dan ringkasan belum dapat dimuat. Periksa koneksi, lalu coba lagi.</span>
          <button type="button" onClick={reload} className="font-semibold text-blue-700 hover:underline cursor-pointer">
            Coba lagi
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {!failed && (
          <div className="lg:col-span-7 xl:col-span-8 min-w-0">
            <TaskBoard tasks={tasks} loading={loading} problems={problems} onOpen={open} />
          </div>
        )}
        <div className={failed ? 'lg:col-span-12' : 'lg:col-span-5 xl:col-span-4'}>
          <SrmsAcademicCalendar />
        </div>
      </div>

      {loading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Memuat ringkasan">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[92px] rounded-2xl bg-white border border-slate-100 animate-pulse" />)}
        </div>
      )}
      {cards.length > 0 && (
        <div className={`grid grid-cols-1 gap-4 ${CARD_COLS[cards.length]}`}>
          {cards.map((m, index) => {
            const card = (
              <SrmsStatCard index={index} label={m.label} value={metricText(m)} sublabel={m.keterangan} {...metricStyle(m.kunci)} />
            );
            return canAccess(m.tautan, role) ? (
              <Link key={m.kunci} href={m.tautan} className="block rounded-2xl">{card}</Link>
            ) : (
              <div key={m.kunci}>{card}</div>
            );
          })}
        </div>
      )}

      {others.length > 0 && <SummarySection metrics={others} onOpen={open} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <div className={achievements.length > 0 ? '' : 'lg:col-span-2'}>
          <SrmsQuickAccess shortcuts={shortcuts} />
        </div>
        {achievements.length > 0 && <SrmsAchievementBars rows={achievements} />}
      </div>

      <div className="pt-2 pb-1 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 border-t border-slate-200/60">
        <span>© 2025–{today?.getFullYear() ?? 2026} SIMPRO — Sistem Informasi Manajemen Program Studi.</span>
        <span>Tata Kelola, Mutu &amp; Kemahasiswaan Terpadu</span>
      </div>
    </div>
  );
}
