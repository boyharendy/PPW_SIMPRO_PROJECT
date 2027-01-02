'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Search, Eye, BarChart3, FileCheck, BookOpen, Trash2, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import LoadErrorNotice, { errorText } from '@/components/ui/LoadErrorNotice';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import { useUser } from '@/lib/context';
import { getStatusLabel } from '@/lib/utils';
import { publicationService } from '@/lib/api/services/publication.service';
import { canUserDeletePublication } from '@/lib/publication-utils';
import type { Publication } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const JENIS_COLORS: Record<string, string> = {
  JURNAL: 'bg-blue-50 text-blue-700 border-blue-200',
  PROSIDING: 'bg-slate-100 text-slate-700 border-slate-200',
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
  const { user, currentRole } = useUser();
  const isKaprodi = currentRole === 'KAPRODI';
  const isMahasiswa = currentRole === 'MAHASISWA';
  const teaches = user.roles.includes('DOSEN');
  const canVerify = teaches || user.roles.includes('DOSEN_VERIFIKATOR');

  const [publications, setPublications] = useState<Publication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('Semua');
  const [dosenScope, setDosenScope] = useState<'ALL' | 'MINE'>('ALL');
  const [search, setSearch] = useState('');
  const [pubToDelete, setPubToDelete] = useState<Publication | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    publicationService
      .getPublications()
      .then((res) => {
        if (active && res.data && Array.isArray(res.data)) {
          setPublications(res.data);
        }
        if (active) {
          setLoadError(null);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        setPublications([]);
        setLoadError(errorText(err, 'Daftar publikasi gagal dimuat.'));
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentRole, reloadKey]);

  const isOwnPublication = (p: Publication) => {
    const userNameLower = (user.nama_lengkap || '').toLowerCase();
    return (
      p.dicatat_oleh === user.id ||
      Boolean(
        p.authors?.some(
          (a) =>
            a.user_id === user.id ||
            (userNameLower && (a.nama_penulis || '').toLowerCase().includes(userNameLower))
        )
      )
    );
  };

  // Mahasiswa hanya melihat publikasinya sendiri; Dosen dapat beralih Karya Saya / Semua
  const scopedPublications = isMahasiswa
    ? publications.filter((p) => isOwnPublication(p))
    : canVerify && dosenScope === 'MINE'
      ? publications.filter((p) => isOwnPublication(p))
      : publications;

  const filtered = scopedPublications.filter((p) => {
    const matchTab = activeTab === 'Semua' || p.status === activeTab;
    const primaryAuthor = p.authors?.[0]?.nama_penulis || '';
    const q = search.toLowerCase();
    const matchSearch =
      p.judul.toLowerCase().includes(q) || primaryAuthor.toLowerCase().includes(q);
    return matchTab && matchSearch;
  });

  const handleDeletePublication = async () => {
    if (!pubToDelete) return;
    const judul = pubToDelete.judul;
    const deletedId = pubToDelete.id;
    await publicationService.deletePublication(deletedId);
    setPublications((prev) => prev.filter((p) => p.id !== deletedId));
    setPubToDelete(null);
    setSuccessNotice(`Publikasi "${judul}" berhasil dihapus.`);
  };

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
        <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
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
              Verifikasi: <strong className="text-slate-700">{getStatusLabel(r.status_verifikasi || '')}</strong>
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Tindakan',
      className: 'text-right',
      render: (r) => {
        const canDelete = canUserDeletePublication(r, user, currentRole);
        return (
          <div className="flex items-center justify-end gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/dashboard/publikasi/${r.id}`);
              }}
              className="btn-secondary text-xs px-3 py-1.5"
            >
              <Eye size={14} aria-hidden="true" />
              Buka Detail
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPubToDelete(r);
                }}
                className="btn-secondary text-xs px-2.5 py-1.5 text-rose-700 border-rose-200 hover:bg-rose-50"
                title="Hapus publikasi"
              >
                <Trash2 size={14} aria-hidden="true" />
                Hapus
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title={isMahasiswa ? 'Publikasi Ilmiah Saya' : 'Publikasi Dosen & Mahasiswa'}
        description={
          isMahasiswa
            ? 'Catat luaran publikasi ilmiah Anda, unggah bukti tahapan, dan pantau status verifikasi dosen pembimbing.'
            : isKaprodi
              ? 'Pemantauan capaian publikasi dosen dan mahasiswa, reputasi jurnal, serta rekapitulasi prodi.'
              : 'Pencatatan publikasi dosen, verifikasi karya mahasiswa, serta penelaahan review internal naskah.'
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
            {canVerify && (
              <>
                <Link href="/dashboard/publikasi/verifikasi" className="btn-secondary flex-1 sm:flex-initial">
                  <FileCheck size={15} aria-hidden="true" /> Antrean Verifikasi
                </Link>
                {teaches && (
                  <Link href="/dashboard/publikasi/review-saya" className="btn-secondary flex-1 sm:flex-initial">
                    <BookOpen size={15} aria-hidden="true" /> Review Internal
                  </Link>
                )}
              </>
            )}
            {isKaprodi && (
              <Link href="/dashboard/publikasi/rekap" className="btn-primary flex-1 sm:flex-initial">
                <BarChart3 size={15} aria-hidden="true" /> Rekapitulasi Publikasi
              </Link>
            )}
            {(!isKaprodi || teaches) && (
              <button
                type="button"
                onClick={() => router.push('/dashboard/publikasi/baru')}
                className="btn-primary flex-1 sm:flex-initial"
              >
                <Plus size={16} aria-hidden="true" />
                Catat Publikasi Baru
              </button>
            )}
          </div>
        }
      />

      {loadError && <LoadErrorNotice message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />}

      {successNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            <span className="font-medium">{successNotice}</span>
          </div>
          <button type="button" onClick={() => setSuccessNotice(null)} className="font-bold text-emerald-700 hover:underline">
            Tutup
          </button>
        </div>
      )}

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
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
            {canVerify && (
              <MorphingTabBar
                layoutId="publikasi-dosen-scope"
                value={dosenScope}
                onChange={(v) => setDosenScope(v as 'ALL' | 'MINE')}
                options={[
                  { value: 'ALL', label: 'Semua / Bimbingan' },
                  { value: 'MINE', label: 'Karya Saya' },
                ]}
              />
            )}
            <div className="relative w-full sm:w-64 shrink-0">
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
        </div>

        <MorphingTabContent activeKey={activeTab} orderedKeys={TABS}>
          <DataTable
            columns={columns}
            data={filtered}
            onRowClick={(row) => router.push(`/dashboard/publikasi/${row.id}`)}
            emptyMessage={
              isLoading
                ? 'Memuat daftar publikasi…'
                : loadError
                  ? 'Data belum dapat ditampilkan.'
                  : 'Belum ada data publikasi ilmiah untuk filter ini.'
            }
          />
        </MorphingTabContent>
      </MotionCard>

      <ConfirmDeleteModal
        open={Boolean(pubToDelete)}
        title="Hapus Publikasi Ilmiah"
        description="Apakah Anda yakin ingin menghapus data publikasi ini? Data yang sudah dihapus tidak dapat dikembalikan."
        itemLabel={pubToDelete?.judul}
        confirmLabel="Hapus Publikasi"
        onClose={() => setPubToDelete(null)}
        onConfirm={handleDeletePublication}
      />
    </div>
  );
}
