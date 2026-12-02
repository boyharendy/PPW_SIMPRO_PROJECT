'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Eye, BarChart3, FileCheck, BookOpen, CheckCircle2, Clock, Award } from 'lucide-react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import { SrmsStatCard } from '@/components/srms/SrmsComponents';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useUser } from '@/lib/context';
import { publicationService } from '@/lib/api/services/publication.service';
import type { Publication } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const JENIS_COLORS: Record<string, string> = {
  JURNAL: 'bg-blue-50 text-blue-700 border-blue-200',
  PROSIDING: 'bg-violet-50 text-violet-700 border-violet-200',
  BUKU: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HKI: 'bg-amber-50 text-amber-800 border-amber-200',
};

const TABS = [
  'Semua',
  'DRAF',
  'REVIEW_INTERNAL',
  'DIAJUKAN',
  'DALAM_REVIEW',
  'REVISI',
  'DITERIMA',
  'TERBIT',
  'DITOLAK',
] as const;

const TAB_LABELS: Record<string, string> = {
  Semua: 'Semua Status',
  DRAF: 'Draf',
  REVIEW_INTERNAL: 'Review Internal',
  DIAJUKAN: 'Diajukan',
  DALAM_REVIEW: 'Dalam Review',
  REVISI: 'Revisi',
  DITERIMA: 'Diterima',
  TERBIT: 'Terbit',
  DITOLAK: 'Ditolak',
};

export default function Page() {
  const router = useRouter();
  const { currentRole } = useUser();
  const isKaprodi = currentRole === 'KAPRODI';
  const canVerify = currentRole === 'DOSEN' || currentRole === 'DOSEN_VERIFIKATOR';

  const [publications, setPublications] = useState<Publication[]>([]);
  const [activeTab, setActiveTab] = useState<string>('Semua');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    publicationService
      .getPublications()
      .then((res) => {
        if (active && res.data && Array.isArray(res.data)) {
          setPublications(res.data);
        }
      })
      .catch(() => {
        if (active) setPublications([]);
      });
    return () => {
      active = false;
    };
  }, [currentRole]);

  const filtered = publications.filter((p) => {
    const matchTab = activeTab === 'Semua' || p.status === activeTab;
    const primaryAuthor = p.authors?.[0]?.nama_penulis || '';
    const q = search.toLowerCase();
    const matchSearch =
      p.judul.toLowerCase().includes(q) || primaryAuthor.toLowerCase().includes(q);
    return matchTab && matchSearch;
  });

  const columns: DataTableColumn<Publication>[] = [
    {
      key: 'judul',
      header: 'Judul Publikasi',
      render: (r) => (
        <div className="max-w-md">
          <p className="text-sm font-semibold text-slate-900 line-clamp-2">{r.judul}</p>
          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
            <span
              className={`inline-block text-[11px] px-2 py-0.5 rounded-md border font-semibold ${
                JENIS_COLORS[r.jenis] || 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {r.jenis}
            </span>
            {r.tipe_pencatat && (
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                {r.tipe_pencatat === 'MAHASISWA' ? 'Karya Mahasiswa' : 'Karya Dosen'}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'penulisUtama',
      header: 'Penulis Utama',
      render: (r) => (
        <span className="text-sm font-medium text-slate-700">
          {r.authors?.[0]?.nama_penulis || '-'}
        </span>
      ),
    },
    {
      key: 'peringkat',
      header: 'Indeks / Peringkat',
      render: (r) => (
        <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
          {(r.peringkat || 'NON_PERINGKAT').replace(/_/g, ' ')}
        </span>
      ),
    },
    { key: 'tahun', header: 'Tahun' },
    {
      key: 'status',
      header: 'Status Tahapan',
      render: (r) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={r.status} size="sm" />
          {(r.tipe_pencatat === 'MAHASISWA' || r.status_verifikasi === 'MENUNGGU' || r.status_verifikasi === 'DITOLAK') && (
            <span className="text-[11px] text-slate-500">
              Verifikasi: <strong className="text-slate-700">{r.status_verifikasi}</strong>
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Tindakan',
      className: 'text-right',
      render: (r) => (
        <button
          type="button"
          onClick={() => router.push(`/dashboard/publikasi/${r.id}`)}
          className="btn-secondary text-xs px-3 py-1.5"
        >
          <Eye size={14} aria-hidden="true" />
          Buka Detail
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Publikasi Dosen & Mahasiswa"
        description="Pencatatan, pemantauan tahapan naskah, serta verifikasi luaran publikasi ilmiah program studi."
        actions={
          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
            {canVerify && (
              <Link href="/dashboard/publikasi/verifikasi" className="btn-secondary flex-1 sm:flex-initial">
                <FileCheck size={15} aria-hidden="true" /> Antrean Verifikasi
              </Link>
            )}
            {isKaprodi && (
              <Link href="/dashboard/publikasi/rekap" className="btn-secondary flex-1 sm:flex-initial">
                <BarChart3 size={15} aria-hidden="true" /> Rekapitulasi
              </Link>
            )}
            <button
              type="button"
              onClick={() => router.push('/dashboard/publikasi/baru')}
              className="btn-primary flex-1 sm:flex-initial"
            >
              <Plus size={16} aria-hidden="true" />
              Catat Publikasi Baru
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SrmsStatCard index={0} label="Total Publikasi" value={`${publications.length} Karya`} sublabel="Jurnal, Prosiding, Buku & HKI" tone="blue" icon={<BookOpen size={21} />} />
        <SrmsStatCard index={1} label="Telah Terbit" value={`${publications.filter((p) => p.status === 'TERBIT').length} Karya`} sublabel="Status naskah terbit" tone="emerald" icon={<CheckCircle2 size={21} />} />
        <SrmsStatCard index={2} label="Menunggu Verifikasi" value={`${publications.filter((p) => p.status_verifikasi === 'MENUNGGU').length} Karya`} sublabel="Antrean pembimbing" tone="amber" icon={<Clock size={21} />} />
        <SrmsStatCard index={3} label="Bereputasi Tinggi" value={`${publications.filter((p) => p.peringkat?.startsWith('SCOPUS') || p.peringkat === 'SINTA_1' || p.peringkat === 'SINTA_2').length} Karya`} sublabel="Scopus & SINTA 1–2" tone="violet" icon={<Award size={21} />} />
      </div>

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <MorphingTabBar
            layoutId="publikasi-status-tabs"
            value={activeTab}
            onChange={setActiveTab}
            options={TABS.map((tab) => ({
              value: tab as string,
              label: TAB_LABELS[tab] || tab,
            }))}
          />
          <div className="relative w-full lg:w-72 shrink-0">
            <Search size={15} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Cari judul atau penulis publikasi"
              placeholder="Cari judul atau penulis…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-9"
            />
          </div>
        </div>

        <MorphingTabContent activeKey={activeTab} orderedKeys={TABS}>
          <DataTable
            columns={columns}
            data={filtered}
            emptyMessage="Belum ada data publikasi ilmiah untuk filter ini."
          />
        </MorphingTabContent>
      </MotionCard>
    </div>
  );
}
