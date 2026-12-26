'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, ClipboardList } from 'lucide-react';
import { SrmsSectionCard } from '@/components/srms/SrmsComponents';
import { formatDateShort } from '@/lib/utils';
import type { RoleTask } from '@/components/dashboard/dashboard-summary';

const COLLAPSED = 5;

interface TaskBoardProps {
  tasks: RoleTask[];
  loading: boolean;
  problems: string[];
  onOpen: (href: string) => void;
}

/** Pekerjaan yang menunggu pengguna dari semua perannya. */
export default function TaskBoard({ tasks, loading, problems, onOpen }: TaskBoardProps) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? tasks : tasks.slice(0, COLLAPSED);

  return (
    <SrmsSectionCard
      title="Perlu Dikerjakan"
      index={1}
      className="h-full"
      rightSlot={
        tasks.length > 0 ? (
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700">{tasks.length} tugas</span>
        ) : undefined
      }
    >
      {problems.map((text) => (
        <p key={text} role="status" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {text}
        </p>
      ))}
      {loading ? (
        <div className="space-y-2" aria-label="Memuat tugas">
          {[0, 1, 2].map((i) => <div key={i} className="h-14 rounded-xl bg-slate-100 animate-pulse" />)}
        </div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <CheckCircle2 size={28} className="text-emerald-500" aria-hidden="true" />
          <p className="text-sm text-slate-500">Tidak ada pekerjaan yang menunggu Anda.</p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((task) => {
            const late = task.tipe === 'PERINGATAN';
            const Icon = late ? AlertTriangle : ClipboardList;
            return (
              <li key={task.id}>
                <button
                  type="button"
                  onClick={() => onOpen(task.tautan)}
                  className="group flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${late ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-600'}`}>
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 group-hover:text-blue-700">{task.judul}</span>
                    <span className="mt-0.5 block text-xs text-slate-500 line-clamp-2">{task.pesan}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                      Sejak {formatDateShort(task.sejak)}
                    </span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-slate-300 group-hover:text-blue-600" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {tasks.length > COLLAPSED && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-3 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
        >
          {expanded ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${tasks.length})`}
        </button>
      )}
    </SrmsSectionCard>
  );
}
