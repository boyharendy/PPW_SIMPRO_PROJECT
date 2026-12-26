'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AlertTriangle, Bell, CheckCheck, ClipboardList, Info } from 'lucide-react';
import AnimatedDropdown from '@/components/ui/AnimatedDropdown';
import { useApp } from '@/lib/context';
import { useNotifications } from '@/lib/hooks/useNotifications';
import { canAccess } from '@/lib/navigation';
import type { RoleNotification } from '@/lib/notifications';
import { formatDateTime } from '@/lib/utils';

const TYPE_STYLE: Record<string, { icon: typeof Bell; tone: string }> = {
  PERINGATAN: { icon: AlertTriangle, tone: 'bg-rose-50 text-rose-600' },
  INFO: { icon: Info, tone: 'bg-emerald-50 text-emerald-600' },
};
const TASK_STYLE = { icon: ClipboardList, tone: 'bg-blue-50 text-blue-600' };

/** Lonceng di kepala halaman: pekerjaan yang menunggu dan hasil keputusan dari semua peran akun. */
export default function NotificationBell() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useApp();
  const { items, problem, loading, markRead, refresh } = useNotifications(user.id, user.activeRole);
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const unread = items.filter((n) => !n.is_dibaca);

  useEffect(() => refresh(), [pathname, refresh]);

  const toggle = () => {
    if (!open) refresh();
    setOpen(!open);
  };

  const openItem = (n: RoleNotification) => {
    markRead([n]);
    if (!n.tautan || !canAccess(n.tautan, n.role)) return;
    setOpen(false);
    router.push(n.tautan);
  };

  return (
    // Di layar sempit kotaknya menempel ke tepi kepala halaman supaya tidak terpotong.
    <div className="sm:relative">
      <button
        type="button"
        ref={buttonRef}
        onClick={toggle}
        className="relative w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
        aria-label={unread.length > 0 ? `Lihat notifikasi, ${unread.length} belum dibaca` : 'Lihat notifikasi'}
        aria-haspopup="true"
        aria-expanded={open}
      >
        <Bell size={19} />
        {unread.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 bg-[#2563EB] border-2 border-white rounded-full text-[10px] text-white flex items-center justify-center font-bold">
            {unread.length > 99 ? '99+' : unread.length}
          </span>
        )}
      </button>

      <AnimatedDropdown
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={buttonRef}
        className="max-sm:right-4 w-[calc(100vw-2rem)] sm:w-96 overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50">
          <h3 className="font-semibold text-slate-800 text-sm">
            Notifikasi
            {unread.length > 0 && <span className="ml-1.5 font-medium text-slate-500">({unread.length} baru)</span>}
          </h3>
          {unread.length > 0 && (
            <button
              type="button"
              onClick={() => markRead(unread)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              <CheckCheck size={14} aria-hidden="true" />
              Tandai semua dibaca
            </button>
          )}
        </div>
        {problem && (
          <div role="status" className="flex items-start justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <span>{problem}</span>
            <button type="button" onClick={() => refresh(true)} className="shrink-0 font-semibold text-blue-700 hover:underline cursor-pointer">
              Coba lagi
            </button>
          </div>
        )}
        <div className="max-h-[min(26rem,65vh)] overflow-y-auto divide-y divide-slate-100">
          {loading ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">Memuat notifikasi...</p>
          ) : items.length === 0 ? (
            !problem && <p className="px-4 py-8 text-center text-sm text-slate-500">Belum ada notifikasi. Tidak ada pekerjaan yang menunggu Anda.</p>
          ) : (
            items.map((n) => {
              const { icon: Icon, tone } = TYPE_STYLE[n.jenis] ?? TASK_STYLE;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => openItem(n)}
                  className={`anime-dropdown-item w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    n.is_dibaca ? 'bg-white hover:bg-slate-50' : 'bg-blue-50/40 hover:bg-blue-50'
                  }`}
                >
                  <span className="flex items-start gap-3">
                    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}>
                      <Icon size={15} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${n.is_dibaca ? 'font-medium text-slate-600' : 'font-semibold text-slate-900'}`}>{n.judul}</span>
                      <span className="mt-0.5 block text-xs text-slate-500 line-clamp-2 break-words">{n.isi}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                        {formatDateTime(n.created_at)}
                      </span>
                    </span>
                    {!n.is_dibaca && (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600">
                        <span className="sr-only">Belum dibaca</span>
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </AnimatedDropdown>
    </div>
  );
}
