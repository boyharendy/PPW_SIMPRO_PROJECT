'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import StatCard from '@/components/ui/StatCard';
import Modal from '@/components/ui/Modal';
import { useApp, useUser } from '@/lib/context';
import { pelanggaranService } from '@/lib/api';
import { referenceService } from '@/lib/api/services/reference.service';
import type { DosenOption } from '@/lib/api/services/dosen-options';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { todayISO } from '@/lib/period-scope';
import { DEMO_STUDENT } from '@/lib/demo-identity';
import InlineAlert from '@/components/ui/InlineAlert';
import type { StudentViolation, ViolationType, ViolationLevel, SanctionActivityLog } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import SanctionDetailModal from '@/components/pelanggaran/SanctionDetailModal';
import DosenBelumBerperanBadge from '@/components/kemahasiswaan/DosenBelumBerperanBadge';
import {
  Clock,
  CheckCircle2,
  Plus,
  Lock,
  Eye,
  ShieldCheck,
  Search,
  ArrowLeft,
  FileText,
} from 'lucide-react';

export default function PelanggaranListPage() {
  const { currentRole, user } = useUser();
  const { isAuthenticated } = useApp();
  const [violations, setViolations] = useState<StudentViolation[]>([]);
  const [sanctionLogs, setSanctionLogs] = useState<SanctionActivityLog[]>([]);
  const [pageError, setPageError] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedViolation, setSelectedViolation] = useState<StudentViolation | null>(null);
  const [previewSanctionLog, setPreviewSanctionLog] = useState<SanctionActivityLog | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'BELUM_DIMULAI' | 'DALAM_PROSES' | 'SELESAI'>('ALL');

  // Mahasiswa hanya dapat melihat data pelanggaran miliknya sendiri. Saat login,
  // backend sudah membatasi data ke NIM akun; NIM contoh hanya untuk mode demo.
  const roleScopedViolations = currentRole === 'MAHASISWA' && !isAuthenticated
    ? violations.filter((v) => v.mahasiswa_nim === DEMO_STUDENT.nim) // Akun demo mahasiswa
    : violations;

  const visibleViolations = roleScopedViolations.filter((v) => {
    const matchesStatus = statusFilter === 'ALL' || v.status_sanksi === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      v.judul_kasus.toLowerCase().includes(q) ||
      v.mahasiswa_nama.toLowerCase().includes(q) ||
      v.mahasiswa_nim.toLowerCase().includes(q) ||
      v.dasar_keputusan.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  // Form states
  const [nim, setNim] = useState('');
  const [nama, setNama] = useState('');
  const [angkatan, setAngkatan] = useState('2023');
  // Nilai awal tanggal hanya tampil di modal (tidak dirender di server).
  const [tanggal, setTanggal] = useState(todayISO);
  const [jenis, setJenis] = useState<ViolationType>('AKADEMIK');
  const [tingkat, setTingkat] = useState<ViolationLevel>('SEDANG');
  const [judul, setJudul] = useState('');
  const [uraian, setUraian] = useState('');
  const [dasarKeputusan, setDasarKeputusan] = useState('');
  const [jamSanksi, setJamSanksi] = useState('15');
  // Dosen verifikator & dosen wali dipilih dari akun yang sudah memegang perannya
  // (diberikan lewat Pengaturan Peran): hanya akun yang ditetapkan (dan Kaprodi)
  // yang dapat melihat kasus serta memverifikasi pelaksanaan sanksinya.
  const [dosenVerifikatorId, setDosenVerifikatorId] = useState('');
  const [dosenWaliId, setDosenWaliId] = useState('');
  const [verifierOptions, setVerifierOptions] = useState<DosenOption[]>([]);
  const [waliOptions, setWaliOptions] = useState<DosenOption[]>([]);
  const [lecturersReady, setLecturersReady] = useState(false);
  const [lecturerError, setLecturerError] = useState<string | null>(null);
  // Kaprodi mengganti dosen penanggung jawab kasus
  const [editingAssignment, setEditingAssignment] = useState(false);
  const [assignVerifierId, setAssignVerifierId] = useState('');
  const [assignWaliId, setAssignWaliId] = useState('');
  const [assignError, setAssignError] = useState<string | null>(null);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Pembatasan akses: hanya mahasiswa terkait dan dosen yang berwenang menangani kasus
  const isAuthorizedLecturer =
    currentRole === 'KAPRODI' ||
    currentRole === 'DOSEN' ||
    currentRole === 'DOSEN_WALI' ||
    currentRole === 'DOSEN_VERIFIKATOR';

  const isVerifier =
    currentRole === 'KAPRODI' ||
    currentRole === 'DOSEN_VERIFIKATOR' ||
    currentRole === 'DOSEN_WALI';

  useEffect(() => {
    if (!isAuthorizedLecturer) return;
    let active = true;
    // Saat login: server hanya mengirim akun aktif pemegang peran Dosen Verifikator /
    // Dosen Wali. Mode demo tidak punya akun peran, jadi memakai daftar dosen contoh.
    const load: Promise<[DosenOption[], DosenOption[]]> = isAuthenticated
      ? Promise.all([
          pelanggaranService.getDosenOptions('DOSEN_VERIFIKATOR'),
          pelanggaranService.getDosenOptions('DOSEN_WALI'),
        ]).then(([verifier, wali]) => [verifier.data, wali.data])
      : referenceService.getLecturers().then((res) => [res.data, res.data]);
    load
      .then(([verifier, wali]) => {
        if (!active) return;
        setVerifierOptions(verifier);
        setWaliOptions(wali);
        setLecturersReady(true);
        setLecturerError(null);
      })
      .catch((err) => {
        if (active) setLecturerError(`Daftar dosen belum dapat dimuat: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthorizedLecturer, isAuthenticated]);

  useEffect(() => {
    if (!isAuthorizedLecturer && currentRole !== 'MAHASISWA') return;
    let active = true;
    Promise.all([pelanggaranService.getViolations(), pelanggaranService.getSanctionLogs()])
      .then(([violationRes, sanctionRes]) => {
        if (!active) return;
        setViolations(violationRes.data);
        setSanctionLogs(sanctionRes.data);
        setPageError(null);
      })
      .catch((err) => {
        if (active) setPageError(`Gagal memuat data pelanggaran: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthorizedLecturer, currentRole, isAuthenticated]);

  const reloadData = async () => {
    const [violationRes, sanctionRes] = await Promise.all([
      pelanggaranService.getViolations(),
      pelanggaranService.getSanctionLogs(),
    ]);
    setViolations(violationRes.data);
    setSanctionLogs(sanctionRes.data);
    return { violations: violationRes.data, logs: sanctionRes.data };
  };

  const handleQuickSanctionDecision = async (log: SanctionActivityLog, decision: 'TERVERIFIKASI' | 'DITOLAK') => {
    const note =
      decision === 'TERVERIFIKASI'
        ? 'Kegiatan sanksi sosial telah diverifikasi sah.'
        : 'Bukti atau uraian pelaksanaan sanksi belum memenuhi ketentuan.';
    const verifierName = user?.nama_lengkap || 'Dosen Verifikator';

    try {
      // Simpan dulu ke server; tampilan baru diperbarui setelah berhasil.
      const { data: updatedLog } = await pelanggaranService.verifySanctionLog(log.id, {
        status: decision,
        catatan_verifikator: note,
        verifikator_nama: verifierName,
      });
      // Jam sanksi terpenuhi & status pelanggaran dihitung ulang oleh server/trigger.
      const fresh = await reloadData();
      if (selectedViolation) {
        setSelectedViolation(fresh.violations.find((v) => v.id === selectedViolation.id) || null);
      }
      if (previewSanctionLog?.id === log.id) {
        setPreviewSanctionLog(updatedLog);
      }
      setPageError(null);
    } catch (err) {
      setPageError(`Gagal menyimpan verifikasi sanksi: ${getErrorMessage(err)}`);
    }
  };

  const handleAddViolation = async () => {
    if (!nim.trim() || !nama.trim() || !judul.trim() || !dasarKeputusan.trim()) {
      setAddError('Lengkapi NIM, nama mahasiswa, judul kasus, dan nomor berita acara.');
      return;
    }
    const verifikator = verifierOptions.find((l) => l.id === dosenVerifikatorId);
    if (!verifikator) {
      setAddError('Pilih dosen verifikator yang bertanggung jawab atas sanksi ini.');
      return;
    }
    const dosenWali = waliOptions.find((l) => l.id === dosenWaliId);
    const totalJam = parseInt(jamSanksi) || 10;

    // id, dosen pencatat, dan relasi dosen ditetapkan server saat login.
    const newViolation: Partial<StudentViolation> = {
      mahasiswa_nim: nim,
      mahasiswa_nama: nama,
      angkatan: parseInt(angkatan) || 2023,
      status_mahasiswa: 'AKTIF',
      tanggal_pelanggaran: tanggal,
      jenis_pelanggaran: jenis,
      tingkat: tingkat,
      judul_kasus: judul,
      uraian: uraian || 'Tercatat pelanggaran tata tertib mahasiswa.',
      dasar_keputusan: dasarKeputusan,
      total_jam_sanksi: totalJam,
      jam_sanksi_terpenuhi: 0,
      status_sanksi: 'DALAM_PROSES',
      dosen_pencatat_nama: user?.nama_lengkap || 'Dosen Pencatat Kasus',
      dosen_verifikator_id: verifikator.id,
      dosen_verifikator_nama: verifikator.nama,
      ...(dosenWali ? { dosen_wali_id: dosenWali.id, dosen_wali_nama: dosenWali.nama } : {}),
    };

    try {
      const { data: saved } = await pelanggaranService.createViolation(newViolation);
      setViolations((prev) => [saved, ...prev.filter((v) => v.id !== saved.id)]);
    } catch (err) {
      setAddError(`Gagal mencatat pelanggaran: ${getErrorMessage(err)}`);
      return;
    }
    setAddError(null);
    setShowAddModal(false);
    setNim('');
    setNama('');
    setJudul('');
    setUraian('');
    setDasarKeputusan('');
    setDosenVerifikatorId('');
    setDosenWaliId('');
  };

  const closeDetail = () => {
    setSelectedViolation(null);
    setEditingAssignment(false);
    setAssignError(null);
  };

  const canChangeAssignment = currentRole === 'KAPRODI';
  // Dosen yang tercatat pada kasus tetapi belum memegang perannya tidak bisa
  // memverifikasi sanksi; Kaprodi diberi tahu agar mengganti penugasannya.
  const missingRole = (id: string | undefined, options: DosenOption[]) =>
    isAuthenticated && lecturersReady && Boolean(id) && !options.some((o) => o.id === id);

  const startEditAssignment = () => {
    if (!selectedViolation) return;
    setAssignVerifierId(
      verifierOptions.some((o) => o.id === selectedViolation.dosen_verifikator_id) ? selectedViolation.dosen_verifikator_id : '',
    );
    setAssignWaliId(waliOptions.some((o) => o.id === selectedViolation.dosen_wali_id) ? selectedViolation.dosen_wali_id : '');
    setAssignError(null);
    setEditingAssignment(true);
  };

  const handleSaveAssignment = async () => {
    if (!selectedViolation || !canChangeAssignment) return;
    const verifikator = verifierOptions.find((o) => o.id === assignVerifierId);
    if (!verifikator) {
      setAssignError('Pilih dosen verifikator yang bertanggung jawab atas sanksi ini.');
      return;
    }
    const wali = waliOptions.find((o) => o.id === assignWaliId);
    setSavingAssignment(true);
    try {
      const { data: updated } = await pelanggaranService.updateAssignment(selectedViolation.id, {
        dosen_verifikator_id: verifikator.id,
        dosen_verifikator_nama: verifikator.nama,
        dosen_wali_id: wali?.id ?? '',
        dosen_wali_nama: wali?.nama ?? '',
      });
      setViolations((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
      setSelectedViolation(updated);
      setEditingAssignment(false);
      setAssignError(null);
    } catch (err) {
      setAssignError(`Gagal mengubah penugasan dosen: ${getErrorMessage(err)}`);
    } finally {
      setSavingAssignment(false);
    }
  };

  const columns = [
    {
      key: 'kasus',
      header: 'Kasus Pelanggaran & Nomor BA',
      render: (row: StudentViolation) => (
        <div className="space-y-1">
          <p className="font-bold text-slate-800 text-sm line-clamp-1">{row.judul_kasus}</p>
          <p className="text-xs text-slate-500 font-mono">
            Dasar: <strong className="text-slate-700">{row.dasar_keputusan}</strong> • Tgl: {formatDate(row.tanggal_pelanggaran)}
          </p>
        </div>
      ),
    },
    {
      key: 'mahasiswa',
      header: 'Mahasiswa Terkait',
      render: (row: StudentViolation) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-800 text-sm">{row.mahasiswa_nama}</span>
          <p className="text-xs text-slate-500">NIM: {row.mahasiswa_nim} • Angkatan {row.angkatan}</p>
        </div>
      ),
    },
    {
      key: 'kategori',
      header: 'Jenis & Tingkat',
      render: (row: StudentViolation) => (
        <div className="space-y-1">
          <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
            {row.jenis_pelanggaran.replace('_', ' ')}
          </span>
          <div>
            <StatusBadge status={row.tingkat} size="sm" />
          </div>
        </div>
      ),
    },
    {
      key: 'sanksi',
      header: 'Sanksi Sosial (Jam)',
      render: (row: StudentViolation) => {
        const sisa = Math.max(0, row.total_jam_sanksi - row.jam_sanksi_terpenuhi);
        const pct = Math.min(100, Math.round((row.jam_sanksi_terpenuhi / row.total_jam_sanksi) * 100));
        return (
          <div className="space-y-1 min-w-[130px]">
            <div className="flex items-center justify-between text-sm">
              <span className="font-bold text-slate-800">
                {row.jam_sanksi_terpenuhi} / {row.total_jam_sanksi} Jam
              </span>
              <span className="font-semibold text-slate-500">{pct}%</span>
            </div>
            <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  pct >= 100 ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-xs text-slate-500">Sisa: <strong className="text-amber-700">{sisa} Jam</strong></p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status Sanksi',
      render: (row: StudentViolation) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.status_sanksi} size="sm" />
          {canChangeAssignment && row.status_sanksi !== 'SELESAI' && missingRole(row.dosen_verifikator_id, verifierOptions) && (
            <DosenBelumBerperanBadge peran="Dosen Verifikator" />
          )}
          {canChangeAssignment && row.status_sanksi !== 'SELESAI' && missingRole(row.dosen_wali_id, waliOptions) && (
            <DosenBelumBerperanBadge peran="Dosen Wali" />
          )}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      render: (row: StudentViolation) => (
        <button
          onClick={() => {
            setSelectedViolation(row);
            setEditingAssignment(false);
            setAssignError(null);
          }}
          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold flex items-center gap-1"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Detail</span>
        </button>
      ),
    },
  ];

  // Pembatasan akses untuk peran di luar civitas berwenang (mis. Admin Prodi)
  if (!isAuthorizedLecturer && currentRole !== 'MAHASISWA') {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-2xl mx-auto my-12 space-y-4 shadow-xs">
        <div className="w-14 h-14 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
          <Lock className="h-7 w-7" />
        </div>
        <h3 className="text-lg font-bold text-rose-900">Akses Terbatas</h3>
        <p className="text-sm text-rose-700 leading-relaxed">
          Sesuai kebijakan kerahasiaan akademik dan UU Perlindungan Data Pribadi No. 27 Tahun 2022, data pelanggaran mahasiswa bersifat rahasia dan <strong>hanya dapat diakses</strong> oleh mahasiswa yang bersangkutan serta dosen terkait (Dosen Wali, Dosen Pencatat, Dosen Verifikator, dan Kaprodi).
        </p>
        <div className="pt-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100/50 transition-colors"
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
      <InlineAlert message={pageError} onDismiss={() => setPageError(null)} />

      <PageHeader
        title="Pelanggaran & Sanksi Sosial"
        description="Pencatatan pelanggaran tata tertib dan pemantauan jam sanksi sosial mahasiswa."
        badge={
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 border border-amber-200 inline-flex items-center gap-1.5">
            <Lock size={12} />
            Data Rahasia &middot; Akses Terbatas
          </span>
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {currentRole === 'MAHASISWA' && (
              <Link
                href="/dashboard/pelanggaran/sanksi-saya"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
              >
                <Clock className="h-4 w-4" />
                <span>Sanksi Sosial Saya</span>
              </Link>
            )}
            {isAuthorizedLecturer && (
              <>
                <Link
                  href="/dashboard/pelanggaran/verifikasi"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>Verifikasi Sanksi</span>
                </Link>
                {currentRole === 'KAPRODI' && (
                  <Link
                    href="/dashboard/pelanggaran/retensi"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors"
                  >
                    <ShieldCheck className="h-4 w-4 text-slate-600" />
                    <span>Log Retensi</span>
                  </Link>
                )}
                <button
                  onClick={() => { setAddError(null); setShowAddModal(true); }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 shadow-xs transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  <span>Catat Pelanggaran</span>
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Total Kasus"
          value={roleScopedViolations.length.toString()}
          description={currentRole === 'MAHASISWA' ? 'Catatan atas nama saya' : 'Seluruh kasus tercatat'}
          color="rose"
          icon="ShieldAlert"
        />
        <StatCard
          title="Sedang Berjalan"
          value={roleScopedViolations.filter((v) => v.status_sanksi === 'DALAM_PROSES').length.toString()}
          description="Menjalankan jam sanksi"
          color="amber"
          icon="Clock"
        />
        <StatCard
          title="Sanksi Tuntas"
          value={roleScopedViolations.filter((v) => v.status_sanksi === 'SELESAI').length.toString()}
          description="Seluruh jam terpenuhi"
          color="emerald"
          icon="CheckCircle2"
        />
        <StatCard
          title="Tingkat Berat"
          value={roleScopedViolations.filter((v) => v.tingkat === 'BERAT').length.toString()}
          description="Dengan berita acara resmi"
          color="slate"
          icon="AlertTriangle"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">
            {currentRole === 'MAHASISWA' ? 'Daftar Pelanggaran Saya' : 'Daftar Pelanggaran Mahasiswa'}
          </h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { key: 'ALL', label: 'Semua' },
              { key: 'BELUM_DIMULAI', label: 'Belum Dimulai' },
              { key: 'DALAM_PROSES', label: 'Dalam Proses' },
              { key: 'SELESAI', label: 'Selesai' },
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
            placeholder="Cari kasus, nomor BA, NIM, atau nama..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-8 pr-3 py-1.5 text-sm text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-blue-400 focus:outline-none transition-colors"
          />
        </div>

        <DataTable
          data={visibleViolations}
          columns={columns}
          emptyMessage="Tidak ada data pelanggaran yang sesuai dengan filter."
        />
      </div>

      {/* MODAL: Catat Pelanggaran */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Catat Pelanggaran Mahasiswa"
      >
        <div className="space-y-4 text-sm">
          <InlineAlert message={addError} onDismiss={() => setAddError(null)} />
          <p className="text-slate-600 text-sm">
            Catat pelanggaran tata tertib mahasiswa beserta kategori, tingkat pelanggaran, nomor berita acara keputusan, dan beban jam sanksi sosial.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">NIM Mahasiswa *</label>
              <input
                type="text"
                value={nim}
                onChange={(e) => setNim(e.target.value)}
                placeholder="2201010..."
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nama Mahasiswa *</label>
              <input
                type="text"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Nama Mahasiswa"
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <p className="col-span-2 -mt-1 text-xs text-slate-500">
              NIM dan nama harus sesuai akun mahasiswa. Nama, angkatan, dan status disimpan mengikuti akun tersebut.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Angkatan</label>
              <input
                type="number"
                value={angkatan}
                onChange={(e) => setAngkatan(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Kejadian *</label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jam Sanksi Sosial *</label>
              <input
                type="number"
                value={jamSanksi}
                onChange={(e) => setJamSanksi(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jenis Pelanggaran *</label>
              <select
                value={jenis}
                onChange={(e) => setJenis(e.target.value as ViolationType)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              >
                <option value="AKADEMIK">Akademik (Plagiarisme, Kecurangan Ujian)</option>
                <option value="NON_AKADEMIK">Non-Akademik (Tata Tertib, Fasilitas)</option>
                <option value="KODE_ETIK">Kode Etik Perilaku Mahasiswa</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tingkat Pelanggaran *</label>
              <select
                value={tingkat}
                onChange={(e) => setTingkat(e.target.value as ViolationLevel)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              >
                <option value="RINGAN">Ringan (Teguran & Sanksi Ringan)</option>
                <option value="SEDANG">Sedang (Jam Sanksi Sosial 10–30 Jam)</option>
                <option value="BERAT">Berat (Sanksi Sosial & Peringatan Tertulis)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pelanggaran-verifikator" className="block text-xs font-bold text-slate-700 mb-1">Dosen Verifikator Sanksi *</label>
              <select
                id="pelanggaran-verifikator"
                value={dosenVerifikatorId}
                onChange={(e) => setDosenVerifikatorId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              >
                <option value="">Pilih dosen verifikator</option>
                {verifierOptions.map((l) => (
                  <option key={l.id} value={l.id}>{l.nama}</option>
                ))}
              </select>
              {isAuthenticated && lecturersReady && verifierOptions.length === 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  Belum ada akun berperan Dosen Verifikator. Minta Kaprodi memberikan perannya lewat Pengaturan Peran.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="pelanggaran-dosen-wali" className="block text-xs font-bold text-slate-700 mb-1">Dosen Wali Mahasiswa</label>
              <select
                id="pelanggaran-dosen-wali"
                value={dosenWaliId}
                onChange={(e) => setDosenWaliId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              >
                <option value="">Belum ditetapkan</option>
                {waliOptions.map((l) => (
                  <option key={l.id} value={l.id}>{l.nama}</option>
                ))}
              </select>
              {isAuthenticated && lecturersReady && waliOptions.length === 0 && (
                <p className="mt-1 text-xs text-slate-500">Belum ada akun berperan Dosen Wali.</p>
              )}
            </div>
            <p className="sm:col-span-2 text-xs text-slate-500">
              Hanya dosen yang sudah punya peran Dosen Verifikator / Dosen Wali yang bisa dipilih. Kasus hanya terlihat oleh Anda sebagai pencatat, dosen yang dipilih di sini, dan Kaprodi. Pelaksanaan sanksi diverifikasi oleh dosen verifikator, dosen wali, atau Kaprodi.
            </p>
            {lecturerError && <p className="sm:col-span-2 text-xs text-rose-600">{lecturerError}</p>}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Nomor Berita Acara / Dasar Keputusan *</label>
            <input
              type="text"
              value={dasarKeputusan}
              onChange={(e) => setDasarKeputusan(e.target.value)}
              placeholder="Contoh: BA-KOMISI-ETIK/2024/X/012"
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Judul / Pokok Kasus *</label>
            <input
              type="text"
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Ringkasan singkat kasus pelanggaran..."
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Uraian Kasus & Keputusan Sanksi *</label>
            <textarea
              rows={3}
              value={uraian}
              onChange={(e) => setUraian(e.target.value)}
              placeholder="Jelaskan fakta kejadian dan bentuk sanksi sosial yang harus dijalankan mahasiswa..."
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
              onClick={handleAddViolation}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
            >
              Simpan Pelanggaran
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL: Detail Pelanggaran */}
      {selectedViolation && (
        <Modal
          isOpen={!!selectedViolation}
          onClose={closeDetail}
          title={`Detail Pelanggaran — ${selectedViolation.judul_kasus}`}
        >
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <p className="font-bold text-slate-900">{selectedViolation.mahasiswa_nama} ({selectedViolation.mahasiswa_nim})</p>
                <p className="text-slate-500 text-sm">Angkatan {selectedViolation.angkatan} • Status: {selectedViolation.status_mahasiswa}</p>
              </div>
              <StatusBadge status={selectedViolation.status_sanksi} size="md" />
            </div>

            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <span className="font-bold text-slate-500 block">Dasar Keputusan / Nomor BA:</span>
                  <p className="font-mono font-bold text-slate-800 mt-0.5">{selectedViolation.dasar_keputusan}</p>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <span className="font-bold text-slate-500 block">Tingkat Pelanggaran:</span>
                  <p className="font-bold text-slate-800 mt-0.5">{selectedViolation.tingkat} ({selectedViolation.jenis_pelanggaran})</p>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-700 block">Uraian Fakta Pelanggaran:</span>
                <p className="text-slate-600 mt-0.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200">{selectedViolation.uraian}</p>
              </div>

              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-1">
                <span className="font-bold text-blue-900 block">Status Pelaksanaan Jam Sanksi Sosial:</span>
                <p className="text-blue-800 text-sm">
                  Beban Sanksi: <strong>{selectedViolation.total_jam_sanksi} Jam</strong> • Terpenuhi: <strong>{selectedViolation.jam_sanksi_terpenuhi} Jam</strong> • Sisa: <strong>{Math.max(0, selectedViolation.total_jam_sanksi - selectedViolation.jam_sanksi_terpenuhi)} Jam</strong>
                </p>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 text-xs space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p>Dosen Pencatat: {selectedViolation.dosen_pencatat_nama}</p>
                    <p>Dosen Wali: {selectedViolation.dosen_wali_nama || 'Belum ditetapkan'}</p>
                    <p>Dosen Verifikator Sanksi: {selectedViolation.dosen_verifikator_nama || 'Belum ditetapkan'}</p>
                  </div>
                  {canChangeAssignment && selectedViolation.status_sanksi !== 'SELESAI' && !editingAssignment && (
                    <button
                      onClick={startEditAssignment}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold"
                    >
                      Ubah Penugasan
                    </button>
                  )}
                </div>
                {canChangeAssignment &&
                  (missingRole(selectedViolation.dosen_verifikator_id, verifierOptions) ||
                    missingRole(selectedViolation.dosen_wali_id, waliOptions)) && (
                    <p className="text-amber-700">
                      {missingRole(selectedViolation.dosen_verifikator_id, verifierOptions)
                        ? `${selectedViolation.dosen_verifikator_nama || 'Dosen verifikator'} belum punya peran Dosen Verifikator. `
                        : ''}
                      {missingRole(selectedViolation.dosen_wali_id, waliOptions)
                        ? `${selectedViolation.dosen_wali_nama || 'Dosen wali'} belum punya peran Dosen Wali. `
                        : ''}
                      Ganti penugasannya, atau berikan perannya lewat Pengaturan Peran.
                    </p>
                  )}
              </div>

              {editingAssignment && (
                <div className="p-3 bg-indigo-50/60 border border-indigo-200 rounded-lg space-y-2">
                  <span className="font-bold text-slate-800 block text-sm">Ubah Penugasan Dosen (Khusus Kaprodi)</span>
                  <InlineAlert message={assignError} onDismiss={() => setAssignError(null)} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="penugasan-verifikator" className="block text-xs font-bold text-slate-700 mb-1">Dosen Verifikator Sanksi *</label>
                      <select
                        id="penugasan-verifikator"
                        value={assignVerifierId}
                        onChange={(e) => setAssignVerifierId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
                      >
                        <option value="">Pilih dosen verifikator</option>
                        {verifierOptions.map((o) => (
                          <option key={o.id} value={o.id}>{o.nama}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="penugasan-wali" className="block text-xs font-bold text-slate-700 mb-1">Dosen Wali Mahasiswa</label>
                      <select
                        id="penugasan-wali"
                        value={assignWaliId}
                        onChange={(e) => setAssignWaliId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
                      >
                        <option value="">Belum ditetapkan</option>
                        {waliOptions.map((o) => (
                          <option key={o.id} value={o.id}>{o.nama}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">
                    Hanya dosen yang sudah punya perannya yang bisa dipilih. Dosen lama tidak lagi melihat kasus ini setelah diganti.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => {
                        setEditingAssignment(false);
                        setAssignError(null);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      onClick={handleSaveAssignment}
                      disabled={savingAssignment}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
                    >
                      {savingAssignment ? 'Menyimpan…' : 'Simpan Penugasan'}
                    </button>
                  </div>
                </div>
              )}

              {/* Riwayat Pelaksanaan Sanksi Terkait */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Riwayat Pelaksanaan Sanksi</span>
                  {isVerifier && (
                    <Link
                      href="/dashboard/pelanggaran/verifikasi"
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Buka Halaman Verifikasi →
                    </Link>
                  )}
                </div>
                {sanctionLogs.filter((l) => l.violation_id === selectedViolation.id).length === 0 ? (
                  <p className="text-xs text-slate-400 italic bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    Belum ada laporan pelaksanaan sanksi yang diunggah mahasiswa.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {sanctionLogs
                      .filter((l) => l.violation_id === selectedViolation.id)
                      .map((log) => (
                        <div
                          key={log.id}
                          className="p-2.5 rounded-lg border border-slate-200 bg-white flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-slate-800">{formatDate(log.tanggal)}</span>
                              <span className="text-blue-700 font-bold">{log.durasi_jam} Jam</span>
                              <StatusBadge status={log.status} size="sm" />
                            </div>
                            <p className="text-xs text-slate-500 truncate">{log.lokasi} • {log.uraian_kegiatan}</p>
                          </div>
                          <button
                            onClick={() => setPreviewSanctionLog(log)}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>Detail &amp; Bukti</span>
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                onClick={closeDetail}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL: Detail & Lampiran Pelaksanaan Sanksi */}
      <SanctionDetailModal
        log={previewSanctionLog}
        onClose={() => setPreviewSanctionLog(null)}
        canVerify={isVerifier}
        onApprove={(log) => handleQuickSanctionDecision(log, 'TERVERIFIKASI')}
        onReject={(log) => handleQuickSanctionDecision(log, 'DITOLAK')}
      />
    </div>
  );
}
