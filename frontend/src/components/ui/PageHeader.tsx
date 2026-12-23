'use client';

import React, { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

export interface PageHeaderProps {
  title: string;
  description?: string;
  subtitle?: string;
  action?: ReactNode;
  actions?: ReactNode;
  badge?: ReactNode;
  backHref?: string;
  backLabel?: string;
  /** Selalu letakkan tombol aksi di bawah judul, untuk halaman dengan banyak menu. */
  actionsBelow?: boolean;
}

export function PageHeader({
  title,
  description,
  subtitle,
  action,
  actions,
  badge,
  backHref,
  backLabel,
  actionsBelow = false,
}: PageHeaderProps) {
  const descText = subtitle || description;
  const actionContent = actions || action;

  // Bila sisa ruang judul kurang dari 20rem (basis-80), tombol aksi turun ke bawah judul.
  return (
    <div className={`flex flex-col gap-3 mb-6 ${actionsBelow ? '' : 'sm:flex-row sm:flex-wrap sm:items-center justify-between'}`}>
      <div className={`flex items-start gap-3 min-w-0 ${actionsBelow ? '' : 'sm:flex-1 sm:basis-80'}`}>
        {backHref && (
          <Link
            href={backHref}
            aria-label={backLabel || 'Kembali'}
            title={backLabel || 'Kembali'}
            className="inline-flex items-center justify-center w-9 h-9 mt-0.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
        )}
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <WordRevealHeading
              as="h1"
              text={title}
              className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight"
            />
            {badge}
          </div>
          {descText && (
            <p className="text-[13.5px] sm:text-sm text-slate-500 max-w-3xl leading-relaxed">
              {descText}
            </p>
          )}
        </div>
      </div>

      {actionContent && (
        <div className="flex items-center gap-2 flex-wrap min-w-0 max-w-full">
          {actionContent}
        </div>
      )}
    </div>
  );
}

export default PageHeader;
