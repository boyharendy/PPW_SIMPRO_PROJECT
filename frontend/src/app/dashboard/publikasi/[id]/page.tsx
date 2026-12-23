'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { CheckCircle2, ClipboardCheck, Edit3, ExternalLink, Plus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useLecturers } from '@/lib/hooks/useLecturers';
import PageHeader from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import { formatDateShort } from '@/lib/utils';
import { useUser } from '@/lib/context';
import { publicationService } from '@/lib/api/services/publication.service';
import { canUserDeletePublication, canUserEditPublication } from '@/lib/publication-utils';
import type { Publication, PublicationReview } from '@/lib/types';
import { AssignReviewerModal, CompleteReviewModal, UpdateStageModal, VerifyStudentPubModal } from './PublicationActionModals';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

const DOSEN_WRITE_ROLES = ['DOSEN', 'DOSEN_VERIFIKATOR', 'DOSEN_WALI', 'DOSEN_PEMBINA'];
const MHS_WRITE_ROLES = ['MAHASISWA', 'KETUA_KELAS', 'PENGURUS_HIMPUNAN', 'HIMPUNAN'];

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, currentRole } = useUser();
  const lecturers = useLecturers();

  const [pub, setPub] = useState<Publication | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [stageModal, setStageModal] = useState(false);
  const [newTahap, setNewTahap] = useState<string>('DIAJUKAN');
  const [tanggalTahap, setTanggalTahap] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [jenisBukti, setJenisBukti] = useState<string>('BUKTI_SUBMIT');
  const [newBukti, setNewBukti] = useState('');
  const [newCatatan, setNewCatatan] = useState('');
  const [kinerjaSyncedAt, setKinerjaSyncedAt] = useState<string | null>(null);

  const [assignRevModal, setAssignRevModal] = useState(false);
  const [selectedReviewerId, setSelectedReviewerId] = useState('');
  const [tenggatReview, setTenggatReview] = useState('2025-11-30');

  const [completeRevModal, setCompleteRevModal] = useState<PublicationReview | null>(null);
  const [rekomendasi, setRekomendasi] = useState<'LAYAK_DIAJUKAN' | 'PERLU_PERBAIKAN'>('LAYAK_DIAJUKAN');
  const [catatanReview, setCatatanReview] = useState('');

  const [verifyModal, setVerifyModal] = useState(false);
  const [verifyDecision, setVerifyDecision] = useState<'TERVERIFIKASI' | 'DITOLAK'>('TERVERIFIKASI');
  const [verifyCatatan, setVerifyCatatan] = useState('');
  const [newVerifierId, setNewVerifierId] = useState('');
  const [deleteModal, setDeleteModal] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    publicationService
      .getPublicationById(id)
      .then((res) => {
        if (active && res.data) {
          setPub(res.data);
          setKinerjaSyncedAt(
            typeof window !== 'undefined' ? window.localStorage.getItem(`simpro_pub_kinerja_sync_${id}`) : null
          );
        }
      })
      .catch(() => {
        if (active) {
          setPub(null);
          setLoadError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (!pub || pub.id !== id) {
    return (
      <div role="status" className="card py-12 text-center text-sm text-slate-500">
        {loadError ? 'Publikasi tidak tersedia.' : 'Memuat detail publikasi…'}
      </div>
    );
  }

  const isKaprodi = currentRole === 'KAPRODI';
  const publisherType =
    pub.tipe_pencatat || (pub.authors?.[0]?.tipe_penulis === 'MAHASISWA' ? 'MAHASISWA' : 'DOSEN');
  const isPublisher =
    !isKaprodi &&
    (publisherType === 'MAHASISWA'
      ? MHS_WRITE_ROLES.includes(currentRole)
      : DOSEN_WRITE_ROLES.includes(currentRole));
  const canVerifyStudentPub =
    !isKaprodi &&
    (currentRole === 'DOSEN' || currentRole === 'DOSEN_VERIFIKATOR') &&
    pub.status_verifikasi === 'MENUNGGU' &&
    pub.verifikator_id === user.id;
  const canReviewInternal = !isKaprodi && currentRole === 'DOSEN';
  const canEditPub = canUserEditPublication(pub, user, currentRole);
  const canDeletePub = canUserDeletePublication(pub, user, currentRole);

  const authorIds = new Set(pub.authors?.map((a) => a.user_id).filter(Boolean));
  const authorNames = new Set(pub.authors?.map((a) => a.nama_penulis.toLowerCase()));
  const eligibleReviewers = lecturers.filter(
    (d) => !authorIds.has(d.id) && !authorNames.has(d.nama.toLowerCase())
  );

  const verifikatorDisplay =
    pub.verifikator_nama ||
    pub.authors?.find((a) => a.tipe_penulis === 'DOSEN')?.nama_penulis ||
    (publisherType === 'MAHASISWA'
      ? 'Dosen Pembimbing / Penulis Pendamping'
      : 'Tidak Diperlukan (Publikasi Dosen)');

  const handleUpdateStage = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      await publicationService.updateStatus(pub.id, {
        status: newTahap,
        tanggal_tahap: tanggalTahap,
        jenis_bukti: jenisBukti,
        bukti: newBukti.trim() || undefined,
        catatan: newCatatan.trim() || undefined,
      });
      setPub((await publicationService.getPublicationById(id)).data);
      setNewBukti('');
      setNewCatatan('');
      setStageModal(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui tahapan publikasi.');
    }
  };

  const handleForwardKinerjaDosen = () => {
    const nowLabel = new Date().toISOString().split('T')[0];
    setKinerjaSyncedAt(nowLabel);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(`simpro_pub_kinerja_sync_${pub.id}`, nowLabel);
    }
  };

  const handleAssignReviewer = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = eligibleReviewers.find((d) => d.id === selectedReviewerId);
    if (!chosen) return;
    setActionError(null);
    try {
      await publicationService.assignReviewer(pub.id, {
        reviewer_id: chosen.id,
        reviewer_nama: chosen.nama,
        tenggat_review: tenggatReview,
      });
      setPub((await publicationService.getPublicationById(id)).data);
      setSelectedReviewerId('');
      setAssignRevModal(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menetapkan reviewer internal.');
    }
  };

  const handleCompleteReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeRevModal) return;
    setActionError(null);
    try {
      await publicationService.completeReview(completeRevModal.id, {
        rekomendasi,
        catatan: catatanReview,
      });
      setPub((await publicationService.getPublicationById(id)).data);
      setCompleteRevModal(null);
      setCatatanReview('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menyimpan hasil review internal.');
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      await publicationService.verifyPublication(pub.id, {
        status: verifyDecision,
        catatan: verifyCatatan.trim(),
        verifikator_nama: user.nama_lengkap,
      });
      setPub((await publicationService.getPublicationById(id)).data);
      setVerifyModal(false);
      setVerifyCatatan('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memverifikasi publikasi mahasiswa.');
    }
  };

  const handleChangeVerifier = async () => {
    if (!newVerifierId) return;
    setActionError(null);
    try {
      await publicationService.assignVerifier(pub.id, newVerifierId);
      setPub((await publicationService.getPublicationById(id)).data);
      setNewVerifierId('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengganti dosen verifikator.');
    }
  };

  const handleDeletePublication = async () => {
    await publicationService.deletePublication(pub.id);
    setDeleteModal(false);
    router.push('/dashboard/publikasi');
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {actionError && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {actionError}
        </div>
      )}
      <PageHeader
        title={pub.judul}
        description={`${pub.jenis} • Tahun ${pub.tahun}`}
        backHref="/dashboard/publikasi"
        backLabel="Kembali ke Daftar Publikasi"
        badge={<StatusBadge status={pub.status} size="sm" />}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {canEditPub && (
              <Link href={`/dashboard/publikasi/${pub.id}/edit`} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5">
                <Edit3 size={14} /> Edit Publikasi
              </Link>
            )}
            {canDeletePub && (
              <button
                type="button"
                onClick={() => setDeleteModal(true)}
                className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 text-rose-700 border-rose-200 hover:bg-rose-50"
              >
                <Trash2 size={14} /> Hapus
              </button>
            )}
            {(isPublisher || isKaprodi) && (
              <button onClick={() => setAssignRevModal(true)} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5">
                <UserPlus size={14} /> Tetapkan Reviewer Internal
              </button>
            )}
            {isPublisher && (
              <button
                onClick={() => {
                  setNewTahap(pub.status === 'DRAF' ? 'DIAJUKAN' : pub.status);
                  setStageModal(true);
                }}
                disabled={publisherType === 'MAHASISWA' && pub.status_verifikasi === 'TERVERIFIKASI'}
                className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-50"
              >
                <Plus size={14} /> Perbarui Status Publikasi
              </button>
            )}
            {(isKaprodi || DOSEN_WRITE_ROLES.includes(currentRole)) &&
              pub.authors?.some((a) => a.tipe_penulis === 'DOSEN') &&
              (kinerjaSyncedAt ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 size={13} /> Diteruskan ke Data Kinerja Dosen ({formatDateShort(kinerjaSyncedAt)})
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleForwardKinerjaDosen}
                  className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5"
                >
                  <ExternalLink size={13} /> Teruskan ke Kinerja Dosen
                </button>
              ))}
            {canVerifyStudentPub && (
              <button
                onClick={() => setVerifyModal(true)}
                className="bg-emerald-600 text-white rounded-xl text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5 hover:bg-emerald-700 transition-colors"
              >
                <ShieldCheck size={14} /> Verifikasi Publikasi Mahasiswa
              </button>
            )}
          </div>
        }
      />

      {/* Info Karya Ilmiah & Verifikasi Pembimbing */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MotionCard index={0} interactive={false} className="card md:col-span-2 space-y-4">
          <WordRevealHeading as="h3" text="Informasi Manuskrip & Target" className="text-sm font-semibold text-slate-900" />
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-400 block mb-0.5">Jenis Publikasi:</span>
              <span className="font-semibold text-slate-800">{pub.jenis}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Peringkat / Indeksasi:</span>
              <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                {(pub.peringkat || 'NON_PERINGKAT').replace(/_/g, ' ')}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Target Publikasi:</span>
              <span className="font-medium text-slate-800">{pub.nama_target}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Tahun Terbit / Catat:</span>
              <span className="font-medium text-slate-800">{pub.tahun}</span>
            </div>
            <div className="col-span-2">
              <span className="text-slate-400 block mb-0.5">DOI / Tautan Resmi:</span>
              {pub.url ? (
                <a
                  href={pub.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 hover:underline flex items-center gap-1 truncate"
                >
                  {pub.doi || pub.url} <ExternalLink size={12} />
                </a>
              ) : (
                <span className="text-slate-400">-</span>
              )}
            </div>
          </div>
        </MotionCard>

        {/* Status Verifikasi Mahasiswa */}
        <MotionCard index={1} interactive={false} className="card space-y-3">
          <WordRevealHeading as="h3" text="Verifikasi Rekap" className="text-sm font-semibold text-slate-900" />
          <div>
            <div className="text-xs text-slate-400 mb-1">Status Verifikasi:</div>
            <StatusBadge status={pub.status_verifikasi} size="md" />
          </div>
          <div className="pt-2 border-t border-slate-100 text-xs space-y-1">
            <span className="text-slate-400 block">Dosen Pembimbing / Pendamping:</span>
            <span className="font-medium text-slate-800 block">{verifikatorDisplay}</span>
            {isKaprodi && publisherType === 'MAHASISWA' && (
              <div className="flex items-center gap-1.5 pt-1">
                <select value={newVerifierId} onChange={(e) => setNewVerifierId(e.target.value)} className="select-field text-xs py-1">
                  <option value="">Ganti verifikator...</option>
                  {lecturers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nama}
                    </option>
                  ))}
                </select>
                <button type="button" disabled={!newVerifierId} onClick={() => void handleChangeVerifier()} className="btn-secondary text-xs px-2.5 py-1">
                  Simpan
                </button>
              </div>
            )}
            {pub.catatan_verifikasi && (
              <p className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100 mt-1">
                {pub.catatan_verifikasi}
              </p>
            )}
          </div>
        </MotionCard>
      </div>

      {/* Review Internal Sebelum Diajukan */}
      <MotionCard index={2} interactive={false} className="card space-y-3">
        <div>
          <WordRevealHeading as="h3" text="Review Internal Naskah" className="text-sm font-semibold text-slate-900" />
          <p className="text-xs text-slate-500 mt-0.5">
            Catatan telaah dari dosen reviewer internal (bukan penulis) sebelum naskah diajukan.
          </p>
        </div>
        {!pub.reviews || pub.reviews.length === 0 ? (
          <div className="text-xs text-slate-400 bg-slate-50 border border-slate-100 rounded-xl p-4">
            Belum ada penugasan dosen reviewer internal pada publikasi ini.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pub.reviews.map((rev) => (
              <div
                key={rev.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-800">
                      {rev.reviewer_nama || rev.reviewer?.nama_lengkap || rev.reviewer_id}
                    </span>
                    <StatusBadge status={rev.status} size="sm" />
                    {rev.rekomendasi && <StatusBadge status={rev.rekomendasi} size="sm" />}
                  </div>
                  {rev.tenggat_review && (
                    <div className="text-[11px] text-slate-400">
                      Tenggat Review: {formatDateShort(rev.tenggat_review)}
                    </div>
                  )}
                  {(rev.catatan_review || rev.catatan) && (
                    <p className="text-slate-600 bg-white p-2.5 rounded-lg border border-slate-100">
                      {rev.catatan_review || rev.catatan}
                    </p>
                  )}
                </div>
                {canReviewInternal && rev.status === 'DITUGASKAN' && (
                  <button
                    onClick={() => {
                      setCompleteRevModal(rev);
                      setRekomendasi('LAYAK_DIAJUKAN');
                      setCatatanReview('');
                    }}
                    className="btn-primary text-xs px-3 py-1.5 inline-flex items-center gap-1.5 shrink-0"
                  >
                    <ClipboardCheck size={13} /> Beri Catatan Review
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </MotionCard>

      {/* Daftar Penulis */}
      <MotionCard index={3} interactive={false} className="card">
        <WordRevealHeading as="h3" text="Susunan Penulis Karya" className="text-sm font-semibold text-slate-900 mb-3" />
        <div className="divide-y divide-slate-100">
          {(pub.authors || []).map((p) => (
            <div key={p.id || p.urutan} className="py-2.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-3">
                <span className="font-mono font-bold text-slate-400 w-4 text-center">{p.urutan}</span>
                <div>
                  <div className="font-semibold text-slate-800">{p.nama_penulis}</div>
                  <div className="text-[11px] text-slate-400">Tipe: {p.tipe_penulis}</div>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                {p.peran.replace(/_/g, ' ')}
              </span>
            </div>
          ))}
        </div>
      </MotionCard>

      {/* Riwayat Tahapan */}
      <MotionCard index={4} interactive={false} className="card">
        <WordRevealHeading as="h3" text="Riwayat Tahapan Publikasi" className="text-sm font-semibold text-slate-900 mb-4" />
        <div className="space-y-4 relative before:absolute before:left-3.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-100">
          {(pub.stage_logs || []).map((t, i) => (
            <div key={t.id || i} className="flex items-start gap-4 relative">
              <div className="w-7 h-7 rounded-full bg-blue-50 border-2 border-blue-500 text-blue-600 flex items-center justify-center shrink-0 z-10">
                <CheckCircle2 size={14} />
              </div>
              <div className="flex-1 p-3 rounded-xl border border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800 text-xs">{t.tahap.replace(/_/g, ' ')}</span>
                    <span className="text-[11px] text-slate-400">• {formatDateShort(t.tanggal_tahap)}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Bukti: {t.tautan_bukti || t.nama_berkas_bukti || '-'}
                    {t.catatan ? ` — ${t.catatan}` : ''}
                  </div>
                </div>
                <StatusBadge status={t.status_verifikasi} size="sm" />
              </div>
            </div>
          ))}
        </div>
      </MotionCard>

      <UpdateStageModal
        open={stageModal}
        onClose={() => setStageModal(false)}
        newTahap={newTahap}
        setNewTahap={setNewTahap}
        tanggalTahap={tanggalTahap}
        setTanggalTahap={setTanggalTahap}
        jenisBukti={jenisBukti}
        setJenisBukti={setJenisBukti}
        newBukti={newBukti}
        setNewBukti={setNewBukti}
        newCatatan={newCatatan}
        setNewCatatan={setNewCatatan}
        onSubmit={handleUpdateStage}
      />
      <AssignReviewerModal
        open={assignRevModal}
        onClose={() => setAssignRevModal(false)}
        eligibleReviewers={eligibleReviewers}
        selectedReviewerId={selectedReviewerId}
        setSelectedReviewerId={setSelectedReviewerId}
        tenggatReview={tenggatReview}
        setTenggatReview={setTenggatReview}
        onSubmit={handleAssignReviewer}
      />
      <CompleteReviewModal
        review={completeRevModal}
        onClose={() => setCompleteRevModal(null)}
        rekomendasi={rekomendasi}
        setRekomendasi={setRekomendasi}
        catatanReview={catatanReview}
        setCatatanReview={setCatatanReview}
        onSubmit={handleCompleteReview}
      />
      <VerifyStudentPubModal
        open={verifyModal}
        onClose={() => setVerifyModal(false)}
        verifyDecision={verifyDecision}
        setVerifyDecision={setVerifyDecision}
        verifyCatatan={verifyCatatan}
        setVerifyCatatan={setVerifyCatatan}
        onSubmit={handleVerifySubmit}
      />
      <ConfirmDeleteModal
        open={deleteModal}
        title="Hapus Publikasi Ilmiah"
        description="Apakah Anda yakin ingin menghapus data publikasi ini? Data yang sudah dihapus tidak dapat dikembalikan."
        itemLabel={pub.judul}
        confirmLabel="Hapus Publikasi"
        onClose={() => setDeleteModal(false)}
        onConfirm={handleDeletePublication}
      />
    </div>
  );
}