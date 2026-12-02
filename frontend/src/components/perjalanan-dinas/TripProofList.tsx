'use client';

import { useState } from 'react';
import { ExternalLink, FileText, Upload } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { tripService } from '@/lib/api/services/trip.service';
import type { BusinessTrip } from '@/lib/types';
import { getStatusLabel } from '@/lib/utils';
import {
  TRIP_DOC_CATEGORIES,
  TRIP_DOC_CATEGORY_LABELS,
} from '@/components/perjalanan-dinas/TripDocumentUploadSection';

interface TripProofListProps {
  tripId?: string;
  proofs?: BusinessTrip['proofs'];
  canUpload?: boolean;
  onUploaded?: () => void;
}

export default function TripProofList({
  tripId,
  proofs,
  canUpload = false,
  onUploaded,
}: TripProofListProps) {
  const [error, setError] = useState('');
  const [kategori, setKategori] = useState<string>('DOKUMEN_PENDUKUNG');
  const [uploading, setUploading] = useState(false);

  if (!proofs?.length && !canUpload) return null;

  async function download(attachmentId: string) {
    setError('');
    try {
      const res = await apiClient.get<{ url: string }>(
        '/attachments/' + encodeURIComponent(attachmentId) + '/url'
      );
      const baseOrigin =
        typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8080';
      const link = document.createElement('a');
      link.href = new URL(res.data.url, baseOrigin).href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
    } catch {
      setError('Bukti belum tersedia atau akses berkas ditolak.');
    }
  }

  async function handleQuickUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !tripId) return;
    setError('');
    setUploading(true);
    try {
      await tripService.uploadProof(tripId, file, kategori);
      onUploaded?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal mengunggah dokumen perjalanan.';
      setError(message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Dokumen &amp; Bukti Perjalanan</h2>
          <p className="text-xs text-slate-500">
            Surat undangan, surat tugas, dokumen pendukung, maupun bukti pengeluaran perjalanan dinas.
          </p>
        </div>

        {canUpload && tripId && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Pilih kategori dokumen"
              value={kategori}
              onChange={(e) => setKategori(e.target.value)}
              disabled={uploading}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700"
            >
              {TRIP_DOC_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
            <label className="btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload size={13} aria-hidden="true" />
              <span>{uploading ? 'Mengunggah...' : 'Tambah Dokumen'}</span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx"
                disabled={uploading}
                onChange={handleQuickUpload}
                className="hidden"
              />
            </label>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      {proofs && proofs.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden bg-white">
          {proofs.map((proof, idx) => (
            <li
              key={proof.id || `${proof.kategori}-${idx}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText size={16} className="text-blue-600 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                    {TRIP_DOC_CATEGORY_LABELS[proof.kategori] || getStatusLabel(proof.kategori)}
                  </span>
                  <span className="text-sm font-medium text-slate-800 truncate block">
                    {proof.file_name || 'Dokumen Bukti'}
                  </span>
                </div>
              </div>
              {proof.file_url && (
                <button
                  type="button"
                  className="btn-secondary text-xs px-3 py-1.5 w-full sm:w-auto shrink-0"
                  onClick={() => void download(proof.file_url!)}
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span>Buka Berkas</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-400 rounded-xl border border-dashed border-slate-200 p-4 text-center">
          Belum ada dokumen pendukung atau bukti yang diunggah.
        </p>
      )}
    </section>
  );
}
