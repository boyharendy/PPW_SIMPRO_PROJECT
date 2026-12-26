'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { CheckCircle2, Edit3, ExternalLink, Plus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useLecturers } from '@/lib/hooks/useLecturers';
import PageHeader from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import { formatDateShort, getStatusLabel } from '@/lib/utils';
import { useUser } from '@/lib/context';
import { publicationService } from '@/lib/api/services/publication.service';
import {
  canAssignInternalReviewer,
  canUserDeletePublication,
  canUserEditPublication,
  isPublicationAuthor,
  isPublicationSubmitted,
  nextPublicationStages,
} from '@/lib/publication-utils';
import { uploadEntityDocument } from '@/lib/rps-document';
import type { Publication, PublicationReview } from '@/lib/types';
import { AssignReviewerModal, CompleteReviewModal, UpdateStageModal, VerifyStudentPubModal, type StageUpdate } from './PublicationActionModals';
import { AuthorListSection, InternalReviewSection, StageHistorySection } from './PublicationDetailSections';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

const DOSEN_WRITE_ROLES = ['DOSEN', 'DOSEN_VERIFIKATOR', 'DOSEN_WALI', 'DOSEN_PEMBINA'];

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, currentRole } = useUser();
  const lecturers = useLecturers();

  const [pub, setPub] = useState<Publication | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [stageModal, setStageModal] = useState(false);

  const [assignRevModal, setAssignRevModal] = useState(false);
  const [selectedReviewerId, setSelectedReviewerId] = useState('');
  const [tenggatReview, setTenggatReview] = useState(() => new Date(Date.now() + 14 * 86400000).toLocaleDateString('en-CA'));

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
  const isPublisher = !isKaprodi && currentRole !== 'DOSEN_VERIFIKATOR' && isPublicationAuthor(pub, user);
  const canAssignReviewer =
    (isPublisher || isKaprodi) &&
    (isKaprodi || currentRole === 'DOSEN') &&
    canAssignInternalReviewer(pub.status);
  const canUpdateStage =
    isPublisher && nextPublicationStages(pub.status).length > 0;
  const canForwardKinerja =
    (isKaprodi || (isPublisher && DOSEN_WRITE_ROLES.includes(currentRole))) &&
    ['DITERIMA', 'TERBIT'].includes(pub.status) &&
    pub.status_verifikasi !== 'MENUNGGU' &&
    pub.status_verifikasi !== 'DITOLAK';
  const canVerifyStudentPub =
    !isKaprodi &&
    (currentRole === 'DOSEN' || currentRole === 'DOSEN_VERIFIKATOR') &&
    pub.status_verifikasi === 'MENUNGGU' &&
    isPublicationSubmitted(pub.status) &&
    pub.verifikator_id === user.id;
  const canReviewInternal = !isKaprodi && currentRole === 'DOSEN';
  const canEditPub = canUserEditPublication(pub, user, currentRole);
  const canDeletePub = canUserDeletePublication(pub, user, currentRole);

  const authorIds = new Set(pub.authors?.map((a) => a.user_id).filter(Boolean));
  const authorNames = new Set(pub.authors?.map((a) => a.nama_penulis.toLowerCase()));
  const eligibleReviewers = lecturers.filter(
    (d) => !authorIds.has(d.id) && !authorNames.has(d.nama.toLowerCase())
  );

  const lecturerName = (lecturerId?: string) => lecturers.find((d) => d.id === lecturerId)?.nama;
  const pubWithNames: Publication = {
    ...pub,
    reviews: pub.reviews?.map((r) => ({ ...r, reviewer_nama: r.reviewer_nama || lecturerName(r.reviewer_id) })),
  };

  const verifikatorDisplay =
    pub.verifikator_nama ||
    lecturerName(pub.verifikator_id) ||
    pub.authors?.find((a) => a.tipe_penulis === 'DOSEN')?.nama_penulis ||
    (publisherType === 'MAHASISWA'
      ? 'Dosen Pembimbing / Penulis Pendamping'
      : 'Tidak Diperlukan (Publikasi Dosen)');

  const handleUpdateStage = async ({ file, ...update }: StageUpdate) => {
    const bukti = file ? await uploadEntityDocument('PUBLICATION', pub.id, file) : update.bukti;
    await publicationService.updateStatus(pub.id, { ...update, bukti });
    setPub((await publicationService.getPublicationById(id)).data);
    setStageModal(false);
    setSuccessMsg(`Status publikasi diperbarui menjadi ${getStatusLabel(update.status)}.`);
  };

  const handleForwardKinerjaDosen = async () => {
    setActionError(null);
    try {
      await publicationService.forwardToKinerja(pub.id);
      setPub((await publicationService.getPublicationById(id)).data);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal meneruskan publikasi ke data kinerja dosen.');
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
      setSuccessMsg(`${chosen.nama} ditetapkan sebagai reviewer internal.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menetapkan reviewer internal.');
    }
  };

  const handleStartReview = (rev: PublicationReview) => {
    setCompleteRevModal(rev);
    setRekomendasi('LAYAK_DIAJUKAN');
    setCatatanReview('');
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
      setSuccessMsg('Hasil review internal berhasil disimpan.');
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
      setSuccessMsg('Keputusan verifikasi berhasil disimpan.');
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
      setSuccessMsg('Dosen verifikator berhasil diganti.');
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
      {successMsg && !actionError && (
        <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {successMsg}
        </div>
      )}
      <PageHeader
        title={pub.judul}
        description={`${pub.jenis} • Tahun ${pub.tahun}`}
        backHref={currentRole === 'DOSEN_VERIFIKATOR' ? '/dashboard/publikasi/verifikasi' : '/dashboard/publikasi'}
        backLabel={currentRole === 'DOSEN_VERIFIKATOR' ? 'Kembali ke Verifikasi Publikasi' : 'Kembali ke Daftar Publikasi'}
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
            {canAssignReviewer && (
              <button onClick={() => setAssignRevModal(true)} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5">
                <UserPlus size={14} /> Tetapkan Reviewer Internal
              </button>
            )}
            {canUpdateStage && (
              <button
                onClick={() => setStageModal(true)}
                className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5"
              >
                <Plus size={14} /> Perbarui Status Publikasi
              </button>
            )}
            {pub.authors?.some((a) => a.tipe_penulis === 'DOSEN') &&
              (pub.is_forwarded_to_kinerja ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 size={13} /> Diteruskan ke Data Kinerja Dosen{pub.forwarded_to_kinerja_at ? ` (${formatDateShort(pub.forwarded_to_kinerja_at)})` : ''}
                </span>
              ) : canForwardKinerja && (
                <button
                  type="button"
                  onClick={() => void handleForwardKinerjaDosen()}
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
            {isKaprodi && publisherType === 'MAHASISWA' && pub.status_verifikasi !== 'TERVERIFIKASI' && (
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

      <InternalReviewSection pub={pubWithNames} canReview={canReviewInternal} reviewerId={user.id} onStartReview={handleStartReview} />
      <AuthorListSection pub={pub} />
      <StageHistorySection pub={pub} />

      <UpdateStageModal
        open={stageModal}
        onClose={() => setStageModal(false)}
        currentStatus={pub.status}
        officialLink={pub.url || pub.doi}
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
        error={actionError}
        onSubmit={handleAssignReviewer}
      />
      <CompleteReviewModal
        review={completeRevModal}
        onClose={() => setCompleteRevModal(null)}
        rekomendasi={rekomendasi}
        setRekomendasi={setRekomendasi}
        catatanReview={catatanReview}
        setCatatanReview={setCatatanReview}
        error={actionError}
        onSubmit={handleCompleteReview}
      />
      <VerifyStudentPubModal
        open={verifyModal}
        onClose={() => setVerifyModal(false)}
        verifyDecision={verifyDecision}
        setVerifyDecision={setVerifyDecision}
        verifyCatatan={verifyCatatan}
        setVerifyCatatan={setVerifyCatatan}
        error={actionError}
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