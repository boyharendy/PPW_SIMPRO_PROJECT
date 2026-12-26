'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from '@/components/layout/RoleLink';
import { useToday } from '@/lib/hooks/useToday';
import { SrmsStatCard, SrmsWelcomeBanner } from '@/components/srms/SrmsComponents';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import {
  SrmsAcademicCalendar,
  SrmsNoticeBoard,
  SrmsQualityDonut,
  SrmsQuickAccess,
  type SrmsNoticeItem,
} from '@/components/srms/SrmsDashboardWidgets';
import {
  DEFAULT_STATS,
  STUDENT_ROLES,
  dashboardSubtitle,
  formatRoleLabel,
  getRoleShortcuts,
  normalizeStats,
  type NormalizedStats,
  type ServerStatsPayload,
} from '@/components/dashboard/dashboard-role-config';
import {
  activityListHref,
  assignedVerifications,
  dashboardAchievement,
  dashboardCards,
  dashboardSources,
  type ComplaintSummaryItem,
  type DashboardData,
} from '@/components/dashboard/dashboard-summary';
import StudentAffairsSummary from '@/components/dashboard/StudentAffairsSummary';
import { useApp, useUser } from '@/lib/context';
import { canAccess } from '@/lib/navigation';
import {
  apiClient,
  dashboardService,
  publicationService,
  rpsService,
  surveyService,
  tripService,
} from '@/lib/api';
import type {
  BusinessTrip,
  PartnerSurveyTemplate,
  Publication,
  RpsSubmission,
} from '@/lib/types';
import { formatDateShort, getStatusLabel } from '@/lib/utils';

type SurveyInvitationItem = Awaited<ReturnType<typeof surveyService.getInvitations>>['data'][number];

function getSoftPillStyle(status: string): string {
  const s = (status || '').toUpperCase();
  if (['SELESAI', 'DISAHKAN', 'DISETUJUI', 'TERVERIFIKASI', 'TERBIT', 'AKTIF', 'DIISI'].some((k) => s.includes(k))) {
    return 'bg-[#E9F9EF] text-[#16A34A]';
  }
  if (['DIAJUKAN', 'MENUNGGU', 'DITERIMA', 'DIREVIEW', 'DALAM_REVIEW', 'TERKIRIM', 'DIBUAT'].some((k) => s.includes(k))) {
    return 'bg-[#EBF3FF] text-[#2563EB]';
  }
  if (['REVISI', 'DILAPORKAN', 'DIDISPOSISIKAN'].some((k) => s.includes(k))) {
    return 'bg-[#FFF5E5] text-[#D97706]';
  }
  if (['DITOLAK', 'BATAL'].some((k) => s.includes(k))) {
    return 'bg-[#FFECEF] text-[#E11D48]';
  }
  return 'bg-slate-100 text-slate-600';
}

const KPI_GRID_COLS: Record<number, string> = {
  1: 'lg:grid-cols-1',
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
  5: 'lg:grid-cols-5',
  6: 'lg:grid-cols-3 xl:grid-cols-6',
};

export default function DashboardPage() {
  const { notifications, unreadCount } = useApp();
  const { user, currentRole } = useUser();
  const isStudent = STUDENT_ROLES.has(currentRole);
  const today = useToday();
  const isPglK =
    (currentRole === 'PENGELOLA_ADUAN' && Boolean(user.penanganan_kekerasan)) ||
    currentRole === 'PETUGAS_KEKERASAN';

  const [stats, setStats] = useState<NormalizedStats>(DEFAULT_STATS);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [trips, setTrips] = useState<BusinessTrip[]>([]);
  const [rpsList, setRpsList] = useState<RpsSubmission[]>([]);
  const [surveys, setSurveys] = useState<PartnerSurveyTemplate[]>([]);
  const [invitations, setInvitations] = useState<SurveyInvitationItem[]>([]);
  const [complaints, setComplaints] = useState<ComplaintSummaryItem[]>([]);

  useEffect(() => {
    let active = true;

    async function loadRoleDashboard() {
      const sources = dashboardSources(currentRole);
      const [statsRes, pubRes, tripRes, rpsRes, surveyRes, invRes, compRes] = await Promise.allSettled([
        STUDENT_ROLES.has(currentRole) ? Promise.resolve(null) : dashboardService.getStats(),
        sources.publications ? publicationService.getPublications() : Promise.resolve(null),
        sources.trips ? tripService.getTrips() : Promise.resolve(null),
        sources.rps ? rpsService.getSubmissions() : Promise.resolve(null),
        sources.surveys ? surveyService.getSurveys() : Promise.resolve(null),
        sources.invitations ? surveyService.getInvitations() : Promise.resolve(null),
        sources.allComplaints
          ? apiClient.get<ComplaintSummaryItem[]>('/aduan?limit=8')
          : sources.dispositions
            ? apiClient.get<ComplaintSummaryItem[]>('/aduan/my-dispositions')
            : Promise.resolve(null),
      ]);

      if (!active) return;
      setStats(
        statsRes.status === 'fulfilled' && statsRes.value?.data
          ? normalizeStats(statsRes.value.data as unknown as ServerStatsPayload)
          : DEFAULT_STATS
      );
      setPublications(
        pubRes.status === 'fulfilled' && pubRes.value?.data
          ? pubRes.value.data
          : []
      );
      setTrips(
        tripRes.status === 'fulfilled' && tripRes.value?.data
          ? tripRes.value.data
          : []
      );
      setRpsList(
        rpsRes.status === 'fulfilled' && rpsRes.value?.data
          ? rpsRes.value.data
          : []
      );
      setSurveys(surveyRes.status === 'fulfilled' && surveyRes.value?.data ? surveyRes.value.data : []);
      setInvitations(invRes.status === 'fulfilled' && invRes.value?.data ? invRes.value.data : []);
      setComplaints(
        compRes.status === 'fulfilled' && compRes.value?.data
          ? compRes.value.data
          : []
      );
    }

    void loadRoleDashboard();
    return () => {
      active = false;
    };
  }, [currentRole, user.id, user.penanganan_kekerasan]);

  const quickShortcuts = useMemo(() => getRoleShortcuts(currentRole, isPglK), [currentRole, isPglK]);

  const { kpiCards, achievement } = useMemo(() => {
    const data: DashboardData = {
      role: currentRole, userId: user.id, today, stats, publications, trips, rpsList, surveys, complaints, unreadCount,
    };
    return { kpiCards: dashboardCards(data), achievement: dashboardAchievement(data) };
  }, [currentRole, user.id, today, stats, publications, trips, rpsList, surveys, complaints, unreadCount]);

  const recentRows = useMemo(() => {
    if (isStudent) {
      return publications.slice(0, 5).map((p) => ({
        id: p.id,
        subject: p.judul,
        category: p.jenis,
        badge: getStatusLabel(p.status_verifikasi === 'MENUNGGU' ? 'MENUNGGU' : p.status),
        rawStatus: p.status_verifikasi === 'MENUNGGU' ? 'MENUNGGU' : p.status,
        metric: `${p.tahun}`,
        date: formatDateShort(p.updated_at || p.created_at),
        href: `/dashboard/publikasi/${p.id}`,
      }));
    }
    // Verifikator melihat naskah yang ditugaskan kepadanya, bukan karyanya sendiri.
    const shownPublications =
      currentRole === 'DOSEN_VERIFIKATOR' ? assignedVerifications(publications, user.id) : publications;
    const combined = [
      ...rpsList.slice(0, 2).map((r) => ({
        id: `rps-${r.id}`,
        subject: r.course?.nama_mk || `RPS ${r.course_id}`,
        category: 'Review RPS',
        badge: getStatusLabel(r.status),
        rawStatus: r.status,
        metric: `v${r.versi_terbaru || 1}.0`,
        date: formatDateShort(r.updated_at || r.created_at),
        href: `/dashboard/rps/${r.id}`,
      })),
      ...trips.slice(0, 2).map((t) => ({
        id: `trip-${t.id}`,
        subject: `Dinas ${t.tujuan}`,
        category: 'Perjalanan',
        badge: getStatusLabel(t.status),
        rawStatus: t.status,
        metric: getStatusLabel(t.sumber_dana),
        date: formatDateShort(t.tanggal_berangkat),
        href: `/dashboard/perjalanan-dinas/${t.id}`,
      })),
      ...shownPublications.slice(0, currentRole === 'DOSEN_VERIFIKATOR' ? 5 : 2).map((p) => ({
        id: `pub-${p.id}`,
        subject: p.judul,
        category: 'Publikasi',
        badge: getStatusLabel(p.status),
        rawStatus: p.status,
        metric: (p.peringkat || p.jenis).replaceAll('_', ' '),
        date: `${p.tahun}`,
        href: `/dashboard/publikasi/${p.id}`,
      })),
      ...complaints.slice(0, 2).map((c) => ({
        id: `aduan-${c.id}`,
        subject: c.is_sensitif && !isPglK ? c.nomor_aduan : c.judul || c.nomor_aduan,
        category: 'Aduan',
        badge: getStatusLabel(c.status),
        rawStatus: c.status,
        metric: c.kategori.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (ch) => ch.toUpperCase()),
        date: c.tanggal_pengaduan ? formatDateShort(c.tanggal_pengaduan) : '-',
        href: `/dashboard/kelola/aduan/${c.id}`,
      })),
      ...invitations.slice(0, 5).map((i) => ({
        id: `undangan-${i.id}`,
        subject: `${i.nama_mitra || 'Mitra'} — ${i.nama_mahasiswa || 'Mahasiswa'}`,
        category: 'Undangan Mitra',
        badge: getStatusLabel(i.status),
        rawStatus: i.status,
        metric: i.program || i.template?.program || '-',
        date: formatDateShort(i.created_at),
        href: '/dashboard/kepuasan-mitra/pengiriman',
      })),
    ];
    return combined.slice(0, 8);
  }, [isStudent, currentRole, user.id, publications, rpsList, trips, invitations, complaints, isPglK]);

  const noticeItems: SrmsNoticeItem[] = useMemo(
    () =>
      notifications.slice(0, 3).map((n) => ({
        id: n.id,
        title: n.judul,
        description: n.isi,
        dateLabel: formatDateShort(n.created_at),
        href: n.tautan && canAccess(n.tautan, currentRole) ? n.tautan : undefined,
      })),
    [notifications, currentRole]
  );

  const activityHref = activityListHref(currentRole);

  return (
    <div className="space-y-5 min-w-0">
      {/* 1. Banner Sapaan Biru Muda Berilustrasi Buku & Tanaman (Referensi SRMS) */}
      <SrmsWelcomeBanner
        userName={user.nama_lengkap}
        roleLabel={`${formatRoleLabel(currentRole)}${isPglK ? ' • PGL-K' : ''}`}
        subtitle={dashboardSubtitle(currentRole)}
      />

      {/* 2. Deretan Kartu Metrik Pastel Horizontal (Referensi SRMS) */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${KPI_GRID_COLS[kpiCards.length] || 'lg:grid-cols-5'}`}>
        {kpiCards.map((card, idx) => (
          <SrmsStatCard
            key={card.label}
            index={idx}
            label={card.label}
            value={card.value}
            sublabel={card.sublabel}
            tone={card.tone}
            icon={card.icon}
          />
        ))}
      </div>

      <StudentAffairsSummary role={currentRole} />

      {/* 3. Tabel Aktivitas Terbaru + Papan Informasi (Referensi SRMS) */}
      {/* Peran tanpa pekerjaan di tabel ini langsung melihat papan informasi di baris bawah. */}
      {achievement && <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <MotionCard
          index={0}
          interactive={false}
          className="lg:col-span-7 rounded-2xl bg-white border border-slate-100/90 p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <WordRevealHeading
              as="h2"
              text={isStudent ? 'Publikasi & Aktivitas Terbaru' : 'Aktivitas & Tindak Lanjut Terbaru'}
              className="text-base font-bold text-slate-900 tracking-tight"
            />
            {activityHref && (
              <Link href={activityHref} className="text-xs font-semibold text-[#2563EB] hover:underline">
                Lihat Semua
              </Link>
            )}
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] text-slate-500 text-xs">
                  <th className="py-2.5 px-3 font-semibold rounded-l-lg">Judul / Kegiatan</th>
                  <th className="py-2.5 px-3 font-semibold">{isStudent ? 'Jenis' : 'Fitur'}</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">{isStudent ? 'Tahun' : 'Keterangan'}</th>
                  <th className="py-2.5 px-3 font-semibold rounded-r-lg text-right">Tanggal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-400">
                      Belum ada aktivitas tercatat pada peran ini.
                    </td>
                  </tr>
                ) : (
                  recentRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-3 font-semibold text-slate-800 max-w-[220px] truncate">
                        {canAccess(row.href, currentRole) ? (
                          <Link href={row.href} className="hover:text-[#2563EB] transition-colors">
                            {row.subject}
                          </Link>
                        ) : (
                          row.subject
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap">{row.category}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${getSoftPillStyle(
                            row.rawStatus
                          )}`}
                        >
                          {row.badge}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-700 whitespace-nowrap">{row.metric}</td>
                      <td className="py-3 px-3 text-slate-500 text-right whitespace-nowrap">{row.date}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </MotionCard>

        <div className="lg:col-span-5 flex flex-col">
          <SrmsNoticeBoard notices={noticeItems} />
        </div>
      </div>}

      {/* 4. Kalender Akademik + Akses Cepat + Grafik Donat Capaian (Referensi SRMS) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-4 flex flex-col">
          <SrmsAcademicCalendar />
        </div>
        <div className="lg:col-span-4 flex flex-col">
          <SrmsQuickAccess shortcuts={quickShortcuts} />
        </div>
        <div className="md:col-span-2 lg:col-span-4 flex flex-col">
          {achievement ? <SrmsQualityDonut {...achievement} /> : <SrmsNoticeBoard notices={noticeItems} />}
        </div>
      </div>

      {/* Footer tipis bergaya SRMS */}
      <div className="pt-2 pb-1 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 border-t border-slate-200/60">
        <span>© 2025–{today?.getFullYear() ?? 2026} SIMPRO — Sistem Informasi Manajemen Program Studi.</span>
        <span>Tata Kelola, Mutu &amp; Kemahasiswaan Terpadu</span>
      </div>
    </div>
  );
}
