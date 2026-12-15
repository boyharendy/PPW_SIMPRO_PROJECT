'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from '@/components/layout/RoleLink';
import {
  BookCheck,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import {
  SrmsStatCard,
  SrmsWelcomeBanner,
  type SrmsStatCardProps,
} from '@/components/srms/SrmsComponents';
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
  formatRoleLabel,
  getRoleShortcuts,
  normalizeStats,
  type NormalizedStats,
  type ServerStatsPayload,
} from '@/components/dashboard/dashboard-role-config';
import { useApp, useUser } from '@/lib/context';
import {
  apiClient,
  dashboardService,
  publicationService,
  rkaService,
  rpsService,
  surveyService,
  tripService,
} from '@/lib/api';
import type {
  BusinessTrip,
  PartnerSurveyTemplate,
  Publication,
  RkaDocument,
  RpsSubmission,
} from '@/lib/types';
import { formatDateShort, formatRupiah, getStatusLabel } from '@/lib/utils';
import { isTripOwnedByUser } from '@/lib/trip-utils';

interface ComplaintSummaryItem {
  id: string;
  nomor_aduan: string;
  kategori: string;
  status: string;
  is_sensitif: boolean;
  judul?: string;
}

function getSoftPillStyle(status: string): string {
  const s = (status || '').toUpperCase();
  if (['SELESAI', 'DISAHKAN', 'DISETUJUI', 'TERVERIFIKASI', 'TERBIT', 'AKTIF'].some((k) => s.includes(k))) {
    return 'bg-[#E9F9EF] text-[#16A34A]';
  }
  if (['DIAJUKAN', 'MENUNGGU', 'DITERIMA', 'DIREVIEW', 'DALAM_REVIEW'].some((k) => s.includes(k))) {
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
  const { notifications } = useApp();
  const { user, currentRole } = useUser();
  const isStudent = STUDENT_ROLES.has(currentRole);
  const isPglK =
    (currentRole === 'PENGELOLA_ADUAN' && Boolean(user.penanganan_kekerasan)) ||
    currentRole === 'PETUGAS_KEKERASAN';

  const [stats, setStats] = useState<NormalizedStats>(DEFAULT_STATS);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [trips, setTrips] = useState<BusinessTrip[]>([]);
  const [rpsList, setRpsList] = useState<RpsSubmission[]>([]);
  const [rkaDocs, setRkaDocs] = useState<RkaDocument[]>([]);
  const [surveys, setSurveys] = useState<PartnerSurveyTemplate[]>([]);
  const [complaints, setComplaints] = useState<ComplaintSummaryItem[]>([]);

  useEffect(() => {
    let active = true;

    async function loadRoleDashboard() {
      if (STUDENT_ROLES.has(currentRole)) {
        const pubRes = await publicationService
          .getPublications()
          .then((r) => r.data ?? [])
          .catch(() => [] as Publication[]);
        if (!active) return;
        setPublications(pubRes);
        setTrips([]);
        setRpsList([]);
        setComplaints([]);
        return;
      }

      if (currentRole === 'MITRA' || currentRole === 'MITRA_EKSTERNAL') return;

      const canFetchPubs = ['KAPRODI', 'DOSEN', 'DOSEN_VERIFIKATOR', 'DOSEN_WALI', 'DOSEN_PEMBINA'].includes(currentRole);
      const canFetchTrips = ['KAPRODI', 'ADMIN_PRODI', 'DOSEN'].includes(currentRole);
      const canFetchRps = ['KAPRODI', 'GKM', 'DOSEN'].includes(currentRole);
      const canFetchRka = ['KAPRODI', 'ADMIN_PRODI'].includes(currentRole);
      const canFetchSurveys = currentRole === 'KAPRODI' || currentRole.startsWith('KOORDINATOR_');
      const canFetchAllComplaints = ['KAPRODI', 'PENGELOLA_ADUAN', 'PETUGAS_KEKERASAN'].includes(currentRole);
      const canFetchDispositions = ['ADMIN_PRODI', 'GKM', 'DOSEN', 'DOSEN_WALI', 'DOSEN_PEMBINA'].includes(currentRole);

      const [statsRes, pubRes, tripRes, rpsRes, rkaRes, surveyRes, compRes] = await Promise.allSettled([
        dashboardService.getStats(),
        canFetchPubs ? publicationService.getPublications() : Promise.resolve(null),
        canFetchTrips ? tripService.getTrips() : Promise.resolve(null),
        canFetchRps ? rpsService.getSubmissions() : Promise.resolve(null),
        canFetchRka ? rkaService.getRkaList() : Promise.resolve(null),
        canFetchSurveys ? surveyService.getSurveys() : Promise.resolve(null),
        canFetchAllComplaints
          ? apiClient.get<ComplaintSummaryItem[]>('/aduan?limit=8')
          : canFetchDispositions
            ? apiClient.get<ComplaintSummaryItem[]>('/aduan/my-dispositions')
            : Promise.resolve(null),
      ]);

      if (!active) return;
      if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
        setStats(normalizeStats(statsRes.value.data as unknown as ServerStatsPayload));
      }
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
      setRkaDocs(
        rkaRes.status === 'fulfilled' && rkaRes.value?.data
          ? rkaRes.value.data
          : []
      );
      setSurveys(surveyRes.status === 'fulfilled' && surveyRes.value?.data ? surveyRes.value.data : []);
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

  const quickShortcuts = useMemo(
    () => getRoleShortcuts(currentRole, isStudent, isPglK),
    [currentRole, isStudent, isPglK]
  );

  const kpiCards: Omit<SrmsStatCardProps, 'index'>[] = useMemo(() => {
    if (isStudent) {
      const verified = publications.filter((p) => p.status_verifikasi === 'TERVERIFIKASI').length;
      const pending = publications.filter((p) => p.status_verifikasi === 'MENUNGGU').length;
      return [
        { label: 'Publikasi Saya', value: publications.length, sublabel: 'Karya Tercatat', tone: 'blue', icon: <BookOpen size={21} /> },
        { label: 'Terverifikasi', value: verified, sublabel: 'Semester Ini', tone: 'emerald', icon: <CheckCircle2 size={21} /> },
        { label: 'Dalam Telaah', value: pending, sublabel: 'Menunggu Pembimbing', tone: 'violet', icon: <ClipboardCheck size={21} /> },
        { label: 'Aduan Anonim', value: 'Aktif', sublabel: 'Permit Terlindungi', tone: 'amber', icon: <ShieldCheck size={21} /> },
        { label: 'Periode Studi', value: '24/25', sublabel: 'Semester Ganjil', tone: 'rose', icon: <Calendar size={21} /> },
      ];
    }
    // Kartu mengikuti matriks akses peran: data tingkat prodi hanya untuk peran pemantaunya,
    // peran lain melihat angka miliknya sendiri.
    const isKoordinator = currentRole.startsWith('KOORDINATOR_');
    const isKaprodi = currentRole === 'KAPRODI';
    const ownPubs = publications.filter(
      (p) => p.dicatat_oleh === user.id || (p.authors || []).some((a) => a.user_id === user.id)
    );
    const ownRps = rpsList.filter((r) => r.dosen_pengampu_id === user.id);
    const ownTrips = trips.filter((t) => isTripOwnedByUser(t, user.id));
    const cards: Omit<SrmsStatCardProps, 'index'>[] = [];
    if (isKaprodi || isKoordinator) {
      cards.push({
        label: 'Kepuasan Mitra',
        value: stats.totalRespondenMitra > 0 ? stats.kepuasanMitraAvg.toFixed(2) : '-',
        sublabel: `${stats.totalRespondenMitra} Responden Mitra`,
        tone: 'blue',
        icon: <Building2 size={21} />,
      });
    }
    if (isKoordinator) {
      cards.push({ label: 'Instrumen Survei', value: surveys.length, sublabel: 'Tersedia', tone: 'violet', icon: <ClipboardCheck size={21} /> });
    }
    if (isKaprodi) {
      cards.push({ label: 'Publikasi Ilmiah', value: publications.length, sublabel: `${stats.publikasiMenunggu} Menunggu Verifikasi`, tone: 'emerald', icon: <BookOpen size={21} /> });
    } else if (currentRole === 'DOSEN') {
      cards.push({ label: 'Publikasi Saya', value: ownPubs.length, sublabel: 'Karya Tercatat', tone: 'emerald', icon: <BookOpen size={21} /> });
    }
    if (currentRole === 'DOSEN_VERIFIKATOR' || currentRole === 'DOSEN') {
      const waiting = publications.filter((p) => p.verifikator_id === user.id && p.status_verifikasi === 'MENUNGGU').length;
      if (currentRole === 'DOSEN_VERIFIKATOR' || waiting > 0) {
        cards.push({ label: 'Verifikasi Publikasi', value: waiting, sublabel: 'Menunggu Anda', tone: 'amber', icon: <CheckCircle2 size={21} /> });
      }
    }
    if (isKaprodi || currentRole === 'GKM') {
      cards.push({ label: 'Dokumen RPS', value: rpsList.length, sublabel: `${stats.rpsMenunggu} Antrean Review`, tone: 'violet', icon: <BookCheck size={21} /> });
    } else if (currentRole === 'DOSEN') {
      const disahkan = ownRps.filter((r) => r.status === 'DISAHKAN').length;
      cards.push({ label: 'RPS Saya', value: ownRps.length, sublabel: `${disahkan} Disahkan`, tone: 'violet', icon: <BookCheck size={21} /> });
    }
    if (currentRole === 'GKM') {
      cards.push({ label: 'Evaluasi Kelas', value: `${stats.evaluasiPersen}%`, sublabel: 'Kuesioner Terkumpul', tone: 'blue', icon: <ClipboardCheck size={21} /> });
    }
    if (isKaprodi || currentRole === 'ADMIN_PRODI') {
      cards.push({ label: 'Perjalanan Dinas', value: trips.length, sublabel: `${stats.perjalananAktif} Sedang Diproses`, tone: 'amber', icon: <Trophy size={21} /> });
      cards.push({ label: 'Serapan RKA', value: `${stats.serapanRkaPersen}%`, sublabel: rkaDocs[0] ? formatRupiah(rkaDocs[0].total_anggaran) : 'Tahun Berjalan', tone: 'rose', icon: <Coins size={21} /> });
    } else if (currentRole === 'DOSEN') {
      cards.push({ label: 'Perjalanan Saya', value: ownTrips.length, sublabel: 'Diajukan / Diikuti', tone: 'amber', icon: <Trophy size={21} /> });
    }
    if (isKaprodi || currentRole === 'PENGELOLA_ADUAN' || currentRole === 'PETUGAS_KEKERASAN') {
      cards.push({ label: 'Aduan Terbuka', value: stats.aduanTerbuka, sublabel: 'Belum Selesai', tone: 'rose', icon: <ShieldCheck size={21} /> });
    } else if (['ADMIN_PRODI', 'GKM', 'DOSEN', 'DOSEN_WALI', 'DOSEN_PEMBINA'].includes(currentRole)) {
      cards.push({ label: 'Tugas Aduan', value: complaints.length, sublabel: 'Disposisi untuk Anda', tone: 'rose', icon: <ShieldCheck size={21} /> });
    }
    return cards;
  }, [isStudent, currentRole, user.id, publications, stats, rpsList, trips, surveys.length, rkaDocs, complaints.length]);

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
      ...publications.slice(0, 2).map((p) => ({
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
        metric: c.nomor_aduan,
        date: 'Aktif',
        href: `/dashboard/kelola/aduan/${c.id}`,
      })),
    ];
    return combined.slice(0, 5);
  }, [isStudent, publications, rpsList, trips, complaints, isPglK]);

  const noticeItems: SrmsNoticeItem[] = useMemo(() => {
    if (notifications.length > 0) {
      return notifications.slice(0, 3).map((n) => ({
        id: n.id,
        title: n.judul,
        description: n.isi,
        dateLabel: formatDateShort(n.created_at),
        href: (n as unknown as { link?: string }).link,
      }));
    }
    return [
      {
        id: 'n-1',
        title: 'Batas Pengajuan & Telaah RPS Semester Ganjil',
        description: 'Pastikan dokumen RPS 5 pilar mutu telah diajukan sebelum perkuliahan dimulai.',
        dateLabel: '25 Nov 2026',
        href: isStudent ? '/dashboard/publikasi' : '/dashboard/rps',
      },
      {
        id: 'n-2',
        title: 'Evaluasi Kepuasan Mitra KP, PSI & PDLK',
        description: 'Pengiriman tautan kuesioner mitra industri aktif dipantau secara berkala.',
        dateLabel: '20 Nov 2026',
        href: isStudent ? '/dashboard/aduan' : '/dashboard/kepuasan-mitra',
      },
      {
        id: 'n-3',
        title: 'Pelaporan Realisasi Perjalanan Dinas & RKA',
        description: 'Unggah bukti perjalanan maksimal 7 hari kerja setelah kepulangan.',
        dateLabel: '15 Nov 2026',
        href: isStudent ? '/aduan/lacak' : '/dashboard/perjalanan-dinas',
      },
    ];
  }, [notifications, isStudent]);

  const overallQuality = useMemo(() => {
    if (isStudent) return publications.length > 0 ? 88 : 80;
    const mitraPct = Math.min(100, Math.round((stats.kepuasanMitraAvg / 5) * 100));
    const evalPct = stats.evaluasiPersen;
    const rkaPct = stats.serapanRkaPersen;
    return Math.round((mitraPct + evalPct + rkaPct) / 3);
  }, [isStudent, publications.length, stats]);

  return (
    <div className="space-y-5 min-w-0">
      {/* 1. Banner Sapaan Biru Muda Berilustrasi Buku & Tanaman (Referensi SRMS) */}
      <SrmsWelcomeBanner
        userName={user.nama_lengkap}
        roleLabel={`${formatRoleLabel(currentRole)}${isPglK ? ' • PGL-K' : ''}`}
        subtitle={
          isStudent
            ? 'Pantau progres publikasi ilmiah, kegiatan kemahasiswaan, dan saluran layanan aduan anonim Anda.'
            : 'Pantau perkembangan tata kelola akademik, penjaminan mutu, anggaran RKA, dan layanan program studi.'
        }
      />

      {/* 2. Deretan 5 Kartu Metrik Pastel Horizontal (Referensi SRMS) */}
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

      {/* 3. Tabel Aktivitas Terbaru + Papan Informasi (Referensi SRMS) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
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
            <Link
              href={quickShortcuts[0]?.href || '/dashboard'}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Lihat Semua
            </Link>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] text-slate-500 text-xs">
                  <th className="py-2.5 px-3 font-semibold rounded-l-lg">Judul / Kegiatan</th>
                  <th className="py-2.5 px-3 font-semibold">Modul</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Keterangan</th>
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
                        <Link href={row.href} className="hover:text-[#2563EB] transition-colors">
                          {row.subject}
                        </Link>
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
          <SrmsNoticeBoard notices={noticeItems} viewAllHref={quickShortcuts[0]?.href || '/dashboard'} />
        </div>
      </div>

      {/* 4. Kalender Akademik + Akses Cepat 6 Modul + Grafik Donat Capaian (Referensi SRMS) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-4 flex flex-col">
          <SrmsAcademicCalendar />
        </div>
        <div className="lg:col-span-4 flex flex-col">
          <SrmsQuickAccess shortcuts={quickShortcuts} />
        </div>
        <div className="md:col-span-2 lg:col-span-4 flex flex-col">
          <SrmsQualityDonut
            overallPct={overallQuality}
            centerSubtitle="Capaian Mutu"
            detailHref={isStudent ? '/dashboard/publikasi' : '/dashboard/kepuasan-mitra'}
            rows={[
              { label: 'Kepuasan Mitra', pct: Math.min(100, Math.round((stats.kepuasanMitraAvg / 5) * 100)), color: '#22C55E' },
              { label: 'Evaluasi Kelas', pct: stats.evaluasiPersen, color: '#2563EB' },
              { label: 'Serapan RKA', pct: stats.serapanRkaPersen, color: '#F59E0B' },
              { label: 'Antrean Tindak', pct: Math.min(100, stats.aduanTerbuka * 4), color: '#EF4444' },
            ]}
          />
        </div>
      </div>

      {/* Footer tipis bergaya SRMS */}
      <div className="pt-2 pb-1 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 border-t border-slate-200/60">
        <span>© 2025–2026 SIMPRO — Sistem Informasi Manajemen Program Studi.</span>
        <span>Tata Kelola, Mutu &amp; Kemahasiswaan Terpadu</span>
      </div>
    </div>
  );
}
