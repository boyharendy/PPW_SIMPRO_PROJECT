'use client';

import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { AddLecturerModal } from '@/components/srms/QuickReferenceModals';
import EvidenceField from '@/components/publikasi/EvidenceField';
import { nextPublicationStages } from '@/lib/publication-utils';
import { getStatusLabel } from '@/lib/utils';
import type { PublicationReview } from '@/lib/types';

export interface StageUpdate {
  status: string;
  tanggal_tahap: string;
  catatan?: string;
  bukti?: string;
  file?: File | null;
}

interface StageModalProps {
  open: boolean;
  onClose: () => void;
  currentStatus: string;
  /** Tautan resmi yang sudah tercatat, dipakai sebagai isian awal bukti terbit. */
  officialLink?: string;
  onSubmit: (update: StageUpdate) => Promise<void>;
}

/** Jenis bukti yang wajib disertakan pada tahap tertentu. */
const STAGE_EVIDENCE: Record<string, { jenis: string; label: string; placeholder: string }> = {
  DIAJUKAN: { jenis: 'BUKTI_SUBMIT', label: 'Bukti Submit', placeholder: 'https://... tautan bukti submit' },
  DITERIMA: { jenis: 'LOA', label: 'Letter of Acceptance (LoA)', placeholder: 'https://... tautan LoA' },
  TERBIT: { jenis: 'DOI_URL', label: 'DOI / URL Terbit', placeholder: '10.xxxx/... atau https://...' },
};

const localToday = () => new Date().toLocaleDateString('en-CA');

function ModalError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">{message}</div>
  );
}

function StageForm({ onClose, currentStatus, officialLink, onSubmit }: Omit<StageModalProps, 'open'>) {
  const options = nextPublicationStages(currentStatus);
  const [tahap, setTahap] = useState(options[0] || '');
  const [tanggal, setTanggal] = useState(localToday);
  const [link, setLink] = useState(options[0] === 'TERBIT' ? officialLink || '' : '');
  const [file, setFile] = useState<File | null>(null);
  const [catatan, setCatatan] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const evidence = STAGE_EVIDENCE[tahap];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        status: tahap,
        tanggal_tahap: tanggal,
        catatan: catatan.trim() || undefined,
        bukti: link.trim() || undefined,
        file: tahap === 'TERBIT' ? null : file,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui tahapan publikasi.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="label">Status Tahap Baru</label>
          <select value={tahap} onChange={(e) => setTahap(e.target.value)} className="select-field text-sm">
            {options.map((st) => (
              <option key={st} value={st}>{getStatusLabel(st)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Tanggal Tahap</label>
          <input
            type="date"
            value={tanggal}
            max={localToday()}
            onChange={(e) => setTanggal(e.target.value)}
            className="input-field text-sm"
            required
          />
        </div>
      </div>
      {tahap === 'TERBIT' ? (
        <div>
          <label className="label">{evidence.label} (Wajib)</label>
          <input
            type="text"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder={evidence.placeholder}
            className="input-field text-sm"
            required
          />
        </div>
      ) : (
        <EvidenceField
          label={evidence?.label || 'Dokumen Pendukung'}
          required={Boolean(evidence)}
          link={link}
          onLinkChange={setLink}
          file={file}
          onFileChange={setFile}
          placeholder={evidence?.placeholder}
        />
      )}
      <div>
        <label className="label">Catatan Progres</label>
        <textarea
          rows={2}
          value={catatan}
          onChange={(e) => setCatatan(e.target.value)}
          placeholder="Catatan perkembangan naskah..."
          className="textarea-field text-sm"
        />
      </div>
      <ModalError message={error} />
      <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
        <button type="button" onClick={onClose} className="btn-secondary text-xs px-4 py-2">Batal</button>
        <button type="submit" disabled={saving} className="btn-primary text-xs px-4 py-2">
          {saving ? 'Menyimpan...' : 'Simpan Status'}
        </button>
      </div>
    </form>
  );
}

export function UpdateStageModal({ open, ...form }: StageModalProps) {
  return (
    <Modal open={open} onClose={form.onClose} title="Perbarui Status Tahapan Publikasi" size="md">
      {open && <StageForm {...form} />}
    </Modal>
  );
}

interface AssignReviewerModalProps {
  open: boolean;
  onClose: () => void;
  eligibleReviewers: { id: string; nama: string }[];
  selectedReviewerId: string;
  setSelectedReviewerId: (v: string) => void;
  tenggatReview: string;
  setTenggatReview: (v: string) => void;
  error?: string | null;
  onSubmit: (e: React.FormEvent) => void;
}

export function AssignReviewerModal({
  open,
  onClose,
  eligibleReviewers,
  selectedReviewerId,
  setSelectedReviewerId,
  tenggatReview,
  setTenggatReview,
  error,
  onSubmit,
}: AssignReviewerModalProps) {
  const [addLecOpen, setAddLecOpen] = useState(false);

  return (
    <>
      <Modal open={open} onClose={onClose} title="Tetapkan Dosen Reviewer Internal" size="md">
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Dosen Reviewer (Bukan Penulis Naskah)</label>
              <button
                type="button"
                onClick={() => setAddLecOpen(true)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
              >
                <Plus size={12} /> Tambah Dosen
              </button>
            </div>
            <select value={selectedReviewerId} onChange={(e) => setSelectedReviewerId(e.target.value)} className="select-field" required>
              <option value="">— Pilih Dosen Reviewer —</option>
              {eligibleReviewers.map((d) => (
                <option key={d.id} value={d.id}>{d.nama}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Tenggat Review Internal</label>
            <input type="date" min={localToday()} value={tenggatReview} onChange={(e) => setTenggatReview(e.target.value)} className="input-field text-xs" required />
          </div>
          <ModalError message={error} />
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={onClose} className="btn-secondary text-xs px-4 py-2">Batal</button>
            <button type="submit" className="btn-primary text-xs px-4 py-2">Tetapkan Reviewer</button>
          </div>
        </form>
      </Modal>

      <AddLecturerModal
        open={addLecOpen}
        onClose={() => setAddLecOpen(false)}
        title="Tambah Dosen Reviewer Internal"
        onCreated={(lec) => setSelectedReviewerId(lec.id)}
      />
    </>
  );
}

interface CompleteReviewModalProps {
  review: PublicationReview | null;
  onClose: () => void;
  rekomendasi: 'LAYAK_DIAJUKAN' | 'PERLU_PERBAIKAN';
  setRekomendasi: (v: 'LAYAK_DIAJUKAN' | 'PERLU_PERBAIKAN') => void;
  catatanReview: string;
  setCatatanReview: (v: string) => void;
  error?: string | null;
  onSubmit: (e: React.FormEvent) => void;
}

export function CompleteReviewModal({
  review,
  onClose,
  rekomendasi,
  setRekomendasi,
  catatanReview,
  setCatatanReview,
  error,
  onSubmit,
}: CompleteReviewModalProps) {
  return (
    <Modal open={Boolean(review)} onClose={onClose} title="Beri Catatan Review Internal" size="md">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1">Rekomendasi</label>
          <select value={rekomendasi} onChange={(e) => setRekomendasi(e.target.value as 'LAYAK_DIAJUKAN' | 'PERLU_PERBAIKAN')} className="select-field">
            <option value="LAYAK_DIAJUKAN">LAYAK DIAJUKAN</option>
            <option value="PERLU_PERBAIKAN">PERLU PERBAIKAN</option>
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1">Catatan Penelaahan</label>
          <textarea rows={3} value={catatanReview} onChange={(e) => setCatatanReview(e.target.value)} className="input-field resize-none text-xs" required placeholder="Tuliskan masukan sebelum naskah diajukan..." />
        </div>
        <ModalError message={error} />
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-secondary text-xs px-4 py-2">Batal</button>
          <button type="submit" className="btn-primary text-xs px-4 py-2">Kirim Catatan</button>
        </div>
      </form>
    </Modal>
  );
}

interface VerifyStudentPubModalProps {
  open: boolean;
  onClose: () => void;
  verifyDecision: 'TERVERIFIKASI' | 'DITOLAK';
  setVerifyDecision: (v: 'TERVERIFIKASI' | 'DITOLAK') => void;
  verifyCatatan: string;
  setVerifyCatatan: (v: string) => void;
  error?: string | null;
  onSubmit: (e: React.FormEvent) => void;
}

export function VerifyStudentPubModal({
  open,
  onClose,
  verifyDecision,
  setVerifyDecision,
  verifyCatatan,
  setVerifyCatatan,
  error,
  onSubmit,
}: VerifyStudentPubModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="Verifikasi Publikasi Mahasiswa" size="md">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="flex gap-3">
          <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 flex-1 cursor-pointer">
            <input type="radio" checked={verifyDecision === 'TERVERIFIKASI'} onChange={() => setVerifyDecision('TERVERIFIKASI')} />
            <span className="text-xs font-semibold text-emerald-700">Setujui Masuk Rekap</span>
          </label>
          <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 flex-1 cursor-pointer">
            <input type="radio" checked={verifyDecision === 'DITOLAK'} onChange={() => setVerifyDecision('DITOLAK')} />
            <span className="text-xs font-semibold text-rose-700">Tolak (Perlu Perbaikan)</span>
          </label>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1">Catatan Pembimbing / Pendamping</label>
          <textarea rows={3} value={verifyCatatan} onChange={(e) => setVerifyCatatan(e.target.value)} className="input-field resize-none text-xs" required={verifyDecision === 'DITOLAK'} placeholder="Catatan verifikasi..." />
        </div>
        <ModalError message={error} />
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-secondary text-xs px-4 py-2">Batal</button>
          <button type="submit" className="btn-primary text-xs px-4 py-2">Simpan Verifikasi</button>
        </div>
      </form>
    </Modal>
  );
}
