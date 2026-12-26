'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import type { CourseImprovementPlan, RpsReview, RpsReviewItem } from '@/lib/types';

const KOMPONEN_LABELS: Record<string, string> = {
  KESELARASAN_CPL_CPMK: '1. Keselarasan CPL – CPMK – Sub CPMK',
  BAHAN_KAJIAN: '2. Bahan Kajian & Kedalaman Materi',
  METODE_PEMBELAJARAN: '3. Metode & Skenario Pembelajaran',
  BENTUK_BOBOT_PENILAIAN: '4. Bentuk & Bobot Penilaian Asesmen',
  REFERENSI: '5. Referensi Pustaka Terkini',
};

const HASIL_STYLE: Record<string, { label: string; className: string }> = {
  SESUAI: { label: 'Sesuai', className: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  PERLU_PERBAIKAN: { label: 'Perlu Perbaikan', className: 'text-amber-700 bg-amber-50 border-amber-200' },
  TIDAK_SESUAI: { label: 'Tidak Sesuai', className: 'text-rose-700 bg-rose-50 border-rose-200' },
};

function HasilBadge({ hasil }: { hasil?: string }) {
  const style = hasil ? HASIL_STYLE[hasil] : undefined;
  if (!style) return <span className="text-xs text-slate-500">Belum Dinilai</span>;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md border ${style.className}`}>
      {hasil === 'SESUAI' && <Check size={12} />} {style.label}
    </span>
  );
}

/** Hasil telaah satu reviewer; komponen yang belum dinilai ditampilkan apa adanya. */
function ReviewerResult({ review, showName }: { review?: RpsReview; showName: boolean }) {
  const items = new Map<string, RpsReviewItem>((review?.items || []).map((item) => [item.komponen, item]));
  return (
    <div className="space-y-3">
      {showName && review && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900">{review.reviewer_nama || 'Dosen Reviewer'}</h4>
          {review.rekomendasi ? (
            <StatusBadge status={review.rekomendasi} size="sm" />
          ) : (
            <span className="text-xs text-slate-500">Belum selesai menilai</span>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {Object.entries(KOMPONEN_LABELS).map(([komponen, label]) => {
          const item = items.get(komponen);
          return (
            <div key={komponen} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 space-y-1">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium text-slate-900">{label}</span>
                <HasilBadge hasil={item?.hasil} />
              </div>
              {item?.catatan && <p className="text-xs text-slate-600">{item.catatan}</p>}
            </div>
          );
        })}
      </div>
      {review?.catatan_umum && (
        <div className="p-3.5 rounded-xl border border-slate-200 bg-white text-sm">
          <span className="text-xs font-semibold text-slate-700 block mb-1">Catatan Evaluasi Reviewer</span>
          <p className="text-slate-600 leading-relaxed">&ldquo;{review.catatan_umum}&rdquo;</p>
        </div>
      )}
    </div>
  );
}

/** Hasil telaah lima komponen RPS dari semua reviewer pada putaran terakhir. */
export function RpsReviewResultCard({ reviews, visible }: { reviews: RpsReview[]; visible: boolean }) {
  const finished = reviews.filter((r) => r.rekomendasi).length;
  const several = reviews.length > 1;
  const only = several ? undefined : reviews[0];
  return (
    <MotionCard index={2} interactive={false} className="card space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <WordRevealHeading as="h3" text="Hasil Telaah 5 Komponen Mutu RPS" className="text-base font-semibold text-slate-900" />
          {several ? (
            <p className="text-xs text-slate-500 mt-0.5">{finished} dari {reviews.length} reviewer selesai menilai.</p>
          ) : (
            finished === 0 && <p className="text-xs text-slate-500 mt-0.5">Menunggu penilaian reviewer.</p>
          )}
        </div>
        {only?.rekomendasi && <StatusBadge status={only.rekomendasi} size="sm" />}
      </div>

      {!visible ? (
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600">
          Hasil telaah reviewer belum dapat ditampilkan kepada dosen pengampu sebelum proses review diselesaikan.
        </div>
      ) : several ? (
        <div className="space-y-6">
          {reviews.map((review) => (
            <ReviewerResult key={review.id} review={review} showName />
          ))}
        </div>
      ) : (
        <ReviewerResult review={only} showName={false} />
      )}
    </MotionCard>
  );
}

const PENERAPAN: Record<string, { label: string; className: string }> = {
  SUDAH_DITERAPKAN: { label: 'Sudah diterapkan', className: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  SEBAGIAN_DITERAPKAN: { label: 'Sebagian diterapkan', className: 'text-amber-700 bg-amber-50 border-amber-200' },
};

/** Rencana perbaikan dari evaluasi perkuliahan sebelumnya yang harus ditindaklanjuti pada RPS ini. */
export function RpsImprovementPlansCard({ plans }: { plans?: CourseImprovementPlan[] }) {
  if (!plans || plans.length === 0) return null;
  return (
    <MotionCard index={3} interactive={false} className="card space-y-3">
      <div>
        <WordRevealHeading as="h3" text="Rencana Perbaikan dari Evaluasi Sebelumnya" className="text-base font-semibold text-slate-900" />
        <p className="text-xs text-slate-500 mt-0.5">Diteruskan dari evaluasi perkuliahan mata kuliah yang sama.</p>
      </div>
      <ul className="space-y-2">
        {plans.map((plan) => {
          const status = PENERAPAN[String(plan.status)] || {
            label: 'Belum diterapkan',
            className: 'text-slate-600 bg-slate-50 border-slate-200',
          };
          return (
            <li key={plan.id} className="p-3 rounded-xl border border-slate-200 text-sm space-y-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="font-medium text-slate-900">{plan.uraian}</span>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${status.className}`}>{status.label}</span>
              </div>
              {plan.catatan_penerapan && <p className="text-xs text-slate-600">{plan.catatan_penerapan}</p>}
            </li>
          );
        })}
      </ul>
    </MotionCard>
  );
}
