'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import StatCard from '@/components/ui/StatCard';
import Modal from '@/components/ui/Modal';
import { useApp, useUser } from '@/lib/context';
import { ukmService, userService } from '@/lib/api';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { currentAcademicYear } from '@/lib/academic-period';
import { DEMO_STUDENT } from '@/lib/demo-identity';
import InlineAlert from '@/components/ui/InlineAlert';
import type { UkmMembership, UkmPosition, UkmDirectory } from '@/lib/types';
import {
  ArrowLeft,
  CheckCircle2,
  Plus,
  XCircle,
  Search,
} from 'lucide-react';

const FIELD = 'w-full rounded-lg border border-slate-300 p-2 text-sm';
/** Isian identitas yang mengikuti akun: tampil, tetapi tidak bisa diubah. */
const LOCKED_FIELD = `${FIELD} bg-slate-100 text-slate-600 cursor-not-allowed`;

function KeanggotaanUkmContent() {
  const { currentRole, user } = useUser();
  const { isAuthenticated } = useApp();
  const searchParams = useSearchParams();
  const [directories, setDirectories] = useState<UkmDirectory[]>([]);
  const [pageError, setPageError] = useState<string | null>(null);
  const activeUkms = directories.filter((u) => u.status_aktif === 'AKTIF');
  const ukmIdParam = searchParams.get('ukm_id');
  const initialUkmId =
    ukmIdParam && activeUkms.some((u) => u.id === ukmIdParam)
      ? ukmIdParam
      : null;

  const [memberships, setMemberships] = useState<UkmMembership[]>([]);
  const [showJoinModal, setShowJoinModal] = useState(Boolean(initialUkmId));
  const [joinError, setJoinError] = useState<string | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [rejectModalItem, setRejectModalItem] = useState<UkmMembership | null>(null);
  const [rejectionNotes, setRejectionNotes] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'MENUNGGU' | 'TERVERIFIKASI' | 'DITOLAK'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Form states. Saat login sebagai mahasiswa, identitas pendaftar diambil dari
  // akun (server juga menetapkannya dari akun); isian contoh hanya di mode demo.
  const pakaiAkun = isAuthenticated && currentRole === 'MAHASISWA';
  const [selectedUkmId, setSelectedUkmId] = useState(initialUkmId || '');
  const [nim, setNim] = useState<string>(() => (isAuthenticated ? '' : DEMO_STUDENT.nim));
  const [nama, setNama] = useState<string>(() => (isAuthenticated ? '' : DEMO_STUDENT.nama));
  const [angkatan, setAngkatan] = useState(() => (isAuthenticated ? '' : '2022'));
  const [angkatanDariAkun, setAngkatanDariAkun] = useState(false);
  const [akunError, setAkunError] = useState<string | null>(null);
  const [jabatan, setJabatan] = useState<UkmPosition>('ANGGOTA');
  const [periode, setPeriode] = useState(currentAcademicYear);

  useEffect(() => {
    if (!pakaiAkun) return;
    let active = true;
    userService
      .getMyProfile()
      .then(({ data }) => {
        if (!active) return;
        setNim(data.nomor_induk ?? '');
        setNama(data.nama_lengkap ?? '');
        setAngkatan(data.angkatan ? String(data.angkatan) : '');
        setAngkatanDariAkun(Boolean(data.angkatan));
        setAkunError(null);
      })
      .catch((err) => {
        if (active) setAkunError(`Gagal memuat data akun Anda: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [pakaiAkun]);

  useEffect(() => {
    let active = true;
    Promise.all([ukmService.getDirectories(), ukmService.getMemberships()])
      .then(([dirRes, memRes]) => {
        if (!active) return;
        setDirectories(dirRes.data);
        setMemberships(memRes.data);
        const firstActive = dirRes.data.find((u) => u.status_aktif === 'AKTIF');
        setSelectedUkmId((current) => current || firstActive?.id || '');
        if (ukmIdParam && dirRes.data.some((u) => u.id === ukmIdParam && u.status_aktif === 'AKTIF')) {
          setSelectedUkmId(ukmIdParam);
          setShowJoinModal(true);
        }
        setPageError(null);
      })
      .catch((err) => {
        if (active) setPageError(`Gagal memuat data keanggotaan UKM: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, ukmIdParam]);

  // Sesuai BPMN & UCD UKM: Verifikasi hanya oleh Dosen Pembina UKM (dan Kaprodi)
  const isVerifier =
    currentRole === 'DOSEN_PEMBINA' ||
    currentRole === 'KAPRODI';

  // Saat login, backend sudah membatasi keanggotaan ke NIM akun mahasiswa;
  // NIM contoh hanya dipakai di mode demo.
  // Dosen Pembina hanya mengelola UKM yang ia bina (FR-15). Saat login,
  // backend sudah menyaring; di mode demo disaring dengan id akun demo.
  const isPembina = currentRole === 'DOSEN_PEMBINA';
  const ownUkmIds = new Set(
    directories.filter((d) => d.dosen_pembina_id && d.dosen_pembina_id === user?.id).map((d) => d.id)
  );
  const scopedMemberships = isAuthenticated
    ? memberships
    : currentRole === 'MAHASISWA'
      ? memberships.filter((m) => m.mahasiswa_nim === DEMO_STUDENT.nim)
      : isPembina
        ? memberships.filter((m) => ownUkmIds.has(m.ukm_id))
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

  const pendingMembers = scopedMemberships.filter((m) => m.status === 'MENUNGGU');
  const verifiedMembers = scopedMemberships.filter((m) => m.status === 'TERVERIFIKASI');
  // Mahasiswa tidak bisa memilih UKM yang masih menunggu verifikasi atau sudah ia ikuti.
  const ownRegistration = new Map(
    (currentRole === 'MAHASISWA' ? scopedMemberships : [])
      .filter((m) => m.status === 'MENUNGGU' || m.status === 'TERVERIFIKASI')
      .map((m) => [m.ukm_id, m.status] as const)
  );

  const handleJoinSubmit = async () => {
    const targetUkm = directories.find((u) => u.id === selectedUkmId);
    if (!targetUkm || targetUkm.status_aktif !== 'AKTIF') return;
    const existingStatus = ownRegistration.get(targetUkm.id);
    if (existingStatus) {
      setJoinError(
        existingStatus === 'MENUNGGU'
          ? `Pendaftaran Anda ke ${targetUkm.nama_ukm} masih menunggu verifikasi Dosen Pembina.`
          : `Anda sudah terdaftar sebagai anggota ${targetUkm.nama_ukm}.`
      );
      return;
    }

    if (pakaiAkun && (!nim || !nama)) {
      setJoinError(akunError ?? 'Data akun Anda belum termuat. Tunggu sebentar atau muat ulang halaman.');
      return;
    }
    const tahunAngkatan = Number(angkatan);
    if (!Number.isInteger(tahunAngkatan) || tahunAngkatan < 2000 || tahunAngkatan > new Date().getFullYear()) {
      setJoinError('Isi angkatan dengan tahun masuk Anda, misalnya 2023.');
      return;
    }

    // Saat login sebagai mahasiswa, NIM, nama, angkatan & status ditetapkan server dari akun.
    const newMembership: Partial<UkmMembership> = {
      ukm_id: targetUkm.id,
      ukm_nama: targetUkm.nama_ukm,
      mahasiswa_nim: nim,
      mahasiswa_nama: nama,
      angkatan: tahunAngkatan,
      jabatan,
      periode_kepengurusan: periode,
    };

    try {
      const { data: saved } = await ukmService.createMembership(newMembership);
      setMemberships((prev) => [saved, ...prev.filter((m) => m.id !== saved.id)]);
    } catch (err) {
      setJoinError(`Gagal mengirim pendaftaran keanggotaan: ${getErrorMessage(err)}`);
      return;
    }
    setShowJoinModal(false);
    setToastMessage(`Pendaftaran keanggotaan di ${targetUkm.nama_ukm} berhasil dikirim dengan status Menunggu dan diteruskan ke Dosen Pembina UKM.`);
    setTimeout(() => setToastMessage(null), 6000);
  };

  const handleApprove = async (row: UkmMembership) => {
    const verifierName = user?.nama_lengkap || 'Dosen Pembina UKM';
    try {
      const { data: updated } = await ukmService.verifyMembership(row.id, {
        status: 'TERVERIFIKASI',
        catatan: 'Keanggotaan disahkan resmi.',
        diverifikasi_oleh: verifierName,
      });
      setMemberships((prev) => prev.map((m) => (m.id === row.id ? { ...m, ...updated } : m)));
    } catch (err) {
      setPageError(`Gagal menyetujui keanggotaan: ${getErrorMessage(err)}`);
      return;
    }
    setToastMessage(`Keanggotaan ${row.mahasiswa_nama} di ${row.ukm_nama} disetujui. Rekap partisipasi diperbarui otomatis.`);
    setTimeout(() => setToastMessage(null), 6000);
  };

  const handleConfirmReject = async () => {
    if (!rejectModalItem) return;
    const notes = rejectionNotes.trim();
    if (!notes) {
      setRejectError('Catatan alasan penolakan wajib diisi agar mahasiswa tahu alasannya.');
      return;
    }
    setRejectError(null);
    const verifierName = user?.nama_lengkap || 'Dosen Pembina UKM';

    try {
      const { data: updated } = await ukmService.verifyMembership(rejectModalItem.id, {
        status: 'DITOLAK',
        catatan: notes,
        diverifikasi_oleh: verifierName,
      });
      setMemberships((prev) => prev.map((m) => (m.id === rejectModalItem.id ? { ...m, ...updated } : m)));
    } catch (err) {
      setRejectError(`Gagal menolak keanggotaan: ${getErrorMessage(err)}`);
      return;
    }

    setToastMessage(`Keanggotaan ${rejectModalItem.mahasiswa_nama} ditolak dengan catatan dan tidak masuk ke rekap.`);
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
          <span className="font-bold text-slate-800 text-sm">{row.mahasiswa_nama}</span>
          <p className="text-xs text-slate-500">NIM: {row.mahasiswa_nim} • Angkatan {row.angkatan}</p>
        </div>
      ),
    },
    {
      key: 'ukm',
      header: 'Nama UKM & Periode',
      render: (row: UkmMembership) => (
        <div className="space-y-0.5">
          <span className="font-semibold text-blue-700 text-sm">{row.ukm_nama}</span>
          <p className="text-xs text-slate-500">Periode: {row.periode_kepengurusan}</p>
        </div>
      ),
    },
    {
      key: 'jabatan',
      header: 'Jabatan',
      render: (row: UkmMembership) => (
        <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
          {row.jabatan.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row: UkmMembership) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} size="sm" />
          {row.status === 'DITOLAK' && row.catatan && (
            <p className="text-xs text-rose-700 bg-rose-50 p-1 rounded border border-rose-200 line-clamp-1 max-w-[200px]" title={row.catatan}>
              {row.catatan}
            </p>
          )}
        </div>
      ),
    },
    ...(isVerifier
      ? [
          {
            key: 'aksi',
            header: 'Aksi Pembina',
            render: (row: UkmMembership) => {
              if (row.status === 'MENUNGGU') {
                return (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleApprove(row)}
                      className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-sm font-semibold flex items-center gap-1 shadow-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Setujui</span>
                    </button>
                    <button
                      onClick={() => {
                        setRejectModalItem(row);
                        setRejectionNotes('');
                        setRejectError(null);
                      }}
                      className="p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-sm font-semibold flex items-center gap-1 shadow-xs"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Tolak</span>
                    </button>
                  </div>
                );
              }
              return (
                <span className="text-xs text-slate-500 font-medium">
                  {row.status === 'TERVERIFIKASI' ? 'Disahkan & Terkunci' : 'Ditolak'}
                </span>
              );
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <InlineAlert message={pageError} onDismiss={() => setPageError(null)} />

      <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">
        <Link href="/dashboard/ukm" className="hover:text-blue-600 flex items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Direktori UKM</span>
        </Link>
      </div>

      <PageHeader
        title="Keanggotaan & Kepengurusan UKM"
        description={
          currentRole === 'MAHASISWA'
            ? 'Daftarkan keanggotaan pada UKM aktif dan pantau status verifikasi Dosen Pembina.'
            : 'Kelola dan verifikasi pengajuan keanggotaan serta kepengurusan UKM mahasiswa.'
        }
        actions={
          currentRole === 'MAHASISWA' ? (
            <button
              onClick={() => {
                setJoinError(null);
                setShowJoinModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Daftar Keanggotaan UKM</span>
            </button>
          ) : undefined
        }
      />

      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-sm flex items-center justify-between shadow-xs">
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
          title="Terverifikasi"
          value={verifiedMembers.length.toString()}
          description={currentRole === 'MAHASISWA' ? 'Keanggotaan aktif saya' : 'Tercatat aktif di prodi'}
          color="emerald"
          icon="CheckCircle2"
        />
        <StatCard
          title="Menunggu Verifikasi"
          value={pendingMembers.length.toString()}
          description="Menunggu persetujuan pembina"
          color="amber"
          icon="Clock"
        />
        <StatCard
          title="Total Pengajuan"
          value={scopedMemberships.length.toString()}
          description="Seluruh pengajuan tercatat"
          color="blue"
          icon="Users"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">
            {currentRole === 'MAHASISWA' ? 'Riwayat Keanggotaan Saya' : 'Daftar Pengajuan Keanggotaan'}
          </h3>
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
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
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

        <div className="relative max-w-sm">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama mahasiswa, NIM, atau UKM..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-8 pr-3 py-1.5 text-sm text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-blue-400 focus:outline-none transition-colors"
          />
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
        <div className="space-y-4 text-sm">
          <p className="text-slate-600 text-sm">
            Pilih UKM berstatus aktif beserta posisi jabatan yang diajukan. Pengajuan akan diverifikasi oleh Dosen Pembina UKM.
          </p>

          <InlineAlert message={joinError} onDismiss={() => setJoinError(null)} />

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Pilih UKM Berstatus Aktif *</label>
            <select
              value={selectedUkmId}
              onChange={(e) => setSelectedUkmId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            >
              {activeUkms.map((u) => {
                const registered = ownRegistration.get(u.id);
                return (
                  <option key={u.id} value={u.id} disabled={Boolean(registered)}>
                    {u.nama_ukm} ({u.kategori})
                    {registered === 'MENUNGGU' ? ' — menunggu verifikasi' : registered ? ' — sudah anggota' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <InlineAlert message={pakaiAkun ? akunError : null} />

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">NIM Mahasiswa</label>
              <input
                type="text"
                value={nim}
                readOnly={pakaiAkun}
                onChange={(e) => setNim(e.target.value)}
                className={pakaiAkun ? LOCKED_FIELD : FIELD}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nama Mahasiswa</label>
              <input
                type="text"
                value={nama}
                readOnly={pakaiAkun}
                onChange={(e) => setNama(e.target.value)}
                className={pakaiAkun ? LOCKED_FIELD : FIELD}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Angkatan{pakaiAkun && !angkatanDariAkun ? ' *' : ''}
              </label>
              <input
                type="number"
                value={angkatan}
                readOnly={pakaiAkun && angkatanDariAkun}
                min={2000}
                placeholder="mis. 2023"
                onChange={(e) => setAngkatan(e.target.value)}
                className={pakaiAkun && angkatanDariAkun ? LOCKED_FIELD : FIELD}
              />
            </div>
          </div>
          {pakaiAkun && (
            <p className="-mt-2 text-xs text-slate-500">
              {angkatanDariAkun
                ? 'NIM, nama, dan angkatan diambil dari akun Anda. Hubungi Admin Prodi bila ada yang keliru.'
                : 'NIM dan nama diambil dari akun Anda. Angkatan belum tercatat di akun, isi dengan tahun masuk Anda.'}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jabatan dalam UKM *</label>
              <select
                value={jabatan}
                onChange={(e) => setJabatan(e.target.value as UkmPosition)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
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
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowJoinModal(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={handleJoinSubmit}
              disabled={pakaiAkun && !nim}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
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
          <div className="space-y-4 text-sm">
            <p className="text-slate-600 text-sm">
              Dosen Pembina wajib memberikan <strong>catatan alasan penolakan</strong> agar mahasiswa menerima penjelasan dan pengajuan tidak dihitung ke dalam rekapitulasi.
            </p>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-sm">
              <p><strong>UKM:</strong> {rejectModalItem.ukm_nama}</p>
              <p><strong>Mahasiswa:</strong> {rejectModalItem.mahasiswa_nama} ({rejectModalItem.mahasiswa_nim})</p>
              <p><strong>Jabatan Diajukan:</strong> {rejectModalItem.jabatan.replace('_', ' ')}</p>
            </div>

            <InlineAlert message={rejectError} onDismiss={() => setRejectError(null)} />

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Alasan Penolakan *</label>
              <textarea
                rows={3}
                placeholder="Tuliskan alasan penolakan (misal: syarat IPK/kuota divisi belum terpenuhi, data kepengurusan tidak valid)..."
                value={rejectionNotes}
                onChange={(e) => setRejectionNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => setRejectModalItem(null)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmReject}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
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
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Memuat data keanggotaan UKM...</div>}>
      <KeanggotaanUkmContent />
    </Suspense>
  );
}
