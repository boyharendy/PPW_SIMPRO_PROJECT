'use client';

import React, { useId } from 'react';
import { academicYearOptions } from '@/lib/academic-period';

/** Tahun akademik: saran tahun ini dan tahun depan, tetapi tahun lain tetap bisa diketik. */
export default function AcademicYearInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const years = academicYearOptions();
  return (
    <div className="space-y-1.5">
      <input
        id={id}
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder={years[0]}
        aria-label="Tahun Akademik"
        className="input-field"
        required
      />
      {!disabled && (
        <div className="flex flex-wrap gap-1.5">
          {years.map((y, i) => (
            <button
              key={y}
              type="button"
              aria-pressed={value === y}
              onClick={() => onChange(y)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                value === y ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {i === 0 ? 'Tahun ini' : 'Tahun depan'} ({y})
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
