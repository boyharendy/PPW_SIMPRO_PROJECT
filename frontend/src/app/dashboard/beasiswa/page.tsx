'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import StatCard from '@/components/ui/StatCard';
import Modal from '@/components/ui/Modal';
import InlineAlert from '@/components/ui/InlineAlert';
import { useApp, useUser } from '@/lib/context';
import { beasiswaService } from '@/lib/api/services/beasiswa.service';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { currentPeriod } from '@/lib/period-scope';
import type { ScholarshipRecipient, ScholarshipStatus } from '@/lib/types';
import DosenBelumBerperanBadge from '@/components/kemahasiswaan/DosenBelumBerperanBadge';
import {
  Award,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Plus,
  FileCheck,
  PieChart,
  UserCheck,
  Search,
  Filter,
  Eye,
  CheckCircle,
  Building,
  User,
  ShieldCheck,
  ExternalLink,
  Lock,
  ArrowLeft,
} from 'lucide-react';

export default function BeasiswaListPage() {
  const { user, currentRole } = useUser();
  const { isAuthenticated } = useApp();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const canAccessPage =
    currentRole === 'ADMIN_PRODI' ||
    currentRole === 'KAPRODI' ||
    currentRole === 'DOSEN_VERIFIKATOR';
  const canVerify = currentRole === 'DOSEN_VERIFIKATOR';
  const canManageRecipients = currentRole === 'ADMIN_PRODI';
  const canAssignVerifier = currentRole === 'KAPRODI';
  const demoActor = useMemo(
    () => ({ role: currentRole, userId: user?.id }),
    [currentRole, user?.id]
  );
  const [recipients, setRecipients] = useState<ScholarshipRecipient[]>([]);
  const [selectedRecipient, setSelectedRecipient] = useState<ScholarshipRecipient | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedJenis, setSelectedJenis] = useState<string>('ALL');
  const [notification, setNotification] = useState<string | null>(null);

  // Form state
  const [nim, setNim] = useState('');
  const [nama, setNama] = useState('');
  const [angkatan, setAngkatan] = useState('2023');
  const [prodi, setProdi] = useState('Sistem Informasi');
  const [jenisBeasiswa, setJenisBeasiswa] = useState('KIP Kuliah Merdeka');
  const [pemberi, setPemberi] = useState('Puslapdik Kemendikbudristek');
  const [periode, setPeriode] = useState(() => currentPeriod().shortLabel);
  const [kewajibanJam, setKewajibanJam] = useState('50');
  const [dosenVerifikatorNama, setDosenVerifikatorNama] = useState('');
  const [dosenVerifikatorId, setDosenVerifikatorId] = useState('');
  const [accountVerifikator, setAccountVerifikator] = useState<{ id: string; nama: string }[]>([]);
  const [verifikatorReady, setVerifikatorReady] = useState(false);
  const [verifikatorLoadError, setVerifikatorLoadError] = useState<string | null>(null);

  // Edit status state (Admin Prodi) & assign verifier state (Kaprodi) inside modal detail
  const [editingStatus, setEditingStatus] = useState<ScholarshipStatus>('AKTIF');
  const [assigningVerifierKey, setAssigningVerifierKey] = useState('');

  useEffect(() => {
    let active = true;
    if (!canAccessPage) return;
    beasiswaService
      .getRecipients(undefined, demoActor)
      .then((res) => {
        if (!active) return;
        setRecipients(res.data);
        setLoadError(null);
      })
      .catch((err) => {
        if (active) setLoadError(`Gagal memuat data penerima beasiswa: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, canAccessPage, demoActor]);

  // Saat login, pilihan dosen verifikator hanya akun aktif yang sudah berperan
  // Dosen Verifikator (server menolak dosen lain). Mode demo memakai verifikator
  // yang tercatat pada data contoh.
  useEffect(() => {
    if (!isAuthenticated || (!canManageRecipients && !canAssignVerifier)) return;
    let active = true;
    beasiswaService
      .getVerifierOptions()
      .then((res) => {
        if (!active) return;
        setAccountVerifikator(res.data);
        setVerifikatorReady(true);
        setVerifikatorLoadError(null);
      })
      .catch((err) => {
        if (active) setVerifikatorLoadError(`Daftar dosen verifikator belum dapat dimuat: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, canManageRecipients, canAssignVerifier]);

  const verifikatorOptions = useMemo(() => {
    if (isAuthenticated) return accountVerifikator.map((v) => ({ key: v.id, ...v }));
    const byKey = new Map<string, { id: string; nama: string }>();
    recipients.forEach((r) => {
      if (!r.dosen_verifikator_nama) return;
      const key = r.dosen_verifikator_id || `nama:${r.dosen_verifikator_nama}`;
      if (!byKey.has(key)) byKey.set(key, { id: r.dosen_verifikator_id || '', nama: r.dosen_verifikator_nama });
    });
    return Array.from(byKey, ([key, v]) => ({ key, ...v })).sort((a, b) => a.nama.localeCompare(b.nama));
  }, [accountVerifikator, isAuthenticated, recipients]);

  const filteredRecipients = recipients.filter((r) => {
    const matchStatus = selectedStatus === 'ALL' || r.status === selectedStatus;
    const matchJenis = selectedJenis === 'ALL' || r.jenis_beasiswa.toLowerCase().includes(selectedJenis.toLowerCase());
    return matchStatus && matchJenis;
  });

  // Aturan status sama dengan server: SELESAI final dan hanya bila jam terpenuhi.
  const targetReached = Boolean(
    selectedRecipient && selectedRecipient.kewajiban_jam > 0 && selectedRecipient.jam_terverifikasi >= selectedRecipient.kewajiban_jam
  );
  const isFinal = selectedRecipient?.status === 'SELESAI';

  const handleAddRecipient = async () => {
    if (!nim.trim() || !nama.trim()) {
      setActionError('NIM dan nama mahasiswa wajib diisi.');
      return;
    }
    if (!dosenVerifikatorNama) {
      setActionError('Pilih dosen verifikator yang akan memeriksa jam karya mahasiswa ini.');
      return;
    }
    const kewajiban = Number(kewajibanJam);
    if (!Number.isInteger(kewajiban) || kewajiban <= 0) {
      setActionError('Kewajiban jam karya harus bilangan bulat lebih dari 0.');
      return;
    }
    if (!periode.trim() || !jenisBeasiswa.trim()) {
      setActionError('Jenis beasiswa dan periode wajib diisi.');
      return;
    }
    try {
      const { data: saved } = await beasiswaService.createRecipient({
        mahasiswa_nim: nim,
        mahasiswa_nama: nama,
        angkatan: parseInt(angkatan) || 2023,
        program_studi: prodi || 'Sistem Informasi',
        jenis_beasiswa: jenisBeasiswa,
        pemberi_beasiswa: pemberi,
        periode,
        kewajiban_jam: kewajiban,
        dosen_verifikator_nama: dosenVerifikatorNama,
        dosen_verifikator_id: dosenVerifikatorId || undefined,
      }, demoActor);
      setRecipients((prev) => [saved, ...prev]);
      setActionError(null);
      setShowAddModal(false);
      setNim('');
      setNama('');
      setNotification(`Mahasiswa ${nama} (${nim}) berhasil ditambahkan sebagai penerima ${jenisBeasiswa}.`);
      setTimeout(() => setNotification(null), 5000);
    } catch (err) {
      setActionError(`Gagal menambah penerima: ${getErrorMessage(err)}`);
    }
  };

  const handleUpdateStatus = async () => {
    if (!selectedRecipient || !canManageRecipients) return;
    try {
      const { data: updated } = await beasiswaService.updateRecipientStatus(selectedRecipient.id, editingStatus, demoActor);
      setRecipients((prev) => prev.map((r) => r.id === updated.id ? updated : r));
      setSelectedRecipient(updated);
      setActionError(null);
      setNotification(`Status beasiswa mahasiswa ${selectedRecipient.mahasiswa_nama} berhasil diperbarui menjadi ${editingStatus}.`);
      setTimeout(() => setNotification(null), 5000);
    } catch (err) {
      setActionError(`Gagal memperbarui status: ${getErrorMessage(err)}`);
    }
  };

  const handleAssignVerifier = async () => {
    if (!selectedRecipient || !canAssignVerifier) return;
    const chosen = verifikatorOptions.find((v) => v.key === assigningVerifierKey && Boolean(v.id));
    if (!chosen) {
      setActionError('Pilih akun dosen verifikator yang valid.');
      return;
    }
    try {
      const { data: updated } = await beasiswaService.assignVerifier(selectedRecipient.id, chosen.id, chosen.nama, demoActor);
      setRecipients((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSelectedRecipient(updated);
      setActionError(null);
      setNotification(`Dosen verifikator untuk ${selectedRecipient.mahasiswa_nama} ditetapkan kepada ${chosen.nama}.`);
      setTimeout(() => setNotification(null), 5000);
    } catch (err) {
      setActionError(`Gagal menetapkan dosen verifikator: ${getErrorMessage(err)}`);
    }
  };

  // Verifikator tercatat yang perannya sudah dicabut: jam karya penerima aktif tidak bisa diverifikasi.
  const verifikatorLacksRole = (row: ScholarshipRecipient) =>
    (canManageRecipients || canAssignVerifier) &&
    isAuthenticated &&
    verifikatorReady &&
    row.status === 'AKTIF' &&
    Boolean(row.dosen_verifikator_id) &&
    !accountVerifikator.some((v) => v.id === row.dosen_verifikator_id);

  const columns = [
    {
      key: 'mahasiswa',
      header: 'Mahasiswa Penerima',
      render: (row: ScholarshipRecipient) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-800 text-sm">{row.mahasiswa_nama}</span>
          <p className="text-xs text-slate-500 font-mono">
            NIM: {row.mahasiswa_nim} • Angkatan {row.angkatan}
          </p>
        </div>
      ),
    },
    {
      key: 'beasiswa',
      header: 'Jenis & Pemberi Beasiswa',
      render: (row: ScholarshipRecipient) => (
        <div className="space-y-0.5">
          <span className="font-semibold text-blue-700 text-sm">{row.jenis_beasiswa}</span>
          <p className="text-xs text-slate-500">{row.pemberi_beasiswa}</p>
        </div>
      ),
    },
    {
      key: 'verifikator',
      header: 'Periode & Dosen Verifikator',
      render: (row: ScholarshipRecipient) => (
        <div className="space-y-0.5">
          <span className="text-sm font-medium text-slate-700">{row.periode}</span>
          {row.dosen_verifikator_id ? (
            <>
              <p className="text-xs text-slate-500">Verifikator: {row.dosen_verifikator_nama || row.dosen_verifikator_id}</p>
              {verifikatorLacksRole(row) && <DosenBelumBerperanBadge peran="Dosen Verifikator" />}
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
              <AlertTriangle className="h-3 w-3" />
              Belum ada verifikator
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'progres',
      header: 'Pemenuhan Jam Karya',
      render: (row: ScholarshipRecipient) => {
        const percent = row.kewajiban_jam > 0 ? Math.min(100, Math.round((row.jam_terverifikasi / row.kewajiban_jam) * 100)) : 0;
        return (
          <div className="space-y-1.5 min-w-[160px]">
            <div className="flex items-center justify-between text-sm">
              <span className="font-bold text-slate-800">
                {row.jam_terverifikasi} / {row.kewajiban_jam} Jam
              </span>
              <span className={`font-semibold ${percent >= 100 ? 'text-emerald-600' : row.is_berisiko ? 'text-rose-600' : 'text-blue-600'}`}>
                {percent}%
              </span>
            </div>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  percent >= 100 ? 'bg-emerald-500' : row.is_berisiko ? 'bg-rose-500' : 'bg-blue-600'
                }`}
                style={{ width: `${percent}%` }}
              />
            </div>
            {row.is_berisiko && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                <AlertTriangle className="h-3 w-3" />
                Risiko Tidak Terpenuhi
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row: ScholarshipRecipient) => <StatusBadge status={row.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      render: (row: ScholarshipRecipient) => (
        <button
          onClick={() => {
            setActionError(null);
            setSelectedRecipient(row);
            setEditingStatus(row.status);
            const matched = verifikatorOptions.find((v) => v.id && v.id === row.dosen_verifikator_id);
            setAssigningVerifierKey(matched?.key ?? '');
          }}
          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold flex items-center gap-1 transition-colors"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Detail</span>
        </button>
      ),
    },
  ];

  if (!canAccessPage) {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-2xl mx-auto my-12 space-y-4">
        <Lock className="h-12 w-12 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-900">Akses Dibatasi — Khusus Pengelola &amp; Verifikator Beasiswa</h3>
        <p className="text-sm text-rose-700 leading-relaxed">
          Daftar seluruh mahasiswa penerima beasiswa hanya dapat diakses oleh <strong>Admin Prodi</strong>,{' '}
          <strong>Kaprodi</strong>, dan <strong>Dosen Verifikator</strong>.
        </p>
        <div className="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
          {currentRole === 'MAHASISWA' && (
            <Link
              href="/dashboard/beasiswa/jam-karya"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              <Clock className="h-4 w-4" />
              <span>Buka Pencatatan Jam Karya Saya</span>
            </Link>
          )}
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Dashboard Utama</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daftar Penerima Beasiswa & Jam Karya"
        description="Pusat pengelolaan mahasiswa penerima beasiswa prodi, alokasi dosen verifikator, pemantauan jam karya mandiri, serta deteksi dini mahasiswa berisiko tidak memenuhi kewajiban."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/dashboard/beasiswa/rekap"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
            >
              <PieChart className="h-4 w-4 text-blue-600" />
              <span>Rekap Pemenuhan Jam</span>
            </Link>
            {canVerify && (
              <Link
                href="/dashboard/beasiswa/verifikasi"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
              >
                <FileCheck className="h-4 w-4 text-emerald-600" />
                <span>Verifikasi Jam Karya</span>
              </Link>
            )}
            {canManageRecipients && (
              <button
                onClick={() => { setActionError(null); setShowAddModal(true); }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Penerima Beasiswa</span>
              </button>
            )}
          </div>
        }
      />

      {/* Notification Toast */}
      <InlineAlert message={loadError} onDismiss={() => setLoadError(null)} />

      {notification && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle className="h-4 w-4 text-emerald-600 flex-shrink-0" />
            <span className="font-medium">{notification}</span>
          </div>
          <button onClick={() => setNotification(null)} className="text-emerald-500 hover:text-emerald-800 font-bold ml-2">×</button>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Total Penerima Beasiswa"
          value={recipients.length.toString()}
          description="Seluruh periode tercatat"
          icon="Award"
        />
        <StatCard
          title="Pemenuhan Tuntas (100%)"
          value={recipients.filter((r) => r.status === 'SELESAI').length.toString()}
          description="Kewajiban jam karya terpenuhi"
          icon="CheckCircle2"
        />
        <StatCard
          title="Status Aktif Berjalan"
          value={recipients.filter((r) => r.status === 'AKTIF').length.toString()}
          description="Sedang menyelesaikan jam karya"
          icon="Clock"
        />
        <StatCard
          title="Mahasiswa Berisiko"
          value={recipients.filter((r) => r.is_berisiko).length.toString()}
          description="Perlu atensi dosen verifikator"
          icon="AlertTriangle"
        />
      </div>

      {/* Filter and Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-500 flex items-center gap-1">
              <Filter className="h-3.5 w-3.5" />
              Filter:
            </span>

            {/* Status Filter */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {['ALL', 'AKTIF', 'SELESAI', 'DICABUT'].map((st) => (
                <button
                  key={st}
                  onClick={() => setSelectedStatus(st)}
                  className={`px-3 py-1 rounded text-sm font-semibold transition-colors ${
                    selectedStatus === st
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'Semua Status' : st}
                </button>
              ))}
            </div>

            {/* Jenis Beasiswa Filter */}
            <select
              value={selectedJenis}
              onChange={(e) => setSelectedJenis(e.target.value)}
              className="rounded-lg border border-slate-300 p-1.5 text-sm text-slate-700 bg-white"
            >
              <option value="ALL">Semua Jenis Beasiswa</option>
              <option value="KIP Kuliah">KIP Kuliah Merdeka</option>
              <option value="Bank Indonesia">Bank Indonesia</option>
              <option value="Djarum">Djarum Beasiswa Plus</option>
              <option value="Industri">Industri / Lainnya</option>
            </select>
          </div>

          <p className="text-sm text-slate-500">
            Menampilkan <strong>{filteredRecipients.length}</strong> mahasiswa penerima
          </p>
        </div>

        <DataTable
          data={filteredRecipients}
          columns={columns}
          searchPlaceholder="Cari mahasiswa, NIM, atau jenis beasiswa..."
          searchKey="mahasiswa_nama"
        />
      </div>

      {/* MODAL: Detail Profil Mahasiswa Penerima Beasiswa */}
      {selectedRecipient && (
        <Modal
          isOpen={!!selectedRecipient}
          onClose={() => { setActionError(null); setSelectedRecipient(null); }}
          title={`Profil Beasiswa — ${selectedRecipient.mahasiswa_nama}`}
        >
          <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1 text-sm">
            <InlineAlert message={actionError} onDismiss={() => setActionError(null)} />
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">{selectedRecipient.mahasiswa_nama}</h4>
                <p className="text-slate-500 text-sm font-mono">
                  NIM: {selectedRecipient.mahasiswa_nim} • Angkatan {selectedRecipient.angkatan} • {selectedRecipient.program_studi}
                </p>
              </div>
              <StatusBadge status={selectedRecipient.status} size="md" />
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-4 gap-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-center">
              <div>
                <span className="text-lg font-black text-slate-800">{selectedRecipient.kewajiban_jam}</span>
                <p className="text-xs text-slate-500 font-semibold">Kewajiban Jam</p>
              </div>
              <div>
                <span className="text-lg font-black text-emerald-600">{selectedRecipient.jam_terverifikasi}</span>
                <p className="text-xs text-slate-500 font-semibold">Disetujui Dosen</p>
              </div>
              <div>
                <span className="text-lg font-black text-amber-600">{selectedRecipient.jam_menunggu}</span>
                <p className="text-xs text-slate-500 font-semibold">Menunggu Verifikasi</p>
              </div>
              <div>
                <span className="text-lg font-black text-slate-700">
                  {Math.max(0, selectedRecipient.kewajiban_jam - selectedRecipient.jam_terverifikasi)}
                </span>
                <p className="text-xs text-slate-500 font-semibold">Sisa Jam</p>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-1">
                <p className="text-slate-700"><strong>Jenis Beasiswa:</strong> {selectedRecipient.jenis_beasiswa}</p>
                <p className="text-slate-700"><strong>Lembaga Pemberi:</strong> {selectedRecipient.pemberi_beasiswa}</p>
                <p className="text-slate-700"><strong>Periode Terdata:</strong> {selectedRecipient.periode}</p>
                <p className="text-slate-700"><strong>Dosen Verifikator Pembina:</strong> {selectedRecipient.dosen_verifikator_nama}</p>
              </div>

              {selectedRecipient.is_berisiko && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-rose-800">
                    <p className="font-bold">Peringatan Risiko Jam Karya!</p>
                    <p className="mt-0.5">
                      Mahasiswa ini memiliki tingkat penyelesaian jam karya yang rendah menjelang akhir periode semester. Dosen verifikator disarankan menghubungi mahasiswa untuk menyusun rencana pemenuhan jam.
                    </p>
                  </div>
                </div>
              )}

              {/* Status Update Control for Admin Prodi */}
              {canManageRecipients && (
                <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-xl space-y-2">
                  <span className="font-bold text-slate-800 block text-sm">Ubah Status Penerima Beasiswa:</span>
                  <div className="flex items-center gap-2">
                    <select
                      value={editingStatus}
                      onChange={(e) => setEditingStatus(e.target.value as ScholarshipStatus)}
                      disabled={isFinal}
                      className="rounded-lg border border-slate-300 p-1.5 text-sm bg-white font-medium text-slate-800"
                    >
                      <option value="AKTIF">AKTIF (Sedang Menjalankan)</option>
                      <option value="SELESAI" disabled={!targetReached}>
                        SELESAI (Kewajiban Terpenuhi){targetReached ? '' : ' — jam belum terpenuhi'}
                      </option>
                      <option value="DICABUT">DICABUT (Sanksi / Tidak Memenuhi)</option>
                    </select>
                    <button
                      onClick={handleUpdateStatus}
                      disabled={isFinal || editingStatus === selectedRecipient.status}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Simpan Perubahan
                    </button>
                  </div>
                  <p className="text-xs text-slate-500">
                    {isFinal
                      ? 'Beasiswa sudah SELESAI dan statusnya tidak dapat diubah lagi.'
                      : targetReached
                      ? 'Kewajiban jam sudah terpenuhi; penerima dapat ditandai SELESAI.'
                      : `SELESAI hanya dapat dipilih setelah ${selectedRecipient.kewajiban_jam} jam terverifikasi.`}
                  </p>
                </div>
              )}

              {/* Assign / Change Verifier Control for Kaprodi */}
              {canAssignVerifier && (
                <div className="p-3.5 bg-indigo-50/60 border border-indigo-200 rounded-xl space-y-2">
                  <span className="font-bold text-slate-800 block text-sm">Tetapkan / Ganti Dosen Verifikator (Khusus Kaprodi):</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={assigningVerifierKey}
                      onChange={(e) => setAssigningVerifierKey(e.target.value)}
                      className="rounded-lg border border-slate-300 p-1.5 text-sm bg-white font-medium text-slate-800"
                    >
                      <option value="">— Pilih dosen verifikator —</option>
                      {verifikatorOptions.filter((v) => Boolean(v.id)).map((v) => (
                        <option key={v.key} value={v.key}>{v.nama}</option>
                      ))}
                    </select>
                    <button
                      onClick={handleAssignVerifier}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 shadow-xs"
                    >
                      Simpan Verifikator
                    </button>
                  </div>
                  {isAuthenticated &&
                    verifikatorReady &&
                    selectedRecipient.dosen_verifikator_id &&
                    !verifikatorOptions.some((v) => v.id === selectedRecipient.dosen_verifikator_id) && (
                      <p className="text-xs text-amber-700">
                        {selectedRecipient.dosen_verifikator_nama || 'Verifikator saat ini'} belum punya peran Dosen Verifikator, jadi belum
                        bisa memverifikasi jam karya. Pilih verifikator lain, atau berikan perannya lewat Pengaturan Peran.
                      </p>
                    )}
                  {verifikatorLoadError && <p className="text-xs text-rose-600">{verifikatorLoadError}</p>}
                  <p className="text-xs text-slate-500">
                    Hanya dosen yang sudah punya peran Dosen Verifikator yang bisa dipilih. Penerima tanpa verifikator hanya terlihat oleh
                    Admin Prodi dan Kaprodi sampai ditugaskan.
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                onClick={() => setSelectedRecipient(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL: Tambah Penerima Beasiswa */}
      <Modal
        isOpen={showAddModal}
        onClose={() => { setActionError(null); setShowAddModal(false); }}
        title="Tambah Mahasiswa Penerima Beasiswa"
      >
        <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1 text-sm">
          <InlineAlert message={actionError} onDismiss={() => setActionError(null)} />
          <p className="text-slate-600 text-sm">
            Admin Prodi menyimpan data mahasiswa penerima beasiswa beserta kewajiban jam karya per semester dan menetapkan dosen verifikator.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">NIM Mahasiswa *</label>
              <input
                type="text"
                value={nim}
                onChange={(e) => setNim(e.target.value)}
                placeholder="2302010..."
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nama Mahasiswa *</label>
              <input
                type="text"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Nama Lengkap Mahasiswa"
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
            <p className="col-span-2 -mt-1 text-xs text-slate-500">
              NIM dan nama harus sesuai akun mahasiswa. Nama dan angkatan disimpan mengikuti akun tersebut.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Angkatan</label>
              <input
                type="number"
                value={angkatan}
                onChange={(e) => setAngkatan(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kewajiban Jam Karya *</label>
              <input
                type="number"
                min={1}
                step={1}
                value={kewajibanJam}
                onChange={(e) => setKewajibanJam(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Jenis Beasiswa *</label>
            <input
              type="text"
              value={jenisBeasiswa}
              onChange={(e) => setJenisBeasiswa(e.target.value)}
              placeholder="Contoh: KIP Kuliah Merdeka, Beasiswa Bank Indonesia"
              className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Lembaga Pemberi Beasiswa *</label>
            <input
              type="text"
              value={pemberi}
              onChange={(e) => setPemberi(e.target.value)}
              placeholder="Contoh: Kemendikbudristek, Bank Indonesia, Djarum Foundation"
              className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Periode Semester</label>
              <input
                type="text"
                value={periode}
                onChange={(e) => setPeriode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Dosen Verifikator *</label>
              <select
                value={verifikatorOptions.find((v) => v.nama === dosenVerifikatorNama && v.id === dosenVerifikatorId)?.key ?? ''}
                onChange={(e) => {
                  const chosen = verifikatorOptions.find((v) => v.key === e.target.value);
                  setDosenVerifikatorNama(chosen?.nama || '');
                  setDosenVerifikatorId(chosen?.id || '');
                }}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              >
                <option value="">— Pilih dosen verifikator —</option>
                {verifikatorOptions.map((v) => (
                  <option key={v.key} value={v.key}>{v.nama}</option>
                ))}
              </select>
              {verifikatorLoadError && <p className="mt-1 text-xs text-rose-600">{verifikatorLoadError}</p>}
              {!verifikatorLoadError && verifikatorOptions.length === 0 && (
                <p className="mt-1 text-xs text-slate-500">Belum ada akun berperan Dosen Verifikator. Tetapkan perannya lewat Pengaturan Peran.</p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowAddModal(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={handleAddRecipient}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-xs"
            >
              Simpan Penerima Beasiswa
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
