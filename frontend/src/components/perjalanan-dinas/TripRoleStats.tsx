'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  FileCheck,
  Plane,
  RotateCcw,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import { SrmsStatCard } from '@/components/srms/SrmsComponents';
import { formatRupiah } from '@/lib/utils';

export interface TripRoleStatsData {
  draftCount: number;
  pendingCount: number;
  revisionCount: number;
  approvedCount: number;
  reportedCount: number;
  completedCount: number;
  rejectedCount: number;
  pendingBudget: number;
}

interface TripRoleStatsProps {
  isKaprodi: boolean;
  isAdminProdi: boolean;
  isDosen: boolean;
  roleStats: TripRoleStatsData;
}

export default function TripRoleStats({
  isKaprodi,
  isAdminProdi,
  isDosen,
  roleStats,
}: TripRoleStatsProps) {
  if (isKaprodi) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SrmsStatCard index={0} label="Menunggu Persetujuan" value={roleStats.pendingCount} sublabel="Perlu keputusan Kaprodi" tone="amber" icon={<Clock size={21} />} />
        <SrmsStatCard index={1} label="Disetujui / Berjalan" value={roleStats.approvedCount + roleStats.reportedCount} sublabel="Berjalan & dilaporkan" tone="emerald" icon={<Plane size={21} />} />
        <SrmsStatCard index={2} label="Revisi / Ditolak" value={roleStats.revisionCount + roleStats.rejectedCount} sublabel="Perlu perbaikan / ditolak" tone="rose" icon={<RotateCcw size={21} />} />
        <SrmsStatCard index={3} label="Estimasi Antrean" value={formatRupiah(roleStats.pendingBudget)} sublabel="Usulan berstatus Diajukan" tone="blue" icon={<Wallet size={21} />} />
      </div>
    );
  }

  if (isAdminProdi) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SrmsStatCard index={0} label="Verifikasi Berkas" value={roleStats.reportedCount} sublabel="Menunggu Admin Prodi" tone="amber" icon={<FileCheck size={21} />} />
        <SrmsStatCard index={1} label="Berjalan / Belum Lapor" value={roleStats.approvedCount} sublabel="Menanti laporan hasil" tone="blue" icon={<Plane size={21} />} />
        <SrmsStatCard index={2} label="Menunggu Kaprodi" value={roleStats.pendingCount} sublabel="Dalam antrean persetujuan" tone="violet" icon={<Clock size={21} />} />
        <SrmsStatCard index={3} label="Selesai" value={roleStats.completedCount} sublabel="Berkas lengkap & tuntas" tone="emerald" icon={<CheckCircle2 size={21} />} />
      </div>
    );
  }

  if (isDosen) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SrmsStatCard index={0} label="Draf & Perlu Revisi" value={roleStats.draftCount + roleStats.revisionCount} sublabel="Perlu dilengkapi / diajukan" tone="amber" icon={<Edit3 size={21} />} />
        <SrmsStatCard index={1} label="Menunggu Kaprodi" value={roleStats.pendingCount} sublabel="Usulan sedang ditinjau" tone="blue" icon={<Clock size={21} />} />
        <SrmsStatCard index={2} label="Perlu Laporan Hasil" value={roleStats.approvedCount} sublabel="Siap unggah bukti riil" tone="violet" icon={<UploadCloud size={21} />} />
        <SrmsStatCard index={3} label="Dilaporkan & Selesai" value={roleStats.reportedCount + roleStats.completedCount} sublabel="Telah dilaporkan / tuntas" tone="emerald" icon={<CheckCircle2 size={21} />} />
      </div>
    );
  }

  return null;
}
