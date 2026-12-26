'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
} from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import LoadErrorNotice from '@/components/ui/LoadErrorNotice';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import TripApprovalModal, { type TripDecision } from '@/components/perjalanan-dinas/TripApprovalModal';
import { useBusinessTrips } from '@/lib/use-business-trips';
import {
  getTripLeadName,
  getTripPolicyWarnings,
  getTripTotalEstimasi,
} from '@/lib/trip-utils';
import type { BusinessTrip } from '@/lib/types';
import { tripFundingLabel, tripPurpose } from '@/lib/trip-funding';
import { formatDateShort, formatRupiah } from '@/lib/utils';
import MotionCard from '@/components/motion/MotionCard';

export default function PersetujuanPerjalananDinasPage() {
  const { trips, rkaDocs, userNameMap, loadError, reload } = useBusinessTrips();
  const [selectedTrip, setSelectedTrip] = useState<BusinessTrip | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Tampilkan semua usulan yang pernah diajukan (kecuali DRAF), prioritaskan antrean DIAJUKAN di atas
  const approvalRows = useMemo(() => {
    const submitted = trips.filter((t) => t.status !== 'DRAF');
    return [...submitted].sort((a, b) => {
      if (a.status === 'DIAJUKAN' && b.status !== 'DIAJUKAN') return -1;
      if (a.status !== 'DIAJUKAN' && b.status === 'DIAJUKAN') return 1;
      return (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at);
    });
  }, [trips]);


  const handleDecided = (updatedTrip: BusinessTrip, decision: TripDecision) => {
    setSelectedTrip(null);
    reload();
    const labelMap: Record<TripDecision, string> = {
      DISETUJUI: 'disetujui',
      PERLU_REVISI: 'dikembalikan untuk revisi',
      DITOLAK: 'ditolak',
    };
    setSuccessToast(
      `Usulan perjalanan dinas ke ${updatedTrip.tujuan} berhasil ${labelMap[decision]}.`
    );
    setTimeout(() => setSuccessToast(null), 5000);
  };

  const columns: DataTableColumn<BusinessTrip>[] = [
    {
      key: 'tujuan',
      header: 'Tujuan & Maksud',
      render: (r) => {
        const warnings = getTripPolicyWarnings(r, rkaDocs);
        return (
          <div className="min-w-0 max-w-md">
            <div className="font-semibold text-slate-800 text-sm">{r.tujuan}</div>
            <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">{tripPurpose(r)}</div>
            {warnings.map((w, idx) => (
              <div
                key={idx}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded mt-1 mr-1"
              >
                <AlertTriangle size={11} /> {w}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      key: 'pelaksana',
      header: 'Pelaksana Usulan',
      render: (r) => {
        const participantCount = r.participants?.length || 1;
        return (
          <div>
            <span className="text-sm font-medium text-slate-800 block">
              {getTripLeadName(r, userNameMap)}
            </span>
            {participantCount > 1 && (
              <span className="text-[11px] text-slate-500">
                +{participantCount - 1} anggota rombongan
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'tgl',
      header: 'Jadwal',
      render: (r) => (
        <span className="text-xs text-slate-600 whitespace-nowrap">
          {formatDateShort(r.tanggal_berangkat)} – {formatDateShort(r.tanggal_kembali)}
        </span>
      ),
    },
    {
      key: 'estimasi',
      header: 'Estimasi Biaya',
      render: (r) => (
        <div className="whitespace-nowrap">
          <span className="text-xs font-semibold text-slate-800">
            {formatRupiah(getTripTotalEstimasi(r))}
          </span>
          <div className="text-[11px] text-slate-500 mt-0.5 max-w-[200px] truncate" title={tripFundingLabel(r)}>
            {tripFundingLabel(r)}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div className="space-y-1">
          <StatusBadge status={r.status} size="sm" />
          {r.nomor_surat_tugas && (
            <div className="text-[11px] font-mono text-slate-500">{r.nomor_surat_tugas}</div>
          )}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) => (
        <button
          onClick={() => setSelectedTrip(r)}
          className={
            r.status === 'DIAJUKAN'
              ? 'btn-primary text-xs px-3 py-1.5 inline-flex items-center gap-1.5'
              : 'btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5'
          }
        >
          {r.status === 'DIAJUKAN' ? (
            <>
              <CheckCircle2 size={13} /> Persetujuan
            </>
          ) : (
            <>
              <Eye size={13} /> Detail
            </>
          )}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Persetujuan Perjalanan Dinas"
        description="Tinjauan, validasi estimasi biaya, dan keputusan persetujuan rencana perjalanan dinas."
        backHref="/dashboard/perjalanan-dinas"
        backLabel="Kembali ke Daftar Perjalanan Dinas"
      />

      {loadError && <LoadErrorNotice message={loadError} onRetry={() => void reload()} />}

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

      <MotionCard index={0} interactive={false} className="card">
        <DataTable
          columns={columns}
          data={approvalRows}
          onRowClick={(row) => setSelectedTrip(row)}
          emptyMessage={loadError ? 'Data belum dapat ditampilkan.' : 'Tidak ada usulan perjalanan dinas yang perlu ditinjau.'}
        />
      </MotionCard>

      <TripApprovalModal
        trip={selectedTrip}
        rkaDocs={rkaDocs}
        userNames={userNameMap}
        open={Boolean(selectedTrip)}
        onClose={() => setSelectedTrip(null)}
        onDecided={handleDecided}
      />
    </div>
  );
}
