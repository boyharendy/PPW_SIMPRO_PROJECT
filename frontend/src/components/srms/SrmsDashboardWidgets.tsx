'use client';

import React, { useState } from 'react';
import Link from '@/components/layout/RoleLink';
import { ChevronLeft, ChevronRight, Megaphone } from 'lucide-react';
import { currentPeriodLabel, monthCells } from '@/lib/academic-period';
import { useToday } from '@/lib/hooks/useToday';
import { formatDecimal } from '@/lib/utils';
import { SrmsSectionCard } from '@/components/srms/SrmsComponents';
import type { getRoleShortcuts } from '@/components/dashboard/dashboard-role-config';

type ShortcutItem = ReturnType<typeof getRoleShortcuts>[number];

export interface SrmsNoticeItem {
  id: string;
  title: string;
  description: string;
  dateLabel: string;
  href?: string;
}

export function SrmsNoticeBoard({
  notices,
}: {
  notices: SrmsNoticeItem[];
}) {
  return (
    <SrmsSectionCard
      title="Papan Informasi & Pengingat"
      index={1}
    >
      <div className="space-y-4">
        {notices.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-500">Tidak ada pekerjaan yang menunggu Anda.</p>
        )}
        {notices.slice(0, 3).map((item) => (
          <div key={item.id} className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#EBF3FF] text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
              <Megaphone size={18} />
            </div>
            <div className="min-w-0 flex-1">
              {item.href ? (
                <Link
                  href={item.href}
                  className="text-sm font-bold text-slate-900 hover:text-[#2563EB] transition-colors block truncate"
                >
                  {item.title}
                </Link>
              ) : (
                <p className="text-sm font-bold text-slate-900 truncate">{item.title}</p>
              )}
              <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                {item.description}
              </p>
              <p className="text-[11.5px] font-semibold text-[#2563EB] mt-1">
                {item.dateLabel}
              </p>
            </div>
          </div>
        ))}
      </div>
    </SrmsSectionCard>
  );
}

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
    <SrmsSectionCard title="Akses Cepat" index={3}>
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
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

export interface DonutMetricRow {
  label: string;
  pct: number;
  color: string;
}

export function SrmsQualityDonut({
  overallPct,
  centerSubtitle = 'Capaian Mutu',
  detailHref,
  rows,
}: {
  overallPct: number;
  centerSubtitle?: string;
  detailHref?: string;
  rows: DonutMetricRow[];
}) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const totalRows = rows.reduce((sum, r) => sum + Math.max(r.pct, 5), 0) || 100;

  const segments = rows.reduce<Array<DonutMetricRow & { dash: number; offset: number }>>(
    (acc, row) => {
      const prevCumulative = acc.reduce((s, item) => s + item.dash, 0);
      const dash = (Math.max(row.pct, 5) / totalRows) * circumference;
      return [...acc, { ...row, dash, offset: -prevCumulative }];
    },
    []
  );

  return (
    <SrmsSectionCard
      title="Ikhtisar Capaian"
      index={4}
      rightSlot={
        detailHref ? (
          <Link href={detailHref} className="text-xs font-semibold text-[#2563EB] hover:underline">
            Lihat Detail
          </Link>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">Belum ada data untuk dihitung.</p>
      ) : (
        <div className="flex items-center justify-between gap-4 pt-1">
          <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 112 112" className="w-28 h-28 -rotate-90">
              <circle cx="56" cy="56" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="13" />
              {segments.map((seg) => (
                <circle
                  key={seg.label}
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="13"
                  strokeDasharray={`${seg.dash} ${circumference}`}
                  strokeDashoffset={seg.offset}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span className="text-xl font-extrabold text-slate-900 leading-none">{overallPct}%</span>
              <span className="text-[10px] font-medium text-slate-500 mt-1 leading-tight">
                {centerSubtitle}
              </span>
            </div>
          </div>
  
          <div className="flex-1 min-w-0 space-y-2.5">
            {rows.map((r) => (
              <div key={r.label} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: r.color }}
                  />
                  <span className="text-slate-600 font-medium truncate">{r.label}</span>
                </div>
                <span className="font-bold text-slate-800 shrink-0">{formatDecimal(r.pct, 1, 0)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </SrmsSectionCard>
  );
}
