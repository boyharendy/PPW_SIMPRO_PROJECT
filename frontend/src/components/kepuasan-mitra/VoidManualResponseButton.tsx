'use client';

import { useState } from 'react';
import { errorText } from '@/components/ui/LoadErrorNotice';

interface VoidManualResponseButtonProps {
  /** Menjalankan pembatalan di server; error yang dilempar ditampilkan di bawah tombol. */
  onVoid: () => Promise<void>;
}

/** Tombol pembatalan (VOID) input manual koordinator, dengan konfirmasi dan pesan gagal. */
export default function VoidManualResponseButton({ onVoid }: VoidManualResponseButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVoid = async () => {
    if (!window.confirm('Batalkan (VOID) input manual ini? Respons tidak lagi dihitung dalam rekap.')) return;
    setBusy(true);
    setError(null);
    try {
      await onVoid();
    } catch (err) {
      setError(errorText(err, 'Input manual gagal dibatalkan.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-2 border-t border-slate-200 space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleVoid()}
          className="btn-secondary text-xs text-rose-700 border-rose-200 hover:bg-rose-50 disabled:opacity-60"
        >
          Batalkan Input Manual (VOID)
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
