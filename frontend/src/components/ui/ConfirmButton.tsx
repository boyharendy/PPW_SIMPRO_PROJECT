'use client';

import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';

interface ConfirmButtonProps {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
  className?: string;
  /** Nama tombol bila isinya hanya ikon. */
  label?: string;
  children: React.ReactNode;
}

/** Tombol untuk tindakan yang tidak dapat dibatalkan: meminta konfirmasi sebelum dijalankan. */
export default function ConfirmButton({
  title,
  description,
  confirmLabel,
  onConfirm,
  className,
  label,
  children,
}: ConfirmButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className} title={label} aria-label={label}>
        {children}
      </button>
      <ConfirmDeleteModal
        open={open}
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        busyLabel="Memproses..."
        icon={<CheckCircle2 size={14} />}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          await onConfirm();
          setOpen(false);
        }}
      />
    </>
  );
}
