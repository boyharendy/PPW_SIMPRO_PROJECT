'use client';

import React, { useState } from 'react';
import { FileText, Paperclip, Trash2, Upload } from 'lucide-react';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import type { BusinessTrip } from '@/lib/types';

export const TRIP_DOC_CATEGORIES = [
  { value: 'SURAT_UNDANGAN', label: 'Surat Undangan' },
  { value: 'SURAT_TUGAS', label: 'Surat Tugas' },
  { value: 'DOKUMEN_PENDUKUNG', label: 'Dokumen Pendukung' },
  { value: 'TIKET', label: 'Tiket / Transportasi' },
  { value: 'BUKTI_PENGINAPAN', label: 'Bukti Penginapan' },
  { value: 'KUITANSI', label: 'Kuitansi / Rincian Biaya' },
] as const;

export const TRIP_DOC_CATEGORY_LABELS: Record<string, string> = {
  SURAT_UNDANGAN: 'Surat Undangan',
  SURAT_TUGAS: 'Surat Tugas',
  DOKUMEN_PENDUKUNG: 'Dokumen Pendukung',
  TIKET: 'Tiket / Transportasi',
  BUKTI_PENGINAPAN: 'Bukti Penginapan',
  KUITANSI: 'Kuitansi',
  FOTO_KEGIATAN: 'Foto Kegiatan',
  LAPORAN: 'Laporan Perjalanan',
};

export interface QueuedTripDocument {
  id: string;
  file: File;
  kategori: string;
}

interface TripDocumentUploadSectionProps {
  pendingDocs: QueuedTripDocument[];
  existingProofs?: BusinessTrip['proofs'];
  onAddDocs: (docs: QueuedTripDocument[]) => void;
  onRemoveDoc: (id: string) => void;
  onChangeDocCategory: (id: string, kategori: string) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function TripDocumentUploadSection({
  pendingDocs,
  existingProofs,
  onAddDocs,
  onRemoveDoc,
  onChangeDocCategory,
}: TripDocumentUploadSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('SURAT_UNDANGAN');

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    if (!picked.length) return;
    const timestamp = Date.now();
    onAddDocs(
      picked.map((file, idx) => ({
        id: `doc-${timestamp}-${idx}-${file.name}`,
        file,
        kategori: selectedCategory,
      }))
    );
    e.target.value = '';
  };

  return (
    <MotionCard
      index={1}
      interactive={false}
      className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <WordRevealHeading
            as="h2"
            text="Dokumen Pendukung Perjalanan"
            className="text-lg font-semibold text-slate-800"
          />
          <p className="text-xs text-slate-500 mt-0.5">
            Lampirkan surat undangan, surat tugas, atau berkas pendukung lainnya (PDF, JPG, PNG, DOCX, XLSX).
          </p>
        </div>
        <span className="text-xs text-slate-400">Opsional</span>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <select
          aria-label="Kategori dokumen perjalanan dinas"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:w-56"
        >
          {TRIP_DOC_CATEGORIES.map((cat) => (
            <option key={cat.value} value={cat.value}>
              {cat.label}
            </option>
          ))}
        </select>

        <label className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-blue-300 bg-blue-50/40 hover:bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer transition-colors">
          <Upload size={14} aria-hidden="true" />
          <span>Tambah Dokumen</span>
          <input
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx"
            onChange={handleFilePick}
            className="hidden"
          />
        </label>
      </div>

      {pendingDocs.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Siap Diunggah ({pendingDocs.length})
          </p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/40 overflow-hidden">
            {pendingDocs.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Paperclip size={14} className="text-blue-600 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 truncate block">{doc.file.name}</span>
                    <span className="text-[11px] text-slate-400">{formatFileSize(doc.file.size)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    aria-label={`Kategori ${doc.file.name}`}
                    value={doc.kategori}
                    onChange={(e) => onChangeDocCategory(doc.id, e.target.value)}
                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] text-slate-700"
                  >
                    {TRIP_DOC_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onRemoveDoc(doc.id)}
                    aria-label={`Hapus ${doc.file.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {existingProofs && existingProofs.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Dokumen Tersimpan ({existingProofs.length})
          </p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
            {existingProofs.map((proof, idx) => (
              <li
                key={proof.id || `${proof.kategori}-${idx}`}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileText size={14} className="text-emerald-600 shrink-0" aria-hidden="true" />
                  <span className="font-medium text-slate-800 truncate">{proof.file_name}</span>
                </div>
                <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full shrink-0">
                  {TRIP_DOC_CATEGORY_LABELS[proof.kategori] || proof.kategori}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </MotionCard>
  );
}
