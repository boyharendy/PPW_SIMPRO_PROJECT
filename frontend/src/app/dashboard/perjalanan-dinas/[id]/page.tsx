'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertTriangle, Calendar, CheckCircle2, Edit3, FileCheck, MapPin, Paperclip, Trash2, UploadCloud } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import TripApprovalModal, { type TripDecision } from '@/components/perjalanan-dinas/TripApprovalModal';
import TripCompletenessModal from '@/components/perjalanan-dinas/TripCompletenessModal';
import { tripService } from '@/lib/api';
import { useUser } from '@/lib/context';
import TripProofList from '@/components/perjalanan-dinas/TripProofList';
import { useBusinessTrips } from '@/lib/use-business-trips';
import {
  canUserDeleteTrip,
  isTripReportable,
  canUserEditTrip,
  getTripBudgetItem,
  getTripLeadName,
  getTripParticipantsDisplay,
  getTripTotalEstimasi,
  getTripTotalRealisasi,
  isTripEditable,
  isTripOwnedByUser,
} from '@/lib/trip-utils';
import type { BusinessTrip } from '@/lib/types';
import { tripFundingLabel, tripPurpose } from '@/lib/trip-funding';
import { formatDateShort, formatDateTime, formatRupiah, getStatusLabel } from '@/lib/utils';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

export default function DetailPerjalananDinasPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, currentRole } = useUser();
  const { trips, rkaDocs, isLoading, reload } = useBusinessTrips(id);

  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showCompletenessModal, setShowCompletenessModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const trip = useMemo(() => trips.find((t) => t.id === id), [trips, id]);

  const participants = useMemo(
    () => (trip ? getTripParticipantsDisplay(trip) : []),
    [trip]
  );
  const budgetItem = useMemo(
    () => (trip ? getTripBudgetItem(trip, rkaDocs) : undefined),
    [trip, rkaDocs]
  );

  if (!trip && isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Perjalanan Dinas Tidak Ditemukan"
          backHref="/dashboard/perjalanan-dinas"
          backLabel="Kembali ke Daftar Perjalanan Dinas"
        />
        <div className="card text-center py-12">
          <p className="text-sm font-semibold text-slate-800">Data perjalanan dinas tidak ditemukan.</p>
        </div>
      </div>
    );
  }

  const isKaprodi = currentRole === 'KAPRODI';
  const isAdminProdi = currentRole === 'ADMIN_PRODI';
  const isDosen = user.roles.includes('DOSEN');
  const isOwner = isTripOwnedByUser(trip, user);

  const canEdit = isTripEditable(trip) && canUserEditTrip(trip, user, currentRole);
  const canDelete = canUserDeleteTrip(trip, user, currentRole);

  const canSubmitReport =
    (isAdminProdi || isDosen) && isOwner && isTripReportable(trip);
  const canVerifyCompleteness = trip.status === 'DILAPORKAN' && !isOwner && (isAdminProdi || isKaprodi);

  // Catatan kekurangan hanya relevan selama berkasnya memang belum lengkap.
  const completenessNote = trip.is_belum_lengkap
    ? trip.catatan_kelengkapan
    : trip.dikonfirmasi_at
    ? 'Laporan dan bukti dinyatakan lengkap.'
    : '';
  const totalEstimasi = getTripTotalEstimasi(trip);
  const totalRealisasi = getTripTotalRealisasi(trip);
  const anggotaOnly = participants
    .filter((p) => p.peran === 'ANGGOTA')
    .map((p) => p.nama);

  const showToast = (message: string) => {
    setSuccessToast(message);
    setTimeout(() => setSuccessToast(null), 5000);
  };

  const handleDecided = (_updated: BusinessTrip, decision: TripDecision) => {
    setShowApprovalModal(false);
    reload();
    const labelMap: Record<TripDecision, string> = {
      DISETUJUI: 'disetujui',
      PERLU_REVISI: 'dikembalikan untuk revisi',
      DITOLAK: 'ditolak',
    };
    showToast(`Usulan perjalanan dinas berhasil ${labelMap[decision]}.`);
  };

  const handleConfirmedCompleteness = (_updated: BusinessTrip, lengkap: boolean) => {
    setShowCompletenessModal(false);
    reload();
    showToast(
      lengkap
        ? 'Kelengkapan berkas perjalanan dinas dikonfirmasi selesai.'
        : 'Perjalanan dinas ditandai belum lengkap.'
    );
  };

  const handleDeleteTrip = async () => {
    await tripService.deleteTrip(trip.id);
    setShowDeleteModal(false);
    router.push('/dashboard/perjalanan-dinas');
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Perjalanan Dinas ke ${trip.tujuan}`}
        description={`Nomor Surat Tugas: ${trip.nomor_surat_tugas || 'Belum Diterbitkan'}`}
        backHref="/dashboard/perjalanan-dinas"
        backLabel="Kembali ke Daftar Perjalanan Dinas"
        badge={<StatusBadge status={trip.status} size="sm" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isKaprodi && trip.status === 'DIAJUKAN' && (
              <button
                onClick={() => setShowApprovalModal(true)}
                className="btn-primary text-xs px-3.5 py-2 flex items-center gap-1.5"
              >
                <CheckCircle2 size={14} /> Tinjau &amp; Setujui
              </button>
            )}

            {canVerifyCompleteness && (
              <button
                onClick={() => setShowCompletenessModal(true)}
                className="btn-primary text-xs px-3.5 py-2 flex items-center gap-1.5"
              >
                <FileCheck size={14} /> Verifikasi Berkas
              </button>
            )}

            {canEdit && (
              <Link
                href={`/dashboard/perjalanan-dinas/${trip.id}/edit`}
                className={
                  isKaprodi && trip.status === 'DIAJUKAN'
                    ? 'btn-secondary text-xs px-3.5 py-2 flex items-center gap-1.5'
                    : 'btn-primary text-xs px-3.5 py-2 flex items-center gap-1.5'
                }
              >
                <Edit3 size={14} /> Edit Pengajuan
              </Link>
            )}

            {canDelete && (
              <button type="button" onClick={() => setShowDeleteModal(true)} className="btn-secondary text-xs px-3.5 py-2 flex items-center gap-1.5 text-rose-700 border-rose-200 hover:bg-rose-50">
                <Trash2 size={14} /> Hapus
              </button>
            )}

            {canSubmitReport && (
              <Link
                href={`/dashboard/perjalanan-dinas/${trip.id}/laporan`}
                className="btn-primary text-xs px-3.5 py-2 flex items-center gap-1.5"
              >
                <UploadCloud size={14} /> {trip.is_belum_lengkap ? 'Lengkapi Bukti & Laporan' : 'Kirim Laporan Realisasi'}
              </Link>
            )}
          </div>
        }
      />

      {successToast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{successToast}</span>
          </div>
          <button
            onClick={() => setSuccessToast(null)}
            className="text-emerald-700 font-bold hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Catatan Keputusan / Kelengkapan */}
      {(trip.catatan_keputusan || completenessNote) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {trip.catatan_keputusan && (
            <div
              className={`rounded-2xl border p-4 text-xs space-y-1 ${
                trip.status === 'PERLU_REVISI'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : trip.status === 'DITOLAK'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <div className="font-semibold text-xs flex items-center gap-1.5">
                {trip.status === 'PERLU_REVISI' && <AlertTriangle size={14} className="text-amber-600" />}
                Catatan Keputusan Kaprodi
              </div>
              <p className="leading-relaxed">{trip.catatan_keputusan}</p>
              {trip.disetujui_at && (
                <p className="text-[11px] opacity-75">
                  Diputuskan pada {formatDateTime(trip.disetujui_at)}
                </p>
              )}
            </div>
          )}

          {completenessNote && (
            <div
              className={`rounded-2xl border p-4 text-xs space-y-1 ${
                trip.is_belum_lengkap
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              }`}
            >
              <div className="font-semibold text-xs flex items-center gap-1.5">
                <FileCheck size={14} /> Catatan Kelengkapan Admin Prodi
              </div>
              <p className="leading-relaxed">{completenessNote}</p>
              {trip.dikonfirmasi_at && (
                <p className="text-[11px] opacity-75">
                  Dikonfirmasi pada {formatDateTime(trip.dikonfirmasi_at)}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Rincian Kegiatan & Pembiayaan */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MotionCard index={0} interactive={false} className="card md:col-span-2 space-y-4">
          <WordRevealHeading as="h3" text="Informasi Surat Tugas & Jadwal" className="text-sm font-semibold text-slate-900" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-400 block mb-0.5">Kota / Lokasi Tujuan:</span>
              <span className="font-semibold text-slate-800 flex items-center gap-1">
                <MapPin size={13} className="text-rose-500" /> {trip.tujuan}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Jadwal Perjalanan:</span>
              <span className="font-semibold text-slate-800 flex items-center gap-1">
                <Calendar size={13} className="text-blue-500" /> {formatDateShort(trip.tanggal_berangkat)} s.d.{' '}
                {formatDateShort(trip.tanggal_kembali)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Pelaksana Utama:</span>
              <span className="font-medium text-slate-800">{getTripLeadName(trip)}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Anggota Rombongan:</span>
              <span className="font-medium text-slate-800">{anggotaOnly.join(', ') || '-'}</span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-slate-400 block mb-0.5">Maksud &amp; Output Kegiatan:</span>
              <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-100 leading-relaxed">
                {tripPurpose(trip)}
              </p>
            </div>
            {trip.laporan_hasil && (
              <div className="sm:col-span-2">
                <span className="text-slate-400 block mb-0.5">Laporan Hasil Perjalanan:</span>
                <p className="text-xs text-slate-700 bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100 leading-relaxed">
                  {trip.laporan_hasil}
                </p>
              </div>
            )}
          </div>
        </MotionCard>

        {/* Anggaran & Pos RKA */}
        <MotionCard index={1} interactive={false} className="card space-y-3">
          <WordRevealHeading as="h3" text="Sumber Pembiayaan" className="text-sm font-semibold text-slate-900" />
          <div>
            <span className="text-xs text-slate-400 block mb-0.5">Sumber Dana:</span>
            <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded border border-blue-100 inline-block">
              {tripFundingLabel(trip)}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-400 block mb-0.5">Alokasi Pos RKA:</span>
            <span className="text-xs text-slate-700 font-medium block">
              {budgetItem
                ? `${budgetItem.kode_pos} — ${budgetItem.nama_pos}`
                : trip.sumber_dana === 'RKA_PRODI'
                ? trip.rka_budget_item_id ? 'Pos RKA tertaut (tahun anggaran tidak aktif)' : 'Belum ditautkan'
                : 'Non-RKA Prodi'}
            </span>
            {budgetItem?.sisa_anggaran !== undefined && (
              <span className="text-[11px] text-slate-500 block mt-0.5">
                Sisa Anggaran: {formatRupiah(budgetItem.sisa_anggaran)}
              </span>
            )}
          </div>
          {trip.batas_laporan && (
            <div className="pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-400 block mb-0.5">Batas Pengumpulan Laporan:</span>
              <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded inline-block">
                {formatDateShort(trip.batas_laporan)}
              </span>
            </div>
          )}
        </MotionCard>
      </div>

      <TripProofList
        tripId={trip.id}
        proofs={trip.proofs}
        canUpload={canEdit || (trip.status === 'DISETUJUI' && (isOwner || isAdminProdi)) || canSubmitReport}
        onUploaded={() => {
          reload();
          showToast('Dokumen perjalanan dinas berhasil diunggah.');
        }}
      />

        {/* Komparasi Estimasi vs Realisasi Biaya */}
      <MotionCard index={2} interactive={false} className="card">
        <WordRevealHeading as="h3" text="Rincian Estimasi vs Realisasi Biaya" className="text-sm font-semibold text-slate-900 mb-3" />
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-left text-slate-400 font-semibold uppercase">
                <th className="py-2.5 px-3">Komponen Biaya</th>
                <th className="py-2.5 px-3">Keterangan</th>
                <th className="py-2.5 px-3 text-right">Estimasi Usulan</th>
                <th className="py-2.5 px-3 text-right">Realisasi Riil</th>
                <th className="py-2.5 px-3">Bukti Berkas</th>
                <th className="py-2.5 px-3 text-right">Selisih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(trip.costs || []).map((b, idx) => {
                const real = b.realisasi_biaya ?? 0;
                const diff = real - b.estimasi_biaya;
                const hasReal = b.realisasi_biaya !== undefined;
                return (
                  <tr key={b.id || `${b.komponen}-${idx}`} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 font-medium text-slate-800">
                      {getStatusLabel(b.komponen)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{b.keterangan || '-'}</td>
                    <td className="py-2.5 px-3 text-right text-slate-600">
                      {formatRupiah(b.estimasi_biaya)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700 font-medium">
                      {hasReal ? formatRupiah(real) : '-'}
                    </td>
                    <td className="py-2.5 px-3">
                      {b.nama_berkas_bukti?.trim() ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <Paperclip size={11} /> {b.nama_berkas_bukti}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right ${
                        !hasReal
                          ? 'text-slate-400'
                          : diff <= 0
                          ? 'text-emerald-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {!hasReal
                        ? '-'
                        : diff === 0
                        ? 'Sesuai'
                        : diff < 0
                        ? `Hemat ${formatRupiah(Math.abs(diff))}`
                        : `Lebih ${formatRupiah(diff)}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 font-medium bg-slate-50/70">
                <td colSpan={2} className="py-3 px-3 text-slate-900 font-semibold">
                  Total Akumulasi Biaya
                </td>
                <td className="py-3 px-3 text-right text-slate-700">
                  {formatRupiah(totalEstimasi)}
                </td>
                <td className="py-3 px-3 text-right text-blue-700 font-semibold">
                  {totalRealisasi > 0 ? formatRupiah(totalRealisasi) : '-'}
                </td>
                <td />
                <td className="py-3 px-3 text-right font-medium">
                  {totalRealisasi <= 0 ? (
                    <span className="text-slate-400">-</span>
                  ) : totalRealisasi <= totalEstimasi ? (
                    <span className="text-emerald-700">
                      Hemat {formatRupiah(totalEstimasi - totalRealisasi)}
                    </span>
                  ) : (
                    <span className="text-rose-600">
                      Lebih {formatRupiah(totalRealisasi - totalEstimasi)}
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </MotionCard>

      <TripApprovalModal trip={trip} rkaDocs={rkaDocs} open={showApprovalModal} onClose={() => setShowApprovalModal(false)} onDecided={handleDecided} />
      <TripCompletenessModal trip={trip} open={showCompletenessModal} onClose={() => setShowCompletenessModal(false)} onConfirmed={handleConfirmedCompleteness} />
      <ConfirmDeleteModal open={showDeleteModal} title="Hapus Pengajuan Perjalanan Dinas" description="Apakah Anda yakin ingin menghapus pengajuan perjalanan dinas ini? Data yang sudah dihapus tidak dapat dikembalikan." itemLabel={`Perjalanan Dinas ke ${trip.tujuan}`} confirmLabel="Hapus Pengajuan" onClose={() => setShowDeleteModal(false)} onConfirm={handleDeleteTrip} />
    </div>
  );
}
