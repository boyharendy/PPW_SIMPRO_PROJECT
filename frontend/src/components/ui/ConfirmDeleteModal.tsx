'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, Trash2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  description: string;
  itemLabel?: string;
  confirmLabel?: string;
  /** Teks tombol selama proses berjalan. */
  busyLabel?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

export default function ConfirmDeleteModal({
  open,
  title,
  description,
  itemLabel,
  confirmLabel = 'Hapus Permanen',
  busyLabel = 'Menghapus...',
  icon = <Trash2 size={14} />,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setIsDeleting(false);
    }
  }, [open]);

  const handleConfirm = async () => {
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      await onConfirm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal open={open} onClose={isDeleting ? () => undefined : onClose} title={title} size="sm">
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900">
          <AlertTriangle size={18} className="text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="leading-relaxed">{description}</p>
            {itemLabel && (
              <p className="font-semibold text-rose-950 break-words">&ldquo;{itemLabel}&rdquo;</p>
            )}
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700"
          >
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            className="btn-secondary text-xs px-3.5 py-2"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {icon}
            {isDeleting ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
