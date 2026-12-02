'use client';

import React from 'react';
import Link from '@/components/layout/RoleLink';
import { Megaphone } from 'lucide-react';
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
  viewAllHref = '/dashboard',
}: {
  notices: SrmsNoticeItem[];
  viewAllHref?: string;
}) {
  return (
    <SrmsSectionCard
      title="Papan Informasi & Pengingat"
      index={1}
      rightSlot={
        <Link href={viewAllHref} className="text-xs font-semibold text-[#2563EB] hover:underline">
          Lihat Semua
        </Link>
      }
    >
      <div className="space-y-4">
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
const NOVEMBER_CELLS: Array<{ day: number; muted?: boolean; active?: boolean }> = [
  { day: 27, muted: true }, { day: 28, muted: true }, { day: 29, muted: true }, { day: 30, muted: true }, { day: 31, muted: true }, { day: 1 }, { day: 2 },
  { day: 3 }, { day: 4 }, { day: 5 }, { day: 6 }, { day: 7 }, { day: 8 }, { day: 9 },
  { day: 10 }, { day: 11 }, { day: 12 }, { day: 13 }, { day: 14 }, { day: 15 }, { day: 16 },
  { day: 17 }, { day: 18 }, { day: 19 }, { day: 20 }, { day: 21 }, { day: 22 }, { day: 23 },
  { day: 24 }, { day: 25, active: true }, { day: 26 }, { day: 27 }, { day: 28 }, { day: 29 }, { day: 30 },
];

export function SrmsAcademicCalendar() {
  return (
    <SrmsSectionCard
      title="Kalender Akademik"
      index={2}
      rightSlot={
        <span className="text-xs font-semibold text-[#2563EB]">Ganjil 2024/2025</span>
      }
    >
      <div>
        <p className="text-center text-xs font-bold text-slate-800 mb-3">November 2026</p>
        <div className="grid grid-cols-7 gap-y-1.5 text-center text-[11px]">
          {CALENDAR_DAYS.map((d, idx) => (
            <div
              key={d}
              className={`font-semibold pb-1 ${idx === 6 ? 'text-rose-500' : 'text-slate-400'}`}
            >
              {d}
            </div>
          ))}
          {NOVEMBER_CELLS.map((cell, idx) => {
            const isSunday = idx % 7 === 6;
            return (
              <div key={`${cell.day}-${idx}`} className="flex items-center justify-center py-0.5">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-semibold ${
                    cell.active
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
    <SrmsSectionCard title="Akses Cepat Modul" index={3}>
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
  detailHref = '/dashboard',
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
        <Link href={detailHref} className="text-xs font-semibold text-[#2563EB] hover:underline">
          Lihat Detail
        </Link>
      }
    >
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
              <span className="font-bold text-slate-800 shrink-0">{r.pct}%</span>
            </div>
          ))}
        </div>
      </div>
    </SrmsSectionCard>
  );
}
