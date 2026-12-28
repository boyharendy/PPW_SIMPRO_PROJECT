'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import InlineAlert from '@/components/ui/InlineAlert';
import EvidenceAttachment from '@/components/ui/EvidenceAttachment';
import { useApp, useUser } from '@/lib/context';
import { beasiswaService } from '@/lib/api/services/beasiswa.service';
import { getErrorMessage } from '@/lib/api/demo-mode';
import { DEMO_STUDENT } from '@/lib/demo-identity';
import type { ScholarshipRecipient, ScholarshipWorkLog, WorkLogCategory } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { todayISO } from '@/lib/period-scope';
import {
  ArrowLeft,
  Clock,
  Plus,
  FileText,
  Upload,
  MapPin,
  Lock,
  Eye,
  CheckCircle,
  Pencil,
  AlertCircle,
} from 'lucide-react';

const ALLOWED_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png']);
// Berkas disimpan bersama log (data URL), jadi ukurannya dibatasi.
const MAX_FILE_BYTES = 2 * 1024 * 1024;

export default function PencatatanJamKaryaPage() {
  const { user, currentRole } = useUser();
  const { isAuthenticated } = useApp();
  const [loadError, setLoadError] = useState<string | null>(null);
  const isMahasiswa = currentRole === 'MAHASISWA';
  const demoActor = useMemo(
    () => ({ role: currentRole, userId: user?.id, nim: isMahasiswa ? DEMO_STUDENT.nim : undefined }),
    [currentRole, user?.id, isMahasiswa]
  );

  const [logs, setLogs] = useState<ScholarshipWorkLog[]>([]);
  const [recipient, setRecipient] = useState<ScholarshipRecipient | null>(null);
  const [loading, setLoading] = useState(true);
  const [showLogModal, setShowLogModal] = useState(false);
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [selectedLogForDetail, setSelectedLogForDetail] = useState<ScholarshipWorkLog | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [notification, setNotification] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form states
  const [tanggal, setTanggal] = useState('');
  const [jamMulai, setJamMulai] = useState('09:00');
  const [jamSelesai, setJamSelesai] = useState('13:00');
  // Server hanya menyimpan jumlah jam, bukan jam mulai/selesai. Saat memperbaiki
  // log, durasi lama dipakai bila jam mulai dan jam selesai dibiarkan kosong.
  const [durasiTersimpan, setDurasiTersimpan] = useState<number | null>(null);
  const [hariIni] = useState(todayISO);
  const [lokasi, setLokasi] = useState('');
  const [kategori, setKategori] = useState<WorkLogCategory>('ASISTENSI_LAB');
  const [uraian, setUraian] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<string | null>(null);
  const [fileDataUrl, setFileDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadData() {
      if (!isMahasiswa) {
        setLoading(false);
        return;
      }
      try {
        // Saat login, backend hanya mengembalikan data penerima milik mahasiswa
        // yang login. NIM contoh hanya dipakai di mode demo.
        const { data: recipients } = await beasiswaService.getRecipients(undefined, demoActor);
        const own = isAuthenticated ? recipients : recipients.filter((r) => r.mahasiswa_nim === DEMO_STUDENT.nim);
        const current = own.find((r) => r.status === 'AKTIF') || own[0] || null;
        const { data: logList } = await beasiswaService.getWorkLogs(current ? { penerima_id: current.id } : undefined, demoActor);
        if (!active) return;
        setRecipient(current);
        setLogs(logList);
        setLoadError(null);
      } catch (err) {
        if (active) setLoadError(`Gagal memuat data jam karya: ${getErrorMessage(err)}`);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => {
      active = false;
    };
  }, [isAuthenticated, isMahasiswa, demoActor]);

  // Durasi dibulatkan ke jam penuh (kolom jumlah_jam bertipe integer), minimal 1 jam.
  // null bila jam belum lengkap atau jam selesai tidak setelah jam mulai.
  const hitungDurasi = (): number | null => {
    const menit = (v: string) => {
      const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(v);
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    const mulai = menit(jamMulai);
    const selesai = menit(jamSelesai);
    if (mulai === null || selesai === null || selesai <= mulai) return null;
    return Math.max(1, Math.round((selesai - mulai) / 60));
  };
  const jamDiisi = jamMulai !== '' || jamSelesai !== '';
  const pakaiDurasiTersimpan = !jamDiisi && Boolean(durasiTersimpan);
  const durasiForm = pakaiDurasiTersimpan ? durasiTersimpan : hitungDurasi();

  const handleOpenNewLog = () => {
    setEditingLogId(null);
    setTanggal(todayISO());
    setJamMulai('09:00');
    setJamSelesai('13:00');
    setDurasiTersimpan(null);
    setLokasi('');
    setKategori('ASISTENSI_LAB');
    setUraian('');
    setFileName(null);
    setFileSize(null);
    setFileDataUrl(null);
    setFormError(null);
    setShowLogModal(true);
  };

  const handleOpenEditLog = (log: ScholarshipWorkLog) => {
    if (log.status === 'TERVERIFIKASI') return;
    setEditingLogId(log.id);
    setTanggal(log.tanggal_kegiatan || log.tanggal || todayISO());
    // Jam asli tidak tersimpan: kosongkan supaya durasi lama tidak berubah diam-diam.
    setJamMulai('');
    setJamSelesai('');
    setDurasiTersimpan(log.jumlah_jam ?? log.durasi_jam ?? null);
    setKategori(log.kategori || log.kategori_kegiatan || 'ASISTENSI_LAB');
    const rawDesc = log.deskripsi_kegiatan || log.uraian_kegiatan || '';
    const locMatch = rawDesc.match(/^\[([^\]]+)\]\s*(.*)$/);
    setLokasi(locMatch ? locMatch[1] : log.lokasi || '');
    setUraian(locMatch ? locMatch[2] : rawDesc);
    setFileName(log.bukti_nama_berkas || null);
    setFileSize(null);
    setFileDataUrl(log.bukti_url || null);
    setFormError(null);
    setShowLogModal(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    setFileDataUrl(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      setFileName(null);
      setFileSize(null);
      setFormError(`Tipe berkas ".${ext || 'tidak dikenal'}" tidak diizinkan. Gunakan PDF, JPG, JPEG, atau PNG.`);
      e.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileName(null);
      setFileSize(null);
      setFormError('Ukuran berkas melebihi batas maksimal 2 MB.');
      e.target.value = '';
      return;
    }
    setFileName(file.name);
    setFileSize(`${(file.size / (1024 * 1024)).toFixed(2)} MB`);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setFileDataUrl(reader.result);
    };
    reader.onerror = () => setFormError('Berkas gagal dibaca. Silakan pilih ulang berkas bukti.');
    reader.readAsDataURL(file);
  };

  const handleSaveLog = async () => {
    if (!isMahasiswa) return;
    setFormError(null);
    if (!tanggal) {
      setFormError('Isi tanggal kegiatan.');
      return;
    }
    if (tanggal > todayISO()) {
      setFormError('Tanggal kegiatan tidak boleh melewati hari ini.');
      return;
    }
    if (!pakaiDurasiTersimpan && (!jamMulai || !jamSelesai)) {
      setFormError(
        editingLogId && durasiTersimpan
          ? 'Isi jam mulai dan jam selesai, atau kosongkan keduanya untuk memakai durasi sebelumnya.'
          : 'Isi jam mulai dan jam selesai kegiatan.'
      );
      return;
    }
    const durasi = durasiForm;
    if (!durasi) {
      setFormError('Jam selesai harus setelah jam mulai.');
      return;
    }
    if (!lokasi.trim() || !uraian.trim()) {
      setFormError('Mohon lengkapi lokasi dan uraian kegiatan.');
      return;
    }
    if (!fileName) {
      setFormError('Mohon unggah berkas bukti kegiatan (PDF/JPG/PNG).');
      return;
    }
    if (!recipient) {
      setFormError('Data penerima beasiswa tidak ditemukan.');
      return;
    }

    try {
      if (editingLogId) {
        const { data: updated } = await beasiswaService.updateWorkLog(editingLogId, {
          tanggal_kegiatan: tanggal,
          kategori,
          deskripsi_kegiatan: `[${lokasi.trim()}] ${uraian.trim()}`,
          jumlah_jam: durasi,
          bukti_nama_berkas: fileName ?? undefined,
          bukti_url: fileDataUrl ?? undefined,
        }, demoActor);
        setLogs((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
        setNotification(`Perbaikan jam karya (${durasi} Jam) berhasil dikirim ulang dan menunggu verifikasi Dosen Verifikator.`);
      } else {
        const { data: newLog } = await beasiswaService.createWorkLog({
          penerima_id: recipient.id,
          mahasiswa_nim: recipient.mahasiswa_nim,
          mahasiswa_nama: recipient.mahasiswa_nama,
          tanggal_kegiatan: tanggal,
          kategori,
          deskripsi_kegiatan: `[${lokasi.trim()}] ${uraian.trim()}`,
          jumlah_jam: durasi,
          bukti_nama_berkas: fileName ?? undefined,
          bukti_url: fileDataUrl ?? undefined,
        }, demoActor);
        setLogs((prev) => [newLog, ...prev]);
        setNotification(`Entri jam karya (${durasi} Jam) berhasil diajukan dan sedang menunggu verifikasi Dosen Verifikator.`);
      }

      setShowLogModal(false);
      setEditingLogId(null);
      setLokasi('');
      setUraian('');
      setFileName(null);
      setFileSize(null);
      setFileDataUrl(null);
      setTimeout(() => setNotification(null), 5000);
    } catch (err) {
      console.error('Gagal menyimpan log jam karya:', err);
      setFormError(`Gagal menyimpan log jam karya: ${getErrorMessage(err)}`);
    }
  };

  const totalVerified = logs
    .filter((l) => l.status === 'TERVERIFIKASI')
    .reduce((acc, l) => acc + (l.jumlah_jam ?? l.durasi_jam ?? 0), 0);

  const totalPending = logs
    .filter((l) => l.status === 'MENUNGGU')
    .reduce((acc, l) => acc + (l.jumlah_jam ?? l.durasi_jam ?? 0), 0);

  const kewajibanJam = recipient?.kewajiban_jam ?? 50;
  const remainingHours = Math.max(0, kewajibanJam - totalVerified);
  const progressPercent = Math.min(100, Math.round((totalVerified / kewajibanJam) * 100));

  const filteredLogs = logs.filter((l) => {
    return filterStatus === 'ALL' || l.status === filterStatus;
  });

  const columns = [
    {
      key: 'tanggal',
      header: 'Tanggal & Durasi',
      render: (row: ScholarshipWorkLog) => (
        <div className="space-y-0.5">
          <span className="font-bold text-slate-800 text-sm">{formatDate(row.tanggal_kegiatan || row.tanggal || '')}</span>
          <p className="text-xs text-slate-500 font-mono">
            <strong className="text-blue-700">{row.jumlah_jam ?? row.durasi_jam} Jam</strong>
          </p>
        </div>
      ),
    },
    {
      key: 'kategori',
      header: 'Kategori & Lokasi',
      render: (row: ScholarshipWorkLog) => (
        <div className="space-y-1">
          <span className="text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded">
            {(row.kategori || row.kategori_kegiatan || '').replace('_', ' ')}
          </span>
          {row.lokasi && (
            <p className="text-xs text-slate-600 flex items-center gap-1">
              <MapPin className="h-3 w-3 text-slate-400" />
              <span>{row.lokasi}</span>
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'uraian',
      header: 'Uraian Kegiatan Jam Karya',
      render: (row: ScholarshipWorkLog) => (
        <div className="space-y-1 max-w-md">
          <p className="text-sm text-slate-800 line-clamp-2">{row.deskripsi_kegiatan || row.uraian_kegiatan}</p>
          {row.catatan_verifikator && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-1.5 rounded">
              Catatan Dosen: {row.catatan_verifikator}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'bukti',
      header: 'Bukti Sah',
      render: (row: ScholarshipWorkLog) => (
        <button
          onClick={() => setSelectedLogForDetail(row)}
          className="text-xs text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1 font-semibold"
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Lihat Bukti</span>
        </button>
      ),
    },
    {
      key: 'status',
      header: 'Status Verifikasi',
      render: (row: ScholarshipWorkLog) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} size="sm" />
          {row.status === 'TERVERIFIKASI' && (
            <span className="flex items-center gap-1 text-xs text-slate-500 font-medium">
              <Lock className="h-2.5 w-2.5 text-slate-400" />
              Terkunci resmi
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      render: (row: ScholarshipWorkLog) => (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSelectedLogForDetail(row)}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold flex items-center gap-1 transition-colors"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Detail</span>
          </button>
          {row.status === 'DITOLAK' && (
            <button
              onClick={() => handleOpenEditLog(row)}
              className="p-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-sm font-semibold flex items-center gap-1 transition-colors"
              title="Perbaiki dan Ajukan Ulang"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Revisi</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  if (!isMahasiswa) {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-2xl mx-auto my-12 space-y-4">
        <Lock className="h-12 w-12 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-900">Akses Dibatasi — Khusus Mahasiswa Penerima Beasiswa</h3>
        <p className="text-sm text-rose-700 leading-relaxed">
          Halaman <strong>Pencatatan Jam Karya Mandiri</strong> hanya digunakan oleh <strong>Mahasiswa</strong> untuk melaporkan kegiatan jam karya.
        </p>
        <div className="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
          {(currentRole === 'DOSEN_VERIFIKATOR' || currentRole === 'KAPRODI') && (
            <Link
              href="/dashboard/beasiswa/verifikasi"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              <span>Buka Verifikasi Jam Karya</span>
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
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">
        <Link href="/dashboard" className="hover:text-blue-600 flex items-center gap-1 transition-colors">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Dashboard Utama</span>
        </Link>
      </div>

      <PageHeader
        title="Pencatatan Jam Karya Mandiri"
        description="Portal pencatatan mandiri kegiatan jam karya bagi mahasiswa penerima beasiswa: isi waktu kegiatan, lokasi, uraian tugas, dan unggah bukti pendukung untuk diverifikasi Dosen Verifikator."
        actions={
          recipient?.status === 'AKTIF' && (
          <button
            onClick={handleOpenNewLog}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Catat Jam Karya Baru</span>
          </button>
          )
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

      {recipient && recipient.status !== 'AKTIF' && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          {recipient.status === 'SELESAI'
            ? 'Kewajiban jam karya Anda sudah terpenuhi. Pencatatan kegiatan baru ditutup.'
            : 'Status beasiswa Anda dicabut, sehingga pencatatan jam karya baru tidak dapat dilakukan.'}
        </div>
      )}

      {/* Peringatan dini: jam terverifikasi masih di bawah 50% kewajiban */}
      {/* Dihitung dari log yang sama dengan kartu ringkasan agar angkanya selalu cocok. */}
      {recipient && recipient.status === 'AKTIF' && totalVerified < kewajibanJam * 0.5 && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
          <div className="text-sm">
            <p className="font-semibold">Peringatan: jam karya Anda masih di bawah 50% kewajiban.</p>
            <p className="mt-0.5 text-rose-800">
              Baru {totalVerified} dari {kewajibanJam} jam yang terverifikasi. Segera catat kegiatan agar status beasiswa tetap aman.
            </p>
          </div>
        </div>
      )}

      {/* Student Progress Overview */}
      {recipient ? (
        <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50/50 p-6 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700 bg-white border border-blue-200 px-2.5 py-1 rounded-full">
                  {recipient.jenis_beasiswa} • {recipient.periode}
                </span>
                <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                  Angkatan {recipient.angkatan}
                </span>
              </div>
              <h3 className="text-xl font-bold text-slate-900">
                {recipient.mahasiswa_nama} <span className="text-slate-500 font-normal">({recipient.mahasiswa_nim})</span>
              </h3>
              <p className="text-sm text-slate-600">
                Dosen Verifikator Pembina: <strong>{recipient.dosen_verifikator_nama}</strong>
              </p>

              {/* Visual Progress Bar */}
              <div className="pt-2 max-w-md space-y-1.5">
                <div className="flex justify-between text-sm font-bold">
                  <span className="text-slate-700">Kemajuan Pemenuhan Kewajiban:</span>
                  <span className={progressPercent >= 100 ? 'text-emerald-700' : 'text-blue-700'}>
                    {progressPercent}%
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      progressPercent >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-white/80 p-4 rounded-xl border border-blue-100">
              <div className="text-center px-2">
                <span className="text-2xl font-black text-blue-700">{recipient.kewajiban_jam}</span>
                <p className="text-xs text-slate-500 font-semibold mt-0.5">Wajib (Jam)</p>
              </div>
              <div className="text-center px-2">
                <span className="text-2xl font-black text-emerald-600">{totalVerified}</span>
                <p className="text-xs text-slate-500 font-semibold mt-0.5">Disetujui</p>
              </div>
              <div className="text-center px-2">
                <span className="text-2xl font-black text-amber-600">{totalPending}</span>
                <p className="text-xs text-slate-500 font-semibold mt-0.5">Menunggu</p>
              </div>
              <div className="text-center px-2">
                <span className="text-2xl font-black text-slate-700">{remainingHours}</span>
                <p className="text-xs text-slate-500 font-semibold mt-0.5">Sisa Jam</p>
              </div>
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="p-8 rounded-xl bg-slate-50 border border-slate-200 text-center text-slate-500 text-sm">
          Memuat data penerima beasiswa...
        </div>
      ) : null}

      {/* Table of Entries */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Riwayat Catatan Jam Karya Mandiri</h3>
            <p className="text-sm text-slate-500 mt-0.5">
              Seluruh jam kegiatan yang Anda catat akan diverifikasi dosen sebelum dihitung resmi.
            </p>
          </div>

          {/* Filter Status */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            {['ALL', 'MENUNGGU', 'TERVERIFIKASI', 'DITOLAK'].map((st) => (
              <button
                key={st}
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1 rounded text-sm font-semibold transition-colors ${
                  filterStatus === st
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'ALL' ? 'Semua' : st === 'MENUNGGU' ? 'Menunggu' : st === 'TERVERIFIKASI' ? 'Disetujui' : 'Ditolak'}
              </button>
            ))}
          </div>
        </div>

        <DataTable
          data={filteredLogs}
          columns={columns}
          searchPlaceholder="Cari catatan jam karya atau lokasi..."
          searchKey="deskripsi_kegiatan"
        />
      </div>

      {/* MODAL: Input Jam Karya */}
      <Modal
        isOpen={showLogModal}
        onClose={() => {
          setShowLogModal(false);
          setEditingLogId(null);
          setFormError(null);
        }}
        title={editingLogId ? 'Perbaiki & Ajukan Ulang Jam Karya' : 'Formulir Pencatatan Jam Karya Mandiri'}
      >
        <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1 text-sm">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-800 text-sm">
            <p className="font-semibold">Ketentuan Pengisian Jam Karya:</p>
            <p className="mt-0.5">
              Isikan data kegiatan jam karya yang Anda lakukan di lingkungan prodi/universitas secara akurat. Unggah foto atau berkas presensi/surat tugas sebagai bukti sah. Entri yang telah disetujui dosen akan terkunci secara permanen.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Kegiatan *</label>
              <input
                type="date"
                value={tanggal}
                max={hariIni}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jam Mulai{editingLogId ? '' : ' *'}</label>
              <input
                type="time"
                value={jamMulai}
                onChange={(e) => setJamMulai(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Jam Selesai{editingLogId ? '' : ' *'}</label>
              <input
                type="time"
                value={jamSelesai}
                onChange={(e) => setJamSelesai(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-blue-50/80 border border-blue-200 text-blue-900 text-sm font-semibold flex items-center justify-between">
            <span>{pakaiDurasiTersimpan ? 'Durasi Tersimpan:' : 'Kalkulasi Otomatis Durasi Kegiatan:'}</span>
            <span className="font-bold text-sm text-blue-800">{durasiForm ? `${durasiForm} Jam` : '-'}</span>
          </div>
          {jamMulai && jamSelesai && !durasiForm && (
            <p className="-mt-2 text-xs font-medium text-rose-700">Jam selesai harus setelah jam mulai.</p>
          )}
          {editingLogId && durasiTersimpan ? (
            <p className="-mt-2 text-xs text-slate-500">
              Durasi sebelumnya {durasiTersimpan} jam. Biarkan jam mulai dan jam selesai kosong untuk tetap memakai
              durasi ini, atau isi keduanya untuk menghitung ulang.
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kategori Kegiatan *</label>
              <select
                value={kategori}
                onChange={(e) => setKategori(e.target.value as WorkLogCategory)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              >
                <option value="ASISTENSI_LAB">Asistensi Praktikum / Laboratorium</option>
                <option value="ADMINISTRASI_PRODI">Bantuan Administrasi Tata Usaha Prodi</option>
                <option value="KEPANITIAAN_ACARA">Kepanitiaan Acara & Seminar Prodi</option>
                <option value="BANTUAN_RISET">Bantuan Riset Dosen</option>
                <option value="LAINNYA">Lain-lain / Pengabdian</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Lokasi / Tempat *</label>
              <input
                type="text"
                placeholder="Contoh: Lab Rekayasa Perangkat Lunak, Ruang Tata Usaha..."
                value={lokasi}
                onChange={(e) => setLokasi(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Uraian Rinci Tugas & Hasil Kegiatan *</label>
            <textarea
              rows={3}
              placeholder="Deskripsikan pekerjaan yang Anda lakukan dan hasil yang dicapai secara rinci..."
              value={uraian}
              onChange={(e) => setUraian(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Upload Bukti Foto / Berkas Tanda Terima (PDF/JPG/PNG) *
            </label>
            <div className="border-2 border-dashed border-slate-300 rounded-lg p-4 text-center hover:bg-slate-50 transition-colors">
              <Upload className="h-6 w-6 text-slate-400 mx-auto mb-1" />
              <p className="text-sm text-slate-700 font-medium">Pilih berkas bukti sah kegiatan</p>
              <p className="text-xs text-slate-400 mt-0.5">Format didukung: PDF, JPG, PNG (Maks. 2MB)</p>
              <input
                type="file"
                className="hidden"
                id="file-jam-karya"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={handleFileChange}
              />
              <label htmlFor="file-jam-karya" className="block mt-2">
                <span className="px-3.5 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg text-sm font-semibold cursor-pointer hover:bg-slate-100 shadow-xs inline-block">
                  {fileName ? `${fileName}${fileSize ? ` (${fileSize})` : ''}` : 'Pilih Berkas dari Komputer'}
                </span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowLogModal(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={handleSaveLog}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-xs"
            >
              Kirim ke Dosen Verifikator
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL: Detail Entri & Bukti */}
      {selectedLogForDetail && (
        <Modal
          isOpen={!!selectedLogForDetail}
          onClose={() => setSelectedLogForDetail(null)}
          title="Detail Bukti & Catatan Jam Karya"
        >
          <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  {(selectedLogForDetail.kategori || selectedLogForDetail.kategori_kegiatan || '').replace('_', ' ')}
                </h4>
                <p className="text-slate-500 text-sm">
                  {formatDate(selectedLogForDetail.tanggal_kegiatan || selectedLogForDetail.tanggal || '')} • {selectedLogForDetail.jumlah_jam ?? selectedLogForDetail.durasi_jam} Jam
                </p>
              </div>
              <StatusBadge status={selectedLogForDetail.status} size="md" />
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <span className="font-bold text-slate-700 block mb-0.5">Uraian Tugas yang Dilakukan:</span>
                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                  {selectedLogForDetail.deskripsi_kegiatan || selectedLogForDetail.uraian_kegiatan}
                </p>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1">Bukti Berkas yang Dilampirkan:</span>
                <EvidenceAttachment
                  url={selectedLogForDetail.bukti_url}
                  fileName={selectedLogForDetail.bukti_nama_berkas}
                  caption="Bukti kegiatan yang Anda unggah"
                />
              </div>

              {selectedLogForDetail.catatan_verifikator && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm space-y-1">
                  <span className="font-bold text-amber-900 block">Catatan Dosen Verifikator:</span>
                  <p className="text-amber-800">{selectedLogForDetail.catatan_verifikator}</p>
                  {(selectedLogForDetail.dosen_verifikator_nama || selectedLogForDetail.diverifikasi_oleh) && (
                    <p className="text-xs text-amber-700 pt-0.5">
                      Ditinjau oleh: {selectedLogForDetail.dosen_verifikator_nama || selectedLogForDetail.diverifikasi_oleh}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                onClick={() => setSelectedLogForDetail(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900 transition-colors"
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
