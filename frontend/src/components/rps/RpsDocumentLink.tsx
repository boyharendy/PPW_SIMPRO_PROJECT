'use client';

import { useState } from 'react';
import { ExternalLink, FileWarning } from 'lucide-react';
import { errorText } from '@/components/ui/LoadErrorNotice';
import { resolveRpsDocumentUrl, rpsDocumentKind } from '@/lib/rps-document';

interface RpsDocumentLinkProps {
  url?: string | null;
  label?: string;
  className?: string;
}

/** Tombol untuk membuka dokumen RPS (berkas unggahan maupun tautan luar). */
export default function RpsDocumentLink({ url, label = 'Buka Dokumen', className }: RpsDocumentLinkProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (rpsDocumentKind(url) === 'none') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
        <FileWarning size={13} aria-hidden="true" /> Belum ada berkas
      </span>
    );
  }

  const open = async () => {
    if (!url) return;
    // Buka jendela lebih dulu agar tidak diblokir browser saat menunggu URL bertanda tangan.
    const win = window.open('', '_blank');
    setBusy(true);
    setError(null);
    try {
      const href = await resolveRpsDocumentUrl(url);
      if (win) {
        win.opener = null;
        win.location.href = href;
      } else {
        window.location.assign(href);
      }
    } catch (err) {
      win?.close();
      setError(errorText(err, 'Dokumen RPS tidak dapat dibuka.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <button
        type="button"
        onClick={() => void open()}
        disabled={busy}
        className={className || 'inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 disabled:opacity-60'}
      >
        <ExternalLink size={13} aria-hidden="true" /> {busy ? 'Membuka...' : label}
      </button>
      {error && (
        <span role="alert" className="text-[11px] text-rose-700">
          {error}
        </span>
      )}
    </span>
  );
}
