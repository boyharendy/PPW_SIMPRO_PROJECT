import {
  Bell,
  BookCheck,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coins,
  Plane,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { SrmsStatCardProps } from '@/components/srms/SrmsComponents';
import type { DonutMetricRow } from '@/components/srms/SrmsDashboardWidgets';
import type { NormalizedStats } from '@/components/dashboard/dashboard-role-config';
import { canAccess } from '@/lib/navigation';
import { currentAcademicYear, currentSemester, semesterLabel } from '@/lib/academic-period';
import { isTripOwnedByUser } from '@/lib/trip-utils';
import type { BusinessTrip, PartnerSurveyTemplate, Publication, Role, RpsSubmission } from '@/lib/types';
import { formatDecimal, formatRupiah } from '@/lib/utils';

export interface ComplaintSummaryItem {
  id: string;
  nomor_aduan: string;
  kategori: string;
  status: string;
  is_sensitif: boolean;
  judul?: string;
  tanggal_pengaduan?: string;
}

type StatCard = Omit<SrmsStatCardProps, 'index'>;

/** Data yang boleh dimuat beranda. Mengikuti menu peran, jadi tidak pernah menampilkan data tanpa halamannya. */
export function dashboardSources(role: Role) {
  const allComplaints = canAccess('/dashboard/kelola/aduan', role);
  return {
    publications: canAccess('/dashboard/publikasi', role) || canAccess('/dashboard/publikasi/verifikasi', role),
    trips: canAccess('/dashboard/perjalanan-dinas', role),
    rps: canAccess('/dashboard/rps', role),
    surveys: canAccess('/dashboard/kepuasan-mitra', role),
    // Kaprodi memantau indeksnya saja; undangan adalah pekerjaan koordinator.
    invitations: role.startsWith('KOORDINATOR_'),
    allComplaints,
    dispositions: !allComplaints && canAccess('/dashboard/kelola/aduan/tugas-saya', role),
  };
}

export interface DashboardData {
  role: Role;
  userId: string;
  today: Date | null;
  stats: NormalizedStats;
  publications: Publication[];
  trips: BusinessTrip[];
  rpsList: RpsSubmission[];
  surveys: PartnerSurveyTemplate[];
  complaints: ComplaintSummaryItem[];
  unreadCount: number;
}

const CLOSED_COMPLAINT = new Set(['SELESAI', 'DITUTUP']);

const percent = (count: number, total: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

const ownPublications = (d: DashboardData) =>
  d.publications.filter((p) => p.dicatat_oleh === d.userId || (p.authors || []).some((a) => a.user_id === d.userId));

const ownRps = (d: DashboardData) => d.rpsList.filter((r) => r.dosen_pengampu_id === d.userId);

const ownTrips = (d: DashboardData) => d.trips.filter((t) => isTripOwnedByUser(t, d.userId));

/** Publikasi yang ditugaskan untuk diverifikasi; draf belum menjadi tugas verifikator. */
export const assignedVerifications = (publications: Publication[], userId: string) =>
  publications.filter((p) => p.verifikator_id === userId && p.status !== 'DRAF');

const countVerification = (list: Publication[], status: Publication['status_verifikasi']) =>
  list.filter((p) => p.status !== 'DRAF' && p.status_verifikasi === status).length;

function partnerCard(d: DashboardData): StatCard {
  return {
    label: 'Kepuasan Mitra',
    value: d.stats.totalRespondenMitra > 0 ? formatDecimal(d.stats.kepuasanMitraAvg) : '-',
    sublabel: `${d.stats.totalRespondenMitra} Responden Mitra`,
    tone: 'blue',
    icon: <Building2 size={21} />,
  };
}

function rpsCard(d: DashboardData): StatCard {
  return { label: 'Dokumen RPS', value: d.rpsList.length, sublabel: `${d.stats.rpsMenunggu} Menunggu Review`, tone: 'violet', icon: <BookCheck size={21} /> };
}

function budgetCards(d: DashboardData): StatCard[] {
  const { stats } = d;
  return [
    { label: 'Perjalanan Dinas', value: d.trips.length, sublabel: `${stats.perjalananAktif} Sedang Diproses`, tone: 'amber', icon: <Plane size={21} /> },
    {
      label: stats.tahunAnggaranRka ? `Serapan RKA ${stats.tahunAnggaranRka}` : 'Serapan RKA',
      value: stats.tahunAnggaranRka ? `${formatDecimal(stats.serapanRkaPersen, 0)}%` : '-',
      sublabel: stats.tahunAnggaranRka ? `Pagu ${formatRupiah(stats.totalAnggaranRka)}` : 'Belum ada RKA',
      tone: 'rose',
      icon: <Coins size={21} />,
    },
  ];
}

function complaintTaskCard(d: DashboardData): StatCard {
  const active = d.complaints.filter((c) => !CLOSED_COMPLAINT.has(c.status)).length;
  return { label: 'Tugas Aduan', value: active, sublabel: 'Disposisi untuk Anda', tone: 'rose', icon: <ShieldCheck size={21} /> };
}

/** Kartu angka: data tingkat prodi hanya untuk pemantaunya, peran lain melihat angka miliknya sendiri. */
export function dashboardCards(d: DashboardData): StatCard[] {
  const { role, stats, today } = d;
  const period: StatCard = {
    label: 'Periode Akademik',
    value: today ? currentAcademicYear(today).replace(/20(\d\d)/g, '$1') : '-',
    sublabel: today ? `Semester ${semesterLabel(currentSemester(today))}` : 'Semester berjalan',
    tone: 'blue',
    icon: <Calendar size={21} />,
  };

  if (role.startsWith('KOORDINATOR_')) {
    const active = d.surveys.filter((s) => s.status === 'AKTIF').length;
    return [
      partnerCard(d),
      { label: 'Instrumen Survei', value: d.surveys.length, sublabel: `${active} Sedang Aktif`, tone: 'violet', icon: <ClipboardCheck size={21} /> },
      period,
    ];
  }

  switch (role) {
    case 'KAPRODI':
      return [
        partnerCard(d),
        { label: 'Publikasi Ilmiah', value: d.publications.length, sublabel: `${stats.publikasiMenunggu} Menunggu Verifikasi`, tone: 'emerald', icon: <BookOpen size={21} /> },
        rpsCard(d),
        ...budgetCards(d),
        { label: 'Aduan Terbuka', value: stats.aduanTerbuka, sublabel: 'Belum Selesai', tone: 'rose', icon: <ShieldCheck size={21} /> },
      ];
    case 'GKM':
      return [
        rpsCard(d),
        { label: 'Evaluasi Kelas', value: `${formatDecimal(stats.evaluasiPersen, 1, 0)}%`, sublabel: 'Laporan Terkirim', tone: 'blue', icon: <ClipboardCheck size={21} /> },
        complaintTaskCard(d),
      ];
    case 'ADMIN_PRODI':
      return [...budgetCards(d), complaintTaskCard(d)];
    case 'DOSEN': {
      const pubs = ownPublications(d);
      const rps = ownRps(d);
      const waiting = countVerification(assignedVerifications(d.publications, d.userId), 'MENUNGGU');
      return [
        { label: 'Publikasi Saya', value: pubs.length, sublabel: 'Karya Tercatat', tone: 'emerald', icon: <BookOpen size={21} /> },
        ...(waiting > 0
          ? [{ label: 'Verifikasi Publikasi', value: waiting, sublabel: 'Menunggu Anda', tone: 'amber', icon: <CheckCircle2 size={21} /> } satisfies StatCard]
          : []),
        { label: 'RPS Saya', value: rps.length, sublabel: `${rps.filter((r) => r.status === 'DISAHKAN').length} Disahkan`, tone: 'violet', icon: <BookCheck size={21} /> },
        { label: 'Perjalanan Saya', value: ownTrips(d).length, sublabel: 'Diajukan / Diikuti', tone: 'amber', icon: <Plane size={21} /> },
        complaintTaskCard(d),
      ];
    }
    case 'DOSEN_VERIFIKATOR': {
      const assigned = assignedVerifications(d.publications, d.userId);
      return [
        { label: 'Menunggu Verifikasi', value: countVerification(assigned, 'MENUNGGU'), sublabel: 'Publikasi Mahasiswa', tone: 'amber', icon: <Clock size={21} /> },
        { label: 'Terverifikasi', value: countVerification(assigned, 'TERVERIFIKASI'), sublabel: 'Sudah Anda Sahkan', tone: 'emerald', icon: <CheckCircle2 size={21} /> },
        { label: 'Dikembalikan', value: countVerification(assigned, 'DITOLAK'), sublabel: 'Perlu Perbaikan Penulis', tone: 'rose', icon: <XCircle size={21} /> },
      ];
    }
    case 'PENGELOLA_ADUAN':
    case 'PETUGAS_KEKERASAN':
      return [
        { label: 'Aduan Terbuka', value: stats.aduanTerbuka, sublabel: 'Belum Selesai', tone: 'rose', icon: <ShieldCheck size={21} /> },
        { label: 'Aduan Selesai', value: Math.max(0, stats.totalAduan - stats.aduanTerbuka), sublabel: `Dari ${stats.totalAduan} Aduan`, tone: 'emerald', icon: <CheckCircle2 size={21} /> },
      ];
    case 'MAHASISWA':
      return [
        { label: 'Publikasi Saya', value: d.publications.length, sublabel: 'Karya Tercatat', tone: 'blue', icon: <BookOpen size={21} /> },
        { label: 'Terverifikasi', value: countVerification(d.publications, 'TERVERIFIKASI'), sublabel: 'Disahkan Verifikator', tone: 'emerald', icon: <CheckCircle2 size={21} /> },
        { label: 'Dalam Telaah', value: countVerification(d.publications, 'MENUNGGU'), sublabel: 'Menunggu Verifikator', tone: 'violet', icon: <ClipboardCheck size={21} /> },
        { ...period, tone: 'rose' },
      ];
    default:
      // Peran yang pekerjaannya ada di fitur kemahasiswaan: cukup periode dan pemberitahuannya.
      return [
        period,
        { label: 'Pemberitahuan', value: d.unreadCount, sublabel: 'Belum Dibaca', tone: 'amber', icon: <Bell size={21} /> },
      ];
  }
}

export interface DashboardAchievement {
  overallPct: number;
  centerSubtitle: string;
  detailHref?: string;
  rows: DonutMetricRow[];
}

const GREEN = '#22C55E';
const BLUE = '#2563EB';
const AMBER = '#F59E0B';
const ROSE = '#EF4444';
const VIOLET = '#8B5CF6';

function verificationShares(list: Publication[], detailHref: string): DashboardAchievement {
  const verified = percent(countVerification(list, 'TERVERIFIKASI'), list.length);
  const waiting = percent(countVerification(list, 'MENUNGGU'), list.length);
  return {
    overallPct: verified,
    centerSubtitle: 'Terverifikasi',
    detailHref,
    rows: list.length === 0 ? [] : [
      { label: 'Terverifikasi', pct: verified, color: GREEN },
      { label: 'Menunggu Verifikasi', pct: waiting, color: BLUE },
      { label: 'Lainnya', pct: Math.max(0, 100 - verified - waiting), color: AMBER },
    ],
  };
}

/** Isi "Ikhtisar Capaian" sesuai kewenangan peran; null bila peran tidak punya capaian di fitur ini. */
export function dashboardAchievement(d: DashboardData): DashboardAchievement | null {
  const { role, stats } = d;
  if (role === 'MAHASISWA') return verificationShares(d.publications, '/dashboard/publikasi');
  if (role === 'DOSEN_VERIFIKATOR') {
    return verificationShares(assignedVerifications(d.publications, d.userId), '/dashboard/publikasi/verifikasi');
  }
  if (role === 'PENGELOLA_ADUAN' || role === 'PETUGAS_KEKERASAN') {
    const done = percent(stats.totalAduan - stats.aduanTerbuka, stats.totalAduan);
    return {
      overallPct: done,
      centerSubtitle: 'Selesai',
      detailHref: '/dashboard/kelola/aduan/rekap',
      rows: stats.totalAduan === 0 ? [] : [
        { label: 'Aduan Selesai', pct: done, color: GREEN },
        { label: 'Masih Terbuka', pct: 100 - done, color: ROSE },
      ],
    };
  }

  // Baris tanpa data dilewati supaya "belum ada" tidak terbaca sebagai capaian 0%.
  const rows: DonutMetricRow[] = [];
  const share = (label: string, count: number, total: number, color: string) => {
    if (total > 0) rows.push({ label, pct: percent(count, total), color });
  };
  const partner = () => {
    if (stats.totalRespondenMitra > 0) {
      rows.push({ label: 'Kepuasan Mitra', pct: Math.min(100, Math.round((stats.kepuasanMitraAvg / 5) * 100)), color: GREEN });
    }
  };
  const ratified = (list: RpsSubmission[]) =>
    share('RPS Disahkan', list.filter((r) => r.status === 'DISAHKAN').length, list.length, VIOLET);
  const evaluation = () => rows.push({ label: 'Evaluasi Terkirim', pct: stats.evaluasiPersen, color: BLUE });
  const budget = () => {
    if (stats.tahunAnggaranRka) rows.push({ label: `Serapan RKA ${stats.tahunAnggaranRka}`, pct: stats.serapanRkaPersen, color: AMBER });
  };
  const tripsDone = (list: BusinessTrip[]) =>
    share('Perjalanan Selesai', list.filter((t) => t.status === 'SELESAI').length, list.length, GREEN);

  let detailHref: string | undefined;
  if (role === 'KAPRODI') {
    partner();
    ratified(d.rpsList);
    evaluation();
    budget();
    share('Aduan Selesai', stats.totalAduan - stats.aduanTerbuka, stats.totalAduan, ROSE);
  } else if (role === 'GKM') {
    ratified(d.rpsList);
    evaluation();
    detailHref = '/dashboard/rps/rekap';
  } else if (role === 'ADMIN_PRODI') {
    budget();
    tripsDone(d.trips);
    detailHref = '/dashboard/rka';
  } else if (role === 'DOSEN') {
    const pubs = ownPublications(d);
    share('Publikasi Terbit', pubs.filter((p) => p.status === 'TERBIT').length, pubs.length, BLUE);
    ratified(ownRps(d));
    tripsDone(ownTrips(d));
  } else if (role.startsWith('KOORDINATOR_')) {
    partner();
    detailHref = '/dashboard/kepuasan-mitra';
  } else {
    return null;
  }
  const overallPct = rows.length > 0 ? Math.round(rows.reduce((sum, r) => sum + r.pct, 0) / rows.length) : 0;
  return { overallPct, centerSubtitle: rows.length > 1 ? 'Rata-rata' : 'Capaian', detailHref, rows };
}

/** Halaman daftar untuk tautan "Lihat Semua" pada tabel aktivitas; kosong bila isinya campuran beberapa fitur. */
export function activityListHref(role: Role): string | undefined {
  if (role === 'MAHASISWA') return '/dashboard/publikasi';
  if (role === 'DOSEN_VERIFIKATOR') return '/dashboard/publikasi/verifikasi';
  if (role === 'PENGELOLA_ADUAN' || role === 'PETUGAS_KEKERASAN') return '/dashboard/kelola/aduan';
  if (role === 'GKM') return '/dashboard/rps';
  if (role === 'ADMIN_PRODI') return '/dashboard/perjalanan-dinas';
  if (role.startsWith('KOORDINATOR_')) return '/dashboard/kepuasan-mitra/pengiriman';
  return undefined;
}
