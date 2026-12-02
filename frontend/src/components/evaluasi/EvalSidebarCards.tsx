'use client';

import React from 'react';
import { CheckCircle2, MessageSquare, Plus, ShieldCheck, Star, Trash2 } from 'lucide-react';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import type { StudentFeedbackSummary } from '@/lib/api';

export interface CpmkRowItem {
  id: string;
  kode: string;
  deskripsi: string;
  target: number;
  capaian: number;
}

export function EvalCpmkSection({
  cpmkList,
  isLocked,
  onAdd,
  onUpdate,
  onRemove,
}: {
  cpmkList: CpmkRowItem[];
  isLocked: boolean;
  onAdd: () => void;
  onUpdate: (idx: number, patch: Partial<CpmkRowItem>) => void;
  onRemove: (idx: number) => void;
}) {
  return (
    <MotionCard index={0} interactive={false} className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <WordRevealHeading as="h3" text="1. Ketercapaian CPMK" className="text-base font-semibold text-slate-900" />
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
            Tercapai bila Capaian &ge; Target
          </span>
          {!isLocked && (
            <button type="button" onClick={onAdd} className="btn-secondary text-xs px-3 py-1.5">
              <Plus size={13} /> Tambah CPMK
            </button>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
              <th className="py-2.5 px-2 w-28">Kode</th>
              <th className="py-2.5 px-2">Deskripsi CPMK</th>
              <th className="py-2.5 px-2 text-center w-22">Target (%)</th>
              <th className="py-2.5 px-2 text-center w-22">Capaian (%)</th>
              <th className="py-2.5 px-2 text-center w-24">Status</th>
              {!isLocked && <th className="py-2.5 px-1 w-8"></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cpmkList.map((c, i) => {
              const tercapai = c.capaian >= c.target;
              return (
                <tr key={c.id}>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      disabled={isLocked}
                      value={c.kode}
                      onChange={(e) => onUpdate(i, { kode: e.target.value })}
                      className="input-field py-1 px-2 font-mono text-xs font-bold text-blue-700"
                      required
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      disabled={isLocked}
                      value={c.deskripsi}
                      onChange={(e) => onUpdate(i, { deskripsi: e.target.value })}
                      placeholder="Uraian capaian pembelajaran mata kuliah..."
                      className="input-field py-1 px-2 text-xs"
                      required
                    />
                  </td>
                  <td className="py-2 px-2 text-center">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={isLocked}
                      value={c.target}
                      onChange={(e) => onUpdate(i, { target: Number(e.target.value) })}
                      className="input-field py-1 px-2 text-center font-mono text-xs w-18 mx-auto"
                    />
                  </td>
                  <td className="py-2 px-2 text-center">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={isLocked}
                      value={c.capaian}
                      onChange={(e) => onUpdate(i, { capaian: Number(e.target.value) })}
                      className="input-field py-1 px-2 text-center font-mono text-xs w-18 mx-auto"
                    />
                  </td>
                  <td className="py-2 px-2 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                        tercapai
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {tercapai ? 'Tercapai' : 'Belum'}
                    </span>
                  </td>
                  {!isLocked && (
                    <td className="py-2 px-1 text-center">
                      {cpmkList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onRemove(i)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Hapus CPMK"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </MotionCard>
  );
}

export function EvalGkmReviewCard({
  catatanGkm,
  setCatatanGkm,
  isSaving,
  onSave,
}: {
  catatanGkm: string;
  setCatatanGkm: (v: string) => void;
  isSaving: boolean;
  onSave: () => void;
}) {
  return (
    <MotionCard index={4} interactive={false} className="card space-y-3 border-blue-200 bg-blue-50/20">
      <div className="flex items-center gap-2">
        <ShieldCheck size={16} className="text-blue-600" />
        <h3 className="text-base font-semibold text-slate-900">Catatan Peninjauan Gugus Kendali Mutu (GKM)</h3>
      </div>
      <textarea
        rows={3}
        value={catatanGkm}
        onChange={(e) => setCatatanGkm(e.target.value)}
        placeholder="Tuliskan catatan evaluasi mutu dan rekomendasi untuk siklus RPS berikutnya..."
        className="textarea-field text-sm bg-white"
      />
      <div className="flex justify-end">
        <button type="button" disabled={isSaving || !catatanGkm.trim()} onClick={onSave} className="btn-primary text-sm">
          <CheckCircle2 size={15} /> Simpan Tinjauan GKM
        </button>
      </div>
    </MotionCard>
  );
}

export function EvalEdomSummaryCard({ feedback }: { feedback: StudentFeedbackSummary | null }) {
  const aspectEntries = Object.entries(
    feedback?.skor_per_aspek || {
      'Kejelasan Penyampaian Materi': 4.5,
      'Kesesuaian Materi dengan RPS': 4.6,
      'Transparansi Penilaian & Tugas': 4.3,
      'Interaksi & Diskusi Kelas': 4.4,
    }
  );

  return (
    <MotionCard index={3} interactive={false} className="card space-y-4 bg-slate-50/60">
      <div className="flex items-center gap-2">
        <MessageSquare size={16} className="text-blue-600" />
        <WordRevealHeading as="h3" text="Ringkasan EDOM Mahasiswa" className="text-base font-semibold text-slate-900" />
      </div>
      <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5 text-xs">
        <div className="flex justify-between items-center">
          <span className="text-slate-500">Jumlah Responden:</span>
          <span className="font-semibold text-slate-900">{feedback?.jumlah_responden || 32} Mahasiswa</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-slate-500">Rata-rata Skor EDOM:</span>
          <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200 inline-flex items-center gap-1">
            <Star size={12} className="fill-blue-600 text-blue-600" /> {(feedback?.rata_rata_nilai || 4.42).toFixed(2)} / 5.0
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {aspectEntries.map(([label, score]) => (
          <div key={label} className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
            <div className="flex justify-between mb-1">
              <span className="font-medium text-slate-700">{label}</span>
              <span className="font-semibold text-slate-900">{Number(score).toFixed(1)}</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-blue-600 rounded-full" style={{ width: `${(Number(score) / 5) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>

      <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-600">
        <span className="font-semibold text-slate-800 block mb-1">Ringkasan Masukan Mahasiswa:</span>
        <p className="leading-relaxed">
          &ldquo;{feedback?.ringkasan_komentar || 'Penyampaian materi terstruktur dengan baik, namun contoh studi kasus praktikum dapat diperkaya.'}&rdquo;
        </p>
      </div>
    </MotionCard>
  );
}
