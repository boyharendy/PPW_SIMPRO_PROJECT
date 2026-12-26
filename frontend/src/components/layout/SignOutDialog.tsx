'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { LogOut } from 'lucide-react';
import { useApp } from '@/lib/context';
import Modal from '@/components/ui/Modal';

interface SignOutDialogProps {
  open: boolean;
  onClose: () => void;
}

/** Konfirmasi keluar. Setelah sesi ditutup, RequireSession mengarahkan ke halaman login. */
export default function SignOutDialog({ open, onClose }: SignOutDialogProps) {
  const { logout } = useApp();
  const [isBusy, setIsBusy] = useState(false);

  if (!open) return null;

  const handleSignOut = async () => {
    setIsBusy(true);
    await logout();
  };

  // Dipasang di body supaya tidak terpotong header yang punya lapisan sendiri.
  return createPortal(
    <Modal
      open
      onClose={onClose}
      title="Keluar dari SIMPRO?"
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={isBusy} className="btn-secondary text-sm">
            Batal
          </button>
          <button type="button" onClick={() => void handleSignOut()} disabled={isBusy} className="btn-danger text-sm">
            <LogOut size={15} aria-hidden="true" /> {isBusy ? 'Mengeluarkan...' : 'Keluar'}
          </button>
        </div>
      }
    >
      <p className="text-sm text-slate-600 leading-relaxed">
        Sesi Anda di perangkat ini akan ditutup. Isian formulir yang belum disimpan akan hilang.
      </p>
    </Modal>,
    document.body
  );
}
