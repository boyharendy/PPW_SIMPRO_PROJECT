'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';
import StatCard from '@/components/ui/StatCard';
import Modal from '@/components/ui/Modal';
import SanctionDetailModal from '@/components/pelanggaran/SanctionDetailModal';
import { useUser } from '@/lib/context';
import { pelanggaranService } from '@/lib/api';
import { mockSanctionActivityLogs, mockStudentViolations } from '@/lib/mock-data';
import type { SanctionActivityLog, StudentViolation } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  FileText,
  Eye,
  Lock,
  RefreshCw,
} from 'lucide-react';

export default function VerifikasiSanksiPage() {
  const { currentRole, user } = useUser();
  const [logs, setLogs] = useState<SanctionActivityLog[]>(mockSanctionActivityLogs);
  const [violations, setViolations] = useState<StudentViolation[]>(mockStudentViolations);
  const [selectedLog, setSelectedLog] = useState<SanctionActivityLog | null>(null);
  const [detailLog, setDetailLog] = useState<SanctionActivityLog | null>(null);
  const [actionType, setActionType] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'MENUNGGU' | 'TERVERIFIKASI' | 'DITOLAK'>('ALL');

  const canDecide =
    currentRole === 'KAPRODI' ||
    currentRole === 'DOSEN_VERIFIKATOR' ||
    currentRole === 'DOSEN_WALI';
  const isPageAllowed = canDecide || currentRole === 'DOSEN';

  useEffect(() => {
    if (!isPageAllowed) return;
    pelanggaranService
      .getSanctionLogs()
      .then((res) => {
        if (res.data && Array.isArray(res.data) && res.data.length > 0) setLogs(res.data);
      })
      .catch(() => {});
    pelanggaranService
      .getViolations()
      .then((res) => {
        if (res.data && Array.isArray(res.data) && res.data.length > 0) setViolations(res.data);
      })
      .catch(() => {});
  }, [isPageAllowed]);

  const pending = logs.filter((l) => l.status === 'MENUNGGU');
  const verified = logs.filter((l) => l.status === 'TERVERIFIKASI');
  const rejected = logs.filter((l) => l.status === 'DITOLAK');
  const filteredLogs = statusFilter === 'ALL' ? logs : logs.filter((l) => l.status === statusFilter);

  const openDecisionModal = (log: SanctionActivityLog, mode: 'APPROVE' | 'REJECT') => {
    setDetailLog(null);
    setSelectedLog(log);
    setActionType(mode);
    setFormError(null);
    setNotes(
      mode === 'APPROVE'
        ? log.catatan_verifikator || 'Pelaksanaan sanksi sosial telah terkonfirmasi dengan baik.'
        : log.status === 'DITOLAK' && log.catatan_verifikator
          ? log.catatan_verifikator
          : ''
    );
  };

  const handleDecision = () => {
    if (!selectedLog) return;
    const isApprove = actionType === 'APPROVE';
    if (!isApprove && !notes.trim()) {
      setFormError('Catatan alasan penolakan wajib diisi.');
      return;
    }

    const decisionStatus = isApprove ? 'TERVERIFIKASI' : 'DITOLAK';
    const decisionNote = notes.trim() || 'Kegiatan sanksi sosial telah diverifikasi sah.';
    const verifierName = user?.nama_lengkap || 'Dr. Eng. Hendra Wijaya, M.Sc.';

    const nextLogs = logs.map((l) =>
      l.id === selectedLog.id
        ? {
            ...l,
            status: decisionStatus as SanctionActivityLog['status'],
            catatan_verifikator: decisionNote,
            diverifikasi_oleh: verifierName,
            diverifikasi_at: new Date().toISOString(),
          }
        : l
    );
    setLogs(nextLogs);

    const totalVerified = nextLogs
      .filter((l) => l.violation_id === selectedLog.violation_id && l.status === 'TERVERIFIKASI')
      .reduce((sum, l) => sum + l.durasi_jam, 0);
    setViolations((prev) =>
      prev.map((v) =>
        v.id === selectedLog.violation_id
          ? {
              ...v,
              jam_sanksi_terpenuhi: totalVerified,
              status_sanksi: totalVerified >= v.total_jam_sanksi && v.total_jam_sanksi > 0 ? 'SELESAI' : 'DALAM_PROSES',
            }
          : v
      )
    );

    void pelanggaranService.verifySanctionLog(selectedLog.id, {
      status: decisionStatus,
      catatan_verifikator: decisionNote,
      verifikator_nama: verifierName,
    });

    if (isApprove) {
      setToastMessage(`Entri sanksi (${selectedLog.durasi_jam} jam) milik ${selectedLog.mahasiswa_nama} diverifikasi. Jam terpenuhi diperbarui otomatis.`);
    } else {
      setToastMessage(`Entri sanksi milik ${selectedLog.mahasiswa_nama} ditolak dengan catatan dan tidak dihitung.`);
    }

    setTimeout(() => setToastMessage(null), 5000);
    setSelectedLog(null);
    setNotes('');
    setFormError(null);
  };

  if (!isPageAllowed) {
    return (
      <div className="p-8 rounded-xl border border-rose-200 bg-rose-50 text-center max-w-xl mx-auto my-12 space-y-4">
        <Lock className="h-10 w-10 text-rose-500 mx-auto" />
        <h3 className="text-lg font-bold text-rose-900">Akses Terbatas</h3>
        <p className="text-xs sm:text-sm text-rose-700">
          Halaman verifikasi sanksi hanya dapat diakses oleh Dosen Verifikator, Dosen Wali, dan Kaprodi.
        </p>
        <Link
          href={currentRole === 'MAHASISWA' ? '/dashboard/pelanggaran/sanksi-saya' : '/dashboard'}
          className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100/50"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{currentRole === 'MAHASISWA' ? 'Buka Sanksi Sosial Saya' : 'Kembali ke Dashboard'}</span>
        </Link>
      </div>
    );
  }

  const columns = [
    {
      key: 'mahasiswa',
      header: 'Mahasiswa',
      render: (row: SanctionActivityLog) => {
        const linked = violations.find((v) => v.id === row.violation_id);
        return (
          <div className="space-y-0.5">
            <span className="font-bold text-slate-800 text-xs sm:text-sm">{row.mahasiswa_nama}</span>
            <p className="text-[11px] text-slate-500 font-mono">NIM: {row.mahasiswa_nim}</p>
            {linked && (
              <p className="text-[10px] text-slate-500 line-clamp-1 max-w-[200px]" title={linked.judul_kasus}>
                Kasus: {linked.judul_kasus} ({linked.jam_sanksi_terpenuhi}/{linked.total_jam_sanksi} Jam)
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'waktu',
      header: 'Tanggal & Durasi',
      render: (row: SanctionActivityLog) => (
        <div className="space-y-0.5">
          <span className="text-xs font-semibold text-slate-800">{formatDate(row.tanggal)}</span>
          <p className="text-[11px] font-bold text-blue-700">{row.durasi_jam} Jam Sanksi</p>
        </div>
      ),
    },
    {
      key: 'lokasi',
      header: 'Lokasi & Uraian Aktivitas',
      render: (row: SanctionActivityLog) => (
        <div className="space-y-1 max-w-sm">
          <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
            {row.lokasi}
          </span>
          <p className="text-xs text-slate-700 line-clamp-2">{row.uraian_kegiatan}</p>
          {row.catatan_verifikator && (
            <p className={`text-[10px] truncate ${row.status === 'DITOLAK' ? 'text-rose-700' : 'text-emerald-700'}`}>
              Catatan: {row.catatan_verifikator}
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
            className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1 font-semibold"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Lihat Lampiran</span>
          </button>
        ) : (
          <span className="text-xs text-slate-400">Tidak ada</span>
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
      header: 'Aksi',
      render: (row: SanctionActivityLog) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => setDetailLog(row)}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1"
            title="Lihat detail & bukti pelaksanaan"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Detail</span>
          </button>
          {canDecide && row.status === 'MENUNGGU' && (
            <>
              <button
                onClick={() => openDecisionModal(row, 'APPROVE')}
                className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold inline-flex items-center gap-1"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Verifikasi</span>
              </button>
              <button
                onClick={() => openDecisionModal(row, 'REJECT')}
                className="p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-semibold inline-flex items-center gap-1"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>Tolak</span>
              </button>
            </>
          )}
          {canDecide && row.status !== 'MENUNGGU' && (
            <button
              onClick={() => openDecisionModal(row, row.status === 'TERVERIFIKASI' ? 'REJECT' : 'APPROVE')}
              className="p-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold inline-flex items-center gap-1"
              title="Ubah keputusan verifikasi"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Ubah Status</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
        <Link href="/dashboard/pelanggaran" className="hover:text-blue-600 flex items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Kembali ke Data Pelanggaran</span>
        </Link>
      </div>

      <PageHeader
        title="Verifikasi Pelaksanaan Sanksi Sosial"
        description="Tinjau detail dan bukti pelaksanaan sanksi mahasiswa sebelum menyetujui atau menolak laporan."
      />

      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-emerald-600 font-bold ml-2">×</button>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Menunggu Verifikasi"
          value={pending.length.toString()}
          description="Laporan kegiatan masuk"
          color="amber"
          icon="Clock"
        />
        <StatCard
          title="Terverifikasi"
          value={verified.length.toString()}
          description="Jam sanksi resmi terhitung"
          color="emerald"
          icon="CheckCircle2"
        />
        <StatCard
          title="Ditolak"
          value={rejected.length.toString()}
          description="Perlu perbaikan atau ulang"
          color="rose"
          icon="AlertTriangle"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">Daftar Pengajuan Pelaksanaan Sanksi</h3>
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
          data={filteredLogs}
          columns={columns}
          emptyMessage="Tidak ada pengajuan pelaksanaan sanksi untuk kategori ini."
        />
      </div>

      {/* Modal Detail & Lampiran */}
      <SanctionDetailModal
        log={detailLog}
        onClose={() => setDetailLog(null)}
        canVerify={canDecide}
        onApprove={(log) => openDecisionModal(log, 'APPROVE')}
        onReject={(log) => openDecisionModal(log, 'REJECT')}
      />

      {/* Modal Keputusan Verifikasi / Ubah Status */}
      {selectedLog && (
        <Modal
          isOpen={!!selectedLog}
          onClose={() => setSelectedLog(null)}
          title={actionType === 'APPROVE' ? 'Konfirmasi Verifikasi Jam Sanksi' : 'Tolak Laporan Sanksi'}
        >
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <p className="font-bold text-slate-800">{selectedLog.mahasiswa_nama} ({selectedLog.mahasiswa_nim})</p>
              <p className="text-slate-600 text-xs">
                Tanggal: {formatDate(selectedLog.tanggal)} • Beban: {selectedLog.durasi_jam} Jam di {selectedLog.lokasi}
              </p>
              <p className="text-slate-600 text-xs">Aktivitas: {selectedLog.uraian_kegiatan}</p>
            </div>

            {canDecide && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActionType('APPROVE');
                    setFormError(null);
                  }}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    actionType === 'APPROVE'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Setujui (Terverifikasi)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionType('REJECT');
                    setFormError(null);
                  }}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    actionType === 'REJECT'
                      ? 'bg-rose-50 border-rose-500 text-rose-800'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Tolak (Dengan Catatan)
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {actionType === 'APPROVE' ? 'Catatan Verifikator' : 'Alasan Penolakan *'}
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={actionType === 'APPROVE' ? 'Catatan verifikasi...' : 'Wajib isi alasan penolakan...'}
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
              {formError && <p className="text-[11px] text-rose-600 font-semibold mt-1">{formError}</p>}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                onClick={handleDecision}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold ${
                  actionType === 'APPROVE' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {actionType === 'APPROVE' ? 'Simpan Verifikasi' : 'Tolak Pengajuan'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
