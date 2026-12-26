'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, LogOut, UserRound } from 'lucide-react';
import { useApp } from '@/lib/context';
import { PROFILE_HREF } from '@/lib/navigation';
import { nameInitials } from '@/lib/initials';
import AnimatedDropdown from '@/components/ui/AnimatedDropdown';
import SignOutDialog from '@/components/layout/SignOutDialog';

/** Menu akun di pojok kanan atas: identitas, profil, dan keluar. */
export default function AccountMenu() {
  const { user } = useApp();
  const [open, setOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const fullName = user.nama_lengkap || 'Pengguna';
  const shortName = fullName.split(',')[0].trim();
  const avatar = (
    <span
      aria-hidden="true"
      className="w-9 h-9 rounded-full bg-[#DBEAFE] text-[#1D4ED8] border border-blue-200 flex items-center justify-center font-bold text-sm shrink-0"
    >
      {nameInitials(fullName)}
    </span>
  );

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2.5 py-1 pl-1 pr-2 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer text-left"
        title="Menu akun"
        aria-label={`Menu akun ${fullName}`}
        aria-haspopup="true"
        aria-expanded={open}
      >
        {avatar}
        <span className="hidden sm:flex flex-col justify-center min-w-0">
          <span className="text-xs sm:text-[13px] font-bold text-slate-900 leading-tight truncate max-w-[150px]">
            Halo, {shortName}
          </span>
        </span>
        <ChevronDown
          size={15}
          className={`text-slate-400 shrink-0 transition-transform duration-200 ${open ? 'rotate-180 text-blue-600' : ''}`}
        />
      </button>

      <AnimatedDropdown
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={triggerRef}
        className="w-[min(18rem,calc(100vw-2rem))] overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 bg-slate-50">
          {avatar}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate" title={fullName}>{fullName}</p>
            <p className="text-xs text-slate-500 truncate" title={user.email}>{user.email}</p>
          </div>
        </div>

        <div className="p-1.5 border-b border-slate-100">
          <Link
            href={PROFILE_HREF}
            onClick={() => setOpen(false)}
            className="anime-dropdown-item flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
          >
            <UserRound size={16} className="text-slate-400" aria-hidden="true" />
            Profil Saya
          </Link>
        </div>

        <div className="p-1.5">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setConfirmSignOut(true);
            }}
            className="anime-dropdown-item w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <LogOut size={16} aria-hidden="true" />
            Keluar
          </button>
        </div>
      </AnimatedDropdown>

      <SignOutDialog open={confirmSignOut} onClose={() => setConfirmSignOut(false)} />
    </div>
  );
}
