'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import StatCard from '@/components/ui/StatCard';
import Modal from '@/components/ui/Modal';
import { useApp, useUser } from '@/lib/context';
import { ukmService } from '@/lib/api';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { DEMO_STUDENT } from '@/lib/demo-identity';
import InlineAlert from '@/components/ui/InlineAlert';
import type { UkmDirectory, UkmCategory } from '@/lib/types';
import DosenBelumBerperanBadge from '@/components/kemahasiswaan/DosenBelumBerperanBadge';
import {
  Users,
  Plus,
  Mail,
  Phone,
  Globe,
  Calendar,
  PieChart,
  UserCheck,
  Eye,
  Pencil,
  Search,
} from 'lucide-react';

export default function UkmListPage() {
  const { currentRole, user } = useUser();
  const { isAuthenticated } = useApp();
  const [ukms, setUkms] = useState<UkmDirectory[]>([]);
  const [pageError, setPageError] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUkm, setEditingUkm] = useState<UkmDirectory | null>(null);
  const [selectedUkm, setSelectedUkm] = useState<UkmDirectory | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Form states: Input atau ubah data direktori UKM
  const [nama, setNama] = useState('');
  const [kode, setKode] = useState('');
  const [kategori, setKategori] = useState<UkmCategory>('PENALARAN');
  const [pembina, setPembina] = useState('');
  const [pembinaId, setPembinaId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [accountPembina, setAccountPembina] = useState<{ id: string; nama: string }[]>([]);
  const [pembinaReady, setPembinaReady] = useState(false);
  const [pembinaLoadError, setPembinaLoadError] = useState<string | null>(null);
  const [ketuaNim, setKetuaNim] = useState('');
  const [ketuaNama, setKetuaNama] = useState('');
  const [email, setEmail] = useState('');
  const [telepon, setTelepon] = useState('');
  const [instagram, setInstagram] = useState('');
  const [jadwal, setJadwal] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [statusAktif, setStatusAktif] = useState<'AKTIF' | 'NONAKTIF'>('AKTIF');

  useEffect(() => {
    let active = true;
    ukmService
      .getDirectories()
      .then((res) => {
        if (!active) return;
        setUkms(res.data);
        setPageError(null);
      })
      .catch((err) => {
        if (active) setPageError(`Gagal memuat direktori UKM: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  // Admin/Kaprodi memilih dosen pembina dari akun yang memiliki peran Dosen Pembina,
  // sehingga dosen tersebut benar-benar bisa memverifikasi anggota UKM-nya.
  useEffect(() => {
    if (!isAuthenticated || (currentRole !== 'ADMIN_PRODI' && currentRole !== 'KAPRODI')) return;
    let active = true;
    ukmService
      .getPembinaOptions()
      .then((res) => {
        if (!active) return;
        setAccountPembina(res.data);
        setPembinaReady(true);
        setPembinaLoadError(null);
      })
      .catch((err) => {
        if (active) setPembinaLoadError(`Daftar dosen pembina belum dapat dimuat: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, currentRole]);

  const pembinaOptions = useMemo(() => {
    // Saat login: hanya akun berperan Dosen Pembina (server menolak dosen lain).
    if (isAuthenticated) return accountPembina;
    // Mode demo: pembina yang tercatat pada data contoh.
    const byId = new Map<string, string>();
    ukms.forEach((u) => {
      if (u.dosen_pembina_id && !byId.has(u.dosen_pembina_id)) byId.set(u.dosen_pembina_id, u.dosen_pembina_nama);
    });
    return Array.from(byId, ([id, namaDosen]) => ({ id, nama: namaDosen })).sort((a, b) => a.nama.localeCompare(b.nama));
  }, [accountPembina, isAuthenticated, ukms]);
  const pembinaListed = pembinaOptions.some((p) => p.id === pembinaId);
  // Pembina tercatat yang belum memegang peran Dosen Pembina tidak bisa memverifikasi anggota.
  const pembinaLacksRole = (id: string | undefined) =>
    (currentRole === 'ADMIN_PRODI' || currentRole === 'KAPRODI') &&
    isAuthenticated &&
    pembinaReady &&
    Boolean(id) &&
    !accountPembina.some((p) => p.id === id);
  // Pembina tercatat yang belum memegang peran Dosen Pembina (data lama).
  const pembinaMissingRole = !pembinaListed && pembinaLacksRole(pembinaId);

  const filteredUkms = ukms.filter((u) => {
    const matchesCategory = selectedCategory === 'ALL' || u.kategori === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.nama_ukm.toLowerCase().includes(q) ||
      u.kode_ukm.toLowerCase().includes(q) ||
      u.dosen_pembina_nama.toLowerCase().includes(q) ||
      u.ketua_nama.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const handleOpenAdd = () => {
    setEditingUkm(null);
    setNama('');
    setKode('');
    setKategori('PENALARAN');
    setPembina('');
    setPembinaId('');
    setFormError(null);
    setKetuaNim('');
    setKetuaNama('');
    setEmail('');
    setTelepon('');
    setInstagram('');
    setJadwal('');
    setDeskripsi('');
    setStatusAktif('AKTIF');
    setShowAddModal(true);
  };

  const handleOpenEdit = (ukm: UkmDirectory) => {
    setEditingUkm(ukm);
    setNama(ukm.nama_ukm);
    setKode(ukm.kode_ukm);
    setKategori(ukm.kategori);
    setPembina(ukm.dosen_pembina_nama);
    setPembinaId(ukm.dosen_pembina_id || '');
    setFormError(null);
    setKetuaNim(ukm.ketua_nim);
    setKetuaNama(ukm.ketua_nama);
    setEmail(ukm.kontak_email);
    setTelepon(ukm.kontak_telepon);
    setInstagram(ukm.kontak_instagram || '');
    setJadwal(ukm.jadwal_rutin);
    setDeskripsi(ukm.deskripsi);
    setStatusAktif(ukm.status_aktif);
    setShowAddModal(true);
  };

  const handleSaveUkm = async () => {
    if (!nama.trim() || !ketuaNama.trim()) {
      setFormError('Nama UKM dan nama ketua pengurus wajib diisi.');
      return;
    }
    if (canAddDirectory && !pembinaId) {
      setFormError('Pilih dosen pembina UKM agar dosen tersebut dapat memverifikasi pendaftaran anggota.');
      return;
    }
    setFormError(null);

    if (editingUkm) {
      // Ubah data direktori UKM
      const patch: Partial<UkmDirectory> = {
        nama_ukm: nama,
        kode_ukm: kode || editingUkm.kode_ukm,
        kategori,
        dosen_pembina_nama: pembina,
        ...(canAddDirectory && pembinaId ? { dosen_pembina_id: pembinaId } : {}),
        ketua_nim: ketuaNim,
        ketua_nama: ketuaNama,
        kontak_email: email,
        kontak_telepon: telepon,
        kontak_instagram: instagram,
        deskripsi,
        jadwal_rutin: jadwal,
        status_aktif: statusAktif,
      };
      try {
        const { data: updated } = await ukmService.updateDirectory(editingUkm.id, patch);
        setUkms((prev) => prev.map((u) => (u.id === editingUkm.id ? { ...u, ...updated } : u)));
      } catch (err) {
        setFormError(`Gagal memperbarui direktori UKM: ${getErrorMessage(err)}`);
        return;
      }
    } else {
      // Input data direktori UKM baru (id ditetapkan server saat login)
      const newUkm: Partial<UkmDirectory> = {
        kode_ukm: kode || `UKM-${kategori.substring(0, 3)}-${Date.now().toString().slice(-2)}`,
        nama_ukm: nama,
        kategori,
        dosen_pembina_id: pembinaId,
        dosen_pembina_nama: pembina,
        ketua_nim: ketuaNim || (isAuthenticated ? '' : DEMO_STUDENT.nim),
        ketua_nama: ketuaNama,
        kontak_email: email.trim(),
        kontak_telepon: telepon.trim(),
        kontak_instagram: instagram.trim(),
        deskripsi: deskripsi || 'Unit kegiatan mahasiswa aktif binaan program studi.',
        jadwal_rutin: jadwal.trim(),
        status_aktif: statusAktif,
      };
      try {
        const { data: saved } = await ukmService.createDirectory(newUkm);
        setUkms((prev) => [saved, ...prev.filter((u) => u.id !== saved.id)]);
      } catch (err) {
        setFormError(`Gagal menambah direktori UKM: ${getErrorMessage(err)}`);
        return;
      }
    }

    setShowAddModal(false);
  };

  const canAddDirectory = currentRole === 'ADMIN_PRODI' || currentRole === 'KAPRODI';
  const canManageUkm =
    canAddDirectory ||
    currentRole === 'DOSEN_PEMBINA';
  // Dosen Pembina hanya boleh mengubah data UKM yang ia bina.
  const canEditUkm = (row: UkmDirectory) =>
    canAddDirectory || (canManageUkm && Boolean(row.dosen_pembina_id) && row.dosen_pembina_id === user?.id);

  const columns = [
    {
      key: 'nama',
      header: 'Nama UKM & Kode',
      render: (row: UkmDirectory) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-900 text-sm">{row.nama_ukm}</span>
          <p className="text-xs text-slate-500 font-mono">{row.kode_ukm}</p>
        </div>
      ),
    },
    {
      key: 'kategori',
      header: 'Kategori',
      render: (row: UkmDirectory) => (
        <span className="text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-0.5 rounded-full">
          {row.kategori}
        </span>
      ),
    },
    {
      key: 'pembina',
      header: 'Dosen Pembina & Ketua',
      render: (row: UkmDirectory) => (
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-slate-800">Pembina: {row.dosen_pembina_nama}</p>
          {pembinaLacksRole(row.dosen_pembina_id) && <DosenBelumBerperanBadge peran="Dosen Pembina" />}
          <p className="text-xs text-slate-500">Ketua: {row.ketua_nama} ({row.ketua_nim})</p>
        </div>
      ),
    },
    {
      key: 'anggota',
      header: 'Anggota Aktif',
      render: (row: UkmDirectory) => (
        <span className="font-extrabold text-blue-700 text-sm">
          {row.jumlah_anggota_aktif} Mahasiswa
        </span>
      ),
    },
    {
      key: 'jadwal',
      header: 'Jadwal Rutin',
      render: (row: UkmDirectory) => (
        <span className="text-sm text-slate-600 line-clamp-1">{row.jadwal_rutin}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row: UkmDirectory) => <StatusBadge status={row.status_aktif} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      render: (row: UkmDirectory) => (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSelectedUkm(row)}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold flex items-center gap-1"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Profil</span>
          </button>
          {canEditUkm(row) && (
            <button
              onClick={() => handleOpenEdit(row)}
              className="p-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-sm font-semibold flex items-center gap-1"
              title="Ubah Data Direktori UKM"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Ubah</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  const activeCount = ukms.filter((u) => u.status_aktif === 'AKTIF').length;
  const activePercent = ukms.length > 0 ? Math.round((activeCount / ukms.length) * 100) : 0;
  const totalCategories = new Set(ukms.map((u) => u.kategori)).size;

  return (
    <div className="space-y-6">
      <InlineAlert message={pageError} onDismiss={() => setPageError(null)} />

      <PageHeader
        title="Direktori UKM"
        description="Daftar resmi Unit Kegiatan Mahasiswa beserta pembina, pengurus, dan status keaktifannya."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/dashboard/ukm/keanggotaan"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
            >
              <Users className="h-4 w-4 text-blue-600" />
              <span>Keanggotaan UKM</span>
            </Link>
            {canManageUkm && (
              <Link
                href="/dashboard/ukm/rekap"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
              >
                <PieChart className="h-4 w-4 text-emerald-600" />
                <span>Rekap Partisipasi</span>
              </Link>
            )}
            {canAddDirectory && (
              <button
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah UKM Baru</span>
              </button>
            )}
          </div>
        }
      />

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Total UKM Terdaftar"
          value={ukms.length.toString()}
          description="Direktori organisasi prodi"
          color="blue"
          icon="Compass"
        />
        <StatCard
          title="Total Anggota Aktif"
          value={ukms.reduce((acc, u) => acc + u.jumlah_anggota_aktif, 0).toString()}
          description="Mahasiswa terlibat kegiatan"
          color="emerald"
          icon="Users"
        />
        <StatCard
          title="Kategori UKM"
          value={totalCategories.toString()}
          description="Bidang minat dan bakat"
          color="amber"
          icon="Trophy"
        />
        <StatCard
          title="Status Keaktifan"
          value={`${activePercent}% Aktif`}
          description={`${activeCount} dari ${ukms.length} unit aktif`}
          color="slate"
          icon="CheckCircle2"
        />
      </div>

      {/* Filter and Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-500">Kategori:</span>
            <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {['ALL', 'PENALARAN', 'OLAHRAGA', 'SENI', 'KEAGAMAAN', 'SOSIAL'].map((kat) => (
                <button
                  key={kat}
                  onClick={() => setSelectedCategory(kat)}
                  className={`px-3 py-1 rounded text-sm font-semibold transition-colors ${
                    selectedCategory === kat
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {kat === 'ALL' ? 'Semua' : kat.charAt(0) + kat.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari UKM, kode, pembina, atau ketua..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-8 pr-3 py-1.5 text-sm text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-blue-400 focus:outline-none transition-colors"
            />
          </div>
        </div>

        <DataTable
          data={filteredUkms}
          columns={columns}
          emptyMessage="Tidak ada direktori UKM yang sesuai dengan pencarian atau filter."
        />
      </div>

      {/* MODAL: Tambah / Ubah UKM */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={editingUkm ? 'Ubah Data Direktori UKM' : 'Registrasi Direktori UKM Baru'}
      >
        <div className="space-y-4 text-sm">
          <InlineAlert message={formError} onDismiss={() => setFormError(null)} />
          <p className="text-slate-600 text-sm">
            Admin Prodi atau Dosen Pembina menginput atau memperbarui data direktori UKM, pembina, ketua, kontak, dan status keaktifan resmi di program studi.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nama UKM *</label>
              <input
                type="text"
                placeholder="Contoh: Mobile App Developer Club"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kode UKM</label>
              <input
                type="text"
                placeholder="UKM-PEN-05"
                value={kode}
                onChange={(e) => setKode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kategori UKM *</label>
              <select
                value={kategori}
                onChange={(e) => setKategori(e.target.value as UkmCategory)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              >
                <option value="PENALARAN">Penalaran & Riset</option>
                <option value="OLAHRAGA">Olahraga</option>
                <option value="SENI">Seni & Kreativitas</option>
                <option value="KEAGAMAAN">Keagamaan</option>
                <option value="SOSIAL">Sosial & Lingkungan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Dosen Pembina UKM *</label>
              <select
                value={pembinaId}
                disabled={!canAddDirectory}
                onChange={(e) => {
                  const chosen = pembinaOptions.find((p) => p.id === e.target.value);
                  setPembinaId(e.target.value);
                  setPembina(chosen?.nama || '');
                }}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-500"
              >
                <option value="">— Pilih dosen pembina —</option>
                {pembinaId && !pembinaListed && (
                  <option value={pembinaId} disabled={pembinaMissingRole}>
                    {pembina || 'Dosen pembina tercatat'}
                    {pembinaMissingRole ? ' (belum punya peran Dosen Pembina)' : ''}
                  </option>
                )}
                {pembinaOptions.map((p) => (
                  <option key={p.id} value={p.id}>{p.nama}</option>
                ))}
              </select>
              {!pembinaId && pembina && (
                <p className="mt-1 text-xs text-amber-700">Tercatat: {pembina} (belum terhubung ke akun dosen).</p>
              )}
              {pembinaMissingRole && (
                <p className="mt-1 text-xs text-amber-700">
                  {pembina || 'Dosen pembina ini'} belum punya peran Dosen Pembina. Pilih pembina lain, atau berikan perannya lewat Pengaturan Peran.
                </p>
              )}
              {pembinaLoadError && canAddDirectory && <p className="mt-1 text-xs text-rose-600">{pembinaLoadError}</p>}
              {canAddDirectory && !pembinaLoadError && !pembinaMissingRole && pembinaOptions.length === 0 && (
                <p className="mt-1 text-xs text-slate-500">Belum ada akun berperan Dosen Pembina. Tetapkan perannya lewat Pengaturan Peran.</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Status Keaktifan *</label>
              <select
                value={statusAktif}
                onChange={(e) => setStatusAktif(e.target.value as 'AKTIF' | 'NONAKTIF')}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              >
                <option value="AKTIF">AKTIF (Terbuka Pendaftaran)</option>
                <option value="NONAKTIF">NONAKTIF (Tidak Menerima)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">NIM Ketua UKM</label>
              <input
                type="text"
                placeholder="2201010..."
                value={ketuaNim}
                onChange={(e) => setKetuaNim(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nama Ketua UKM *</label>
              <input
                type="text"
                placeholder="Nama Mahasiswa"
                value={ketuaNama}
                onChange={(e) => setKetuaNama(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Email Resmi</label>
              <input
                type="email"
                placeholder="ukm@univ.ac.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Telepon / WhatsApp</label>
              <input
                type="text"
                placeholder="0812..."
                value={telepon}
                onChange={(e) => setTelepon(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Instagram</label>
              <input
                type="text"
                placeholder="@nama_ukm"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Jadwal Rutin Kegiatan</label>
            <input
              type="text"
              placeholder="Contoh: Setiap Sabtu pukul 13.00 WIB di Ruang Diskusi"
              value={jadwal}
              onChange={(e) => setJadwal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Deskripsi Singkat UKM</label>
            <textarea
              rows={2}
              placeholder="Jelaskan tujuan dan fokus kegiatan UKM..."
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowAddModal(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={handleSaveUkm}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
            >
              {editingUkm ? 'Simpan Perubahan' : 'Simpan UKM Baru'}
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL: Profil Detail UKM */}
      {selectedUkm && (
        <Modal
          isOpen={!!selectedUkm}
          onClose={() => setSelectedUkm(null)}
          title={`Profil UKM: ${selectedUkm.nama_ukm}`}
        >
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <p className="font-mono text-sm text-blue-600 font-bold">{selectedUkm.kode_ukm}</p>
                <h4 className="font-bold text-slate-900 text-base">{selectedUkm.nama_ukm}</h4>
              </div>
              <StatusBadge status={selectedUkm.status_aktif} size="md" />
            </div>

            <p className="text-slate-600 text-sm bg-slate-50 p-3 rounded-lg border border-slate-200">
              {selectedUkm.deskripsi}
            </p>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-1">
                <span className="font-bold text-slate-500 block">Dosen Pembina:</span>
                <p className="font-bold text-slate-800">{selectedUkm.dosen_pembina_nama}</p>
              </div>
              <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-1">
                <span className="font-bold text-slate-500 block">Ketua Pengurus:</span>
                <p className="font-bold text-slate-800">{selectedUkm.ketua_nama} ({selectedUkm.ketua_nim})</p>
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-1 text-sm">
              <span className="font-bold text-blue-900 block flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-blue-700" />
                Jadwal Latihan / Pertemuan Rutin:
              </span>
              <p className="text-blue-800">{selectedUkm.jadwal_rutin || 'Jadwal belum diisi'}</p>
            </div>

            <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center gap-4 text-sm text-slate-600">
              <span className="flex items-center gap-1">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                {selectedUkm.kontak_email || 'Email belum diisi'}
              </span>
              <span className="flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                {selectedUkm.kontak_telepon || 'Telepon belum diisi'}
              </span>
              {selectedUkm.kontak_instagram && (
                <span className="flex items-center gap-1">
                  <Globe className="h-3.5 w-3.5 text-slate-400" />
                  {selectedUkm.kontak_instagram}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              {selectedUkm.status_aktif === 'AKTIF' && (
                <Link
                  href={`/dashboard/ukm/keanggotaan?ukm_id=${selectedUkm.id}`}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 flex items-center gap-1.5 shadow-xs"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>Daftar Jadi Anggota</span>
                </Link>
              )}
              <button
                onClick={() => setSelectedUkm(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900 ml-auto"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
