'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Clock, Eye, Lock, ShieldAlert, Search } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { useApp } from '@/lib/context';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDateShort } from '@/lib/utils';
import MotionCard from '@/components/motion/MotionCard';

export interface CaseRow {
  id: string;
  nomor_aduan: string;
  kategori: string;
  status: string;
  is_sensitif: boolean;
  judul?: string;
  isi_aduan?: string;
  uraian?: string;
  tanggal_pengaduan?: string;
  tanggal_diterima?: string;
  lampiran_url?: string;
  diteruskan_ke_satgas_tanggal?: string;
  nomor_referensi_satgas?: string;
  umur_hari?: number;
  is_escalated_kaprodi?: boolean;
  solusi_tindak_lanjut?: string;
  alasan_penutupan?: string;
  petugas_satgas?: string;
  rating_kepuasan?: number | null;
  komentar_kepuasan?: string;
  dispositions?: {
    id: string;
    deadline_tindak_lanjut?: string;
    status: string;
    kepada_petugas_id?: string;
    catatan_disposisi?: string;
  }[];
  messages?: {
    id: string;
    pesan: string;
    isi?: string;
    sender_type: string;
    pengirim?: string;
    is_catatan_internal: boolean;
    lampiran_url?: string;
  }[];
}

function isDispositionOverdue(tenggat?: string, status?: string): boolean {
  if (!tenggat || status === 'SELESAI') return false;
  // Tenggat berlaku sampai akhir hari yang ditetapkan.
  return tenggat.slice(0, 10) < new Date().toLocaleDateString('en-CA');
}

export function isCaseEscalatedToKaprodi(c: CaseRow): boolean {
  if (c.status === 'SELESAI' || c.status === 'DITUTUP') return false;
  if (c.is_escalated_kaprodi || c.dispositions?.some((d) => isDispositionOverdue(d.deadline_tindak_lanjut, d.status))) {
    return true;
  }
  const entered = c.tanggal_pengaduan || c.tanggal_diterima;
  if (!entered) return false;
  const ageDays = (Date.now() - new Date(entered).getTime()) / (1000 * 60 * 60 * 24);
  return ageDays > 14;
}

const STATUS_OPTIONS = [
  { value: '', label: 'Semua Status' },
  { value: 'DITERIMA', label: 'Diterima' },
  { value: 'DIVERIFIKASI', label: 'Diverifikasi' },
  { value: 'DIDISPOSISIKAN', label: 'Didisposisikan' },
  { value: 'DITINDAKLANJUTI', label: 'Ditindaklanjuti' },
  { value: 'SELESAI', label: 'Selesai' },
  { value: 'DITUTUP', label: 'Ditutup' },
];

export function useCaseData<T>(path: string) {
  const { user } = useApp();
  const [result, setResult] = useState<{ source: string; data?: T; error?: string }>();
  const [version, setVersion] = useState(0);
  const source = `${user.activeRole}:${user.id}:${path}`;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    apiClient
      .get<T>(path, { cache: 'no-store', signal: controller.signal })
      .then((res) => {
        if (active) setResult({ source, data: res.data ?? undefined });
      })
      .catch(() => {
        if (active) {
          setResult({ source, error: 'Data belum tersedia atau hak akses peran Anda membatasi tampilan ini.' });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [path, source, version]);

  // Saat dimuat ulang, data lama tetap tampil supaya halaman tidak berkedip dan posisi gulir terjaga.
  return {
    ...(result?.source === source ? { data: result.data, error: result.error } : {}),
    reload: () => setVersion((v) => v + 1),
  };
}

export default function CaseList({ assigned = false, sensitive = false }: { assigned?: boolean; sensitive?: boolean }) {
  const router = useRouter();
  const { user } = useApp();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyEscalated, setOnlyEscalated] = useState(false);

  const isKaprodi = user.activeRole === 'KAPRODI';
  const isPglK =
    (user.activeRole === 'PENGELOLA_ADUAN' && Boolean(user.penanganan_kekerasan)) ||
    user.activeRole === 'PETUGAS_KEKERASAN';

  const query = new URLSearchParams({ page: String(page), limit: '20' });
  if (status) query.set('status', status);
  if (sensitive) query.set('is_sensitif', 'true');

  const { data, error } = useCaseData<CaseRow[]>(assigned ? '/aduan/my-dispositions' : `/aduan?${query.toString()}`);
  const baseRows = (data || []).filter((row) => !sensitive || row.is_sensitif);
  const escalatedCount = baseRows.filter((c) => isCaseEscalatedToKaprodi(c)).length;

  const rows = baseRows.filter((row) => {
    if (status && row.status !== status) return false;
    if (onlyEscalated && !isCaseEscalatedToKaprodi(row)) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const canSearchSubject = !row.is_sensitif || isPglK;
    return (
      row.nomor_aduan.toLowerCase().includes(q) ||
      row.kategori.toLowerCase().replaceAll('_', ' ').includes(q) ||
      (canSearchSubject && (row.judul || '').toLowerCase().includes(q))
    );
  });

  const columns: DataTableColumn<CaseRow>[] = [
    {
      key: 'nomor',
      header: 'Nomor & Subjek Aduan',
      render: (c) => {
        const hideSensitiveSubject = c.is_sensitif && !isPglK;
        const escalated = isCaseEscalatedToKaprodi(c);
        return (
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-blue-700">{c.nomor_aduan}</span>
              {c.is_sensitif && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                  <ShieldAlert size={11} /> Sensitif
                </span>
              )}
              {escalated && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  <Clock size={11} /> Eskalasi Kaprodi
                </span>
              )}
            </div>
            <div className="text-sm font-medium text-slate-900 mt-0.5">
              {hideSensitiveSubject ? (
                <span className="inline-flex items-center gap-1 text-slate-500 italic text-xs">
                  <Lock size={12} /> Konten dirahasiakan (Khusus Petugas PGL-K)
                </span>
              ) : (
                c.judul || 'Laporan Aduan Mahasiswa'
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'kategori',
      header: 'Kategori',
      render: (c) => <span className="text-xs font-medium text-slate-700 capitalize">{c.kategori.replaceAll('_', ' ').toLowerCase()}</span>,
    },
    {
      key: 'tanggal',
      header: 'Tanggal Masuk',
      render: (c) => (
        <span className="text-xs text-slate-500">
          {formatDateShort(c.tanggal_pengaduan || c.tanggal_diterima || '')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => <StatusBadge status={c.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (c) => (
        <Link href={`/dashboard/kelola/aduan/${c.id}`} className="btn-secondary text-xs px-3 py-1.5">
          <Eye size={13} /> {isKaprodi ? 'Pantau' : 'Kelola'}
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <MotionCard as="section" index={0} interactive={false} className="card space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-full sm:w-64">
            <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Cari nomor tiket, kategori, atau subjek aduan"
              placeholder="Cari nomor tiket atau subjek…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field pl-9 py-1.5 text-sm"
            />
          </div>
          <select
            aria-label="Filter status aduan"
            className="select-compact w-44"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          {user.roles.includes('KAPRODI') && !assigned && !sensitive && (
            <button
              type="button"
              onClick={() => setOnlyEscalated((prev) => !prev)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                onlyEscalated
                  ? 'bg-rose-50 text-rose-700 border-rose-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Hanya Eskalasi ({escalatedCount})
            </button>
          )}
        </div>
        <span className="text-xs text-slate-500 font-medium tabular-nums">Menampilkan {rows.length} tiket aduan</span>
      </div>

      {error ? (
        <div role="alert" className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          {error}
        </div>
      ) : !data ? (
        <div className="py-12 text-center text-sm text-slate-500">Memuat daftar tiket aduan...</div>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          onRowClick={(c) => router.push(`/dashboard/kelola/aduan/${c.id}`)}
          emptyMessage="Tidak ada tiket aduan untuk filter ini."
        />
      )}

      {!assigned && (data?.length || 0) > 0 && (
        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary text-xs px-3 py-1.5" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Sebelumnya
          </button>
          <span className="text-xs text-slate-500 px-2">Halaman {page}</span>
          <button type="button" className="btn-secondary text-xs px-3 py-1.5" disabled={(data?.length || 0) < 20} onClick={() => setPage((p) => p + 1)}>
            Berikutnya
          </button>
        </div>
      )}
      </MotionCard>
    </div>
  );
}
