'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Eye, FileCheck, UserPlus } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import { formatDateShort } from '@/lib/utils';
import { useApp } from '@/lib/context';
import { publicationService, referenceService } from '@/lib/api';
import type { Publication, PublicationReview } from '@/lib/types';
import type { EligibleLecturerOption } from '@/lib/publication-verifiers';
import { canAssignInternalReviewer, isPublicationAuthor } from '@/lib/publication-utils';
import MotionCard from '@/components/motion/MotionCard';

interface ReviewTaskRow {
  id: string;
  publicationId: string;
  judul: string;
  jenis: string;
  penulisUtama: string;
  target: string;
  reviewerNama: string;
  reviewerId: string;
  tenggat: string;
  status: 'DITUGASKAN' | 'SELESAI';
  rekomendasi?: 'LAYAK_DIAJUKAN' | 'PERLU_PERBAIKAN';
  catatan?: string;
}

export default function Page() {
  const { user } = useApp();
  const canAssign = user.activeRole === 'KAPRODI' || user.activeRole === 'DOSEN';
  const canReview = user.activeRole === 'DOSEN' || user.activeRole === 'DOSEN_VERIFIKATOR';

  const [tasks, setTasks] = useState<ReviewTaskRow[]>([]);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [lecturers, setLecturers] = useState<EligibleLecturerOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [activeTask, setActiveTask] = useState<ReviewTaskRow | null>(null);
  const [rekomendasi, setRekomendasi] = useState<'LAYAK_DIAJUKAN' | 'PERLU_PERBAIKAN'>('LAYAK_DIAJUKAN');
  const [catatan, setCatatan] = useState('');
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [selectedPubId, setSelectedPubId] = useState('');
  const [selectedReviewerId, setSelectedReviewerId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [refreshTick, setRefreshTick] = useState(0);
  const loadData = useCallback(async () => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchReviews() {
      try {
        const [revRes, pubRes, lecRes] = await Promise.all([
          publicationService.getReviews().catch(() => ({ data: [] as Array<PublicationReview & { publication?: Publication }> })),
          publicationService.getPublications(),
          referenceService.getLecturers(),
        ]);
        if (!active) return;

        const pubList = pubRes.data || [];
        setPublications(pubList);
        setLecturers(lecRes.data || []);

        const lecturerNames = new Map((lecRes.data || []).map((l) => [l.id, l.nama]));
        const pubById = new Map(pubList.map((p) => [p.id, p]));
        const fromApi: ReviewTaskRow[] = (revRes.data || []).map((r) => {
          const pub = r.publication || pubById.get(r.publication_id);
          const leadAuthor = pub?.authors?.[0]?.nama_penulis || pub?.pencatat?.nama_lengkap || 'Dosen Pengusul';
          return {
            id: r.id,
            publicationId: r.publication_id,
            judul: pub?.judul || 'Manuskrip Publikasi Ilmiah',
            jenis: pub?.jenis || 'JURNAL',
            penulisUtama: leadAuthor,
            target: pub?.nama_target || '-',
            reviewerId: r.reviewer_id,
            reviewerNama: r.reviewer_nama || r.reviewer?.nama_lengkap || lecturerNames.get(r.reviewer_id) || 'Reviewer Internal',
            tenggat: r.tenggat_review || r.ditugaskan_at || new Date().toISOString(),
            status: r.status === 'SELESAI' || r.status === 'SELESAI_REVIEW' ? 'SELESAI' : 'DITUGASKAN',
            rekomendasi: r.rekomendasi,
            catatan: r.catatan_review || r.catatan,
          };
        });

        const fromPubs: ReviewTaskRow[] = pubList
          .flatMap((p) =>
            (p.reviews || []).map((r) => ({
              id: r.id,
              publicationId: p.id,
              judul: p.judul,
              jenis: p.jenis,
              penulisUtama: p.authors?.[0]?.nama_penulis || 'Dosen Pengusul',
              target: p.nama_target,
              reviewerId: r.reviewer_id,
              reviewerNama: r.reviewer_nama || r.reviewer?.nama_lengkap || lecturerNames.get(r.reviewer_id) || 'Reviewer Internal',
              tenggat: r.tenggat_review || r.ditugaskan_at || p.created_at,
              status: (r.status === 'SELESAI' || r.status === 'SELESAI_REVIEW' ? 'SELESAI' : 'DITUGASKAN') as 'DITUGASKAN' | 'SELESAI',
              rekomendasi: r.rekomendasi,
              catatan: r.catatan_review || r.catatan,
            }))
          )
          .filter((row) => !fromApi.some((a) => a.id === row.id));

        const merged = [...fromApi, ...fromPubs];
        setTasks(
          user.activeRole === 'KAPRODI'
            ? merged
            : merged.filter((t) => !t.reviewerId || t.reviewerId === user.id)
        );
      } catch {
        if (active) setTasks([]);
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void fetchReviews();
    return () => {
      active = false;
    };
  }, [user.activeRole, user.id, refreshTick]);

  const handleCompleteReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await publicationService.completeReview(activeTask.id, {
        rekomendasi,
        catatan: catatan.trim(),
      });
      await loadData();
      setActiveTask(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan telaah review internal.');
    } finally {
      setIsSaving(false);
    }
  };

  const assignable = publications.filter(
    (p) => canAssignInternalReviewer(p.status) && (user.activeRole === 'KAPRODI' || isPublicationAuthor(p, user))
  );
  const selectedPubObj = publications.find((p) => p.id === selectedPubId);
  const eligibleReviewers = lecturers.filter((lec) => {
    if (!selectedPubObj) return true;
    if (selectedPubObj.dicatat_oleh === lec.id) return false;
    return !selectedPubObj.authors?.some((a) => a.user_id === lec.id);
  });

  const handleAssignReviewer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPubId || !selectedReviewerId) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const rev = lecturers.find((l) => l.id === selectedReviewerId);
      await publicationService.assignReviewer(selectedPubId, {
        reviewer_id: selectedReviewerId,
        reviewer_nama: rev?.nama,
        tenggat_review: new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA'),
      });
      await loadData();
      setAssignModalOpen(false);
      setSelectedPubId('');
      setSelectedReviewerId('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menugaskan reviewer internal.');
    } finally {
      setIsSaving(false);
    }
  };

  const columns: DataTableColumn<ReviewTaskRow>[] = [
    {
      key: 'judul',
      header: 'Judul Manuskrip & Penulis',
      render: (r) => (
        <div>
          <Link href={`/dashboard/publikasi/${r.publicationId}`} className="font-semibold text-slate-900 hover:text-blue-600 text-sm line-clamp-1">
            {r.judul}
          </Link>
          <div className="text-xs text-slate-500 mt-0.5">
            Penulis: {r.penulisUtama} • <span className="font-semibold text-blue-700">{r.jenis}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'target',
      header: 'Target & Reviewer',
      render: (r) => (
        <div>
          <div className="text-sm font-medium text-slate-800">{r.target}</div>
          <div className="text-xs text-slate-500">Reviewer: {r.reviewerNama}</div>
        </div>
      ),
    },
    {
      key: 'tenggat',
      header: 'Tenggat',
      render: (r) => <span className="text-xs text-slate-500">{formatDateShort(r.tenggat)}</span>,
    },
    {
      key: 'status',
      header: 'Status & Rekomendasi',
      render: (r) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <StatusBadge status={r.status} size="sm" />
          {r.rekomendasi && <StatusBadge status={r.rekomendasi} size="sm" />}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) => {
        const editable = canReview && r.status !== 'SELESAI';
        return (
          <button
            type="button"
            onClick={() => {
              setActiveTask(r);
              setRekomendasi(r.rekomendasi || 'LAYAK_DIAJUKAN');
              setCatatan(r.catatan || '');
              setErrorMsg(null);
            }}
            className={editable ? 'btn-primary text-xs px-3 py-1.5' : 'btn-secondary text-xs px-3 py-1.5'}
          >
            {editable ? <FileCheck size={13} /> : <Eye size={13} />}
            {editable ? 'Beri Telaah' : 'Detail'}
          </button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Review Internal Publikasi"
        description="Penugasan dan penelaahan sejawat internal manuskrip sebelum diajukan ke jurnal atau konferensi."
        backHref="/dashboard/publikasi"
        backLabel="Kembali ke Daftar Publikasi"
        actions={
          canAssign && (
            <button type="button" onClick={() => setAssignModalOpen(true)} className="btn-primary text-sm">
              <UserPlus size={15} /> Tugaskan Reviewer
            </button>
          )
        }
      />

      <MotionCard index={0} interactive={false} className="card">
        {isLoading ? (
          <div className="py-12 text-center text-sm text-slate-500">Memuat daftar tugas review internal...</div>
        ) : (
          <DataTable
            columns={columns}
            data={tasks}
            onRowClick={(r) => {
              setActiveTask(r);
              setRekomendasi(r.rekomendasi || 'LAYAK_DIAJUKAN');
              setCatatan(r.catatan || '');
              setErrorMsg(null);
            }}
            emptyMessage="Belum ada penugasan review internal publikasi."
          />
        )}
      </MotionCard>

      <Modal open={Boolean(activeTask)} onClose={() => setActiveTask(null)} title={activeTask?.status === 'SELESAI' ? 'Hasil Review Internal' : 'Formulir Review Internal'} size="md">
        {activeTask && (
          <form onSubmit={(e) => void handleCompleteReview(e)} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <div><strong>Judul:</strong> {activeTask.judul}</div>
              <div><strong>Penulis:</strong> {activeTask.penulisUtama}</div>
              <div><strong>Target:</strong> {activeTask.target}</div>
            </div>

            {activeTask.status === 'SELESAI' || !canReview ? (
              <div className="space-y-2">
                <StatusBadge status={activeTask.rekomendasi || activeTask.status} size="md" />
                {activeTask.catatan && (
                  <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 leading-relaxed">
                    {activeTask.catatan}
                  </p>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label className="label">Rekomendasi Reviewer</label>
                  <select
                    value={rekomendasi}
                    onChange={(e) => setRekomendasi(e.target.value as 'LAYAK_DIAJUKAN' | 'PERLU_PERBAIKAN')}
                    className="select-field"
                  >
                    <option value="LAYAK_DIAJUKAN">Layak Diajukan ke Jurnal / Konferensi</option>
                    <option value="PERLU_PERBAIKAN">Perlu Perbaikan Manuskrip</option>
                  </select>
                </div>
                <div>
                  <label className="label">Catatan Penelaahan &amp; Masukan</label>
                  <textarea
                    rows={4}
                    value={catatan}
                    onChange={(e) => setCatatan(e.target.value)}
                    placeholder="Tuliskan telaah substansi metodologi, sitasi, dan keselarasan target publikasi..."
                    className="textarea-field text-sm"
                    required
                  />
                </div>
              </>
            )}

            {errorMsg && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{errorMsg}</div>}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setActiveTask(null)} className="btn-secondary text-sm">Tutup</button>
              {activeTask.status !== 'SELESAI' && canReview && (
                <button type="submit" disabled={isSaving} className="btn-primary text-sm">
                  {isSaving ? 'Menyimpan...' : 'Selesaikan Review'}
                </button>
              )}
            </div>
          </form>
        )}
      </Modal>

      <Modal open={assignModalOpen} onClose={() => setAssignModalOpen(false)} title="Tugaskan Reviewer Internal" size="md">
        <form onSubmit={(e) => void handleAssignReviewer(e)} className="space-y-4">
          <div>
            <label className="label">Pilih Manuskrip Publikasi</label>
            <select
              value={selectedPubId}
              onChange={(e) => {
                setSelectedPubId(e.target.value);
                setSelectedReviewerId('');
              }}
              className="select-field"
              required
            >
              <option value="">Pilih manuskrip...</option>
              {assignable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.judul} ({p.jenis})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Dosen Reviewer (Non-Penulis)</label>
            <select
              value={selectedReviewerId}
              onChange={(e) => setSelectedReviewerId(e.target.value)}
              className="select-field"
              required
            >
              <option value="">Pilih dosen reviewer...</option>
              {eligibleReviewers.map((lec) => (
                <option key={lec.id} value={lec.id}>
                  {lec.nama}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 mt-1">Penulis pada manuskrip tersebut otomatis dikecualikan dari daftar reviewer.</p>
          </div>
          {errorMsg && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{errorMsg}</div>}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setAssignModalOpen(false)} className="btn-secondary text-sm">Batal</button>
            <button type="submit" disabled={isSaving} className="btn-primary text-sm">Simpan Penugasan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
