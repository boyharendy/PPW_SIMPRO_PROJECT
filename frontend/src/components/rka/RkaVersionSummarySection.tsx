'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, GitBranch, History } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import type { RkaVersion } from '@/lib/types';
import { formatRupiah, getStatusLabel } from '@/lib/utils';

export function RkaNotFoundState({ tahun }: { tahun: string }) {
  return (
    <div className="space-y-4">
      <Link
        href="/dashboard/rka"
        className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium"
      >
        <ArrowLeft size={14} /> Kembali ke Daftar Dokumen RKA
      </Link>
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <AlertCircle className="mx-auto text-amber-500" size={32} />
        <h2 className="text-lg font-bold text-slate-800">Dokumen RKA TA {tahun} Tidak Ditemukan</h2>
        <p className="text-xs text-slate-500">
          Dokumen RKA untuk tahun anggaran ini belum dibuat atau telah dihapus.
        </p>
        <Link href="/dashboard/rka" className="btn-primary text-xs px-4 py-2 inline-flex">
          Kembali ke Daftar RKA
        </Link>
      </div>
    </div>
  );
}

interface RkaVersionToolbarProps {
  versions: RkaVersion[];
  selectedVersionNumber?: number;
  onSelectVersion: (num: number) => void;
  onOpenHistory: () => void;
}

export function RkaVersionToolbar({
  versions,
  selectedVersionNumber,
  onSelectVersion,
  onOpenHistory,
}: RkaVersionToolbarProps) {
  return (
    <div className="flex items-center justify-between flex-wrap gap-2">
      <Link
        href="/dashboard/rka"
        className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium"
      >
        <ArrowLeft size={14} /> Kembali ke Daftar Dokumen RKA
      </Link>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
          <GitBranch size={13} className="text-blue-600" />
          <span className="text-slate-500 font-medium">Versi:</span>
          <select
            value={selectedVersionNumber ?? 1}
            onChange={(e) => onSelectVersion(Number(e.target.value))}
            className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.nomor_versi}>
                v{v.nomor_versi} — {getStatusLabel(v.status)} ({formatRupiah(v.total_anggaran)})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenHistory}
          className="btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
        >
          <History size={14} /> Riwayat Versi &amp; Audit Log
        </button>
      </div>
    </div>
  );
}

interface RkaVersionSummarySectionProps {
  versions: RkaVersion[];
  selectedVersionNumber?: number;
  onSelectVersion: (num: number) => void;
  onOpenHistory: () => void;
  isKaprodi: boolean;
  tahunAnggaran: number;
  revisionModalOpen: boolean;
  onCloseRevisionModal: () => void;
  onSubmitRevision: (alasan: string) => Promise<void>;
}

export default function RkaVersionSummarySection({
  isKaprodi,
  tahunAnggaran,
  revisionModalOpen,
  onCloseRevisionModal,
  onSubmitRevision,
}: RkaVersionSummarySectionProps) {
  const [alasanRevisi, setAlasanRevisi] = useState('');
  const [prevModalOpen, setPrevModalOpen] = useState(revisionModalOpen);

  if (revisionModalOpen !== prevModalOpen) {
    setPrevModalOpen(revisionModalOpen);
    if (revisionModalOpen) setAlasanRevisi('');
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alasanRevisi.trim()) return;
    await onSubmitRevision(alasanRevisi.trim());
  };

  if (!isKaprodi) return null;

  return (
    <Modal
      open={revisionModalOpen}
      onClose={onCloseRevisionModal}
      title={`Buat Revisi RKA TA ${tahunAnggaran}`}
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div>
          <label className="font-semibold text-slate-700 block mb-1.5">
            Alasan / Justifikasi Revisi *
          </label>
          <textarea
            rows={3}
            value={alasanRevisi}
            onChange={(e) => setAlasanRevisi(e.target.value)}
            placeholder="Contoh: Pergeseran pagu perjalanan dinas & penambahan alokasi lab..."
            className="input-field text-xs resize-none"
            required
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCloseRevisionModal}
            className="btn-secondary text-xs px-4 py-2"
          >
            Batal
          </button>
          <button type="submit" className="btn-primary text-xs px-4 py-2">
            Buka Draf Revisi
          </button>
        </div>
      </form>
    </Modal>
  );
}
