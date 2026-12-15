'use client';

import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import type { RkaVersion } from '@/lib/types';

interface RkaDetailStatusSectionProps {
  bannerMessage: { tone: 'success' | 'error'; text: string } | null;
  onDismissBanner: () => void;
  isViewingArchivedSnapshot: boolean;
  isLockedActive: boolean;
  isKaprodi: boolean;
  isViewingEditableVersion: boolean;
  validation: { valid: boolean; errors: string[] };
  selectedVersion?: RkaVersion;
  activeVersion?: RkaVersion;
  onSelectVersion: (num: number) => void;
}

export default function RkaDetailStatusSection({
  bannerMessage,
  onDismissBanner,
  isViewingArchivedSnapshot,
  isViewingEditableVersion,
  validation,
  selectedVersion,
  activeVersion,
  onSelectVersion,
}: RkaDetailStatusSectionProps) {
  return (
    <>
      {bannerMessage && (
        <div
          className={`rounded-xl border p-3.5 text-xs flex items-start justify-between gap-3 ${
            bannerMessage.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-start gap-2">
            {bannerMessage.tone === 'success' ? (
              <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-600" />
            )}
            <span>{bannerMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={onDismissBanner}
            className="text-[11px] font-semibold opacity-70 hover:opacity-100"
          >
            Tutup
          </button>
        </div>
      )}

      {isViewingArchivedSnapshot && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Lock size={15} className="text-slate-500 shrink-0" />
            <span>
              Arsip Versi <span className="font-mono font-semibold">v{selectedVersion?.nomor_versi}</span>
            </span>
          </div>
          {activeVersion && (
            <button
              type="button"
              onClick={() => onSelectVersion(activeVersion.nomor_versi)}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Kembali ke Versi Aktif (v{activeVersion.nomor_versi})
            </button>
          )}
        </div>
      )}

      {isViewingEditableVersion && !validation.valid && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertCircle size={14} className="text-amber-600" />
            Syarat Pengesahan RKA Belum Terpenuhi:
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
            {validation.errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
