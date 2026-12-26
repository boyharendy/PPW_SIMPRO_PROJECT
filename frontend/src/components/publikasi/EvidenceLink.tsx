'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { resolveRpsDocumentUrl, rpsDocumentKind } from '@/lib/rps-document';

/** Bukti: tautan/DOI dibuka langsung, berkas unggahan lewat URL bertanda tangan. */
export default function EvidenceLink({ value, label }: { value?: string; label?: string }) {
  const [error, setError] = useState('');
  const bukti = (value || '').trim();
  if (!bukti) return <span>-</span>;

  const isDoi = /^10\.\d{4,9}\//.test(bukti);
  const kind = rpsDocumentKind(bukti);
  if (!isDoi && kind === 'none') return <span>{bukti}</span>;

  async function open() {
    setError('');
    try {
      const link = document.createElement('a');
      link.href = isDoi ? `https://doi.org/${bukti}` : await resolveRpsDocumentUrl(bukti);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bukti belum dapat dibuka.');
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 max-w-full">
      <button type="button" onClick={() => void open()} className="inline-flex items-center gap-1 text-blue-600 hover:underline max-w-full">
        <span className="truncate">{label || (kind === 'attachment' ? 'Buka berkas bukti' : bukti)}</span>
        <ExternalLink size={12} className="shrink-0" />
      </button>
      {error && <span role="alert" className="text-rose-600">{error}</span>}
    </span>
  );
}
