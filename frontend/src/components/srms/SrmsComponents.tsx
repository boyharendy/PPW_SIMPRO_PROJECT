'use client';

import React, { type ReactNode } from 'react';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

export type SrmsTone = 'blue' | 'emerald' | 'violet' | 'amber' | 'rose';

const TONE_MAP: Record<
  SrmsTone,
  { iconBox: string; subText: string }
> = {
  blue: {
    iconBox: 'bg-[#EBF3FF] text-[#2563EB]',
    subText: 'text-[#2563EB]',
  },
  emerald: {
    iconBox: 'bg-[#E9F9EF] text-[#16A34A]',
    subText: 'text-[#16A34A]',
  },
  violet: {
    iconBox: 'bg-[#F3EEFF] text-[#7C3AED]',
    subText: 'text-[#7C3AED]',
  },
  amber: {
    iconBox: 'bg-[#FFF5E5] text-[#D97706]',
    subText: 'text-[#D97706]',
  },
  rose: {
    iconBox: 'bg-[#FFECEF] text-[#E11D48]',
    subText: 'text-[#E11D48]',
  },
};

export interface SrmsStatCardProps {
  label: string;
  value: string | number;
  sublabel: string;
  tone?: SrmsTone;
  icon: ReactNode;
  index?: number;
}

/**
 * Kartu KPI horizontal bergaya SRMS:
 * Kotak ikon pastel lembut di kiri + Label, Angka Tebal, dan Sub-label berwarna di kanan.
 */
export function SrmsStatCard({
  label,
  value,
  sublabel,
  tone = 'blue',
  icon,
  index = 0,
}: SrmsStatCardProps) {
  const palette = TONE_MAP[tone] || TONE_MAP.blue;

  return (
    <MotionCard
      index={index}
      interactive
      className="srms-stat rounded-2xl bg-white border border-slate-100/90 p-4 sm:p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] hover:shadow-[0_6px_18px_rgba(37,99,235,0.08)] transition-shadow flex items-center gap-3.5"
    >
      {/* Kelas srms-stat-* hanya kait gaya untuk scope .governance-ui (globals.css); tanpa efek visual di luar scope. */}
      <div
        className={`srms-stat-icon w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${palette.iconBox}`}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="srms-stat-label text-xs font-semibold text-slate-600 truncate">{label}</p>
        <p className="srms-stat-value text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-tight mt-0.5 truncate">
          {value}
        </p>
        <p className={`srms-stat-sub text-[11px] font-semibold mt-0.5 truncate ${palette.subText}`}>
          {sublabel}
        </p>
      </div>
    </MotionCard>
  );
}

export interface SrmsWelcomeBannerProps {
  greeting?: string;
  userName: string;
  subtitle: string;
  roleLabel?: string;
  actions?: ReactNode;
}

/**
 * Banner sapaan biru lembut bergaya SRMS lengkap dengan ilustrasi tumpukan buku & tanaman di sisi kanan.
 */
export function SrmsWelcomeBanner({
  greeting = 'Selamat Datang, 👋',
  userName,
  subtitle,
  roleLabel,
  actions,
}: SrmsWelcomeBannerProps) {
  return (
    <MotionCard
      index={0}
      interactive={false}
      className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#EAF2FF] via-[#EFF6FF] to-[#DCEAFF] border border-[#D6E6FF] px-5 sm:px-7 py-5 sm:py-6 shadow-[0_2px_12px_rgba(37,99,235,0.06)]"
    >
      {/* Latar awan dekoratif halus */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 120"
        fill="none"
        className="pointer-events-none hidden md:block absolute right-0 bottom-0 h-full w-80 opacity-85"
      >
        <ellipse cx="280" cy="108" rx="95" ry="22" fill="#FFFFFF" fillOpacity="0.65" />
        <ellipse cx="165" cy="112" rx="68" ry="16" fill="#FFFFFF" fillOpacity="0.55" />
        <circle cx="96" cy="48" r="14" fill="#FFFFFF" fillOpacity="0.5" />
        <circle cx="112" cy="46" r="18" fill="#FFFFFF" fillOpacity="0.5" />
        <circle cx="128" cy="50" r="12" fill="#FFFFFF" fillOpacity="0.5" />
        {/* Burung kecil */}
        <path d="M312 28c3-3 6-3 8 0 2-3 5-3 8 0" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M330 38c2-2 4-2 6 0 2-2 4-2 6 0" stroke="#64748B" strokeWidth="1.3" strokeLinecap="round" />
      </svg>

      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0 max-w-2xl">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-base sm:text-lg font-semibold text-slate-800">{greeting}</span>
            {roleLabel && (
              <span className="inline-flex items-center rounded-full bg-white/90 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-[#1D63DC]">
                {roleLabel}
              </span>
            )}
          </div>

          <WordRevealHeading
            as="h1"
            text={`${userName}!`}
            className="text-2xl sm:text-[28px] font-extrabold text-[#1D63DC] tracking-tight leading-tight"
          />

          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {subtitle}
          </p>

          {actions && <div className="pt-2 flex flex-wrap items-center gap-2">{actions}</div>}
        </div>

        {/* Ilustrasi Vektor Tumpukan Buku Akademik & Tanaman Pot (Identik Referensi SRMS) */}
        <div className="hidden sm:flex items-end justify-end shrink-0 pr-1 select-none" aria-hidden="true">
          <svg width="196" height="104" viewBox="0 0 196 104" fill="none" xmlns="http://www.w3.org/2000/svg">
            {/* Bayangan alas */}
            <ellipse cx="106" cy="97" rx="82" ry="5" fill="#BFDBFE" fillOpacity="0.7" />

            {/* Pot Tanaman Putih & Daun Hijau di Kiri */}
            <path d="M36 56C30 46 22 44 22 36C30 36 36 42 38 52" fill="#22C55E" />
            <path d="M39 56C39 42 36 30 41 22C46 30 45 43 41 56" fill="#16A34A" />
            <path d="M42 56C47 45 55 42 56 34C48 35 43 41 40 53" fill="#4ADE80" />
            <rect x="28" y="56" width="24" height="6" rx="2" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
            <path d="M30 62H50L47 95H33L30 62Z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />

            {/* Buku Bawah (Navy Biru Tua) */}
            <path d="M66 76L152 72L184 82L98 88L66 76Z" fill="#1E3A8A" />
            <path d="M66 76L98 88V96L66 84V76Z" fill="#1E40AF" />
            <path d="M98 88L184 82V90L98 96V88Z" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
            <line x1="102" y1="91" x2="180" y2="86" stroke="#E2E8F0" strokeWidth="1.2" />

            {/* Buku Tengah (Kuning Amber) */}
            <path d="M72 56L154 52L182 62L100 68L72 56Z" fill="#F59E0B" />
            <path d="M72 56L100 68V76L72 64V56Z" fill="#D97706" />
            <path d="M100 68L182 62V70L100 76V68Z" fill="#FFFBEB" stroke="#FDE68A" strokeWidth="1" />
            <line x1="104" y1="71" x2="178" y2="66" stroke="#FDE68A" strokeWidth="1.2" />

            {/* Buku Atas (Biru Cerah SIMPRO) */}
            <path d="M78 36L156 31L182 41L104 47L78 36Z" fill="#2563EB" />
            <path d="M78 36L104 47V56L78 45V36Z" fill="#1D4ED8" />
            <path d="M104 47L182 41V50L104 56V47Z" fill="#FFFFFF" stroke="#DBEAFE" strokeWidth="1" />
            <line x1="108" y1="50" x2="178" y2="45" stroke="#E2E8F0" strokeWidth="1.2" />
          </svg>
        </div>
      </div>
    </MotionCard>
  );
}

export interface SrmsSectionCardProps {
  title: string;
  actionLabel?: string;
  actionHref?: string;
  rightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
  index?: number;
}

export function SrmsSectionCard({
  title,
  rightSlot,
  children,
  className = '',
  index = 0,
}: SrmsSectionCardProps) {
  return (
    <MotionCard
      index={index}
      interactive={false}
      className={`rounded-2xl bg-white border border-slate-100/90 p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] flex flex-col ${className}`}
    >
      <div className="flex items-center justify-between gap-2 mb-4">
        <WordRevealHeading
          as="h2"
          text={title}
          className="text-base font-bold text-slate-900 tracking-tight"
        />
        {rightSlot}
      </div>
      <div className="flex-1 min-w-0">{children}</div>
    </MotionCard>
  );
}
