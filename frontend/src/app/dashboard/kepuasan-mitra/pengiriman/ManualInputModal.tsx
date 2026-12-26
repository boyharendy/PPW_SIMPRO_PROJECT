'use client';

import React, { useState } from 'react';
import Modal from '@/components/ui/Modal';
import type { PartnerSurveyTemplate, PartnerSurveyInvitation } from '@/lib/types';

interface Props {
  open: boolean;
  onClose: () => void;
  invitation: PartnerSurveyInvitation | null;
  template: PartnerSurveyTemplate;
  onSave: (manualData: {
    namaPenilai: string;
    jabatan: string;
    alasanManual: string;
    scores: Record<string, number>;
    catatan: string;
  }) => void;
}

export default function ManualInputModal({ open, onClose, invitation, template, onSave }: Props) {
  const [prevInvId, setPrevInvId] = useState<string | null>(null);
  const [namaPenilai, setNamaPenilai] = useState('');
  const [jabatan, setJabatan] = useState('Pembimbing Lapangan Mitra');
  const [alasanManual, setAlasanManual] = useState('Formulir fisik/dokumen bertanda tangan diterima dari mitra');
  const [scores, setScores] = useState<Record<string, number>>({});
  const [catatan, setCatatan] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentInvId = invitation?.id || null;
  if (currentInvId !== prevInvId) {
    setPrevInvId(currentInvId);
    setNamaPenilai(invitation?.placement?.partner?.nama_kontak || '');
    setJabatan('Pembimbing Lapangan Mitra');
    setAlasanManual('Formulir fisik/dokumen bertanda tangan diterima dari mitra');
    setScores({});
    setCatatan('');
    setErrorMsg(null);
  }

  if (!invitation) return null;

  const aspekList = template?.aspek || [];
  const skalaMaks = template?.skala_maks || 5;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const missing = aspekList.filter((a) => typeof scores[a.id] !== 'number');
    if (missing.length > 0) {
      setErrorMsg(`Mohon pilih skor untuk seluruh aspek penilaian (${missing.length} aspek belum diisi).`);
      return;
    }
    if (!alasanManual.trim()) {
      setErrorMsg('Alasan input manual wajib dicantumkan sebagai jejak audit.');
      return;
    }
    onSave({ namaPenilai, jabatan, alasanManual, scores, catatan });
  };

  return (
    <Modal open={open} onClose={onClose} title="Input Hasil Evaluasi Mitra oleh Koordinator" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div><strong>Mitra:</strong> {invitation.placement?.partner?.nama_mitra || 'Mitra Industri'}</div>
          <div><strong>Program:</strong> {invitation.placement?.program || template?.program}</div>
          <div><strong>Mahasiswa:</strong> {invitation.placement?.student?.nama_lengkap || '-'}</div>
          <div><strong>Instrumen:</strong> {template?.nama}</div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Nama Penilai Mitra</label>
            <input
              type="text"
              value={namaPenilai}
              onChange={(e) => setNamaPenilai(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <div>
            <label className="label">Jabatan Penilai</label>
            <input
              type="text"
              value={jabatan}
              onChange={(e) => setJabatan(e.target.value)}
              className="input-field"
              required
            />
          </div>
        </div>

        <div>
          <label className="label">Alasan Pencatatan Manual (Audit)</label>
          <input
            type="text"
            value={alasanManual}
            onChange={(e) => setAlasanManual(e.target.value)}
            placeholder="Contoh: Lembar evaluasi cetak diterima saat kunjungan monitoring"
            className="input-field"
            required
          />
        </div>

        <div>
          <label className="label">Skor Penilaian per Aspek (Skala 1 – {skalaMaks})</label>
          <div className="space-y-2">
            {aspekList.map((aspek, idx) => (
              <div key={aspek.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-white">
                <div>
                  <div className="text-sm font-medium text-slate-800">{idx + 1}. {aspek.nama_aspek}</div>
                  <div className="text-xs text-slate-500 mt-0.5">Bobot {aspek.bobot}%</div>
                </div>
                <select
                  aria-label={`Skor ${aspek.nama_aspek}`}
                  value={scores[aspek.id] ?? ''}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setScores((prev) => ({ ...prev, [aspek.id]: val }));
                    setErrorMsg(null);
                  }}
                  className="select-compact sm:w-44 font-semibold text-slate-800"
                  required
                >
                  <option value="" disabled>Pilih skor...</option>
                  {Array.from({ length: skalaMaks }, (_, i) => skalaMaks - i).map((val) => (
                    <option key={val} value={val}>
                      Skor {val} / {skalaMaks}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        <div>
          <label className="label">Catatan / Masukan Mitra</label>
          <textarea
            rows={2}
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            placeholder="Masukkan catatan penilaian pembimbing lapangan..."
            className="textarea-field text-sm"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">Batal</button>
          <button type="submit" className="btn-primary text-sm">Simpan Evaluasi</button>
        </div>
      </form>
    </Modal>
  );
}
