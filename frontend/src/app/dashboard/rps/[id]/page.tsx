'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, UserPlus, Send, Check, FileCheck, ShieldCheck, Upload, Plus, Edit3 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import LoadErrorNotice, { errorText } from '@/components/ui/LoadErrorNotice';
import RpsDocumentLink from '@/components/rps/RpsDocumentLink';
import { uploadRpsDocument } from '@/lib/rps-document';
import { AddLecturerModal } from '@/components/srms/QuickReferenceModals';
import { formatDateShort } from '@/lib/utils';
import { canUserEditRps, isRpsEditable } from '@/lib/rps-utils';
import { useApp } from '@/lib/context';
import { rpsService, referenceService, type EnrichedRpsSubmission } from '@/lib/api';
import type { EligibleLecturerOption } from '@/lib/publication-verifiers';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

const PILAR_LABELS: Record<string, string> = {
  KESELARASAN_CPL_CPMK: '1. Keselarasan CPL – CPMK – Sub CPMK',
  BAHAN_KAJIAN: '2. Bahan Kajian & Kedalaman Materi',
  METODE_PEMBELAJARAN: '3. Metode & Skenario Pembelajaran',
  BENTUK_BOBOT_PENILAIAN: '4. Bentuk & Bobot Penilaian Asesmen',
  REFERENSI: '5. Referensi Pustaka Terkini',
};

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const { user } = useApp();

  const [rps, setRps] = useState<EnrichedRpsSubmission | null>(null);
  const [lecturers, setLecturers] = useState<EligibleLecturerOption[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [addLecturerOpen, setAddLecturerOpen] = useState(false);
  const [versionModalOpen, setVersionModalOpen] = useState(false);
  const [newVersionFile, setNewVersionFile] = useState<File | null>(null);
  const [newVersionNote, setNewVersionNote] = useState('');
  const [versionError, setVersionError] = useState<string | null>(null);
  const [ratifyOpen, setRatifyOpen] = useState(false);
  const [selectedReviewerId, setSelectedReviewerId] = useState('');
  const [catatanPengesahan, setCatatanPengesahan] = useState('Dokumen RPS telah memenuhi 5 komponen mutu dan disahkan untuk perkuliahan.');
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNoticeState] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const setNotice = (text: string | null, tone: 'ok' | 'error' = 'ok') => setNoticeState(text ? { text, tone } : null);

  const [refreshTick, setRefreshTick] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadDetail = useCallback(async () => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!id) return;
    let active = true;
    Promise.all([rpsService.getSubmissionById(id), referenceService.getLecturers()])
      .then(([subRes, lecRes]) => {
        if (!active) return;
        setLoadError(null);
        if (subRes.data) setRps(subRes.data);
        if (lecRes.data) setLecturers(lecRes.data);
      })
      .catch((err) => {
        if (!active) return;
        setRps(null);
        setLoadError(errorText(err, 'Detail RPS gagal dimuat.'));
      });
    return () => {
      active = false;
    };
  }, [id, user.activeRole, refreshTick]);

  if (!rps) {
    return (
      <div className="space-y-6">
        <PageHeader title={loadError ? 'Detail RPS' : 'Memuat Detail RPS'} description="Mengambil informasi dokumen RPS mata kuliah..." backHref="/dashboard/rps" backLabel="Kembali ke Daftar RPS" />
        {loadError ? <LoadErrorNotice message={loadError} onRetry={() => void loadDetail()} /> : <div className="card py-12 text-center text-sm text-slate-500">Memuat detail RPS...</div>}
      </div>
    );
  }

  const canEditRps = canUserEditRps(rps, user, user.activeRole);
  const canAssignReviewer = (user.activeRole === 'GKM' || user.activeRole === 'KAPRODI') && rps.status !== 'DISAHKAN';
  const canSubmitDraft = user.activeRole === 'DOSEN' && (rps.status === 'DRAF' || rps.status === 'PERLU_REVISI');
  const canUpdateVersion = user.activeRole === 'DOSEN' && isRpsEditable(rps) && canEditRps;
  const canRatify = user.activeRole === 'KAPRODI' && rps.status === 'DISETUJUI';
  const canOpenReviewForm =
    (user.activeRole === 'GKM' || user.activeRole === 'DOSEN') &&
    rps.dosen_pengampu_id !== user.id &&
    (rps.status === 'DIAJUKAN' || rps.status === 'DIREVIEW');

  const eligibleReviewers = lecturers.filter((l) => l.id !== rps.dosen_pengampu_id);
  const latestReview = rps.reviews?.[0];
  const isReviewCompleted =
    latestReview?.status === 'SELESAI' ||
    rps.status === 'DISETUJUI' ||
    rps.status === 'PERLU_REVISI' ||
    rps.status === 'DISAHKAN';
  const canViewReviewDetails = isReviewCompleted || user.activeRole !== 'DOSEN' || rps.dosen_pengampu_id !== user.id;
  const reviewItems =
    latestReview?.items && latestReview.items.length > 0
      ? latestReview.items
      : Object.keys(PILAR_LABELS).map((k, idx) => ({
          id: `default-${idx}`,
          review_id: 'rev',
          komponen: k,
          hasil: rps.status === 'DISAHKAN' || rps.status === 'DISETUJUI' ? 'SESUAI' : 'BELUM_DINILAI',
          catatan: '',
        }));

  const handleSubmitForReview = async () => {
    setIsBusy(true);
    try {
      await rpsService.submitForReview(rps.id);
      await loadDetail();
      setNotice('Dokumen RPS berhasil diajukan ke GKM untuk proses penelaahan.');
    } catch (err) {
      setNotice(errorText(err, 'Gagal mengajukan dokumen RPS.'), 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleUploadNewVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVersionFile) {
      setVersionError('Pilih berkas RPS (PDF/DOCX) yang akan diunggah.');
      return;
    }
    setIsBusy(true);
    setVersionError(null);
    try {
      const doc = await uploadRpsDocument(rps.id, newVersionFile);
      await rpsService.updateSubmission(rps.id, {
        dokumen_url: doc,
        catatan_pengaju: newVersionNote.trim() || undefined,
      });
      setVersionModalOpen(false);
      setNewVersionFile(null);
      setNewVersionNote('');
      await loadDetail();
      setNotice('Versi terbaru dokumen RPS berhasil diunggah.');
    } catch (err) {
      // Tampilkan di dalam modal agar pengguna bisa langsung mencoba lagi.
      setVersionError(errorText(err, 'Gagal mengunggah versi baru RPS.'));
    } finally {
      setIsBusy(false);
    }
  };

  const handleAssignReviewer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReviewerId) return;
    setIsBusy(true);
    try {
      await rpsService.assignReviewer(rps.id, selectedReviewerId);
      setAssignOpen(false);
      await loadDetail();
      setNotice('Dosen reviewer berhasil ditugaskan untuk menelaah dokumen RPS ini.');
    } catch (err) {
      setNotice(errorText(err, 'Gagal menetapkan reviewer RPS.'), 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRatify = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBusy(true);
    try {
      await rpsService.ratifySubmission(rps.id, catatanPengesahan);
      setRatifyOpen(false);
      await loadDetail();
      setNotice('Dokumen RPS telah resmi disahkan oleh Ketua Program Studi.');
    } catch (err) {
      setNotice(errorText(err, 'Gagal mengesahkan dokumen RPS.'), 'error');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${rps.course?.kode_mk || rps.course_id.toUpperCase()} — ${(rps.course?.nama_mk || rps.course_name || 'Detail RPS').replace(/\s*\([A-Z]{2,}\d+\)\s*$/, '')}`}
        description={`Periode ${rps.tahun_akademik || rps.academic_period?.tahun_ajaran || '2024/2025'} • Versi ${rps.versi_terbaru}.0`}
        backHref="/dashboard/rps"
        backLabel="Kembali ke Daftar RPS"
        badge={<StatusBadge status={rps.status} size="sm" />}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {canEditRps && (
              <Link href={`/dashboard/rps/${rps.id}/edit`} className="btn-secondary text-sm">
                <Edit3 size={15} /> Edit Pengajuan RPS
              </Link>
            )}
            {canUpdateVersion && (
              <button
                type="button"
                onClick={() => {
                  setNewVersionFile(null);
                  setVersionError(null);
                  setVersionModalOpen(true);
                }}
                className="btn-secondary text-sm"
              >
                <Upload size={15} /> Perbarui Versi Berkas
              </button>
            )}
            {canSubmitDraft && (
              <button type="button" disabled={isBusy} onClick={() => void handleSubmitForReview()} className="btn-primary text-sm">
                <Send size={15} /> Ajukan untuk Review
              </button>
            )}
            {canAssignReviewer && (
              <button type="button" onClick={() => setAssignOpen(true)} className="btn-secondary text-sm">
                <UserPlus size={15} /> Tugaskan Reviewer
              </button>
            )}
            {canOpenReviewForm && (
              <Link href={`/dashboard/rps/review/${rps.id}`} className="btn-primary text-sm">
                <FileCheck size={15} /> Isi Telaah 5 Pilar
              </Link>
            )}
            {canRatify && (
              <button type="button" onClick={() => setRatifyOpen(true)} className="btn-success text-sm">
                <ShieldCheck size={15} /> Sahkan RPS
              </button>
            )}
          </div>
        }
      />

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-xl border text-xs font-medium ${notice.tone === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MotionCard index={0} interactive={false} className="card md:col-span-2 space-y-3">
          <WordRevealHeading as="h3" text="Informasi Dokumen RPS" className="text-base font-semibold text-slate-900" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-xs text-slate-500 block">Dosen Pengampu Utama</span>
              <span className="font-semibold text-slate-900">
                {rps.dosen_pengampu_nama || rps.dosen_pengampu?.nama_lengkap || 'Dosen Pengampu'}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Beban Kredit</span>
              <span className="font-semibold text-slate-900">{rps.course?.sks || 3} SKS</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Dosen Reviewer</span>
              <span className="font-medium text-slate-800">
                {latestReview?.reviewer?.nama_lengkap || 'Belum Ditugaskan'}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Status Pengesahan</span>
              <span className="font-medium text-slate-800">
                {rps.disahkan_at ? `Disahkan pada ${formatDateShort(rps.disahkan_at)}` : 'Menunggu penyelesaian review & pengesahan'}
              </span>
            </div>
          </div>
          {rps.catatan_pengaju && (
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-700">
              <span className="font-semibold text-slate-800 block mb-1">Ringkasan Pembaruan Versi RPS</span>
              <p className="leading-relaxed whitespace-pre-line">{rps.catatan_pengaju}</p>
            </div>
          )}
        </MotionCard>

        <MotionCard index={1} interactive={false} className="card space-y-3">
          <WordRevealHeading as="h3" text="Riwayat Versi Berkas" className="text-base font-semibold text-slate-900" />
          <div className="space-y-2">
            {rps.versions.map((ver) => (
              <div key={ver.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-slate-900">Versi {ver.nomor_versi}.0</div>
                  <div className="text-slate-500 truncate max-w-[160px]">{ver.file_name}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-slate-500">{formatDateShort(ver.created_at)}</span>
                  <RpsDocumentLink url={ver.file_path} label="Buka" />
                </div>
              </div>
            ))}
          </div>
        </MotionCard>
      </div>

      <MotionCard index={2} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <WordRevealHeading as="h3" text="Hasil Telaah 5 Komponen Mutu RPS" className="text-base font-semibold text-slate-900" />
            <p className="text-xs text-slate-500 mt-0.5">
              Rekomendasi Reviewer: <strong>{latestReview?.rekomendasi || 'Menunggu Penilaian'}</strong>
            </p>
          </div>
          {latestReview?.rekomendasi && <StatusBadge status={latestReview.rekomendasi} size="sm" />}
        </div>

        {!canViewReviewDetails ? (
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600">
            Hasil telaah reviewer belum dapat ditampilkan kepada dosen pengampu sebelum proses review diselesaikan.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reviewItems.map((item) => (
                <div key={item.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-slate-900">{PILAR_LABELS[item.komponen] || item.komponen}</span>
                    {item.hasil === 'SESUAI' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        <Check size={12} /> Sesuai
                      </span>
                    ) : item.hasil === 'PERLU_PERBAIKAN' ? (
                      <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                        Perlu Perbaikan
                      </span>
                    ) : item.hasil === 'TIDAK_SESUAI' ? (
                      <span className="text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                        Tidak Sesuai
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Belum Dinilai</span>
                    )}
                  </div>
                  {item.catatan && <p className="text-xs text-slate-600">{item.catatan}</p>}
                </div>
              ))}
            </div>

            {latestReview?.catatan_umum && (
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white text-sm">
                <span className="text-xs font-semibold text-slate-700 block mb-1">Catatan Evaluasi Reviewer</span>
                <p className="text-slate-600 leading-relaxed">&ldquo;{latestReview.catatan_umum}&rdquo;</p>
              </div>
            )}
          </>
        )}
      </MotionCard>

      <Modal open={versionModalOpen} onClose={() => setVersionModalOpen(false)} title="Perbarui Versi Berkas RPS" size="md">
        <form onSubmit={(e) => void handleUploadNewVersion(e)} className="space-y-4">
          <div>
            <label className="label" htmlFor="rps-new-version">Pilih Berkas PDF / DOCX Baru</label>
            <input
              id="rps-new-version"
              type="file"
              accept=".pdf,.docx"
              className="input-field text-xs"
              required
              onChange={(e) => setNewVersionFile(e.target.files?.[0] || null)}
            />
          </div>
          <div>
            <label className="label" htmlFor="rps-new-version-note">Catatan Perubahan Versi (opsional)</label>
            <input
              id="rps-new-version-note"
              type="text"
              value={newVersionNote}
              onChange={(e) => setNewVersionNote(e.target.value)}
              placeholder="Contoh: Perbaikan bobot penilaian sesuai masukan reviewer"
              className="input-field text-sm"
            />
          </div>
          {versionError && (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {versionError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setVersionModalOpen(false)} className="btn-secondary text-sm">Batal</button>
            <button type="submit" disabled={isBusy} className="btn-primary text-sm">Unggah Versi Baru</button>
          </div>
        </form>
      </Modal>

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Tugaskan Dosen Reviewer RPS" size="md">
        <form onSubmit={(e) => void handleAssignReviewer(e)} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label mb-0">Pilih Dosen Reviewer (Selain Pengampu)</label>
              <button
                type="button"
                onClick={() => setAddLecturerOpen(true)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
              >
                <Plus size={12} /> Tambah Dosen Baru
              </button>
            </div>
            <select value={selectedReviewerId} onChange={(e) => setSelectedReviewerId(e.target.value)} className="select-field" required>
              <option value="">Pilih dosen reviewer...</option>
              {eligibleReviewers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nama}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setAssignOpen(false)} className="btn-secondary text-sm">Batal</button>
            <button type="submit" disabled={isBusy} className="btn-primary text-sm">Simpan Penugasan</button>
          </div>
        </form>
      </Modal>

      <AddLecturerModal
        open={addLecturerOpen}
        onClose={() => setAddLecturerOpen(false)}
        title="Tambah Dosen Reviewer Baru"
        onCreated={(lec) => {
          setLecturers((prev) => [...prev.filter((l) => l.id !== lec.id), lec]);
          setSelectedReviewerId(lec.id);
        }}
      />

      <Modal open={ratifyOpen} onClose={() => setRatifyOpen(false)} title="Pengesahan Dokumen RPS oleh Kaprodi" size="md">
        <form onSubmit={(e) => void handleRatify(e)} className="space-y-4">
          <div>
            <label className="label">Catatan Pengesahan</label>
            <textarea
              rows={3}
              value={catatanPengesahan}
              onChange={(e) => setCatatanPengesahan(e.target.value)}
              className="textarea-field text-sm"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setRatifyOpen(false)} className="btn-secondary text-sm">Batal</button>
            <button type="submit" disabled={isBusy} className="btn-success text-sm">
              <CheckCircle2 size={15} /> Sahkan Sekarang
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
