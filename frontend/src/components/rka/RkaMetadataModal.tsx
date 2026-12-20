'use client';

import React, { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';

interface RkaMetadataModalProps {
  open: boolean;
  tahunAnggaran: number;
  initialJudul: string;
  initialCatatan: string;
  onClose: () => void;
  onSubmit: (data: { judul: string; catatan_revisi: string }) => Promise<void>;
}

export default function RkaMetadataModal({
  open,
  tahunAnggaran,
  initialJudul,
  initialCatatan,
  onClose,
  onSubmit,
}: RkaMetadataModalProps) {
  const [judul, setJudul] = useState(initialJudul);
  const [catatan, setCatatan] = useState(initialCatatan);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setJudul(initialJudul);
      setCatatan(initialCatatan);
    }
  }, [open, initialJudul, initialCatatan]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judul.trim()) return;
    setIsSaving(true);
    try {
      await onSubmit({ judul: judul.trim(), catatan_revisi: catatan.trim() });
    } catch {
      // Penanganan pesan galat ditampilkan melalui banner halaman induk.
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Edit Judul & Metadata Dokumen RKA" size="md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="label">Judul Dokumen RKA</label>
          <input
            type="text"
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
            placeholder={`RKA Program Studi Tahun Anggaran ${tahunAnggaran}`}
            className="input-field text-sm"
            required
          />
        </div>
        <div>
          <label className="label">Catatan / Keterangan Versi Draf</label>
          <textarea
            rows={3}
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            placeholder="Ringkasan arah kebijakan atau catatan penyusunan RKA..."
            className="textarea-field text-sm"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">
            Batal
          </button>
          <button type="submit" disabled={isSaving || !judul.trim()} className="btn-primary text-sm">
            {isSaving ? 'Menyimpan...' : 'Simpan Metadata'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
