'use client';

import { SrmsSectionCard } from '@/components/srms/SrmsComponents';
import { metricText, type SummaryMetric } from '@/components/dashboard/dashboard-summary';

interface SummarySectionProps {
  metrics: SummaryMetric[];
  onOpen: (href: string) => void;
}

/** Angka ringkas lainnya dari semua pekerjaan akun ini. */
export default function SummarySection({ metrics, onOpen }: SummarySectionProps) {
  return (
    <SrmsSectionCard title="Ringkasan Lainnya" index={2}>
      <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${metrics.length % 4 === 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {metrics.map((m) => (
          <button
            key={m.id}
            type="button"
            disabled={!m.bisaDibuka}
            onClick={() => onOpen(m.tautan)}
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-3 text-left transition-colors enabled:cursor-pointer enabled:hover:border-blue-200 enabled:hover:bg-white"
          >
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-slate-700">{m.label}</span>
              <span className="mt-0.5 block text-[11px] text-slate-500">{m.keterangan}</span>
            </span>
            <span className="shrink-0 text-lg font-extrabold text-slate-900">{metricText(m)}</span>
          </button>
        ))}
      </div>
    </SrmsSectionCard>
  );
}
