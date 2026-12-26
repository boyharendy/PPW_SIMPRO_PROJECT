'use client';

import { CheckCircle2, ClipboardCheck } from 'lucide-react';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import EvidenceLink from '@/components/publikasi/EvidenceLink';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDateShort } from '@/lib/utils';
import type { Publication, PublicationReview } from '@/lib/types';

interface InternalReviewSectionProps {
  pub: Publication;
  canReview: boolean;
  /** Hanya reviewer yang ditugaskan yang boleh memberi catatan. */
  reviewerId: string;
  onStartReview: (review: PublicationReview) => void;
}

/** Review internal naskah sebelum diajukan. */
export function InternalReviewSection({ pub, canReview, reviewerId, onStartReview }: InternalReviewSectionProps) {
  return (
    <MotionCard index={2} interactive={false} className="card space-y-3">
      <div>
        <WordRevealHeading as="h3" text="Review Internal Naskah" className="text-sm font-semibold text-slate-900" />
        <p className="text-xs text-slate-500 mt-0.5">
          Catatan telaah dari dosen reviewer internal (bukan penulis) sebelum naskah diajukan.
        </p>
      </div>
      {!pub.reviews || pub.reviews.length === 0 ? (
        <div className="text-xs text-slate-400 bg-slate-50 border border-slate-100 rounded-xl p-4">
          Belum ada penugasan dosen reviewer internal pada publikasi ini.
        </div>
      ) : (
        <div className="space-y-2.5">
          {pub.reviews.map((rev) => (
            <div
              key={rev.id}
              className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-slate-800">
                    {rev.reviewer_nama || rev.reviewer?.nama_lengkap || 'Dosen Reviewer'}
                  </span>
                  <StatusBadge status={rev.status} size="sm" />
                  {rev.rekomendasi && <StatusBadge status={rev.rekomendasi} size="sm" />}
                </div>
                {rev.tenggat_review && (
                  <div className="text-[11px] text-slate-400">
                    Tenggat Review: {formatDateShort(rev.tenggat_review)}
                  </div>
                )}
                {(rev.catatan_review || rev.catatan) && (
                  <p className="text-slate-600 bg-white p-2.5 rounded-lg border border-slate-100">
                    {rev.catatan_review || rev.catatan}
                  </p>
                )}
              </div>
              {canReview && rev.reviewer_id === reviewerId && rev.status === 'DITUGASKAN' && (
                <button
                  onClick={() => onStartReview(rev)}
                  className="btn-primary text-xs px-3 py-1.5 inline-flex items-center gap-1.5 shrink-0"
                >
                  <ClipboardCheck size={13} /> Beri Catatan Review
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </MotionCard>
  );
}

/** Susunan penulis karya. */
export function AuthorListSection({ pub }: { pub: Publication }) {
  return (
    <MotionCard index={3} interactive={false} className="card">
      <WordRevealHeading as="h3" text="Susunan Penulis Karya" className="text-sm font-semibold text-slate-900 mb-3" />
      <div className="divide-y divide-slate-100">
        {(pub.authors || []).map((p) => (
          <div key={p.id || p.urutan} className="py-2.5 flex items-center justify-between text-xs">
            <div className="flex items-center gap-3">
              <span className="font-mono font-bold text-slate-400 w-4 text-center">{p.urutan}</span>
              <div>
                <div className="font-semibold text-slate-800">{p.nama_penulis}</div>
                <div className="text-[11px] text-slate-400">Tipe: {p.tipe_penulis}</div>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
              {p.peran.replace(/_/g, ' ')}
            </span>
          </div>
        ))}
      </div>
    </MotionCard>
  );
}

/** Riwayat tahapan publikasi beserta buktinya. */
export function StageHistorySection({ pub }: { pub: Publication }) {
  return (
    <MotionCard index={4} interactive={false} className="card">
      <WordRevealHeading as="h3" text="Riwayat Tahapan Publikasi" className="text-sm font-semibold text-slate-900 mb-4" />
      <div className="space-y-4 relative before:absolute before:left-3.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-100">
        {(pub.stage_logs || []).map((t, i) => (
          <div key={t.id || i} className="flex items-start gap-4 relative">
            <div className="w-7 h-7 rounded-full bg-blue-50 border-2 border-blue-500 text-blue-600 flex items-center justify-center shrink-0 z-10">
              <CheckCircle2 size={14} />
            </div>
            <div className="flex-1 p-3 rounded-xl border border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-800 text-xs">{t.tahap.replace(/_/g, ' ')}</span>
                  <span className="text-[11px] text-slate-400">• {formatDateShort(t.tanggal_tahap)}</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Bukti: <EvidenceLink value={t.tautan_bukti || t.nama_berkas_bukti} />
                  {t.catatan ? ` — ${t.catatan}` : ''}
                </div>
              </div>
              {t.status_verifikasi !== 'TIDAK_PERLU' && <StatusBadge status={t.status_verifikasi} size="sm" />}
            </div>
          </div>
        ))}
      </div>
    </MotionCard>
  );
}
