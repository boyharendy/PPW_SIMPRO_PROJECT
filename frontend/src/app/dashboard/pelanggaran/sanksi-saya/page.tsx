'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import SanctionDetailModal from '@/components/pelanggaran/SanctionDetailModal';
import { useApp, useUser } from '@/lib/context';
import { pelanggaranService } from '@/lib/api';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { todayISO } from '@/lib/period-scope';
import { DEMO_STUDENT } from '@/lib/demo-identity';
import InlineAlert from '@/components/ui/InlineAlert';
import type { SanctionActivityLog, StudentViolation } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import {
  ArrowLeft,
  CheckCircle2,
  Plus,
  Upload,
  FileText,
  MapPin,
  Lock,
  Eye,
} from 'lucide-react';

export default function SanksiSayaPage() {
  const router = useRouter();
  const { currentRole } = useUser();
  const { isAuthenticated } = useApp();
  const [logs, setLogs] = useState<SanctionActivityLog[]>([]);
  const [violations, setViolations] = useState<StudentViolation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [detailLog, setDetailLog] = useState<SanctionActivityLog | null>(null);

  const isVerifier =
    currentRole === 'DOSEN_VERIFIKATOR' ||
    currentRole === 'DOSEN_WALI' ||
    currentRole === 'KAPRODI';

  useEffect(() => {
    if (isVerifier) {
      router.replace('/dashboard/pelanggaran/verifikasi');
      return;
    }
    if (currentRole !== 'MAHASISWA') return;

    let active = true;
    Promise.all([pelanggaranService.getViolations(), pelanggaranService.getSanctionLogs()])
      .then(([violationRes, sanctionRes]) => {
        if (!active) return;
        setViolations(violationRes.data);
        setLogs(sanctionRes.data);
        setPageError(null);
      })
      .catch((err) => {
        if (active) setPageError(`Gagal memuat data sanksi: ${getErrorMessage(err)}`);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [currentRole, isVerifier, router, isAuthenticated]);

  // Kasus aktif mahasiswa bersangkutan. Saat login, backend hanya mengirim kasus
  // milik akun ini; NIM contoh hanya dipakai di mode demo.
  const activeViolation: StudentViolation | null = isAuthenticated
    ? violations.find((v) => v.status_sanksi !== 'SELESAI') || violations[0] || null
    : violations.find((v) => v.mahasiswa_nim === DEMO_STUDENT.nim) || null;

  const myLogs = activeViolation
    ? logs.filter((l) => l.violation_id === activeViolation.id || l.mahasiswa_nim === activeViolation.mahasiswa_nim)
    : [];

  // Form states
  const [tanggal, setTanggal] = useState(todayISO);
  const [hariIni] = useState(todayISO);
  const [durasiJam, setDurasiJam] = useState('4');
  const [lokasi, setLokasi] = useState('');
  const [uraian, setUraian] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileDataUrl, setFileDataUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const totalVerified = myLogs
    .filter((l) => l.status === 'TERVERIFIKASI')
    .reduce((acc, l) => acc + l.durasi_jam, 0);

  const totalPending = myLogs
    .filter((l) => l.status === 'MENUNGGU')
    .reduce((acc, l) => acc + l.durasi_jam, 0);

  const remaining = activeViolation ? Math.max(0, activeViolation.total_jam_sanksi - totalVerified) : 0;

  const handleFileSelect = (file: File) => {
    setFormError(null);
    setFileDataUrl(null);
    // Berkas disimpan bersama log (data URL) agar verifikator bisa membukanya.
    if (file.size > 1_500_000) {
      setFileName(null);
      setFormError('Ukuran berkas bukti maksimal 1,5 MB. Kompres foto/dokumen lalu unggah ulang.');
      return;
    }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFileDataUrl(reader.result);
      }
    };
    reader.onerror = () => setFormError('Berkas gagal dibaca. Silakan pilih ulang berkas bukti.');
    reader.readAsDataURL(file);
  };

  const handleSaveActivity = async () => {
    if (!activeViolation) return;
    if (!tanggal) {
      setFormError('Isi tanggal pelaksanaan sanksi.');
      return;
    }
    if (tanggal > todayISO()) {
      setFormError('Tanggal pelaksanaan sanksi tidak boleh melewati hari ini.');
      return;
    }
    // Durasi dikirim apa adanya; isian yang tidak wajar ditolak, bukan diganti diam-diam.
    const durasi = Number(durasiJam);
    if (!Number.isInteger(durasi) || durasi < 1 || durasi > 24) {
      setFormError('Durasi kerja sosial harus berupa jam penuh antara 1 dan 24.');
      return;
    }
    if (!lokasi.trim() || !uraian.trim()) {
      setFormError('Lengkapi lokasi dan uraian kegiatan sanksi.');
      return;
    }
    if (!fileDataUrl) {
      setFormError('Lampirkan bukti pelaksanaan (foto atau dokumen bertanda tangan pengawas).');
      return;
    }

    const newLog: Partial<SanctionActivityLog> = {
      violation_id: activeViolation.id,
      mahasiswa_nim: activeViolation.mahasiswa_nim,
      mahasiswa_nama: activeViolation.mahasiswa_nama,
      tanggal,
      durasi_jam: durasi,
      lokasi,
      uraian_kegiatan: uraian,
      bukti_url: fileDataUrl,
    };

    try {
      const { data: saved } = await pelanggaranService.createSanctionLog(newLog);
      setLogs((prev) => [saved, ...prev.filter((l) => l.id !== saved.id)]);
    } catch (err) {
      setFormError(`Gagal menyimpan kegiatan sanksi: ${getErrorMessage(err)}`);
      return;
    }
    setFormError(null);
    setShowModal(false);
    setLokasi('');
    setUraian('');
    setFileName(null);
    setFileDataUrl(null);
  };

  if (isVerifier) {
    return (
      <div className="p-8 rounded-xl border border-blue-200 bg-blue-50/70 text-center max-w-xl mx-auto my-12 space-y-4">
        <h3 className="text-base font-bold text-slate-900">Dialihkan ke Verifikasi Sanksi Sosial</h3>
        <p className="text-sm text-slate-600">
          Halaman pencatatan sanksi khusus untuk Mahasiswa. Sebagai Verifikator, kelola dan ubah status laporan sanksi di halaman verifikasi.
        </p>
        <Link
          href="/dashboard/pelanggaran/verifikasi"
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Buka Halaman Verifikasi Sanksi
        </Link>
      </div>
    );
  }

  if (currentRole !== 'MAHASISWA') {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-xl mx-auto my-12 space-y-4">
        <Lock className="h-10 w-10 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-900">Akses Terbatas</h3>
        <p className="text-sm text-rose-700">Halaman pelaksanaan sanksi sosial hanya tersedia untuk mahasiswa terkait.</p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100/50"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Dashboard</span>
        </Link>
      </div>
    );
  }

  const columns = [
    {
      key: 'tanggal',
      header: 'Tanggal & Durasi',
      render: (row: SanctionActivityLog) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-800 text-sm">{formatDate(row.tanggal)}</span>
          <p className="text-xs font-bold text-blue-700">{row.durasi_jam} Jam Kerja Sosial</p>
        </div>
      ),
    },
    {
      key: 'lokasi',
      header: 'Lokasi Pelaksanaan',
      render: (row: SanctionActivityLog) => (
        <span className="text-sm font-semibold text-slate-700 flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5 text-slate-400" />
          <span>{row.lokasi}</span>
        </span>
      ),
    },
    {
      key: 'uraian',
      header: 'Uraian Pekerjaan Sosial',
      render: (row: SanctionActivityLog) => (
        <div className="space-y-1 max-w-md">
          <p className="text-sm text-slate-800 line-clamp-2">{row.uraian_kegiatan}</p>
          {row.catatan_verifikator && (
            <p
              className={`text-xs p-1.5 rounded border ${
                row.status === 'DITOLAK'
                  ? 'text-rose-700 bg-rose-50 border-rose-200'
                  : 'text-emerald-700 bg-emerald-50 border-emerald-200'
              }`}
            >
              Catatan Verifikator: {row.catatan_verifikator}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'bukti',
      header: 'Bukti Pelaksanaan',
      render: (row: SanctionActivityLog) => (
        row.bukti_url ? (
          <button
            onClick={() => setDetailLog(row)}
            className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 font-semibold"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Lihat Lampiran</span>
          </button>
        ) : (
          <span className="text-sm text-slate-400">-</span>
        )
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row: SanctionActivityLog) => <StatusBadge status={row.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Detail',
      render: (row: SanctionActivityLog) => (
        <button
          onClick={() => setDetailLog(row)}
          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold inline-flex items-center gap-1"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Detail</span>
        </button>
      ),
    },
  ];

  if (!activeViolation) {
    return (
      <div className="space-y-6">
        <InlineAlert message={pageError} onDismiss={() => setPageError(null)} />
        <div className="p-8 rounded-xl border border-slate-200 bg-white text-center max-w-xl mx-auto my-12 space-y-3">
          <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-900">
            {loaded ? 'Tidak ada kasus pelanggaran tercatat' : 'Memuat data sanksi...'}
          </h3>
          {loaded && (
            <p className="text-sm text-slate-600">Anda tidak memiliki kewajiban jam sanksi sosial saat ini.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <InlineAlert message={pageError} onDismiss={() => setPageError(null)} />

      <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">
        <Link href="/dashboard/pelanggaran" className="hover:text-blue-600 flex items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Data Pelanggaran</span>
        </Link>
      </div>

      <PageHeader
        title="Pelaksanaan Sanksi Sosial Saya"
        description="Catat pelaksanaan kegiatan kerja sosial beserta durasi jam dan bukti pengawas."
        actions={
          remaining <= 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-300 px-3.5 py-2 text-sm font-bold text-emerald-800 shadow-xs">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Sanksi Selesai</span>
            </div>
          ) : (
            <button
              onClick={() => { setFormError(null); setShowModal(true); }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Catat Kegiatan Sanksi Baru</span>
            </button>
          )
        }
      />

      {/* Completion Banner if remaining <= 0 */}
      {remaining <= 0 && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center gap-3 shadow-xs">
          <CheckCircle2 className="h-6 w-6 text-emerald-600 flex-shrink-0" />
          <div>
            <strong className="font-bold">Seluruh Jam Sanksi Sosial Telah Terpenuhi!</strong>
            <p className="text-sm text-emerald-700 mt-0.5">
              Status sanksi Anda telah otomatis diperbarui menjadi <strong>SELESAI</strong>. Anda tidak perlu mencatat aktivitas kerja sosial tambahan.
            </p>
          </div>
        </div>
      )}

      {/* Overview Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200">
                {activeViolation.tingkat} • {activeViolation.jenis_pelanggaran.replace('_', ' ')}
              </span>
              <span className="text-sm text-slate-500 font-mono">BA: {activeViolation.dasar_keputusan}</span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 pt-0.5">{activeViolation.judul_kasus}</h3>
            <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">{activeViolation.uraian}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-center">
              <span className="text-xl font-bold text-slate-900">{activeViolation.total_jam_sanksi}</span>
              <p className="text-xs text-slate-500 font-medium">Total Jam</p>
            </div>
            <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 px-3.5 py-2.5 text-center">
              <span className="text-xl font-bold text-emerald-700">{totalVerified}</span>
              <p className="text-xs text-emerald-700 font-medium">Terpenuhi</p>
            </div>
            <div className="rounded-lg bg-amber-50/70 border border-amber-200 px-3.5 py-2.5 text-center">
              <span className="text-xl font-bold text-amber-700">{totalPending}</span>
              <p className="text-xs text-amber-700 font-medium">Menunggu</p>
            </div>
            <div className="rounded-lg bg-rose-50/70 border border-rose-200 px-3.5 py-2.5 text-center">
              <span className="text-xl font-bold text-rose-700">{remaining}</span>
              <p className="text-xs text-rose-700 font-medium">Sisa Jam</p>
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-1 border-t border-slate-100">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-slate-600">Progres Penyelesaian Sanksi</span>
            <span className="font-bold text-slate-900">
              {Math.min(100, Math.round((totalVerified / Math.max(1, activeViolation.total_jam_sanksi)) * 100))}% ({totalVerified}/{activeViolation.total_jam_sanksi} Jam Terverifikasi)
            </span>
          </div>
          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                remaining <= 0 ? 'bg-emerald-500' : 'bg-blue-600'
              }`}
              style={{ width: `${Math.min(100, Math.round((totalVerified / Math.max(1, activeViolation.total_jam_sanksi)) * 100))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900">Riwayat Pelaksanaan Jam Sanksi Sosial</h3>
        <DataTable
          data={myLogs}
          columns={columns}
          emptyMessage="Belum ada riwayat pelaksanaan sanksi yang dicatat."
        />
      </div>

      {/* MODAL: Input Pelaksanaan Sanksi */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title="Formulir Pelaksanaan Sanksi Sosial"
      >
        <div className="space-y-4 text-sm">
          <InlineAlert message={formError} onDismiss={() => setFormError(null)} />
          <p className="text-slate-600 text-sm">
            Isikan aktivitas kerja sosial yang telah diselesaikan beserta dokumen bukti pelaksanaannya.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Pelaksanaan *</label>
              <input
                type="date"
                value={tanggal}
                max={hariIni}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Durasi Kerja Sosial (Jam) *</label>
              <input
                type="number"
                min={1}
                max={24}
                step={1}
                value={durasiJam}
                onChange={(e) => setDurasiJam(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Lokasi Kerja Sosial *</label>
            <input
              type="text"
              placeholder="Contoh: Perpustakaan Pusat, Laboratorium Komputer 1, Selasar Gedung A..."
              value={lokasi}
              onChange={(e) => setLokasi(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Uraian Rinci Aktivitas yang Dilakukan *</label>
            <textarea
              rows={3}
              placeholder="Tuliskan tugas kerja sosial yang telah Anda selesaikan..."
              value={uraian}
              onChange={(e) => setUraian(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Lampiran Bukti Foto / Dokumen Bertandatangan Pengawas *</label>
            <div className="border-2 border-dashed border-slate-300 rounded-lg p-4 text-center hover:bg-slate-50 transition-colors cursor-pointer">
              <Upload className="h-6 w-6 text-slate-400 mx-auto mb-1" />
              <p className="text-sm text-slate-600">Klik untuk mengunggah bukti pelaksanaan</p>
              <p className="text-xs text-slate-400">Format: JPG, PNG, atau PDF (maks. 1,5 MB)</p>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                id="file-sanksi"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileSelect(e.target.files[0]);
                  }
                }}
              />
              <label htmlFor="file-sanksi" className="block mt-2">
                <span className="px-3 py-1 bg-white border border-slate-300 text-slate-700 rounded-lg text-sm font-semibold cursor-pointer">
                  {fileName ? fileName : 'Pilih Berkas'}
                </span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowModal(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={handleSaveActivity}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
            >
              Simpan &amp; Kirim ke Dosen Verifikator
            </button>
          </div>
        </div>
      </Modal>

      <SanctionDetailModal
        log={detailLog}
        onClose={() => setDetailLog(null)}
      />
    </div>
  );
}
