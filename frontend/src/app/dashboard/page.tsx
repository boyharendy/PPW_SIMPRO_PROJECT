'use client';

import React from 'react';
import Link from 'next/link';
import {
  Users,
  Award,
  ShieldAlert,
  Compass,
  Calendar,
  FileBadge,
  CheckCircle2,
  Clock,
  ArrowRight,
  PlusCircle,
  FileCheck,
  Layers,
  Sparkles,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import InlineAlert from '@/components/ui/InlineAlert';
import { useApp, useUser } from '@/lib/context';
import { dashboardAccess, dashboardVerifier, useDashboardData } from '@/lib/dashboard-data';
import { ROLE_LABELS } from '@/components/layout/Header';
import { formatDate, getStatusLabel } from '@/lib/utils';
import { isInPeriod, useActivePeriod } from '@/lib/period-scope';

interface QueueItem {
  id: string;
  label: string;
  tone: string;
  title: string;
  subtitle: string;
  href: string;
  action: string;
}

interface ActivityItem {
  id: string;
  title: string;
  detail: string;
  time: string;
}

const TONE = {
  amber: 'bg-amber-100 text-amber-800',
  emerald: 'bg-emerald-100 text-emerald-800',
  sky: 'bg-sky-100 text-sky-800',
  blue: 'bg-blue-100 text-blue-800',
  rose: 'bg-rose-100 text-rose-800',
  indigo: 'bg-indigo-100 text-indigo-800',
};

export default function DashboardPage() {
  const { user, currentRole } = useUser();
  const { isAuthenticated } = useApp();
  const { data, loading, error, dismissError } = useDashboardData(currentRole, isAuthenticated, user?.id || '');
  const access = dashboardAccess(currentRole);
  const verifier = dashboardVerifier(currentRole);
  const isMahasiswa = currentRole === 'MAHASISWA';

  // Metrik ringkas Modul 1-6 (sudah dibatasi sesuai aktor oleh backend / mode demo)
  const totalPerwalianReports = data.perwalian.length;
  const verifiedPerwalianReports = data.perwalian.filter((r) => r.status === 'TERVERIFIKASI').length;

  const totalScholarshipStudents = data.recipients.length;
  const pendingWorkLogs = data.workLogs.filter((l) => l.status === 'MENUNGGU');

  const activeViolations = data.violations.filter((v) => v.status_sanksi !== 'SELESAI');
  const pendingSanctions = data.sanctions.filter((l) => l.status === 'MENUNGGU');

  const totalUkm = data.ukms.filter((u) => u.status_aktif === 'AKTIF').length;
  const verifiedMemberships = data.memberships.filter((m) => m.status === 'TERVERIFIKASI');
  const pendingUkmMemberships = data.memberships.filter((m) => m.status === 'MENUNGGU');

  const totalProkers = data.prokers.length;
  const pendingProposals = data.proposals.filter((p) => p.status === 'DIAJUKAN');
  const pendingLpjs = data.lpjs.filter((l) => l.status === 'DIAJUKAN');

  const totalCertificates = data.certificates.length;
  const pendingCertificates = data.certificates.filter((c) => c.status === 'MENUNGGU');

  const canAccessPerwalian = access.perwalian;
  const canAccessBeasiswa = access.beasiswa;
  const canAccessPelanggaran = access.pelanggaran;
  // Jumlah kartu berbeda per peran (1, 3, 4, atau 6): pilih kolom agar tidak ada kartu yatim.
  const kpiCount = Object.values(access).filter(Boolean).length;
  const period = useActivePeriod();
  const kpiGridCols = kpiCount === 4 ? 'lg:grid-cols-4' : kpiCount === 1 ? 'lg:grid-cols-2' : 'lg:grid-cols-3';

  // Antrean: peran verifikator melihat pekerjaan yang harus diputus; peran lain
  // melihat status pengajuannya sendiri.
  const isVerifierRole = Object.values(verifier).some(Boolean);
  const queue: QueueItem[] = [];
  if (isVerifierRole) {
    if (verifier.perwalian) {
      data.perwalian.filter((r) => r.status === 'TERKIRIM').forEach((r) =>
        queue.push({ id: `pw-${r.id}`, label: 'Laporan Perwalian', tone: TONE.blue, title: `Kelas ${r.kelas}`, subtitle: `Ketua Kelas: ${r.ketua_kelas_nama}`, href: '/dashboard/perwalian', action: 'Tinjau' })
      );
    }
    if (verifier.workLogs) {
      pendingWorkLogs.forEach((l) =>
        queue.push({ id: `wl-${l.id}`, label: 'Jam Karya Beasiswa', tone: TONE.amber, title: `${l.mahasiswa_nama} (${l.durasi_jam ?? 0} jam)`, subtitle: l.uraian_kegiatan || '-', href: '/dashboard/beasiswa/verifikasi', action: 'Verifikasi' })
      );
    }
    if (verifier.sanctions) {
      pendingSanctions.forEach((s) =>
        queue.push({ id: `sc-${s.id}`, label: 'Sanksi Sosial', tone: TONE.rose, title: `${s.mahasiswa_nama} (${s.durasi_jam} jam)`, subtitle: s.uraian_kegiatan, href: '/dashboard/pelanggaran/verifikasi', action: 'Verifikasi' })
      );
    }
    if (verifier.memberships) {
      pendingUkmMemberships.forEach((m) =>
        queue.push({ id: `mb-${m.id}`, label: 'Keanggotaan UKM', tone: TONE.indigo, title: m.mahasiswa_nama, subtitle: m.ukm_nama, href: '/dashboard/ukm/keanggotaan', action: 'Tinjau' })
      );
    }
    if (verifier.himpunan) {
      pendingProposals.forEach((p) =>
        queue.push({ id: `pp-${p.id}`, label: 'Proposal Himpunan', tone: TONE.emerald, title: p.proker_nama, subtitle: `Nomor: ${p.nomor_surat}`, href: '/dashboard/himpunan/verifikasi', action: 'Tinjau' })
      );
      pendingLpjs.forEach((l) =>
        queue.push({ id: `lp-${l.id}`, label: 'LPJ Himpunan', tone: TONE.emerald, title: l.proker_nama, subtitle: `Dikumpulkan: ${formatDate(l.tanggal_pengumpulan)}`, href: '/dashboard/himpunan/verifikasi', action: 'Tinjau' })
      );
    }
    if (verifier.certificates) {
      pendingCertificates.forEach((c) =>
        queue.push({ id: `ct-${c.id}`, label: 'Sertifikat Mahasiswa', tone: TONE.sky, title: c.jenis_sertifikasi, subtitle: `${c.mahasiswa_nama} • ${c.lembaga_penerbit}`, href: '/dashboard/sertifikat/verifikasi', action: 'Validasi' })
      );
    }
  } else if (isMahasiswa) {
    data.workLogs.filter((l) => l.status !== 'TERVERIFIKASI').forEach((l) =>
      queue.push({ id: `wl-${l.id}`, label: 'Jam Karya Saya', tone: TONE.amber, title: `${l.durasi_jam ?? 0} jam • ${getStatusLabel(l.status)}`, subtitle: l.uraian_kegiatan || '-', href: '/dashboard/beasiswa/jam-karya', action: 'Lihat' })
    );
    data.sanctions.filter((s) => s.status !== 'TERVERIFIKASI').forEach((s) =>
      queue.push({ id: `sc-${s.id}`, label: 'Sanksi Sosial Saya', tone: TONE.rose, title: `${s.durasi_jam} jam • ${getStatusLabel(s.status)}`, subtitle: s.uraian_kegiatan, href: '/dashboard/pelanggaran/sanksi-saya', action: 'Lihat' })
    );
    data.memberships.filter((m) => m.status !== 'TERVERIFIKASI').forEach((m) =>
      queue.push({ id: `mb-${m.id}`, label: 'Pendaftaran UKM', tone: TONE.indigo, title: m.ukm_nama, subtitle: getStatusLabel(m.status), href: '/dashboard/ukm/keanggotaan', action: 'Lihat' })
    );
    data.certificates.filter((c) => c.status !== 'TERVERIFIKASI').forEach((c) =>
      queue.push({ id: `ct-${c.id}`, label: 'Sertifikat Saya', tone: TONE.sky, title: c.jenis_sertifikasi, subtitle: getStatusLabel(c.status), href: '/dashboard/sertifikat', action: c.status === 'DITOLAK' ? 'Perbaiki' : 'Lihat' })
    );
  } else if (currentRole === 'KETUA_KELAS') {
    // Pengingat otomatis: laporan semester berjalan belum dibuat.
    if (period && !loading && !data.perwalian.some((r) => isInPeriod(r, period))) {
      queue.push({ id: 'pw-current-missing', label: 'Laporan Perwalian', tone: TONE.amber, title: 'Laporan semester ini belum diisi', subtitle: `Kirim laporan kelas untuk ${period.label}`, href: '/dashboard/perwalian', action: 'Isi' });
    }
    data.perwalian.filter((r) => r.status !== 'TERVERIFIKASI').forEach((r) =>
      queue.push({ id: `pw-${r.id}`, label: 'Laporan Perwalian', tone: TONE.blue, title: `Kelas ${r.kelas}`, subtitle: getStatusLabel(r.status), href: '/dashboard/perwalian', action: r.status === 'REVISI' ? 'Perbaiki' : 'Lihat' })
    );
  } else if (currentRole === 'PENGURUS_HIMPUNAN' || currentRole === 'HIMPUNAN') {
    data.proposals.filter((p) => p.status === 'DIAJUKAN' || p.status === 'PERLU_REVISI').forEach((p) =>
      queue.push({ id: `pp-${p.id}`, label: 'Proposal', tone: TONE.emerald, title: p.proker_nama, subtitle: getStatusLabel(p.status), href: '/dashboard/himpunan/proposal', action: p.status === 'PERLU_REVISI' ? 'Revisi' : 'Lihat' })
    );
    data.lpjs.filter((l) => l.status === 'DIAJUKAN' || l.status === 'PERLU_REVISI').forEach((l) =>
      queue.push({ id: `lp-${l.id}`, label: 'LPJ', tone: TONE.emerald, title: l.proker_nama, subtitle: getStatusLabel(l.status), href: '/dashboard/himpunan/lpj', action: l.status === 'PERLU_REVISI' ? 'Revisi' : 'Lihat' })
    );
  }
  const queueTitle = isVerifierRole ? 'Antrean Verifikasi' : 'Status Pengajuan Saya';

  // Aktivitas terbaru dari data Modul 1-6 yang boleh dilihat peran aktif.
  const activities: ActivityItem[] = [
    ...data.perwalian.map((r) => ({ id: `pw-${r.id}`, title: `Laporan perwalian ${r.kelas}`, detail: `${getStatusLabel(r.status)} • ${r.ketua_kelas_nama}`, time: r.updated_at || r.created_at })),
    ...data.workLogs.map((l) => ({ id: `wl-${l.id}`, title: 'Log jam karya', detail: `${l.mahasiswa_nama} • ${l.durasi_jam ?? 0} jam • ${getStatusLabel(l.status)}`, time: l.created_at })),
    ...data.sanctions.map((s) => ({ id: `sc-${s.id}`, title: 'Pelaksanaan sanksi sosial', detail: `${s.mahasiswa_nama} • ${s.durasi_jam} jam • ${getStatusLabel(s.status)}`, time: s.created_at })),
    ...data.memberships.map((m) => ({ id: `mb-${m.id}`, title: `Keanggotaan ${m.ukm_nama}`, detail: `${m.mahasiswa_nama} • ${getStatusLabel(m.status)}`, time: m.created_at })),
    ...data.proposals.map((p) => ({ id: `pp-${p.id}`, title: `Proposal ${p.proker_nama}`, detail: getStatusLabel(p.status), time: p.created_at || p.tanggal_pengajuan })),
    ...data.lpjs.map((l) => ({ id: `lp-${l.id}`, title: `LPJ ${l.proker_nama}`, detail: getStatusLabel(l.status), time: l.created_at || l.tanggal_pengumpulan })),
    ...data.certificates.map((c) => ({ id: `ct-${c.id}`, title: `Sertifikat ${c.jenis_sertifikasi}`, detail: `${c.mahasiswa_nama} • ${getStatusLabel(c.status)}`, time: c.updated_at || c.created_at })),
  ]
    .filter((a) => Boolean(a.time))
    .sort((a, b) => (a.time < b.time ? 1 : -1))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <InlineAlert message={error} onDismiss={dismissError} />
      {/* Welcome Banner */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 border border-slate-200">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                {period?.label ?? 'Semester berjalan'}
              </span>
              <span className="rounded-full bg-blue-50 px-3 py-0.5 text-xs font-semibold text-blue-700 border border-blue-200">
                Peran Aktif: {ROLE_LABELS[currentRole] || currentRole}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
              Selamat Datang, {user?.name || user?.nama_lengkap || 'Civitas Akademika'}!
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              SIMPRO Kemahasiswaan &amp; Tata Kelola mengintegrasikan siklus perwalian kelas, beasiswa &amp; jam karya,
              pelanggaran &amp; sanksi sosial (UU PDP), direktori UKM, proker &amp; LPJ himpunan, serta sertifikat kompetensi mahasiswa.
            </p>
          </div>

          {/* Quick Actions (Filtered by Active Role) */}
          <div className="flex flex-wrap items-center gap-2.5">
            {currentRole === 'MAHASISWA' && (
              <>
                <Link
                  href="/dashboard/beasiswa/jam-karya"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Clock className="h-4 w-4" />
                  Catat Jam Karya
                </Link>
                <Link
                  href="/dashboard/sertifikat"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <FileBadge className="h-4 w-4 text-blue-600" />
                  Unggah Sertifikat
                </Link>
                <Link
                  href="/dashboard/pelanggaran/sanksi-saya"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  Sanksi Sosial Saya
                </Link>
              </>
            )}

            {currentRole === 'KETUA_KELAS' && (
              <>
                <Link
                  href="/dashboard/perwalian"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Users className="h-4 w-4" />
                  Lapor Perwalian Kelas
                </Link>
                <Link
                  href="/dashboard/sertifikat"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <FileBadge className="h-4 w-4 text-blue-600" />
                  Unggah Sertifikat
                </Link>
              </>
            )}

            {(currentRole === 'PENGURUS_HIMPUNAN' || currentRole === 'HIMPUNAN') && (
              <>
                <Link
                  href="/dashboard/himpunan/proposal"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <PlusCircle className="h-4 w-4" />
                  Ajukan Proposal Proker
                </Link>
                <Link
                  href="/dashboard/himpunan/lpj"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <Layers className="h-4 w-4 text-blue-600" />
                  Unggah LPJ Kegiatan
                </Link>
              </>
            )}

            {currentRole === 'ADMIN_PRODI' && (
              <>
                <Link
                  href="/dashboard/beasiswa"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Award className="h-4 w-4" />
                  Penerima Beasiswa
                </Link>
                <Link
                  href="/dashboard/ukm"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <Compass className="h-4 w-4 text-blue-600" />
                  Direktori UKM
                </Link>
                <Link
                  href="/dashboard/pengaturan/peran"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <Users className="h-4 w-4 text-indigo-600" />
                  Penetapan Peran
                </Link>
              </>
            )}

            {currentRole === 'KAPRODI' && (
              <>
                <Link
                  href="/dashboard/perwalian/rekap"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Users className="h-4 w-4" />
                  Rekap Isu Perwalian
                </Link>
                <Link
                  href="/dashboard/himpunan/verifikasi"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <FileCheck className="h-4 w-4 text-emerald-600" />
                  Persetujuan Himpunan
                </Link>
                <Link
                  href="/dashboard/pelanggaran"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  Data Pelanggaran
                </Link>
              </>
            )}

            {currentRole === 'DOSEN_WALI' && (
              <>
                <Link
                  href="/dashboard/perwalian"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Users className="h-4 w-4" />
                  Laporan Perwalian
                </Link>
                <Link
                  href="/dashboard/perwalian/rekap"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                  Rekap Isu Perwalian
                </Link>
                <Link
                  href="/dashboard/pelanggaran"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  Data Pelanggaran
                </Link>
              </>
            )}

            {currentRole === 'DOSEN_VERIFIKATOR' && (
              <>
                <Link
                  href="/dashboard/beasiswa/verifikasi"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Verifikasi Jam Karya
                </Link>
                <Link
                  href="/dashboard/sertifikat/verifikasi"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <FileBadge className="h-4 w-4 text-blue-600" />
                  Verifikasi Sertifikat
                </Link>
                <Link
                  href="/dashboard/pelanggaran/verifikasi"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  Verifikasi Sanksi
                </Link>
              </>
            )}

            {currentRole === 'DOSEN_PEMBINA' && (
              <>
                <Link
                  href="/dashboard/ukm"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Compass className="h-4 w-4" />
                  Direktori UKM
                </Link>
                <Link
                  href="/dashboard/ukm/keanggotaan"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <Users className="h-4 w-4 text-indigo-600" />
                  Verifikasi Anggota UKM
                </Link>
              </>
            )}

            {currentRole === 'DOSEN' && (
              <>
                <Link
                  href="/dashboard/pelanggaran"
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Data Pelanggaran
                </Link>
                <Link
                  href="/dashboard/sertifikat"
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
                >
                  <FileBadge className="h-4 w-4 text-sky-600" />
                  Sertifikat Mahasiswa
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* KPI Metric Cards — Symmetrical Grid */}
      <div className={`grid ${kpiCount === 1 ? 'grid-cols-1' : 'grid-cols-2'} ${kpiGridCols} gap-3 sm:gap-5`}>
        {/* Metric 1: Laporan Perwalian (Hanya untuk Ketua Kelas, Dosen Wali, Kaprodi, Admin Prodi) */}
        {canAccessPerwalian && (
          <Link
            href="/dashboard/perwalian"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:border-blue-300 hover:shadow-xs transition-all flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Laporan Perwalian</span>
              <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
                <Users className="h-4 w-4" />
              </div>
            </div>
            <div className="my-2">
              <p className="text-3xl font-bold text-slate-900 tracking-tight flex items-baseline gap-1.5">
                {verifiedPerwalianReports} / {totalPerwalianReports}
                <span className="text-sm font-normal text-slate-400">Kelas</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span>Terverifikasi Lengkap Dosen Wali</span>
            </div>
          </Link>
        )}

        {/* Metric 2: Beasiswa & Jam Karya (Mahasiswa -> Jam Karya Mandiri; Pengelola/Verifikator -> Daftar Penerima) */}
        {canAccessBeasiswa && (
          <Link
            href={currentRole === 'MAHASISWA' ? '/dashboard/beasiswa/jam-karya' : '/dashboard/beasiswa'}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:border-blue-300 hover:shadow-xs transition-all flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                {currentRole === 'MAHASISWA' ? 'Jam Karya Beasiswa' : 'Beasiswa & Jam Karya'}
              </span>
              <div className="rounded-lg bg-amber-50 p-2 text-amber-600">
                <Award className="h-4 w-4" />
              </div>
            </div>
            <div className="my-2">
              <p className="text-3xl font-bold text-slate-900 tracking-tight flex items-baseline gap-1.5">
                {currentRole === 'MAHASISWA' ? pendingWorkLogs.length : totalScholarshipStudents}
                <span className="text-sm font-normal text-slate-400">
                  {currentRole === 'MAHASISWA' ? 'Entri Menunggu' : 'Penerima'}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-blue-700 font-medium">
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              <span>
                {currentRole === 'MAHASISWA'
                  ? 'Catat & pantau jam karya mandiri'
                  : `${pendingWorkLogs.length} Entri Menunggu Verifikasi`}
              </span>
            </div>
          </Link>
        )}

        {/* Metric 3: Pelanggaran & Sanksi (Terbatas sesuai peran berwenang & mahasiswa terkait) */}
        {canAccessPelanggaran && (
          <Link
            href={currentRole === 'MAHASISWA' ? '/dashboard/pelanggaran/sanksi-saya' : '/dashboard/pelanggaran'}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:border-blue-300 hover:shadow-xs transition-all flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                {currentRole === 'MAHASISWA' ? 'Sanksi Sosial Saya' : 'Pelanggaran & Sanksi'}
              </span>
              <div className="rounded-lg bg-rose-50 p-2 text-rose-600">
                <ShieldAlert className="h-4 w-4" />
              </div>
            </div>
            <div className="my-2">
              <p className="text-3xl font-bold text-slate-900 tracking-tight flex items-baseline gap-1.5">
                {activeViolations.length}
                <span className="text-sm font-normal text-slate-400">Kasus Aktif</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>{currentRole === 'MAHASISWA' ? 'Pantau & catat jam sanksi' : 'Proteksi Privasi & Retensi UU PDP'}</span>
            </div>
          </Link>
        )}

        {/* Metric 4: Modul 4 — UKM Mahasiswa */}
        {access.ukm && (
        <Link
          href="/dashboard/ukm"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:border-blue-300 hover:shadow-xs transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Unit Kegiatan Mahasiswa</span>
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <Compass className="h-4 w-4" />
            </div>
          </div>
          <div className="my-2">
            <p className="text-3xl font-bold text-slate-900 tracking-tight flex items-baseline gap-1.5">
              {totalUkm}
              <span className="text-sm font-normal text-slate-400">UKM Aktif</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium">
            <Users className="h-3.5 w-3.5 text-indigo-600" />
            <span>{isMahasiswa ? `${verifiedMemberships.length} UKM Saya` : `${verifiedMemberships.length} Anggota Terverifikasi`}</span>
          </div>
        </Link>
        )}

        {/* Metric 5: Modul 5 — Program Kerja Himpunan */}
        {access.himpunan && (
        <Link
          href="/dashboard/himpunan"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:border-blue-300 hover:shadow-xs transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Program Kerja Himpunan</span>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <Layers className="h-4 w-4" />
            </div>
          </div>
          <div className="my-2">
            <p className="text-3xl font-bold text-slate-900 tracking-tight flex items-baseline gap-1.5">
              {totalProkers}
              <span className="text-sm font-normal text-slate-400">Proker Terencana</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
            <span>{pendingProposals.length + pendingLpjs.length} Menunggu Pengesahan Kaprodi</span>
          </div>
        </Link>
        )}

        {/* Metric 6: Modul 6 — Sertifikat Mahasiswa */}
        {access.sertifikat && (
        <Link
          href="/dashboard/sertifikat"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:border-blue-300 hover:shadow-xs transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Sertifikat Mahasiswa</span>
            <div className="rounded-lg bg-sky-50 p-2 text-sky-600">
              <FileBadge className="h-4 w-4" />
            </div>
          </div>
          <div className="my-2">
            <p className="text-3xl font-bold text-slate-900 tracking-tight flex items-baseline gap-1.5">
              {totalCertificates}
              <span className="text-sm font-normal text-slate-400">Dokumen</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-blue-700 font-medium">
            <FileCheck className="h-3.5 w-3.5 text-blue-600" />
            <span>{pendingCertificates.length} Menunggu Validasi Dosen</span>
          </div>
        </Link>
        )}
      </div>

      {/* Main Two Columns (50/50 Balanced Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column: Operational Queues for Modules 1-6 */}
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">{queueTitle}</h3>
              </div>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-200">
                {queue.length} {isVerifierRole ? 'Butuh Tindakan' : 'Dalam Proses'}
              </span>
            </div>

            <div className="space-y-3">
              {queue.length === 0 && (
                <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs text-slate-500">
                  {isVerifierRole ? 'Tidak ada pengajuan yang menunggu keputusan Anda.' : 'Tidak ada pengajuan yang sedang diproses.'}
                </p>
              )}
              {queue.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${item.tone}`}>{item.label}</span>
                    <p className="font-semibold text-slate-900 text-sm truncate">{item.title}</p>
                    <p className="text-slate-500 text-[11px] truncate">{item.subtitle}</p>
                  </div>
                  <Link
                    href={item.href}
                    className="shrink-0 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-100 transition-colors inline-flex items-center gap-1 shadow-xs"
                  >
                    {item.action}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              ))}
            </div>
          </div>

          {/* Direct Access Cards */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Akses Cepat Layanan</h3>
              <span className="text-xs text-blue-600 font-semibold">SIMPRO Kemahasiswaan</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {canAccessPerwalian && (
                <Link
                  href="/dashboard/perwalian"
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs hover:bg-blue-50 hover:border-blue-200 transition-colors"
                >
                  <Users className="h-4 w-4 text-blue-600 mb-2" />
                  <p className="font-semibold text-slate-800">Perwalian</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Ketua Kelas &amp; Dosen Wali</p>
                </Link>
              )}

              {canAccessBeasiswa && (
                <Link
                  href={currentRole === 'MAHASISWA' ? '/dashboard/beasiswa/jam-karya' : '/dashboard/beasiswa'}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs hover:bg-blue-50 hover:border-blue-200 transition-colors"
                >
                  <Award className="h-4 w-4 text-amber-600 mb-2" />
                  <p className="font-semibold text-slate-800">
                    {currentRole === 'MAHASISWA' ? 'Jam Karya' : 'Beasiswa'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {currentRole === 'MAHASISWA' ? 'Catat Jam Karya Mandiri' : 'Jam Karya Mahasiswa'}
                  </p>
                </Link>
              )}

              {canAccessPelanggaran && (
                <Link
                  href={currentRole === 'MAHASISWA' ? '/dashboard/pelanggaran/sanksi-saya' : '/dashboard/pelanggaran'}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs hover:bg-blue-50 hover:border-blue-200 transition-colors"
                >
                  <ShieldAlert className="h-4 w-4 text-rose-600 mb-2" />
                  <p className="font-semibold text-slate-800">
                    {currentRole === 'MAHASISWA' ? 'Sanksi Sosial' : 'Pelanggaran'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {currentRole === 'MAHASISWA' ? 'Sanksi Sosial Saya' : 'Jam Sanksi Sosial'}
                  </p>
                </Link>
              )}

              <Link
                href="/dashboard/ukm"
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs hover:bg-blue-50 hover:border-blue-200 transition-colors"
              >
                <Compass className="h-4 w-4 text-indigo-600 mb-2" />
                <p className="font-semibold text-slate-800">UKM</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Direktori &amp; Anggota</p>
              </Link>

              <Link
                href="/dashboard/himpunan"
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs hover:bg-blue-50 hover:border-blue-200 transition-colors"
              >
                <Calendar className="h-4 w-4 text-emerald-600 mb-2" />
                <p className="font-semibold text-slate-800">Himpunan</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Proker, Proposal, LPJ</p>
              </Link>

              <Link
                href="/dashboard/sertifikat"
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-xs hover:bg-blue-50 hover:border-blue-200 transition-colors"
              >
                <FileBadge className="h-4 w-4 text-sky-600 mb-2" />
                <p className="font-semibold text-slate-800">Sertifikat</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Bahasa &amp; Profesi</p>
              </Link>
            </div>
          </div>
        </div>

        {/* Right Column: Notifications & Audit Integrity */}
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Aktivitas Terbaru</h3>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 border border-slate-200">
                {activities.length} Terkini
              </span>
            </div>

            <div className="space-y-3">
              {activities.length === 0 && (
                <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs text-slate-500">
                  Belum ada aktivitas.
                </p>
              )}
              {activities.map((act) => (
                <div
                  key={act.id}
                  className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs hover:bg-slate-50 hover:border-slate-300 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 text-xs truncate">{act.title}</span>
                    <span className="shrink-0 text-[10px] text-slate-400">{formatDate(act.time)}</span>
                  </div>
                  <p className="mt-1 text-slate-600 leading-relaxed text-xs">{act.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Guardrails Card */}
          <div className="rounded-xl border border-slate-200 bg-blue-50/50 p-6 shadow-xs space-y-3">
            <div className="flex items-center gap-2.5 text-blue-900">
              <ShieldCheck className="h-5 w-5 text-blue-600" />
              <h4 className="text-xs font-bold uppercase tracking-wider">
                Kepatuhan Keamanan &amp; Tata Kelola
              </h4>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              SIMPRO mengimplementasikan proteksi ketat tingkat baris: Admin Prodi diblokir dari data Pelanggaran,
              penghapusan data sanksi secara permanen saat status mahasiswa tidak aktif (UU PDP), dan validasi serta pengesahan proker himpunan terpadu oleh Kaprodi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
