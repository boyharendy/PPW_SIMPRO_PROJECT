'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import StatCard from '@/components/ui/StatCard';
import Modal from '@/components/ui/Modal';
import { useUser } from '@/lib/context';
import { ukmService } from '@/lib/api';
import { mockUkmMemberships, mockUkmDirectories } from '@/lib/mock-data';
import type { UkmMembership, UkmPosition } from '@/lib/types';
import {
  ArrowLeft,
  CheckCircle2,
  Plus,
  XCircle,
  Lock,
  Search,
} from 'lucide-react';

function KeanggotaanUkmContent() {
  const { currentRole } = useUser();
  const searchParams = useSearchParams();
  const activeUkms = mockUkmDirectories.filter((u) => u.status_aktif === 'AKTIF');
  const ukmIdParam = searchParams.get('ukm_id');
  const initialUkmId =
    ukmIdParam && activeUkms.some((u) => u.id === ukmIdParam)
      ? ukmIdParam
      : null;

  const [memberships, setMemberships] = useState<UkmMembership[]>(mockUkmMemberships);
  const [showJoinModal, setShowJoinModal] = useState(Boolean(initialUkmId));
  const [rejectModalItem, setRejectModalItem] = useState<UkmMembership | null>(null);
  const [rejectionNotes, setRejectionNotes] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [viewFilter, setViewFilter] = useState<'ALL' | 'MY'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'MENUNGGU' | 'TERVERIFIKASI' | 'DITOLAK'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Form states
  const [selectedUkmId, setSelectedUkmId] = useState(initialUkmId || activeUkms[0]?.id || mockUkmDirectories[0].id);
  const [nim, setNim] = useState('220101001');
  const [nama, setNama] = useState('Budi Darmawan');
  const [angkatan, setAngkatan] = useState('2022');
  const [jabatan, setJabatan] = useState<UkmPosition>('ANGGOTA');
  const [periode, setPeriode] = useState('2024/2025');

  useEffect(() => {
    ukmService.getMemberships().then((res) => {
      if (res.data && Array.isArray(res.data) && res.data.length > 0) {
        setMemberships(res.data);
      }
    });
  }, []);

  const isVerifier = currentRole === 'DOSEN_PEMBINA' || currentRole === 'KAPRODI' || currentRole === 'ADMIN_PRODI';

  const scopedMemberships = viewFilter === 'MY' || currentRole === 'MAHASISWA'
    ? memberships.filter((m) => m.mahasiswa_nim === '220101001')
    : memberships;

  const visibleMemberships = scopedMemberships.filter((m) => {
    const matchesStatus = statusFilter === 'ALL' || m.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      m.mahasiswa_nama.toLowerCase().includes(q) ||
      m.mahasiswa_nim.toLowerCase().includes(q) ||
      m.ukm_nama.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const pendingMembers = memberships.filter((m) => m.status === 'MENUNGGU');
  const verifiedMembers = memberships.filter((m) => m.status === 'TERVERIFIKASI');

  const handleJoinSubmit = () => {
    const targetUkm = mockUkmDirectories.find((u) => u.id === selectedUkmId);
    if (!targetUkm) return;

    const newMembership: UkmMembership = {
      id: `ukm-mem-${Date.now()}`,
      ukm_id: targetUkm.id,
      ukm_nama: targetUkm.nama_ukm,
      mahasiswa_nim: nim,
      mahasiswa_nama: nama,
      angkatan: parseInt(angkatan) || 2022,
      jabatan,
      periode_kepengurusan: periode,
      status: 'MENUNGGU',
      created_at: new Date().toISOString(),
    };

    setMemberships([newMembership, ...memberships]);
    void ukmService.createMembership(newMembership);
    setShowJoinModal(false);
    setToastMessage(`Pendaftaran keanggotaan di ${targetUkm.nama_ukm} berhasil dikirim dengan status Menunggu dan diteruskan ke Dosen Pembina UKM.`);
    setTimeout(() => setToastMessage(null), 6000);
  };

  const handleApprove = (row: UkmMembership) => {
    setMemberships(
      memberships.map((m) =>
        m.id === row.id
          ? {
              ...m,
              status: 'TERVERIFIKASI',
              diverifikasi_oleh: 'Dr. Ahmad Fauzi, M.T. (Dosen Pembina UKM)',
              diverifikasi_at: new Date().toISOString(),
              catatan: 'Keanggotaan disahkan resmi.',
            }
          : m
      )
    );
    void ukmService.verifyMembership(row.id, {
      status: 'TERVERIFIKASI',
      catatan: 'Keanggotaan disahkan resmi.',
      diverifikasi_oleh: 'Dr. Ahmad Fauzi, M.T. (Dosen Pembina UKM)',
    });
    setToastMessage(`Keanggotaan ${row.mahasiswa_nama} di ${row.ukm_nama} berhasil diverifikasi dan entri telah dikunci. Rekap partisipasi otomatis diperbarui.`);
    setTimeout(() => setToastMessage(null), 6000);
  };

  const handleConfirmReject = () => {
    if (!rejectModalItem) return;
    const notes = rejectionNotes.trim() || 'Ditolak: data kepengurusan atau prasyarat keanggotaan tidak memenuhi kualifikasi.';

    setMemberships(
      memberships.map((m) =>
        m.id === rejectModalItem.id
          ? {
              ...m,
              status: 'DITOLAK',
              diverifikasi_oleh: 'Dr. Ahmad Fauzi, M.T. (Dosen Pembina UKM)',
              diverifikasi_at: new Date().toISOString(),
              catatan: notes,
            }
          : m
      )
    );
    void ukmService.verifyMembership(rejectModalItem.id, {
      status: 'DITOLAK',
      catatan: notes,
      diverifikasi_oleh: 'Dr. Ahmad Fauzi, M.T. (Dosen Pembina UKM)',
    });

    setToastMessage(`Keanggotaan ${rejectModalItem.mahasiswa_nama} ditolak dengan catatan. Notifikasi telah diteruskan ke mahasiswa.`);
    setTimeout(() => setToastMessage(null), 6000);
    setRejectModalItem(null);
    setRejectionNotes('');
  };

  const columns = [
    {
      key: 'mahasiswa',
      header: 'Mahasiswa',
      render: (row: UkmMembership) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-800 text-xs sm:text-sm">{row.mahasiswa_nama}</span>
          <p className="text-[11px] text-slate-500">NIM: {row.mahasiswa_nim} • Angkatan {row.angkatan}</p>
        </div>
      ),
    },
    {
      key: 'ukm',
      header: 'Nama UKM & Periode',
      render: (row: UkmMembership) => (
        <div className="space-y-0.5">
          <span className="font-semibold text-blue-700 text-xs">{row.ukm_nama}</span>
          <p className="text-[11px] text-slate-500">Periode: {row.periode_kepengurusan}</p>
        </div>
      ),
    },
    {
      key: 'jabatan',
      header: 'Jabatan Organisasi',
      render: (row: UkmMembership) => (
        <span className="text-[11px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
          {row.jabatan.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status Verifikasi & Entri',
      render: (row: UkmMembership) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} size="sm" />
          {row.status === 'TERVERIFIKASI' && (
            <span className="flex items-center gap-1 text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 w-fit">
              <Lock className="h-3 w-3" />
              <span>Terkunci</span>
            </span>
          )}
          {row.status === 'DITOLAK' && row.catatan && (
            <p className="text-[10px] text-rose-700 bg-rose-50 p-1 rounded border border-rose-200 line-clamp-1 max-w-[180px]" title={row.catatan}>
              Alasan: {row.catatan}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi Pembina',
      render: (row: UkmMembership) => {
        if (row.status === 'MENUNGGU') {
          if (isVerifier) {
            return (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleApprove(row)}
                  className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold flex items-center gap-1 shadow-xs"
                  title="Setujui & Kunci Entri"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Setujui</span>
                </button>
                <button
                  onClick={() => {
                    setRejectModalItem(row);
                    setRejectionNotes('');
                  }}
                  className="p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-semibold flex items-center gap-1 shadow-xs"
                  title="Tolak Keanggotaan dengan Catatan"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Tolak</span>
                </button>
              </div>
            );
          }
          return <span className="text-[11px] text-amber-600 font-medium">Menunggu Dosen Pembina</span>;
        }

        if (row.status === 'TERVERIFIKASI') {
          return (
            <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Disahkan Pembina</span>
            </span>
          );
        }

        return (
          <span className="text-[11px] text-rose-600 font-semibold flex items-center gap-1">
            <XCircle className="h-3.5 w-3.5" />
            <span>Ditolak</span>
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
        <Link href="/dashboard/ukm" className="hover:text-blue-600 flex items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Direktori UKM</span>
        </Link>
      </div>

      <PageHeader
        title="Keanggotaan & Kepengurusan UKM"
        description="Mahasiswa mendaftarkan keanggotaan dan kepengurusan pada UKM program studi. Keanggotaan baru resmi tercatat setelah diverifikasi oleh Dosen Pembina UKM terkait."
        actions={
          <button
            onClick={() => setShowJoinModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Daftar Keanggotaan UKM</span>
          </button>
        }
      />

      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs sm:text-sm flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-blue-600 flex-shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-blue-600 font-bold ml-2">×</button>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Anggota Terverifikasi"
          value={verifiedMembers.length.toString()}
          description="Tercatat aktif di rekap prodi"
          color="emerald"
          icon="CheckCircle2"
        />
        <StatCard
          title="Menunggu Verifikasi"
          value={pendingMembers.length.toString()}
          description="Diteruskan ke Dosen Pembina"
          color="amber"
          icon="Clock"
        />
        <StatCard
          title="Total Registrasi"
          value={scopedMemberships.length.toString()}
          description="Periode 2024/2025"
          color="blue"
          icon="Users"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h3 className="text-sm font-bold text-slate-900">
            {currentRole === 'MAHASISWA' ? 'Riwayat Pendaftaran Keanggotaan Saya' : 'Daftar Pengajuan & Riwayat Keanggotaan Mahasiswa'}
          </h3>
          {currentRole !== 'MAHASISWA' && (
            <div className="flex items-center gap-1 text-xs">
              <button
                onClick={() => setViewFilter('ALL')}
                className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                  viewFilter === 'ALL' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Semua Pendaftaran
              </button>
              <button
                onClick={() => setViewFilter('MY')}
                className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                  viewFilter === 'MY' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                Pendaftaran Saya
              </button>
            </div>
          )}
        </div>

        {/* Search & Status Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama mahasiswa, NIM, atau UKM..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-8 pr-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-blue-400 focus:outline-none transition-colors"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { key: 'ALL', label: 'Semua' },
              { key: 'MENUNGGU', label: 'Menunggu' },
              { key: 'TERVERIFIKASI', label: 'Terverifikasi' },
              { key: 'DITOLAK', label: 'Ditolak' },
            ].map((item) => (
              <button
                key={item.key}
                onClick={() => setStatusFilter(item.key as typeof statusFilter)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  statusFilter === item.key
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <DataTable
          data={visibleMemberships}
          columns={columns}
          emptyMessage="Tidak ada data keanggotaan UKM yang sesuai dengan filter."
        />
      </div>

      {/* MODAL: Daftar UKM */}
      <Modal
        isOpen={showJoinModal}
        onClose={() => setShowJoinModal(false)}
        title="Formulir Pendaftaran Keanggotaan UKM"
      >
        <div className="space-y-4 text-xs sm:text-sm">
          <p className="text-slate-600 text-xs">
            Pilih unit kegiatan mahasiswa berstatus aktif yang ingin Anda ikuti beserta posisi jabatan kepengurusan. Pendaftaran akan dikirimkan ke Dosen Pembina UKM untuk diverifikasi.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Pilih UKM Berstatus Aktif *</label>
            <select
              value={selectedUkmId}
              onChange={(e) => setSelectedUkmId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-xs"
            >
              {activeUkms.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nama_ukm} ({u.kategori})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">NIM Mahasiswa</label>
              <input
                type="text"
                value={nim}
                onChange={(e) => setNim(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nama Mahasiswa</label>
              <input
                type="text"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Angkatan</label>
              <input
                type="number"
                value={angkatan}
                onChange={(e) => setAngkatan(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jabatan dalam UKM *</label>
              <select
                value={jabatan}
                onChange={(e) => setJabatan(e.target.value as UkmPosition)}
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              >
                <option value="ANGGOTA">Anggota Biasa</option>
                <option value="KORDINATOR_DIVISI">Koordinator Divisi</option>
                <option value="SEKRETARIS">Sekretaris</option>
                <option value="BENDAHARA">Bendahara</option>
                <option value="WAKIL_KETUA">Wakil Ketua</option>
                <option value="KETUA">Ketua UKM</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Periode Kepengurusan</label>
              <input
                type="text"
                value={periode}
                onChange={(e) => setPeriode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowJoinModal(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={handleJoinSubmit}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              Kirim Pendaftaran
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL: Tolak Keanggotaan dengan Catatan */}
      {rejectModalItem && (
        <Modal
          isOpen={!!rejectModalItem}
          onClose={() => setRejectModalItem(null)}
          title={`Penolakan Keanggotaan — ${rejectModalItem.mahasiswa_nama}`}
        >
          <div className="space-y-4 text-xs sm:text-sm">
            <p className="text-slate-600 text-xs">
              Dosen Pembina wajib memberikan <strong>catatan alasan penolakan</strong> agar mahasiswa menerima penjelasan dan pengajuan tidak dihitung ke dalam rekapitulasi.
            </p>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-xs">
              <p><strong>UKM:</strong> {rejectModalItem.ukm_nama}</p>
              <p><strong>Mahasiswa:</strong> {rejectModalItem.mahasiswa_nama} ({rejectModalItem.mahasiswa_nim})</p>
              <p><strong>Jabatan Diajukan:</strong> {rejectModalItem.jabatan.replace('_', ' ')}</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Alasan Penolakan *</label>
              <textarea
                rows={3}
                placeholder="Tuliskan alasan penolakan (misal: syarat IPK/kuota divisi belum terpenuhi, data kepengurusan tidak valid)..."
                value={rejectionNotes}
                onChange={(e) => setRejectionNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => setRejectModalItem(null)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmReject}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
              >
                Simpan Penolakan & Kirim Notifikasi
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default function KeanggotaanUkmPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-500">Memuat data keanggotaan UKM...</div>}>
      <KeanggotaanUkmContent />
    </Suspense>
  );
}
