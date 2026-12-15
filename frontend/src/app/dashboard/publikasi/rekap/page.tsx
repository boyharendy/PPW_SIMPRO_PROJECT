'use client';

import React, { useState, useEffect, useMemo } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import { ExportMenu } from '@/components/ui/ExportMenu';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { useApp } from '@/lib/context';
import { publicationService } from '@/lib/api';
import {
  buildPublicationDistribution,
  buildPublicationYearRows,
  PUBLICATION_RECAP_VIEW_OPTIONS,
  type PublicationDistributionItem,
  type PublicationRecapView,
  type PublicationYearRow,
} from '@/lib/publication-recap';
import type { Publication } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';

interface RankedDistributionRow extends PublicationDistributionItem {
  rank: number;
}

export default function Page() {
  const { user } = useApp();
  const [publications, setPublications] = useState<Publication[]>([]);
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedView, setSelectedView] = useState<PublicationRecapView>('TAHUN');

  useEffect(() => {
    let active = true;
    publicationService
      .getPublications()
      .catch(() => ({ data: [] as Publication[] }))
      .then((pubRes) => {
        if (!active) return;
        setPublications(pubRes.data || []);
      })
      .catch(() => {
        if (!active) return;
        setPublications([]);
      });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  // Kaprodi melihat rekap seluruh prodi, Dosen hanya karya miliknya.
  const isOwnScope = user.activeRole !== 'KAPRODI';
  const validPubs = useMemo(
    () =>
      publications.filter((p) => {
        if (isOwnScope && p.dicatat_oleh !== user.id && !(p.authors || []).some((a) => a.user_id === user.id)) return false;
        if (p.status === 'DITOLAK' || p.status_verifikasi === 'DITOLAK') return false;
        // publikasi mahasiswa hanya masuk rekap setelah TERVERIFIKASI dosen
        const isMhsRecord = p.tipe_pencatat === 'MAHASISWA';
        if (isMhsRecord && p.status_verifikasi !== 'TERVERIFIKASI') return false;
        return true;
      }),
    [publications, isOwnScope, user.id]
  );

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(validPubs.map((p) => p.tahun))).sort((a, b) => b - a);
    return years.length > 0 ? years : [2025, 2024];
  }, [validPubs]);

  const filteredPubs = useMemo(
    () => (selectedYear === 'ALL' ? validPubs : validPubs.filter((p) => String(p.tahun) === selectedYear)),
    [validPubs, selectedYear]
  );


  const activeViewMeta = useMemo(
    () =>
      PUBLICATION_RECAP_VIEW_OPTIONS.find((opt) => opt.value === selectedView) ||
      PUBLICATION_RECAP_VIEW_OPTIONS[0],
    [selectedView]
  );

  const yearRows: PublicationYearRow[] = useMemo(
    () => buildPublicationYearRows(validPubs, availableYears, selectedYear),
    [validPubs, availableYears, selectedYear]
  );

  const distributionRows: RankedDistributionRow[] = useMemo(() => {
    const dimension = selectedView === 'TAHUN' ? 'STATUS' : selectedView;
    return buildPublicationDistribution(filteredPubs, dimension).map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));
  }, [filteredPubs, selectedView]);

  const yearColumns: DataTableColumn<PublicationYearRow>[] = [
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
    { key: 'total', header: 'Total Capaian', render: (r) => <span className="font-bold text-slate-900">{r.total} Karya</span> },
  ];

  const distributionColumns: DataTableColumn<RankedDistributionRow>[] = [
    {
      key: 'rank',
      header: 'No',
      className: 'w-14',
      render: (r) => <span className="font-semibold text-slate-500">{r.rank}</span>,
    },
    {
      key: 'label',
      header: activeViewMeta.columnHeader,
      render: (r) => <span className="font-semibold text-slate-900">{r.label}</span>,
    },
    ...(selectedView !== 'STATUS'
      ? [
          {
            key: 'terbit',
            header: 'Sudah Terbit',
            render: (r: RankedDistributionRow) => <span>{r.terbit} Karya</span>,
          },
        ]
      : []),
    {
      key: 'melibatkanMhs',
      header: 'Kolaborasi Mahasiswa',
      render: (r) => (
        <span className="font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md text-xs border border-blue-200">
          {r.melibatkanMhs} Karya
        </span>
      ),
    },
    {
      key: 'count',
      header: 'Jumlah Karya',
      render: (r) => <span className="font-bold text-slate-900">{r.count} Karya</span>,
    },
    {
      key: 'pct',
      header: 'Proporsi',
      className: 'text-right',
      render: (r) => <span className="font-semibold text-slate-600">{r.pct}%</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isOwnScope ? 'Rekap Publikasi Saya' : 'Rekapitulasi Publikasi'}
        description={
          isOwnScope
            ? 'Rekap capaian publikasi yang Anda tulis atau catat (hanya entri terverifikasi).'
            : 'Rekapitulasi capaian publikasi ilmiah dosen dan mahasiswa untuk pemantauan mutu dan akreditasi program studi.'
        }
        backHref="/dashboard/publikasi"
        backLabel="Kembali ke Daftar Publikasi"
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
            {isOwnScope ? (
              <ExportMenu serverRender filename="rekap-publikasi-saya" />
            ) : (
              <ExportMenu exportEndpoint="/publications/recap" filename="rekap-publikasi-prodi" />
            )}
          </div>
        }
      />

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{activeViewMeta.tableTitle}</h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {selectedView === 'TAHUN'
                ? `Total ${filteredPubs.length} karya pada ${yearRows.length} tahun`
                : `Total ${filteredPubs.length} karya · Diurutkan dari jumlah terbanyak`}
            </p>
          </div>
          <select
            value={selectedView}
            onChange={(e) => setSelectedView(e.target.value as PublicationRecapView)}
            className="select-compact"
            aria-label="Filter Tampilan Rekap Publikasi"
          >
            {PUBLICATION_RECAP_VIEW_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {selectedView === 'TAHUN' ? (
          <DataTable columns={yearColumns} data={yearRows} emptyMessage="Belum ada data publikasi tercatat." />
        ) : (
          <DataTable columns={distributionColumns} data={distributionRows} emptyMessage="Belum ada data publikasi tercatat." />
        )}
      </MotionCard>
    </div>
  );
}
