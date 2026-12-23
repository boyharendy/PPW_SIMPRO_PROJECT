'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, MessageSquare, Plus, ShieldCheck, Star, Trash2 } from 'lucide-react';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import type { StudentFeedbackSummary } from '@/lib/api';

export interface CpmkRowItem {
  id: string;
  kode: string;
  deskripsi: string;
  target: number;
  /** Kosong berarti belum diisi dosen. */
  capaian: number | '';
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
        <WordRevealHeading as="h3" text="Ketercapaian CPMK" className="text-base font-semibold text-slate-900" />
        {!isLocked && (
          <button type="button" onClick={onAdd} className="btn-secondary text-xs px-3 py-1.5">
            <Plus size={13} /> Tambah CPMK
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="dt-responsive dt-form w-full text-sm">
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
              const terisi = c.capaian !== '';
              const tercapai = c.capaian !== '' && c.capaian >= c.target;
              return (
                <tr key={c.id}>
                  <td data-label="Kode CPMK" className="dt-wide py-2 px-2">
                    <input
                      type="text"
                      aria-label={`Kode CPMK baris ${i + 1}`}
                      disabled={isLocked}
                      value={c.kode}
                      onChange={(e) => onUpdate(i, { kode: e.target.value })}
                      className="input-field py-1 px-2 font-mono text-xs font-bold text-blue-700"
                      required
                    />
                  </td>
                  <td data-label="Deskripsi CPMK" className="dt-wide py-2 px-2">
                    <input
                      type="text"
                      aria-label={`Deskripsi CPMK baris ${i + 1}`}
                      disabled={isLocked}
                      value={c.deskripsi}
                      onChange={(e) => onUpdate(i, { deskripsi: e.target.value })}
                      placeholder="Uraian capaian pembelajaran mata kuliah..."
                      className="input-field py-1 px-2 text-xs"
                      required
                    />
                  </td>
                  <td data-label="Target (%)" className="py-2 px-2 text-center">
                    <input
                      type="number"
                      aria-label={`Target CPMK baris ${i + 1} dalam persen`}
                      min={0}
                      max={100}
                      disabled={isLocked}
                      value={c.target}
                      onChange={(e) => onUpdate(i, { target: Number(e.target.value) })}
                      className="input-field py-1 px-2 text-center font-mono text-xs w-18 mx-auto"
                    />
                  </td>
                  <td data-label="Capaian (%)" className="py-2 px-2 text-center">
                    <input
                      type="number"
                      aria-label={`Capaian CPMK baris ${i + 1} dalam persen`}
                      min={0}
                      max={100}
                      disabled={isLocked}
                      value={c.capaian}
                      onChange={(e) => onUpdate(i, { capaian: e.target.value === '' ? '' : Number(e.target.value) })}
                      placeholder="0–100"
                      required
                      className="input-field py-1 px-2 text-center font-mono text-xs w-18 mx-auto"
                    />
                  </td>
                  <td data-label="Status" className="py-2 px-2 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                        !terisi
                          ? 'bg-slate-50 text-slate-500 border-slate-200'
                          : tercapai
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {!terisi ? 'Belum diisi' : tercapai ? 'Tercapai' : 'Belum'}
                    </span>
                  </td>
                  {!isLocked && (
                    <td className="py-2 px-1 text-center">
                      {cpmkList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onRemove(i)}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Hapus CPMK"
                          aria-label={`Hapus CPMK baris ${i + 1}`}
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

export function EvalGradeDistributionCard<G extends string>({
  gradeKeys,
  distribusiNilai,
  jumlahMhs,
  isLocked,
  onJumlahMhsChange,
  onGradeChange,
}: {
  gradeKeys: readonly G[];
  distribusiNilai: Record<G, number>;
  jumlahMhs: number;
  isLocked: boolean;
  onJumlahMhsChange: (n: number) => void;
  onGradeChange: (grade: G, val: number) => void;
}) {
  const totalDistribusi = gradeKeys.reduce((sum, g) => sum + (distribusiNilai[g] || 0), 0);
  const gradeMismatch = totalDistribusi !== jumlahMhs;

  return (
    <MotionCard index={1} interactive={false} className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <WordRevealHeading as="h3" text="Distribusi Nilai Akhir" className="text-base font-semibold text-slate-900" />
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>Total Input: <strong>{totalDistribusi}</strong> dari</span>
          <input
            type="number"
            min={1}
            max={500}
            disabled={isLocked}
            value={jumlahMhs}
            onChange={(e) => onJumlahMhsChange(Number(e.target.value) || 1)}
            className="input-field py-1 px-2 w-18 text-center font-mono text-xs"
            aria-label="Jumlah Mahasiswa Kelas"
          />
          <span>Mahasiswa</span>
        </div>
      </div>
      {gradeMismatch && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0 text-amber-600" />
          <span>Jumlah distribusi nilai ({totalDistribusi}) belum sama dengan jumlah peserta kelas ({jumlahMhs}). Pengiriman tetap diizinkan.</span>
        </div>
      )}
      <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
        {gradeKeys.map((grade) => (
          <div key={grade} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-center">
            <div className="text-xs font-bold text-slate-700">{grade}</div>
            <input
              type="number"
              min={0}
              disabled={isLocked}
              value={distribusiNilai[grade]}
              onChange={(e) => onGradeChange(grade, Number(e.target.value))}
              className="input-field py-1 px-1 text-center font-mono text-xs mt-1"
            />
          </div>
        ))}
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
        <h3 className="text-base font-semibold text-slate-900">Catatan Peninjauan</h3>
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
          <CheckCircle2 size={15} /> Simpan Tinjauan
        </button>
      </div>
    </MotionCard>
  );
}

export function EvalEdomSummaryCard({ feedback }: { feedback: StudentFeedbackSummary | null }) {
  const available = Boolean(feedback && (feedback.tersedia ?? (feedback.jumlah_responden || 0) > 0));
  const aspectEntries = Object.entries(feedback?.skor_per_aspek || {});
  const average = feedback?.rata_rata_nilai || feedback?.skor_rata_rata || 0;

  const header = (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <MessageSquare size={16} className="text-blue-600" />
        <WordRevealHeading as="h3" text="Umpan Balik Mahasiswa" className="text-base font-semibold text-slate-900" />
      </div>
      <p className="text-xs text-slate-500">
        Hasil kuesioner kepuasan mahasiswa untuk kelas ini (sumber: SIMPRO Manajemen Program Studi).
      </p>
    </div>
  );

  if (!available) {
    return (
      <MotionCard index={3} interactive={false} className="card space-y-4">
        {header}
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center">
          <p className="text-sm font-medium text-slate-700">Belum tersedia</p>
          <p className="mt-1 text-xs text-slate-500">
            Hasil kuesioner untuk kelas ini belum masuk. Ringkasan akan tampil otomatis setelah data tersedia.
          </p>
        </div>
      </MotionCard>
    );
  }

  return (
    <MotionCard index={3} interactive={false} className="card space-y-4">
      {header}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
        <div className="flex justify-between items-center">
          <span className="text-slate-500">Jumlah responden</span>
          <span className="font-semibold text-slate-900">{feedback?.jumlah_responden} mahasiswa</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-slate-500">Rata-rata skor</span>
          <span className="font-semibold text-slate-900 inline-flex items-center gap-1">
            <Star size={12} className="fill-amber-400 text-amber-400" /> {average.toFixed(2)} / 5,00
          </span>
        </div>
      </div>

      {aspectEntries.length > 0 && (
        <div className="space-y-3">
          {aspectEntries.map(([label, score]) => (
            <div key={label} className="text-xs">
              <div className="flex justify-between mb-1">
                <span className="font-medium text-slate-700">{label}</span>
                <span className="font-semibold text-slate-900 tabular-nums">{Number(score).toFixed(1)}</span>
              </div>
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-blue-600 rounded-full" style={{ width: `${Math.min(100, (Number(score) / 5) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {feedback?.ringkasan_komentar && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          <span className="font-semibold text-slate-800 block mb-1">Ringkasan masukan mahasiswa</span>
          <p className="leading-relaxed">&ldquo;{feedback.ringkasan_komentar}&rdquo;</p>
        </div>
      )}
    </MotionCard>
  );
}
