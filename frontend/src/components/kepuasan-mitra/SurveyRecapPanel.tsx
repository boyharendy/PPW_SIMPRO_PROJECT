'use client';

import Link from 'next/link';
import { formatDecimal } from '@/lib/utils';
import type { SurveyRecap } from '@/lib/types/api';
import type { PartnerSurveyTemplate } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';

interface SurveyRecapPanelProps {
  recap: SurveyRecap | null;
  loading: boolean;
  /** Rekap atau daftar instrumen gagal dimuat (bukan sekadar belum ada data). */
  failed: boolean;
  /** Peran aktif boleh membuat instrumen, sehingga keadaan kosong menampilkan tautannya. */
  canManage: boolean;
  templates: PartnerSurveyTemplate[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** partner_id → nama mitra, untuk menampilkan indeks per mitra dengan nama. */
  partnerNames: Map<string, string>;
}

const PROGRAM_LABELS: [string, string][] = [
  ['KP', 'Kerja Praktik (KP)'],
  ['PSI', 'Proyek Sistem Informasi (PSI)'],
  ['PDLK', 'Pembelajaran di Luar Kampus (PDLK)'],
];

const fmt = (n: number) => formatDecimal(n);

function ScoreBar({ label, value, max, hint }: { label: string; value: number; max: number; hint?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="text-xs">
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <span className="min-w-0">
          <span className="block font-medium text-slate-700 truncate" title={label}>{label}</span>
          {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
        </span>
        <span className="font-semibold text-slate-900 tabular-nums shrink-0">{fmt(value)}</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Section({ title, children, empty }: { title: string; children: React.ReactNode; empty: boolean }) {
  return (
    <div className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
      {empty ? <p className="text-xs text-slate-400">Belum ada data.</p> : children}
    </div>
  );
}

/**
 * Rekap & tren kepuasan mitra: indeks keseluruhan, per program, per aspek, per mitra,
 * tren antar periode pada program yang sama, dan tingkat respons.
 */
export default function SurveyRecapPanel({ recap, loading, failed, canManage, templates, selectedId, onSelect, partnerNames }: SurveyRecapPanelProps) {
  const max = recap?.skala_maks || 5;
  const aspek = Object.entries(recap?.skor_per_aspek || {}).sort((a, b) => b[1] - a[1]);
  const mitra = Object.entries(recap?.skor_per_mitra || {})
    .map(([id, v]) => [partnerNames.get(id) || 'Mitra tanpa nama', v] as const)
    .sort((a, b) => b[1] - a[1]);
  const program = PROGRAM_LABELS.filter(([key]) => recap?.skor_per_program?.[key] !== undefined);
  const tren = recap?.tren_periode || [];
  const responden = recap?.total_responden ?? 0;
  const undangan = recap?.total_undangan ?? 0;

  return (
    <MotionCard index={0} interactive={false} className="card space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Indeks Kepuasan Mitra</h2>
          <p className="text-xs text-slate-500 mt-0.5">Dihitung dari respons sah; respons yang dibatalkan tidak ikut dihitung.</p>
        </div>
        {templates.length > 0 && (
          <label className="flex w-full min-w-0 items-center gap-2 text-xs text-slate-500 sm:w-auto">
            <span className="shrink-0">Instrumen</span>
            <select
              className="select-field min-w-0 flex-1 !py-1.5 !text-sm sm:w-72 sm:flex-none"
              value={selectedId}
              onChange={(e) => onSelect(e.target.value)}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nama} ({t.program})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">Memuat rekap…</p>
      ) : failed && !recap ? (
        <p className="py-8 text-center text-sm text-slate-500">Rekap belum dapat dimuat. Coba muat ulang halaman.</p>
      ) : templates.length === 0 ? (
        <div className="py-8 text-center text-sm text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">Belum ada instrumen kuesioner.</p>
          {canManage ? (
            <p>
              Buat dan aktifkan instrumen di halaman{' '}
              <Link href="/dashboard/kepuasan-mitra/instrumen" className="font-semibold text-blue-600 hover:underline">
                Instrumen
              </Link>{' '}
              untuk mulai menghitung indeks.
            </p>
          ) : (
            <p>Indeks akan muncul setelah koordinator KP/PSI/PDLK membuat instrumen dan mitra mengisinya.</p>
          )}
        </div>
      ) : !recap ? (
        <p className="py-8 text-center text-sm text-slate-500">Memuat rekap…</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:divide-x lg:divide-slate-100">
          <div className="space-y-4">
            <div>
              <p className="text-xs text-slate-500">Indeks keseluruhan</p>
              <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {responden > 0 ? fmt(recap.rata_rata_skor) : '–'}
                <span className="ml-1 text-base font-medium text-slate-400">/ {max}</span>
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <dt className="text-slate-500">Responden</dt>
                <dd className="mt-0.5 text-base font-semibold text-slate-900 tabular-nums">{responden}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <dt className="text-slate-500">Tingkat respons</dt>
                <dd className="mt-0.5 text-base font-semibold text-slate-900 tabular-nums">
                  {undangan > 0 ? `${Math.round(recap.response_rate ?? 0)}%` : '–'}
                </dd>
                <dd className="text-[11px] text-slate-400">{undangan > 0 ? `${recap.undangan_terisi ?? 0} dari ${undangan} undangan` : 'Belum ada undangan terkirim'}</dd>
              </div>
            </dl>
            <Section title="Per program" empty={program.length === 0}>
              <p className="text-[11px] text-slate-400">Gabungan semua instrumen dan periode.</p>
              <div className="space-y-3">
                {program.map(([key, label]) => (
                  <ScoreBar key={key} label={label} value={recap.skor_per_program?.[key] ?? 0} max={max} />
                ))}
              </div>
            </Section>
          </div>

          <div className="lg:pl-6">
            <Section title="Per aspek penilaian" empty={aspek.length === 0}>
              <div className="space-y-3">
                {aspek.map(([label, v]) => (
                  <ScoreBar key={label} label={label} value={v} max={max} />
                ))}
              </div>
            </Section>
          </div>

          <div className="lg:pl-6 space-y-6">
            <Section title="Tren antar periode" empty={tren.length === 0}>
              <div className="space-y-3">
                {tren.map((p) => (
                  <ScoreBar key={p.periode} label={p.periode} value={p.skor_rata_rata} max={max} hint={`${p.responden} responden`} />
                ))}
              </div>
            </Section>
            <Section title="Per mitra" empty={mitra.length === 0}>
              <div className="space-y-3">
                {mitra.slice(0, 5).map(([label, v], i) => (
                  <ScoreBar key={`${label}-${i}`} label={label} value={v} max={max} />
                ))}
              </div>
            </Section>
          </div>
        </div>
      )}
    </MotionCard>
  );
}
