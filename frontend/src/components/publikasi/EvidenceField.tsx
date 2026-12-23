'use client';

import React from 'react';

interface EvidenceFieldProps {
  label: string;
  required?: boolean;
  link: string;
  onLinkChange: (value: string) => void;
  file: File | null;
  onFileChange: (file: File | null) => void;
  placeholder?: string;
}

/** Bukti berupa tautan atau berkas unggahan; berkas dipakai bila keduanya diisi. */
export default function EvidenceField({ label, required, link, onLinkChange, file, onFileChange, placeholder }: EvidenceFieldProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="label">{label} {required ? '(Wajib)' : '(Opsional)'} — Tautan</label>
        <input
          type="text"
          value={link}
          onChange={(e) => onLinkChange(e.target.value)}
          placeholder={placeholder || 'https://...'}
          required={required && !file}
          className="input-field text-sm"
        />
      </div>
      <div>
        <label className="label">Atau Unggah Berkas (PDF/JPG/PNG)</label>
        <input
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={(e) => onFileChange(e.target.files?.[0] || null)}
          className="input-field text-sm"
        />
      </div>
    </div>
  );
}
