'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  FileCheck,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Eye,
  DollarSign,
  Search,
  Filter,
  ShieldCheck,
  Building,
  UserCheck,
  ArrowRight,
  FileText,
  FileSpreadsheet,
} from 'lucide-react';
import { useApp, useUser } from '@/lib/context';
import { ROLE_LABELS } from '@/components/layout/Header';
import { himpunanService } from '@/lib/api';
import { getErrorMessage } from '@/lib/api/demo-mode';
import InlineAlert from '@/components/ui/InlineAlert';
import EvidenceAttachment from '@/components/ui/EvidenceAttachment';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import {
  HimpunanProker,
  HimpunanProposal,
  HimpunanLpj,
} from '@/lib/types';
import { formatRupiah, formatDateShort, formatDateTime } from '@/lib/utils';

export default function HimpunanVerifikasiPage() {
  const { currentRole, user } = useUser();
  const [activeTab, setActiveTab] = useState<'PROPOSAL' | 'LPJ'>('PROPOSAL');

  const { isAuthenticated } = useApp();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prokers, setProkers] = useState<HimpunanProker[]>([]);
  const [proposals, setProposals] = useState<HimpunanProposal[]>([]);
  const [lpjs, setLpjs] = useState<HimpunanLpj[]>([]);

  // Modal State for Review
  const [selectedProposalForReview, setSelectedProposalForReview] = useState<HimpunanProposal | null>(null);
  const [selectedLpjForReview, setSelectedLpjForReview] = useState<HimpunanLpj | null>(null);

  const [reviewNote, setReviewNote] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSuccessToast, setIsSuccessToast] = useState<string | null>(null);

  // Role detection
  const isKaprodi = currentRole === 'KAPRODI';

  useEffect(() => {
    let active = true;
    Promise.all([
      himpunanService.getProkers(),
      himpunanService.getProposals(),
      himpunanService.getLpjs(),
    ])
      .then(([prRes, pRes, lRes]) => {
        if (!active) return;
        setProkers(Array.isArray(prRes.data) ? prRes.data : []);
        setProposals(Array.isArray(pRes.data) ? pRes.data : []);
        setLpjs(Array.isArray(lRes.data) ? lRes.data : []);
        setLoadError(null);
      })
      .catch((err) => {
        if (active) setLoadError(`Gagal memuat antrean verifikasi: ${getErrorMessage(err)}`);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  // Handle Proposal Review Action
  const handleReviewProposal = async (action: 'APPROVE' | 'REVISE' | 'REJECT') => {
    if (!selectedProposalForReview) return;
    setReviewError(null);

    if ((action === 'REVISE' || action === 'REJECT') && !reviewNote.trim()) {
      setReviewError('Catatan verifikasi wajib diisi bila meminta revisi atau menolak pengajuan.');
      return;
    }

    const actorName = user.nama_lengkap ? `${user.nama_lengkap} (Kaprodi)` : 'Dr. Ahmad Fauzi, M.T. (Kaprodi)';
    const res = await himpunanService.verifyProposalByKaprodi(selectedProposalForReview.id, {
      action,
      catatan: reviewNote,
      kaprodi_nama: actorName,
    }).catch((err) => {
      setReviewError(`Gagal menyimpan keputusan: ${getErrorMessage(err)}`);
      return null;
    });
    if (!res) return;

    const [freshProkers, freshProposals] = await Promise.all([
      himpunanService.getProkers(),
      himpunanService.getProposals(),
    ]).catch(() => [null, null] as const);
    if (freshProkers?.data) setProkers(freshProkers.data);
    if (freshProposals?.data) {
      setProposals(freshProposals.data);
    } else if (res.data) {
      setProposals((prev) => prev.map((p) => (p.id === selectedProposalForReview.id ? res.data! : p)));
    }

    const nextStatus = res.data?.status || (action === 'APPROVE' ? 'DISETUJUI' : action === 'REVISE' ? 'PERLU_REVISI' : 'DITOLAK');
    setSelectedProposalForReview(null);
    setReviewNote('');
    setIsSuccessToast(`Proposal "${selectedProposalForReview.proker_nama}" berhasil diperbarui ke status: ${nextStatus}`);
    setTimeout(() => setIsSuccessToast(null), 5000);
  };

  // Handle LPJ Review Action
  const handleReviewLpj = async (action: 'APPROVE' | 'REVISE' | 'REJECT') => {
    if (!selectedLpjForReview) return;
    setReviewError(null);

    if ((action === 'REVISE' || action === 'REJECT') && !reviewNote.trim()) {
      setReviewError('Catatan verifikasi wajib diisi bila meminta revisi atau menolak pengajuan.');
      return;
    }

    const actorName = user.nama_lengkap ? `${user.nama_lengkap} (Kaprodi)` : 'Dr. Ahmad Fauzi, M.T. (Kaprodi)';
    const res = await himpunanService.verifyLpjByKaprodi(selectedLpjForReview.id, {
      action,
      catatan: reviewNote,
      kaprodi_nama: actorName,
    }).catch((err) => {
      setReviewError(`Gagal menyimpan keputusan: ${getErrorMessage(err)}`);
      return null;
    });
    if (!res) return;

    const [freshProkers, freshLpjs] = await Promise.all([
      himpunanService.getProkers(),
      himpunanService.getLpjs(),
    ]).catch(() => [null, null] as const);
    if (freshProkers?.data) setProkers(freshProkers.data);
    if (freshLpjs?.data) {
      setLpjs(freshLpjs.data);
    } else if (res.data) {
      setLpjs((prev) => prev.map((l) => (l.id === selectedLpjForReview.id ? res.data! : l)));
    }

    const nextStatus = res.data?.status || (action === 'APPROVE' ? 'DISETUJUI' : action === 'REVISE' ? 'PERLU_REVISI' : 'DITOLAK');
    setSelectedLpjForReview(null);
    setReviewNote('');
    setIsSuccessToast(`LPJ "${selectedLpjForReview.proker_nama}" berhasil diperbarui ke status: ${nextStatus}`);
    setTimeout(() => setIsSuccessToast(null), 5000);
  };

  // Columns for Proposals Table
  const proposalColumns: DataTableColumn<HimpunanProposal>[] = [
    {
      key: 'proker_nama',
      header: 'Program Kerja & Pengajuan',
      render: (row) => (
        <div className="max-w-md py-1">
          <p className="font-semibold text-slate-900 text-sm leading-snug">{row.proker_nama}</p>
          <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
            <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
              {row.nomor_surat}
            </span>
            <span>&bull; Diajukan: {formatDateShort(row.tanggal_pengajuan)}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'total_anggaran_proposal',
      header: 'Pagu Proposal',
      render: (row) => (
        <div className="text-right whitespace-nowrap text-xs">
          <p className="font-bold text-slate-900">{formatRupiah(row.total_anggaran_proposal)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{row.anggaran_per_pos?.length || 0} Pos Anggaran</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Tahap & Status',
      render: (row) => (
        <div className="text-center whitespace-nowrap">
          <StatusBadge status={row.status} size="sm" />
          <span className="block text-[10px] text-slate-400 mt-1">
            {row.status === 'DIAJUKAN'
              ? 'Menunggu Persetujuan Kaprodi'
              : row.status === 'DISETUJUI'
              ? 'Disahkan oleh Kaprodi'
              : 'Perlu Revisi / Ditolak'}
          </span>
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
          <button
            onClick={() => {
              setSelectedProposalForReview(row);
              setReviewNote(row.catatan_kaprodi || row.catatan_pembina || '');
            }}
            className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors inline-flex items-center gap-1.5 shadow-xs"
          >
            <ShieldCheck className="h-4 w-4" />
            Tinjau &amp; Verifikasi
          </button>
        </div>
      ),
    },
  ];

  // Columns for LPJ Table
  const lpjColumns: DataTableColumn<HimpunanLpj>[] = [
    {
      key: 'proker_nama',
      header: 'Program Kerja & Pelaksanaan',
      render: (row) => (
        <div className="max-w-md py-1">
          <p className="font-semibold text-slate-900 text-sm leading-snug">{row.proker_nama}</p>
          <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
            <span>
              {formatDateShort(row.tanggal_pelaksanaan_mulai)} - {formatDateShort(row.tanggal_pelaksanaan_selesai)}
            </span>
            <span>&bull;</span>
            <span>{row.jumlah_peserta_realisasi} Peserta</span>
          </div>
        </div>
      ),
    },
    {
      key: 'total_biaya_realisasi',
      header: 'Realisasi Biaya Riil',
      render: (row) => (
        <div className="text-right whitespace-nowrap text-xs">
          <p className="font-bold text-slate-900">{formatRupiah(row.total_biaya_realisasi)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{row.bukti_kuitansi_count} Kuitansi Sah</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Tahap & Status',
      render: (row) => (
        <div className="text-center whitespace-nowrap">
          <StatusBadge status={row.status} size="sm" />
          <span className="block text-[10px] text-slate-400 mt-1">
            {row.status === 'DIAJUKAN'
              ? 'Menunggu Pengesahan Kaprodi'
              : row.status === 'DISETUJUI'
              ? 'LPJ Disahkan Kaprodi'
              : 'Perlu Revisi / Ditolak'}
          </span>
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
          <button
            onClick={() => {
              setSelectedLpjForReview(row);
              setReviewNote(row.catatan_kaprodi || row.catatan_pembina || '');
            }}
            className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors inline-flex items-center gap-1.5 shadow-xs"
          >
            <ShieldCheck className="h-4 w-4" />
            Tinjau LPJ
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <InlineAlert message={loadError} onDismiss={() => setLoadError(null)} />

      <PageHeader
        title="Verifikasi &amp; Pengesahan Proposal &amp; LPJ"
        description="Alur verifikasi dan pengesahan langsung oleh Ketua Program Studi (Kaprodi). Status mencakup Diajukan, Disetujui (Sah), Perlu Revisi, dan Ditolak dengan riwayat audit transparan."
        badge={
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 border border-slate-200">
            Peran Aktif: {ROLE_LABELS[currentRole] || currentRole}
          </span>
        }
      />

      {isSuccessToast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{isSuccessToast}</span>
          </div>
          <button onClick={() => setIsSuccessToast(null)} className="text-emerald-700 font-bold hover:underline">
            Tutup
          </button>
        </div>
      )}

      {/* Two-Stage Workflow Explanation Banner */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
          Siklus Otorisasi Program Kerja Himpunan:
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <span className="font-bold text-slate-800 block text-xs">1. Pengurus Himpunan</span>
            <p className="text-[11px] text-slate-500 mt-1">
              Mengisi proposal terstruktur atau mengunggah LPJ &amp; kuitansi sah.
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
            <span className="font-bold text-emerald-900 block text-xs">2. Ketua Program Studi (Kaprodi)</span>
            <p className="text-[11px] text-emerald-700 mt-1">
              Verifikasi kelayakan substansi, keselarasan rincian anggaran, alokasi dana prodi, dan pengesahan sah.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <span className="font-bold text-slate-800 block text-xs">3. Rekap &amp; Analisis Deviasi</span>
            <p className="text-[11px] text-slate-500 mt-1">
              Otomatis terhitung ke dalam analisis deviasi biaya/jadwal proker dan evaluasi akreditasi prodi.
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <div className="flex gap-4">
          <button
            onClick={() => setActiveTab('PROPOSAL')}
            className={`pb-3 text-xs font-bold transition-all border-b-2 inline-flex items-center gap-2 ${
              activeTab === 'PROPOSAL'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileText className="h-4 w-4" />
            Verifikasi Proposal Kegiatan ({proposals.length})
          </button>
          <button
            onClick={() => setActiveTab('LPJ')}
            className={`pb-3 text-xs font-bold transition-all border-b-2 inline-flex items-center gap-2 ${
              activeTab === 'LPJ'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Verifikasi LPJ &amp; Kuitansi ({lpjs.length})
          </button>
        </div>
      </div>

      {/* Tab 1: Proposals Table */}
      {activeTab === 'PROPOSAL' && (
        <DataTable
          columns={proposalColumns}
          data={proposals}
          emptyMessage="Tidak ada antrean proposal kegiatan"
        />
      )}

      {/* Tab 2: LPJ Table */}
      {activeTab === 'LPJ' && (
        <DataTable
          columns={lpjColumns}
          data={lpjs}
          emptyMessage="Tidak ada antrean LPJ kegiatan"
        />
      )}

      {/* Modal: Review Proposal */}
      {selectedProposalForReview && (
        <Modal
          open={Boolean(selectedProposalForReview)}
          onClose={() => setSelectedProposalForReview(null)}
          title={`Tinjauan Verifikasi Proposal: ${selectedProposalForReview.proker_nama}`}
          size="lg"
        >
          <div className="space-y-5 text-xs">
            {reviewError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{reviewError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <div>
                <span className="text-slate-400 block text-[10px] font-semibold uppercase">Nomor Surat</span>
                <span className="font-mono font-bold text-slate-800">{selectedProposalForReview.nomor_surat}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] font-semibold uppercase">Tgl Diajukan</span>
                <span className="font-semibold text-slate-800">
                  {formatDateShort(selectedProposalForReview.tanggal_pengajuan)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] font-semibold uppercase">Total Anggaran</span>
                <span className="font-bold text-blue-700">
                  {formatRupiah(selectedProposalForReview.total_anggaran_proposal)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] font-semibold uppercase">Tahap Review</span>
                <StatusBadge status={selectedProposalForReview.status} size="sm" />
              </div>
            </div>

            <div className="space-y-1.5">
              <h5 className="font-bold text-slate-900">Berkas Naskah Proposal:</h5>
              <EvidenceAttachment
                url={selectedProposalForReview.berkas_proposal_url}
                fileName="Naskah proposal"
                caption="Diunggah Pengurus Himpunan"
              />
            </div>

            {/* Structured Table */}
            <div>
              <h5 className="font-bold text-slate-900 mb-2">Pemeriksaan Rincian Pos Anggaran:</h5>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Pos Anggaran</th>
                      <th className="px-3 py-2">Kategori</th>
                      <th className="px-3 py-2 text-right">Rencana Proker</th>
                      <th className="px-3 py-2 text-right">Nominal Proposal</th>
                      <th className="px-3 py-2 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedProposalForReview.anggaran_per_pos.map((b) => {
                      const prop = b.anggaran_proposal || b.anggaran_rencana;
                      const diff = prop - b.anggaran_rencana;
                      return (
                        <tr key={b.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium text-slate-900">{b.pos_anggaran}</td>
                          <td className="px-3 py-2 text-slate-500 text-[11px]">{b.kategori}</td>
                          <td className="px-3 py-2 text-right text-slate-600">{formatRupiah(b.anggaran_rencana)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-slate-900">{formatRupiah(prop)}</td>
                          <td className="px-3 py-2 text-right font-medium">
                            <span className={diff > 0 ? 'text-amber-600' : diff < 0 ? 'text-emerald-600' : 'text-slate-400'}>
                              {diff > 0 ? `+${formatRupiah(diff)}` : diff < 0 ? formatRupiah(diff) : '0'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Previous Notes */}
            {(selectedProposalForReview.catatan_kaprodi || selectedProposalForReview.catatan_pembina) && (
              <div className="rounded-lg bg-blue-50/60 p-3 border border-blue-200 text-xs">
                <span className="font-semibold text-blue-900">Catatan Kaprodi:</span>
                <p className="mt-1 text-blue-800 italic">&quot;{selectedProposalForReview.catatan_kaprodi || selectedProposalForReview.catatan_pembina}&quot;</p>
              </div>
            )}

            {/* Riwayat Jejak Audit & Keputusan (NF-09) */}
            {selectedProposalForReview.audit_trail && selectedProposalForReview.audit_trail.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/70">
                <span className="font-bold text-slate-800 block mb-2 text-[11px] uppercase tracking-wider">
                  Riwayat Audit &amp; Keputusan Sebelumnya:
                </span>
                <div className="space-y-2">
                  {selectedProposalForReview.audit_trail.map((log) => (
                    <div key={log.id} className="p-2 rounded bg-white border border-slate-200 text-[11px]">
                      <div className="flex items-center justify-between font-semibold">
                        <span className="text-slate-800">{log.aktor} ({log.peran})</span>
                        <span className="text-slate-400 font-mono text-[10px]">{formatDateTime(log.waktu)}</span>
                      </div>
                      <div className="mt-1 text-slate-600">
                        <span className="font-medium text-blue-700">Aksi: {log.aksi}</span> &bull; 
                        <span className="italic ml-1">&quot;{log.catatan}&quot;</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Review Decision Form */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <label className="block font-semibold text-slate-800">
                Catatan Verifikasi Kaprodi:
              </label>
              <textarea
                rows={3}
                placeholder="Berikan arahan, koreksi mata anggaran, atau rekomendasi..."
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedProposalForReview(null)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewProposal('REJECT')}
                  className="rounded-lg bg-rose-50 px-3.5 py-2 font-semibold text-rose-700 hover:bg-rose-100 border border-rose-200 transition-colors"
                >
                  Tolak Pengajuan
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewProposal('REVISE')}
                  className="rounded-lg bg-amber-50 px-3.5 py-2 font-semibold text-amber-700 hover:bg-amber-100 border border-amber-200 transition-colors"
                >
                  Minta Revisi
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewProposal('APPROVE')}
                  className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 transition-colors shadow-xs"
                >
                  Setujui &amp; Sahkan Proposal (Kaprodi)
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Review LPJ */}
      {selectedLpjForReview && (
        <Modal
          open={Boolean(selectedLpjForReview)}
          onClose={() => setSelectedLpjForReview(null)}
          title={`Tinjauan Verifikasi LPJ: ${selectedLpjForReview.proker_nama}`}
          size="lg"
        >
          <div className="space-y-5 text-xs">
            {reviewError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{reviewError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <div>
                <span className="text-slate-400 block text-[10px] font-semibold uppercase">Realisasi Biaya</span>
                <span className="font-bold text-slate-800">
                  {formatRupiah(selectedLpjForReview.total_biaya_realisasi)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] font-semibold uppercase">Bukti Kuitansi</span>
                <span className="font-bold text-emerald-700">
                  {selectedLpjForReview.bukti_kuitansi_count} Berkas Sah
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] font-semibold uppercase">Keterlambatan</span>
                <span
                  className={`font-bold ${
                    selectedLpjForReview.hari_keterlambatan > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {selectedLpjForReview.hari_keterlambatan > 0
                    ? `+${selectedLpjForReview.hari_keterlambatan} Hari`
                    : 'Tepat Waktu'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] font-semibold uppercase">Status LPJ</span>
                <StatusBadge status={selectedLpjForReview.status} size="sm" />
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 bg-white">
              <span className="font-bold text-slate-900 block mb-1">Capaian Indikator Riil:</span>
              <p className="text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded border border-slate-100">
                {selectedLpjForReview.capaian_indikator}
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="font-bold text-slate-900 block">Berkas Bundel LPJ &amp; Dokumentasi:</span>
              <EvidenceAttachment
                url={selectedLpjForReview.berkas_lpj_url}
                fileName="Bundel LPJ"
                caption="Diunggah Pengurus Himpunan"
              />
            </div>

            {/* Hasil Analisis Kesesuaian Terintegrasi (UC-09 «include» UC-07 & BPMN) */}
            {(() => {
              const matchingProposal = proposals.find((p) => p.id === selectedLpjForReview.proposal_id || p.proker_id === selectedLpjForReview.proker_id);
              const matchingProker = prokers.find((p) => p.id === selectedLpjForReview.proker_id);
              const totalRencana = matchingProposal?.total_anggaran_proposal || matchingProker?.total_anggaran_rencana || selectedLpjForReview.total_biaya_realisasi;
              const diffNominal = selectedLpjForReview.total_biaya_realisasi - totalRencana;
              const diffPercent = totalRencana > 0 ? Number(((diffNominal / totalRencana) * 100).toFixed(1)) : 0;
              const isOverBudget = diffNominal > 0;

              return (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-indigo-950 flex items-center gap-1.5 text-xs">
                      <ShieldCheck className="h-4 w-4 text-indigo-600" />
                      Hasil Analisis Kesesuaian Anggaran &amp; Jadwal:
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      Math.abs(diffPercent) > 15
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : isOverBudget
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}>
                      {Math.abs(diffPercent) > 15 ? 'Deviasi Signifikan > 15%' : isOverBudget ? 'Melebihi Proposal' : 'Efisiensi / Sesuai'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-center bg-white p-2.5 rounded border border-indigo-100">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Rencana Proposal</span>
                      <span className="font-bold text-slate-800">{formatRupiah(totalRencana)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Realisasi LPJ</span>
                      <span className="font-bold text-slate-900">{formatRupiah(selectedLpjForReview.total_biaya_realisasi)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Selisih Anggaran</span>
                      <span className={`font-bold ${diffNominal > 0 ? 'text-amber-700' : diffNominal < 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                        {diffNominal > 0 ? `+${formatRupiah(diffNominal)}` : diffNominal < 0 ? formatRupiah(diffNominal) : 'Rp 0'} ({diffPercent > 0 ? `+${diffPercent}%` : `${diffPercent}%`})
                      </span>
                    </div>
                  </div>

                  {/* Pos Anggaran Realization Table */}
                  <div className="overflow-x-auto rounded border border-indigo-100 bg-white">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-indigo-50/50 text-indigo-900 font-semibold border-b border-indigo-100">
                        <tr>
                          <th className="px-2.5 py-1.5">Pos Anggaran</th>
                          <th className="px-2.5 py-1.5 text-right">Rencana</th>
                          <th className="px-2.5 py-1.5 text-right">Realisasi LPJ</th>
                          <th className="px-2.5 py-1.5 text-right">Selisih</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedLpjForReview.anggaran_per_pos.map((pos) => {
                          const plan = pos.anggaran_rencana;
                          const real = pos.realisasi_lpj || plan;
                          const itemDiff = real - plan;
                          return (
                            <tr key={pos.id}>
                              <td className="px-2.5 py-1.5 text-slate-800 font-medium">{pos.pos_anggaran}</td>
                              <td className="px-2.5 py-1.5 text-right text-slate-500">{formatRupiah(plan)}</td>
                              <td className="px-2.5 py-1.5 text-right font-semibold text-slate-900">{formatRupiah(real)}</td>
                              <td className="px-2.5 py-1.5 text-right font-medium">
                                <span className={itemDiff > 0 ? 'text-amber-600' : itemDiff < 0 ? 'text-emerald-600' : 'text-slate-400'}>
                                  {itemDiff > 0 ? `+${formatRupiah(itemDiff)}` : itemDiff < 0 ? formatRupiah(itemDiff) : '0'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Boundary Timer Alert (UC-14) */}
                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <span className="text-slate-600">
                      Tenggat LPJ (Batas 14 Hari Kalender): <strong>{formatDateShort(selectedLpjForReview.tenggat_pengumpulan)}</strong>
                    </span>
                    <span className={selectedLpjForReview.hari_keterlambatan > 0 ? 'text-rose-700 font-bold' : 'text-emerald-700 font-semibold'}>
                      {selectedLpjForReview.hari_keterlambatan > 0 ? `Batas Terlewati (+${selectedLpjForReview.hari_keterlambatan} Hari)` : 'Pengumpulan Tepat Waktu'}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Riwayat Jejak Audit & Keputusan (NF-09) */}
            {selectedLpjForReview.audit_trail && selectedLpjForReview.audit_trail.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/70">
                <span className="font-bold text-slate-800 block mb-2 text-[11px] uppercase tracking-wider">
                  Riwayat Audit &amp; Keputusan Sebelumnya:
                </span>
                <div className="space-y-2">
                  {selectedLpjForReview.audit_trail.map((log) => (
                    <div key={log.id} className="p-2 rounded bg-white border border-slate-200 text-[11px]">
                      <div className="flex items-center justify-between font-semibold">
                        <span className="text-slate-800">{log.aktor} ({log.peran})</span>
                        <span className="text-slate-400 font-mono text-[10px]">{formatDateTime(log.waktu)}</span>
                      </div>
                      <div className="mt-1 text-slate-600">
                        <span className="font-medium text-blue-700">Aksi: {log.aksi}</span> &bull; 
                        <span className="italic ml-1">&quot;{log.catatan}&quot;</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Review Decision Form */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <label className="block font-semibold text-slate-800">
                Catatan Verifikasi Kaprodi:
              </label>
              <textarea
                rows={3}
                placeholder="Berikan evaluasi terhadap kesesuaian kuitansi, bukti pelaksanaan, atau pengesahan LPJ..."
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedLpjForReview(null)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewLpj('REJECT')}
                  className="rounded-lg bg-rose-50 px-3.5 py-2 font-semibold text-rose-700 hover:bg-rose-100 border border-rose-200 transition-colors"
                >
                  Tolak LPJ
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewLpj('REVISE')}
                  className="rounded-lg bg-amber-50 px-3.5 py-2 font-semibold text-amber-700 hover:bg-amber-100 border border-amber-200 transition-colors"
                >
                  Minta Revisi
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewLpj('APPROVE')}
                  className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 transition-colors shadow-xs"
                >
                  Sahkan LPJ Resmi (Kaprodi)
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
