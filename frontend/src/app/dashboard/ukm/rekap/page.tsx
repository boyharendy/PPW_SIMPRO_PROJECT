'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import StatCard from '@/components/ui/StatCard';
import InlineAlert from '@/components/ui/InlineAlert';
import { useApp, useUser } from '@/lib/context';
import { ukmService } from '@/lib/api';
import { getErrorMessage } from '@/lib/api/demo-mode';
import type { UkmDirectory, UkmParticipationStats } from '@/lib/types';
import {
  ArrowLeft,
  FileDown,
  PieChart,
  CheckCircle2,
  FileText,
  Search,
  Lock,
} from 'lucide-react';

export default function RekapUkmPage() {
  const { currentRole } = useUser();
  const { isAuthenticated } = useApp();
  const [pageError, setPageError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [academicYear, setAcademicYear] = useState('2024/2025 - Ganjil');
  const [searchQuery, setSearchQuery] = useState('');
  const [stats, setStats] = useState<UkmParticipationStats[]>([]);
  const [ukms, setUkms] = useState<UkmDirectory[]>([]);

  const isAllowed =
    currentRole === 'ADMIN_PRODI' ||
    currentRole === 'DOSEN_PEMBINA' ||
    currentRole === 'DOSEN_PEMBINA_UKM' ||
    currentRole === 'KAPRODI';

  useEffect(() => {
    if (!isAllowed) return;
    let active = true;
    Promise.all([ukmService.getDirectories(), ukmService.getRecap()])
      .then(([dirRes, recapRes]) => {
        if (!active) return;
        setUkms(dirRes.data);
        setStats(recapRes.data);
        setPageError(null);
      })
      .catch((err) => {
        if (active) setPageError(`Gagal memuat rekap UKM: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAllowed, isAuthenticated]);

  const filteredUkms = ukms.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    return (
      !q ||
      u.nama_ukm.toLowerCase().includes(q) ||
      u.kode_ukm.toLowerCase().includes(q) ||
      u.kategori.toLowerCase().includes(q) ||
      u.dosen_pembina_nama.toLowerCase().includes(q)
    );
  });

  const totalMhsAll = stats.reduce((acc, s) => acc + s.total_mahasiswa_angkatan, 0);
  const totalAktifAll = stats.reduce((acc, s) => acc + s.mahasiswa_aktif_ukm, 0);
  const aggregatePercent = totalMhsAll > 0 ? Math.round((totalAktifAll / totalMhsAll) * 100) : 0;

  const handleExportExcel = () => {
    const header = ['Kode UKM', 'Nama UKM', 'Kategori', 'Dosen Pembina', 'Ketua', 'Anggota Terverifikasi', 'Status'];
    const rows = ukms.map((u) => [
      u.kode_ukm,
      `"${u.nama_ukm.replace(/"/g, '""')}"`,
      u.kategori,
      `"${u.dosen_pembina_nama.replace(/"/g, '""')}"`,
      `"${u.ketua_nama.replace(/"/g, '""')}"`,
      String(u.jumlah_anggota_aktif),
      u.status_aktif,
    ]);
    const csvContent = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rekap-partisipasi-ukm-${academicYear.replace(/[^a-zA-Z0-9]/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);

    setExportMessage(`Rekap partisipasi UKM (${academicYear}) berhasil diunduh ke format Excel/CSV.`);
    setTimeout(() => setExportMessage(null), 5000);
  };

  const handleExportPdf = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
    setExportMessage(`Tampilan cetak PDF rekap partisipasi UKM (${academicYear}) disiapkan.`);
    setTimeout(() => setExportMessage(null), 5000);
  };

  if (!isAllowed) {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-xl mx-auto my-12 space-y-4">
        <Lock className="h-10 w-10 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-900">Akses Terbatas</h3>
        <p className="text-xs sm:text-sm text-rose-700">
          Rekap partisipasi UKM tersedia untuk Kaprodi, Dosen Pembina UKM, dan Admin Prodi.
        </p>
        <Link
          href="/dashboard/ukm"
          className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100/50"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Direktori UKM</span>
        </Link>
      </div>
    );
  }

  const columns = [
    {
      key: 'nama',
      header: 'Nama UKM & Kode',
      render: (row: UkmDirectory) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-800 text-xs sm:text-sm">{row.nama_ukm}</span>
          <p className="text-[11px] text-slate-500 font-mono">{row.kode_ukm}</p>
        </div>
      ),
    },
    {
      key: 'kategori',
      header: 'Kategori',
      render: (row: UkmDirectory) => (
        <span className="text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded">
          {row.kategori}
        </span>
      ),
    },
    {
      key: 'anggota',
      header: 'Anggota Terverifikasi',
      render: (row: UkmDirectory) => (
        <span className="font-extrabold text-blue-700 text-xs sm:text-sm">
          {row.jumlah_anggota_aktif} Mahasiswa
        </span>
      ),
    },
    {
      key: 'pembina',
      header: 'Dosen Pembina & Ketua',
      render: (row: UkmDirectory) => (
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-slate-800">{row.dosen_pembina_nama}</p>
          <p className="text-[11px] text-slate-500">{row.ketua_nama} ({row.ketua_nim})</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row: UkmDirectory) => <StatusBadge status={row.status_aktif} size="sm" />,
    },
  ];

  return (
    <div className="space-y-6">
      <InlineAlert message={pageError} onDismiss={() => setPageError(null)} />

      <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
        <Link href="/dashboard/ukm" className="hover:text-blue-600 flex items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Direktori UKM</span>
        </Link>
      </div>

      <PageHeader
        title="Rekap Partisipasi Mahasiswa di UKM"
        description="Rekapitulasi anggota terverifikasi per UKM serta persentase keterlibatan mahasiswa aktif per angkatan."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs"
              aria-label="Tahun Akademik"
            >
              <option value="2024/2025 - Ganjil">2024/2025 - Ganjil</option>
              <option value="2023/2024 - Genap">2023/2024 - Genap</option>
              <option value="2023/2024 - Ganjil">2023/2024 - Ganjil</option>
            </select>
            <button
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
              title="Ekspor laporan ke format Excel/CSV"
            >
              <FileDown className="h-4 w-4 text-emerald-600" />
              <span>Ekspor Excel</span>
            </button>
            <button
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 shadow-xs transition-colors"
              title="Cetak / Ekspor laporan PDF"
            >
              <FileText className="h-4 w-4" />
              <span>Ekspor PDF</span>
            </button>
          </div>
        }
      />

      {exportMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
            <span>{exportMessage}</span>
          </div>
          <button onClick={() => setExportMessage(null)} className="text-emerald-700 font-bold ml-2">×</button>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Mahasiswa Prodi"
          value={totalMhsAll.toString()}
          description="Seluruh angkatan aktif"
          color="blue"
          icon="Users"
        />
        <StatCard
          title="Mahasiswa Aktif UKM"
          value={totalAktifAll.toString()}
          description="Terdaftar resmi & terverifikasi"
          color="emerald"
          icon="CheckCircle2"
        />
        <StatCard
          title="Partisipasi Agregat"
          value={`${aggregatePercent}%`}
          description="Rasio mahasiswa aktif UKM"
          color="amber"
          icon="PieChart"
        />
        <StatCard
          title="Total Organisasi UKM"
          value={ukms.length.toString()}
          description="Unit terdaftar di prodi"
          color="slate"
          icon="Compass"
        />
      </div>

      {/* Cohort Breakdown */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <PieChart className="h-4 w-4 text-blue-600" />
          <span>Partisipasi Mahasiswa Aktif UKM per Angkatan</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((item) => (
            <div key={item.angkatan} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">Angkatan {item.angkatan}</span>
                <span className="text-sm font-extrabold text-blue-700">{item.persentase_aktif}%</span>
              </div>
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-blue-600 h-full rounded-full transition-all"
                  style={{ width: `${item.persentase_aktif}%` }}
                />
              </div>
              <p className="text-xs text-slate-600">
                <strong>{item.mahasiswa_aktif_ukm}</strong> dari {item.total_mahasiswa_angkatan} mahasiswa aktif
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Table of UKMs with verified count */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">Distribusi Anggota Terverifikasi per UKM</h3>
          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari UKM, kategori, atau pembina..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-8 pr-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-blue-400 focus:outline-none transition-colors"
            />
          </div>
        </div>
        <DataTable
          data={filteredUkms}
          columns={columns}
          emptyMessage="Tidak ada data UKM yang sesuai dengan pencarian."
        />
      </div>
    </div>
  );
}
