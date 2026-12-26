'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AlertCircle, BarChart3, GitBranch, History, Receipt } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import type { RkaVersion } from '@/lib/types';
import { getStatusLabel } from '@/lib/utils';

export function RkaNotFoundState({ tahun }: { tahun: string }) {
  return (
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
  );
}

/** Pintasan dari rincian RKA ke pemantauan serapan dan pencatatan realisasinya. */
export function RkaMonitoringLinks({ tahun }: { tahun: string | number }) {
  return (
    <>
      <Link href={`/dashboard/rka/${tahun}/serapan`} className="btn-secondary text-xs px-3 py-2">
        <BarChart3 size={14} aria-hidden="true" /> Pantau Serapan
      </Link>
      <Link href={`/dashboard/rka/${tahun}/realisasi`} className="btn-secondary text-xs px-3 py-2">
        <Receipt size={14} aria-hidden="true" /> Catat Realisasi
      </Link>
    </>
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
    <div className="w-full sm:w-auto">
      <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
        {/* Di HP pemilih versi selebar layar; teks opsi yang panjang terpotong, tidak meluber. */}
        <label
          title="Setiap revisi RKA disimpan sebagai versi baru. Pilih versi untuk melihat isinya."
          className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs w-full sm:w-auto min-w-0"
        >
          <GitBranch size={13} className="text-blue-600 shrink-0" />
          <span className="text-slate-500 font-medium shrink-0">Versi:</span>
          <select
            value={selectedVersionNumber ?? 1}
            onChange={(e) => onSelectVersion(Number(e.target.value))}
            className="min-w-0 flex-1 sm:flex-none truncate bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.nomor_versi}>
                v{v.nomor_versi} — {getStatusLabel(v.status)}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={onOpenHistory}
          className="btn-secondary text-xs px-3 py-1.5 inline-flex items-center justify-center gap-1.5 w-full sm:w-auto"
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
