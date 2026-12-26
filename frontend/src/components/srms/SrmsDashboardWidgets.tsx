'use client';

import React, { useState } from 'react';
import Link from '@/components/layout/RoleLink';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { currentPeriodLabel, monthCells } from '@/lib/academic-period';
import { useToday } from '@/lib/hooks/useToday';
import { formatDecimal } from '@/lib/utils';
import { SrmsSectionCard } from '@/components/srms/SrmsComponents';
import type { getRoleShortcuts } from '@/components/dashboard/dashboard-role-config';

type ShortcutItem = ReturnType<typeof getRoleShortcuts>[number];

const CALENDAR_DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MONTH_LABEL = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });
const NAV_BUTTON = 'w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors';

/** Kalender bulan berjalan; bulan lain, termasuk tahun depan, bisa dibuka lewat panah. */
export function SrmsAcademicCalendar() {
  const today = useToday();
  const [offset, setOffset] = useState(0);
  const shown = today ? new Date(today.getFullYear(), today.getMonth() + offset, 1) : null;

  return (
    <SrmsSectionCard
      title="Kalender Akademik"
      index={2}
      className="h-full"
      rightSlot={
        shown && <span className="text-xs font-semibold text-[#2563EB]">{currentPeriodLabel(shown)}</span>
      }
    >
      {!today || !shown ? (
        <div className="h-52" aria-hidden />
      ) : (
        <div>
          <div className="flex items-center justify-between mb-3">
            <button type="button" className={NAV_BUTTON} onClick={() => setOffset((o) => o - 1)} aria-label="Bulan sebelumnya">
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => setOffset(0)}
              className="text-xs font-bold text-slate-800 hover:text-[#2563EB]"
              title="Kembali ke bulan ini"
              aria-live="polite"
            >
              {MONTH_LABEL.format(shown)}
            </button>
            <button type="button" className={NAV_BUTTON} onClick={() => setOffset((o) => o + 1)} aria-label="Bulan berikutnya">
              <ChevronRight size={15} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-y-1.5 text-center text-[11px]">
            {CALENDAR_DAYS.map((d, idx) => (
              <div
                key={d}
                className={`font-semibold pb-1 ${idx === 6 ? 'text-rose-500' : 'text-slate-400'}`}
              >
                {d}
              </div>
            ))}
            {monthCells(shown.getFullYear(), shown.getMonth(), today).map((cell, idx) => {
              const isSunday = idx % 7 === 6;
              return (
                <div key={cell.key} className="flex items-center justify-center py-0.5">
                  <span
                    aria-current={cell.today ? 'date' : undefined}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-semibold ${
                      cell.today
                        ? 'bg-[#2563EB] text-white shadow-xs font-bold'
                        : cell.muted
                          ? 'text-slate-300'
                          : isSunday
                            ? 'text-rose-500'
                            : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {cell.day}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </SrmsSectionCard>
  );
}

const TILE_STYLES = [
  'bg-[#EEF4FF] text-[#2563EB] hover:bg-[#E0ECFF]',
  'bg-[#ECFBF2] text-[#16A34A] hover:bg-[#DCF6E7]',
  'bg-[#F4EFFF] text-[#7C3AED] hover:bg-[#EAE1FF]',
  'bg-[#FFF7E8] text-[#D97706] hover:bg-[#FEEFD4]',
  'bg-[#EDF7FF] text-[#0284C7] hover:bg-[#DFF0FF]',
  'bg-[#FFEDF0] text-[#E11D48] hover:bg-[#FFE0E6]',
];

export function SrmsQuickAccess({ shortcuts }: { shortcuts: ShortcutItem[] }) {
  return (
    <SrmsSectionCard title="Akses Cepat" index={3} className="h-full">
      <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 gap-2.5 sm:gap-3">
        {shortcuts.slice(0, 6).map((sc, idx) => {
          const IconComp = sc.icon;
          const isPublic = sc.href.startsWith('/aduan/lacak') || sc.href.startsWith('/mitra/');
          const tileTone = TILE_STYLES[idx % TILE_STYLES.length];
          return (
            <Link
              key={sc.href}
              href={sc.href}
              target={isPublic ? '_blank' : undefined}
              className="group rounded-xl p-2.5 bg-[#F8FAFC] hover:bg-white border border-slate-100 hover:border-blue-200 transition-all flex flex-col items-center text-center gap-2"
            >
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${tileTone}`}>
                <IconComp size={20} />
              </div>
              <span className="text-[11px] font-semibold text-slate-700 group-hover:text-[#2563EB] leading-tight line-clamp-2">
                {sc.title}
              </span>
            </Link>
          );
        })}
      </div>
    </SrmsSectionCard>
  );
}

/** Capaian per hal, masing-masing terhadap targetnya sendiri. Sengaja tanpa rata-rata gabungan. */
export function SrmsAchievementBars({ rows }: { rows: { label: string; pct: number }[] }) {
  return (
    <SrmsSectionCard title="Ikhtisar Capaian" index={4} className="h-full">
      <ul className="space-y-3.5">
        {rows.map(({ label, pct }) => {
          const value = formatDecimal(pct, 1, 0);
          return (
            <li key={label}>
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="text-slate-600 font-medium">{label}</span>
                <span className="font-bold text-slate-900 shrink-0">{value}%</span>
              </div>
              <div
                role="progressbar"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.round(pct))}
                aria-valuetext={`${value}%`}
                className="mt-1.5 h-2 rounded-full bg-slate-100 overflow-hidden"
              >
                <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </SrmsSectionCard>
  );
}
