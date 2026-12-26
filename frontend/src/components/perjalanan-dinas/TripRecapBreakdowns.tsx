'use client';

import React, { useMemo } from 'react';
import type { BusinessTrip, TripCostComponent } from '@/lib/types';
import { formatRupiah } from '@/lib/utils';

const COMPONENT_ORDER: Array<{ key: TripCostComponent; label: string }> = [
  { key: 'TRANSPORTASI', label: 'Transportasi' },
  { key: 'AKOMODASI', label: 'Akomodasi & Penginapan' },
  { key: 'UANG_HARIAN', label: 'Uang Harian' },
  { key: 'LAINNYA', label: 'Lain-lain' },
];

export default function TripRecapBreakdowns({ trips }: { trips: BusinessTrip[] }) {
  const componentRows = useMemo(() => {
    return COMPONENT_ORDER.map(({ key, label }) => {
      let estimasi = 0;
      let realisasi = 0;
      for (const t of trips) {
        for (const c of t.costs || []) {
          if (c.komponen === key) {
            estimasi += c.estimasi_biaya || 0;
            realisasi += c.realisasi_biaya || 0;
          }
        }
      }
      const pct = estimasi > 0 ? Math.min(100, Math.round((realisasi / estimasi) * 100)) : 0;
      const diff = estimasi - realisasi;
      return { key, label, estimasi, realisasi, diff, pct, over: realisasi > estimasi && estimasi > 0 };
    });
  }, [trips]);

  const selisih = (diff: number, realisasi: number) => {
    if (realisasi <= 0) return '-';
    if (diff === 0) return 'Sesuai';
    return `${diff > 0 ? 'Hemat' : 'Lebih'} ${formatRupiah(Math.abs(diff))}`;
  };

  return (
    <>
    {/* Tidak ditampilkan: sumber baris untuk ekspor Excel/PDF, karena layar memakai kartu. */}
    <table hidden>
      <thead>
        <tr>
          <th>Komponen Biaya</th>
          <th>Estimasi</th>
          <th>Realisasi</th>
          <th>Selisih</th>
        </tr>
      </thead>
      <tbody>
        {componentRows.map((c) => (
          <tr key={c.key}>
            <td>{c.label}</td>
            <td>{formatRupiah(c.estimasi)}</td>
            <td>{formatRupiah(c.realisasi)}</td>
            <td>{selisih(c.diff, c.realisasi)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {componentRows.map((c) => (
        <div key={c.key} className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">{c.label}</span>
            <span className={`text-[11px] font-semibold tabular-nums ${c.over ? 'text-rose-600' : 'text-blue-700'}`}>
              {c.estimasi > 0 ? `${Math.round((c.realisasi / c.estimasi) * 100)}%` : '0%'}
            </span>
          </div>
          <div className="space-y-1 text-xs tabular-nums">
            <div className="flex justify-between text-slate-500">
              <span>Estimasi:</span>
              <span className="font-medium text-slate-700">{formatRupiah(c.estimasi)}</span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>Realisasi:</span>
              <span className="font-bold text-slate-900">{formatRupiah(c.realisasi)}</span>
            </div>
            <div className="flex justify-between text-[11px] pt-0.5">
              <span className="text-slate-400">Selisih:</span>
              <span className={`font-semibold ${c.diff >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                {selisih(c.diff, c.realisasi)}
              </span>
            </div>
          </div>
          <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${c.over ? 'bg-rose-500' : 'bg-blue-600'}`}
              style={{ width: `${c.pct}%` }}
            />
          </div>
        </div>
      ))}
    </div>
    </>
  );
}
