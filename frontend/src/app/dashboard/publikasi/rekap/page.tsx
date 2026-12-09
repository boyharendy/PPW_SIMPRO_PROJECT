'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Award, Users, FileCheck } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { SrmsStatCard } from '@/components/srms/SrmsComponents';
import { ExportMenu } from '@/components/ui/ExportMenu';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { useApp } from '@/lib/context';
import { publicationService } from '@/lib/api';
import type { Publication } from '@/lib/types';
import type { PublicationRecap } from '@/lib/types/api';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

interface RecapYearRow {
  tahun: number;
  jurnal: number;
  prosiding: number;
  buku: number;
  hki: number;
  melibatkanMhs: number;
  total: number;
}

export default function Page() {
  const { user } = useApp();
  const [publications, setPublications] = useState<Publication[]>([]);
  const [recap, setRecap] = useState<PublicationRecap | null>(null);
  const [selectedYear, setSelectedYear] = useState<string>('ALL');

  useEffect(() => {
    let active = true;
    Promise.all([
      publicationService.getPublications().catch(() => ({ data: [] as Publication[] })),
      publicationService.getRecap().catch(() => ({ data: null as PublicationRecap | null })),
    ])
      .then(([pubRes, recapRes]) => {
        if (!active) return;
        setPublications(pubRes.data || []);
        setRecap(recapRes.data || null);
      })
      .catch(() => {
        if (!active) return;
        setPublications([]);
        setRecap(null);
      });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  const validPubs = useMemo(
    () =>
      publications.filter((p) => {
        if (p.status === 'DITOLAK' || p.status_verifikasi === 'DITOLAK') return false;
        // Sesuai SKPL FR-31 & NF-06: publikasi mahasiswa hanya masuk rekap setelah TERVERIFIKASI dosen
        const isMhsRecord = p.tipe_pencatat === 'MAHASISWA';
        if (isMhsRecord && p.status_verifikasi !== 'TERVERIFIKASI') return false;
        return true;
      }),
    [publications]
  );

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(validPubs.map((p) => p.tahun))).sort((a, b) => b - a);
    return years.length > 0 ? years : [2025, 2024];
  }, [validPubs]);

  const filteredPubs = useMemo(
    () => (selectedYear === 'ALL' ? validPubs : validPubs.filter((p) => String(p.tahun) === selectedYear)),
    [validPubs, selectedYear]
  );

  const totalKarya = selectedYear === 'ALL' && recap?.total ? Math.max(recap.total, filteredPubs.length) : filteredPubs.length;
  const bereputasiCount = filteredPubs.filter(
    (p) => p.peringkat?.startsWith('SCOPUS') || p.peringkat === 'WOS' || p.peringkat === 'SINTA_1' || p.peringkat === 'SINTA_2'
  ).length;
  const melibatkanMhsCount = filteredPubs.filter(
    (p) => p.tipe_pencatat === 'MAHASISWA' || p.authors?.some((a) => a.tipe_penulis === 'MAHASISWA')
  ).length;
  const hkiCount = filteredPubs.filter((p) => p.jenis === 'HKI').length;

  const jenisDistribution = useMemo(() => {
    const denom = Math.max(filteredPubs.length, 1);
    return [
      { label: 'Jurnal Ilmiah', count: filteredPubs.filter((p) => p.jenis === 'JURNAL').length, color: 'bg-blue-600' },
      { label: 'Prosiding Konferensi', count: filteredPubs.filter((p) => p.jenis === 'PROSIDING').length, color: 'bg-indigo-600' },
      { label: 'Hak Kekayaan Intelektual (HKI)', count: filteredPubs.filter((p) => p.jenis === 'HKI').length, color: 'bg-emerald-600' },
      { label: 'Buku Ajar & Monograf', count: filteredPubs.filter((p) => p.jenis === 'BUKU').length, color: 'bg-amber-600' },
    ].map((item) => ({ ...item, pct: Math.round((item.count / denom) * 100) }));
  }, [filteredPubs]);

  const peringkatDistribution = useMemo(() => {
    const denom = Math.max(filteredPubs.length, 1);
    const scopus = filteredPubs.filter((p) => p.peringkat?.startsWith('SCOPUS') || p.peringkat === 'WOS').length;
    const sinta12 = filteredPubs.filter((p) => p.peringkat === 'SINTA_1' || p.peringkat === 'SINTA_2').length;
    const sinta36 = filteredPubs.filter((p) => ['SINTA_3', 'SINTA_4', 'SINTA_5', 'SINTA_6'].includes(p.peringkat)).length;
    const nonRank = Math.max(0, filteredPubs.length - scopus - sinta12 - sinta36);
    return [
      { label: 'Scopus / Web of Science', count: scopus, color: 'bg-blue-700' },
      { label: 'SINTA 1 & SINTA 2', count: sinta12, color: 'bg-blue-500' },
      { label: 'SINTA 3 – SINTA 6', count: sinta36, color: 'bg-emerald-600' },
      { label: 'Non-Peringkat / Prosiding / HKI', count: nonRank, color: 'bg-slate-400' },
    ].map((item) => ({ ...item, pct: Math.round((item.count / denom) * 100) }));
  }, [filteredPubs]);

  const statusDistribution = useMemo(() => {
    const denom = Math.max(filteredPubs.length, 1);
    const stages = [
      { key: 'TERBIT', label: 'Terbit', color: 'bg-emerald-600' },
      { key: 'DITERIMA', label: 'Diterima (LoA)', color: 'bg-blue-600' },
      { key: 'DALAM_REVIEW', label: 'Dalam Review / Diajukan', color: 'bg-sky-500', match: ['DALAM_REVIEW', 'DIAJUKAN', 'REVISI'] },
      { key: 'DRAF', label: 'Draf & Review Internal', color: 'bg-slate-400', match: ['DRAF', 'REVIEW_INTERNAL'] },
    ];
    return stages.map((st) => {
      const count = filteredPubs.filter((p) => (st.match ? st.match.includes(p.status) : p.status === st.key)).length;
      return { label: st.label, count, color: st.color, pct: Math.round((count / denom) * 100) };
    });
  }, [filteredPubs]);

  const yearRows: RecapYearRow[] = useMemo(() => {
    return availableYears.map((yr) => {
      const list = validPubs.filter((p) => p.tahun === yr);
      return {
        tahun: yr,
        jurnal: list.filter((p) => p.jenis === 'JURNAL').length,
        prosiding: list.filter((p) => p.jenis === 'PROSIDING').length,
        buku: list.filter((p) => p.jenis === 'BUKU').length,
        hki: list.filter((p) => p.jenis === 'HKI').length,
        melibatkanMhs: list.filter((p) => p.tipe_pencatat === 'MAHASISWA' || p.authors?.some((a) => a.tipe_penulis === 'MAHASISWA')).length,
        total: list.length,
      };
    });
  }, [availableYears, validPubs]);

  const columns: DataTableColumn<RecapYearRow>[] = [
    { key: 'tahun', header: 'Tahun', render: (r) => <span className="font-bold text-slate-900">{r.tahun}</span> },
    { key: 'jurnal', header: 'Jurnal Ilmiah', render: (r) => <span>{r.jurnal}</span> },
    { key: 'prosiding', header: 'Prosiding', render: (r) => <span>{r.prosiding}</span> },
    { key: 'buku', header: 'Buku', render: (r) => <span>{r.buku}</span> },
    { key: 'hki', header: 'HKI', render: (r) => <span>{r.hki}</span> },
    {
      key: 'melibatkanMhs',
      header: 'Kolaborasi Mahasiswa',
      render: (r) => (
        <span className="font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md text-xs border border-blue-200">
          {r.melibatkanMhs} Karya
        </span>
      ),
    },
    { key: 'total', header: 'Total Capaian', render: (r) => <span className="font-bold text-slate-900">{r.total}</span> },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/publikasi" className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium">
          <ArrowLeft size={14} /> Kembali ke Daftar Publikasi
        </Link>
      </div>

      <PageHeader
        title="Rekapitulasi Publikasi"
        description="Rekapitulasi capaian publikasi ilmiah dosen dan mahasiswa untuk pemantauan mutu dan akreditasi program studi."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="select-compact"
              aria-label="Filter Tahun Publikasi"
            >
              <option value="ALL">Semua Tahun</option>
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>Tahun {y}</option>
              ))}
            </select>
            <ExportMenu exportEndpoint="/publications/recap" filename="rekap-publikasi-prodi" />
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SrmsStatCard index={0} label="Total Publikasi" value={`${totalKarya} Karya`} sublabel="Tercatat & terverifikasi" tone="blue" icon={<BookOpen size={21} />} />
        <SrmsStatCard index={1} label="Jurnal Bereputasi" value={`${bereputasiCount} Karya`} sublabel="Scopus, WoS, SINTA 1–2" tone="emerald" icon={<Award size={21} />} />
        <SrmsStatCard index={2} label="Kolaborasi Mahasiswa" value={`${melibatkanMhsCount} Karya`} sublabel="Riset dosen & mahasiswa" tone="violet" icon={<Users size={21} />} />
        <SrmsStatCard index={3} label="HKI & Hak Cipta" value={`${hkiCount} Terdaftar`} sublabel="Kekayaan intelektual" tone="amber" icon={<FileCheck size={21} />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <MotionCard index={0} interactive={false} className="card space-y-3">
          <WordRevealHeading as="h3" text="Distribusi Status Tahapan" className="text-base font-semibold text-slate-900" />
          <div className="space-y-3">
            {statusDistribution.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{item.count} ({item.pct}%)</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full ${item.color} rounded-full`} style={{ width: `${item.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </MotionCard>

        <MotionCard index={1} interactive={false} className="card space-y-3">
          <WordRevealHeading as="h3" text="Distribusi Jenis Luaran" className="text-base font-semibold text-slate-900" />
          <div className="space-y-3">
            {jenisDistribution.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{item.count} ({item.pct}%)</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full ${item.color} rounded-full`} style={{ width: `${item.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </MotionCard>

        <MotionCard index={2} interactive={false} className="card space-y-3">
          <WordRevealHeading as="h3" text="Distribusi Peringkat & Indeksasi" className="text-base font-semibold text-slate-900" />
          <div className="space-y-3">
            {peringkatDistribution.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{item.count} ({item.pct}%)</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full ${item.color} rounded-full`} style={{ width: `${item.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </MotionCard>
      </div>

      <MotionCard index={2} interactive={false} className="card space-y-3">
        <WordRevealHeading as="h3" text="Rekapitulasi Capaian per Tahun" className="text-base font-semibold text-slate-900" />
        <DataTable columns={columns} data={yearRows} emptyMessage="Belum ada data publikasi tercatat." />
      </MotionCard>
    </div>
  );
}
