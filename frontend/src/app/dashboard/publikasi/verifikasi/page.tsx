'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { CheckCircle2, Eye, ExternalLink } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import Modal from '@/components/ui/Modal';
import EvidenceLink from '@/components/publikasi/EvidenceLink';
import { isPublicationSubmitted } from '@/lib/publication-utils';
import { formatDateShort, getStatusLabel } from '@/lib/utils';
import { useApp } from '@/lib/context';
import { publicationService } from '@/lib/api';
import type { Publication } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';

export default function Page() {
  const { user } = useApp();
  const canDecide = user.activeRole === 'DOSEN_VERIFIKATOR' || user.activeRole === 'DOSEN';

  const [items, setItems] = useState<Publication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedPub, setSelectedPub] = useState<Publication | null>(null);
  const [decision, setDecision] = useState<'TERVERIFIKASI' | 'DITOLAK'>('TERVERIFIKASI');
  const [catatan, setCatatan] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [refreshTick, setRefreshTick] = useState(0);
  const loadQueue = useCallback(async () => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchQueue() {
      try {
        // Antrean aktif lebih dulu, diikuti riwayat keputusan; draf belum menjadi tugas verifikator.
        const [queueRes, allRes] = await Promise.all([
          publicationService.getVerificationQueue(),
          publicationService.getPublications(),
        ]);
        const queue = queueRes.data || [];
        const history = (allRes.data || []).filter((p) => !queue.some((q) => q.id === p.id));
        const filtered = [...queue, ...history].filter(
          (p) => isPublicationSubmitted(p.status) && (
            p.tipe_pencatat === 'MAHASISWA' ||
            p.status_verifikasi === 'MENUNGGU' ||
            p.status_verifikasi === 'DITOLAK' ||
            p.authors?.some((a) => a.tipe_penulis === 'MAHASISWA'))
        );
        if (active) setItems(filtered);
      } catch {
        if (active) setItems([]);
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void fetchQueue();
    return () => {
      active = false;
    };
  }, [user.activeRole, refreshTick]);

  const handleDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPub || !canDecide) return;
    if (decision === 'DITOLAK' && !catatan.trim()) {
      setErrorMsg('Catatan alasan penolakan atau perbaikan wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await publicationService.verifyPublication(selectedPub.id, {
        status: decision,
        catatan: catatan.trim() || undefined,
        verifikator_nama: user.nama_lengkap,
      });
      await loadQueue();
      setSelectedPub(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan keputusan verifikasi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openDetail = (pub: Publication) => {
    setSelectedPub(pub);
    setDecision('TERVERIFIKASI');
    setCatatan('');
    setErrorMsg(null);
    // Daftar tidak memuat riwayat tahap; ambil detail agar bukti dapat diperiksa.
    publicationService
      .getPublicationById(pub.id)
      .then((res) => setSelectedPub((prev) => (prev?.id === pub.id && res.data ? res.data : prev)))
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Bukti publikasi gagal dimuat.'));
  };

  const getStudentAuthorLabel = (pub: Publication) => {
    const mhs = pub.authors?.find((a) => a.tipe_penulis === 'MAHASISWA') || pub.authors?.[0];
    return mhs?.nama_penulis || pub.pencatat?.nama_lengkap || 'Mahasiswa Pengusul';
  };

  const columns: DataTableColumn<Publication>[] = [
    {
      key: 'judul',
      header: 'Judul Publikasi & Pengusul',
      render: (r) => (
        <div>
          <Link href={`/dashboard/publikasi/${r.id}`} className="font-semibold text-slate-900 hover:text-blue-600 text-sm line-clamp-1">
            {r.judul}
          </Link>
          <div className="text-xs text-slate-500 mt-0.5">
            Pengusul: {getStudentAuthorLabel(r)} • <span className="font-semibold text-blue-700">{r.jenis}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'target',
      header: 'Target & Tahap',
      render: (r) => (
        <div>
          <div className="text-sm font-medium text-slate-800 line-clamp-1">{r.nama_target}</div>
          <div className="mt-1">
            <StatusBadge status={r.status} size="sm" />
          </div>
        </div>
      ),
    },
    {
      key: 'tanggal',
      header: 'Tanggal Catat',
      render: (r) => <span className="text-xs text-slate-500">{formatDateShort(r.updated_at || r.created_at)}</span>,
    },
    {
      key: 'status_verifikasi',
      header: 'Verifikasi',
      render: (r) => <StatusBadge status={r.status_verifikasi || 'MENUNGGU'} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right whitespace-nowrap',
      render: (r) => {
        const isSelfSubmitter = r.dicatat_oleh === user.id;
        const canVerifyRow = canDecide && !isSelfSubmitter && r.status_verifikasi === 'MENUNGGU';
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openDetail(r);
            }}
            className={canVerifyRow ? 'btn-primary text-xs px-3 py-1.5' : 'btn-secondary text-xs px-3 py-1.5'}
          >
            {canVerifyRow ? (
              <>
                <CheckCircle2 size={13} /> Verifikasi
              </>
            ) : (
              <>
                <Eye size={13} /> Detail
              </>
            )}
          </button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Verifikasi Publikasi Mahasiswa"
        description="Validasi keabsahan bukti capaian publikasi ilmiah mahasiswa oleh Dosen Pembimbing atau Dosen Verifikator."
        backHref={user.activeRole === 'DOSEN_VERIFIKATOR' ? '/dashboard' : '/dashboard/publikasi'}
        backLabel={user.activeRole === 'DOSEN_VERIFIKATOR' ? 'Kembali ke Dashboard' : 'Kembali ke Daftar Publikasi'}
      />

      <MotionCard index={0} interactive={false} className="card">
        {isLoading ? (
          <div className="py-12 text-center text-sm text-slate-500">Memuat antrean verifikasi publikasi...</div>
        ) : (
          <DataTable
            columns={columns}
            data={items}
            onRowClick={openDetail}
            emptyMessage="Tidak ada pengajuan publikasi mahasiswa dalam antrean."
          />
        )}
      </MotionCard>

      <Modal open={Boolean(selectedPub)} onClose={() => setSelectedPub(null)} title="Pemeriksaan Bukti Publikasi Mahasiswa" size="md">
        {selectedPub && (
          <form onSubmit={(e) => void handleDecision(e)} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1.5">
              <div><strong>Judul Karya:</strong> {selectedPub.judul}</div>
              <div><strong>Pengusul:</strong> {getStudentAuthorLabel(selectedPub)}</div>
              <div><strong>Jurnal / Konferensi:</strong> {selectedPub.nama_target} ({selectedPub.tahun})</div>
              <div><strong>Tahap Saat Ini:</strong> {getStatusLabel(selectedPub.status)}</div>
              {(selectedPub.stage_logs || []).filter((t) => t.tautan_bukti).map((t) => (
                <div key={t.id}><strong>Bukti {getStatusLabel(t.tahap)}:</strong> <EvidenceLink value={t.tautan_bukti} /></div>
              ))}
              {(selectedPub.url || selectedPub.doi) && (
                <div className="pt-1">
                  <a
                    href={selectedPub.url || `https://doi.org/${selectedPub.doi}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline"
                  >
                    Buka Tautan / DOI Bukti <ExternalLink size={12} />
                  </a>
                </div>
              )}
            </div>

            {!canDecide || selectedPub.dicatat_oleh === user.id || selectedPub.status_verifikasi !== 'MENUNGGU' ? (
              <div className="space-y-2">
                <div className="text-xs text-slate-500">Status Verifikasi:</div>
                <StatusBadge status={selectedPub.status_verifikasi || 'MENUNGGU'} size="md" />
                {selectedPub.catatan_verifikasi && (
                  <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 mt-2">
                    {selectedPub.catatan_verifikasi}
                  </p>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label className="label">Keputusan Verifikasi</label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                      <input type="radio" name="decision" checked={decision === 'TERVERIFIKASI'} onChange={() => setDecision('TERVERIFIKASI')} />
                      <span className="text-xs font-semibold text-emerald-700">Setujui &amp; Verifikasi</span>
                    </label>
                    <label className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                      <input type="radio" name="decision" checked={decision === 'DITOLAK'} onChange={() => setDecision('DITOLAK')} />
                      <span className="text-xs font-semibold text-rose-700">Kembalikan / Revisi</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="label">Catatan Verifikator {decision === 'DITOLAK' ? '(Wajib)' : '(Opsional)'}</label>
                  <textarea
                    rows={3}
                    value={catatan}
                    onChange={(e) => setCatatan(e.target.value)}
                    placeholder="Tuliskan catatan pemeriksaan bukti LoA, DOI, atau prosiding..."
                    className="textarea-field text-sm"
                    required={decision === 'DITOLAK'}
                  />
                </div>
              </>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">{errorMsg}</div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setSelectedPub(null)} className="btn-secondary text-sm">Tutup</button>
              {canDecide && selectedPub.dicatat_oleh !== user.id && selectedPub.status_verifikasi === 'MENUNGGU' && (
                <button type="submit" disabled={isSubmitting} className="btn-primary text-sm">
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Keputusan'}
                </button>
              )}
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
