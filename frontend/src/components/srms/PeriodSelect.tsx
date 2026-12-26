'use client';

import React from 'react';
import { periodOptions } from '@/lib/academic-period';
import type { AcademicPeriod } from '@/lib/types';

/** Pilihan periode akademik: tahun ini dan tahun depan selalu tersedia, disusul periode tersimpan lain. */
export default function PeriodSelect({
  periods,
  value,
  onChange,
  savedLabel,
}: {
  periods: AcademicPeriod[];
  value: string;
  onChange: (value: string) => void;
  /** Label untuk nilai tersimpan yang tidak ada di daftar periode. */
  savedLabel?: string;
}) {
  const options = periodOptions(periods);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="select-field" aria-label="Periode Akademik" required>
      {value && !options.some((o) => o.value === value) && <option value={value}>{savedLabel || value}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}
