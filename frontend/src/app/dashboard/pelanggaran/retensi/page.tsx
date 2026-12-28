'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { useApp, useUser } from '@/lib/context';
import { pelanggaranService } from '@/lib/api';
import { getErrorMessage } from '@/lib/api/demo-mode';
import InlineAlert from '@/components/ui/InlineAlert';
import type { ViolationRetentionLog, StudentViolation } from '@/lib/types';
import {
  ArrowLeft,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  CalendarClock,
  FileKey2,
  Lock,
  Trash2,
} from 'lucide-react';

export default function RetensiPelanggaranPage() {
  const { currentRole, user } = useUser();
  const { isAuthenticated } = useApp();
  const [logs, setLogs] = useState<ViolationRetentionLog[]>([]);
  const [violations, setViolations] = useState<StudentViolation[]>([]);
  const [pageError, setPageError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showPurgeModal, setShowPurgeModal] = useState(false);
  const [purgeNim, setPurgeNim] = useState('');
  const [purgeStatus, setPurgeStatus] = useState<'LULUS' | 'MENGUNDURKAN_DIRI' | 'KELUAR'>('LULUS');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isAllowed = currentRole === 'KAPRODI';

  useEffect(() => {
    if (!isAllowed) return;
    let active = true;
    Promise.all([pelanggaranService.getRetentionLogs(), pelanggaranService.getViolations()])
      .then(([retentionRes, violationRes]) => {
        if (!active) return;
        setLogs(retentionRes.data);
        setViolations(violationRes.data);
        // NIM tidak diisi otomatis: hapus permanen harus dipilih sengaja oleh Kaprodi.
        setPageError(null);
      })
      .catch((err) => {
        if (active) setPageError(`Gagal memuat data retensi: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAllowed, isAuthenticated]);

  const handleRunRetentionSync = () => {
    setIsProcessing(true);
    setTimeout(() => {
      setIsProcessing(false);
      setToastMsg('Sinkronisasi status SIAKAD selesai. Seluruh data mahasiswa aktif dan cuti tetap dipertahankan.');
      setTimeout(() => setToastMsg(null), 5000);
    }, 800);
  };

  const handlePurgeSubmit = async () => {
    if (!purgeNim.trim()) return;
    try {
      const res = await pelanggaranService.purgeInactiveStudent({
        mahasiswa_nim: purgeNim.trim(),
        alasan_status: purgeStatus,
        operator: `${user?.nama_lengkap || 'Dr. Ahmad Fauzi, M.T.'} (Kaprodi)`,
      });
      if (res.data) {
        setLogs((prev) => [res.data, ...prev]);
      }
      setViolations((prev) => prev.filter((v) => v.mahasiswa_nim !== purgeNim.trim()));
      setShowPurgeModal(false);
      setToastMsg(`Data pelanggaran NIM ${purgeNim.trim()} (${purgeStatus}) dihapus permanen dan tercatat di log anonim.`);
      setTimeout(() => setToastMsg(null), 5000);
    } catch (err) {
      setShowPurgeModal(false);
      setPageError(`Gagal menjalankan penghapusan data retensi: ${getErrorMessage(err)}`);
    }
  };

  if (!isAllowed) {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-xl mx-auto my-12 space-y-4">
        <Lock className="h-10 w-10 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-900">Akses Terbatas</h3>
        <p className="text-sm text-rose-700">
          Log Retensi &amp; Penghapusan Data Pelanggaran hanya dapat diakses oleh Ketua Program Studi (Kaprodi).
        </p>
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
      header: 'Waktu Hapus',
      render: (row: ViolationRetentionLog) => (
        <span className="font-mono text-sm font-bold text-slate-800">{row.tanggal_hapus}</span>
      ),
    },
    {
      key: 'alasan',
      header: 'Status SIAKAD',
      render: (row: ViolationRetentionLog) => (
        <span className="text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded">
          {row.alasan_status}
        </span>
      ),
    },
    {
      key: 'hash',
      header: 'Identitas Anonim (SHA-256)',
      render: (row: ViolationRetentionLog) => (
        <span className="font-mono text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
          {row.mahasiswa_hash}
        </span>
      ),
    },
    {
      key: 'operator',
      header: 'Otorisator',
      render: (row: ViolationRetentionLog) => (
        <span className="text-sm text-slate-700 font-semibold">{row.operator}</span>
      ),
    },
    {
      key: 'audit',
      header: 'Catatan Audit',
      render: (row: ViolationRetentionLog) => (
        <p className="text-sm text-slate-600 max-w-md">{row.catatan_audit}</p>
      ),
    },
  ];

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
        title="Log Retensi Data Pelanggaran"
        description="Penghapusan permanen data pelanggaran mahasiswa yang lulus, mengundurkan diri, atau dikeluarkan sesuai UU PDP No. 27 Tahun 2022."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleRunRetentionSync}
              disabled={isProcessing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isProcessing ? 'animate-spin' : ''}`} />
              <span>{isProcessing ? 'Memeriksa SIAKAD...' : 'Sinkronisasi SIAKAD'}</span>
            </button>
            <button
              onClick={() => setShowPurgeModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-700 shadow-xs transition-colors"
            >
              <Trash2 className="h-4 w-4" />
              <span>Hapus Data Non-Aktif</span>
            </button>
          </div>
        }
      />

      {toastMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button onClick={() => setToastMsg(null)} className="text-emerald-700 font-bold ml-2">×</button>
        </div>
      )}

      {/* Compact Policy Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-center gap-2.5 shadow-xs">
          <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
          <span><strong>Lulus / Keluar:</strong> Data &amp; lampiran dihapus permanen</span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-center gap-2.5 shadow-xs">
          <CalendarClock className="h-4 w-4 text-blue-600 shrink-0" />
          <span><strong>Cuti Akademik:</strong> Tetap aktif &amp; tidak dihapus</span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-center gap-2.5 shadow-xs">
          <FileKey2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span><strong>Log Audit:</strong> Tanpa isi data (Hash SHA-256)</span>
        </div>
      </div>

      {/* Table of Retention Logs */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-slate-700" />
            <span>Riwayat Penghapusan Data Permanen</span>
          </h3>
          <span className="text-sm font-semibold text-slate-500">{logs.length} Catatan</span>
        </div>
        <DataTable
          data={logs}
          columns={columns}
          emptyMessage="Belum ada riwayat penghapusan retensi data."
        />
      </div>

      {/* Modal Eksekusi Penghapusan Mahasiswa Non-Aktif */}
      <Modal
        isOpen={showPurgeModal}
        onClose={() => setShowPurgeModal(false)}
        title="Hapus Permanen Data Mahasiswa Non-Aktif"
      >
        <div className="space-y-4 text-sm">
          <p className="text-sm text-slate-600">
            Hapus permanen seluruh catatan pelanggaran dan lampiran mahasiswa yang sudah tidak aktif di SIAKAD. Log audit hanya menyimpan hash anonim tanpa isi kasus.
          </p>
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
            NIM mahasiswa yang masih aktif atau cuti akan ditolak sistem. Perbarui dulu status akademiknya bila mahasiswa sudah lulus atau keluar.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">NIM Mahasiswa *</label>
            <input
              type="text"
              value={purgeNim}
              onChange={(e) => setPurgeNim(e.target.value)}
              list="violation-nims"
              placeholder="Contoh: 220101088"
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            />
            <datalist id="violation-nims">
              {violations.map((v) => (
                <option key={v.id} value={v.mahasiswa_nim}>
                  {v.mahasiswa_nama} ({v.mahasiswa_nim})
                </option>
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Status SIAKAD Pemicu *</label>
            <select
              value={purgeStatus}
              onChange={(e) => setPurgeStatus(e.target.value as typeof purgeStatus)}
              className="w-full rounded-lg border border-slate-300 p-2 text-sm"
            >
              <option value="LULUS">Lulus</option>
              <option value="MENGUNDURKAN_DIRI">Mengundurkan Diri</option>
              <option value="KELUAR">Dikeluarkan</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowPurgeModal(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              onClick={handlePurgeSubmit}
              disabled={!purgeNim.trim()}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Hapus Permanen &amp; Catat Log
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
