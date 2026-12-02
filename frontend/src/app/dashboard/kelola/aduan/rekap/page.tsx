'use client';

import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Clock, MessageSquareHeart, Star } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { SrmsStatCard } from '@/components/srms/SrmsComponents';
import { ExportMenu } from '@/components/ui/ExportMenu';
import { useCaseData } from '@/components/aduan/CaseList';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

interface Recap {
  total_aduan: number;
  total_selesai?: number;
  selesai?: number;
  rata_rata_waktu_penyelesaian_hari?: number;
  rata_rata_kepuasan_pelapor?: number;
  kategori_distribusi: Record<string, number>;
  status_distribusi: Record<string, number>;
}

export default function Page() {
  const { data, error } = useCaseData<Recap>('/aduan/recap');

  const totalAduan = data?.total_aduan ?? 0;
  const totalSelesai = data?.total_selesai ?? data?.selesai ?? 0;
  const avgDays = data?.rata_rata_waktu_penyelesaian_hari ?? 0;
  const avgRating = data?.rata_rata_kepuasan_pelapor ?? 0;

  const kategoriEntries = Object.entries(data?.kategori_distribusi || {});
  const statusEntries = Object.entries(data?.status_distribusi || {});

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/kelola/aduan" className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium">
          <ArrowLeft size={14} /> Kembali ke Antrean Aduan
        </Link>
      </div>

      <PageHeader
        title="Rekap Statistik Aduan"
        description="Statistik agregat penyelesaian tiket dan tingkat kepuasan pelapor tanpa memuat narasi individual."
        actions={<ExportMenu exportEndpoint="/aduan/recap" filename="rekap-statistik-aduan" />}
      />

      {error ? (
        <div role="alert" className="card p-6 text-sm text-amber-800 bg-amber-50 border-amber-200">{error}</div>
      ) : !data ? (
        <div className="card py-12 text-center text-sm text-slate-500">Memuat rekap statistik aduan...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SrmsStatCard index={0} label="Total Aduan Masuk" value={`${totalAduan} Tiket`} sublabel="Akumulasi seluruh kategori" tone="blue" icon={<MessageSquareHeart size={21} />} />
            <SrmsStatCard index={1} label="Telah Diselesaikan" value={`${totalSelesai} Tiket`} sublabel="Status Selesai / Ditutup" tone="emerald" icon={<CheckCircle2 size={21} />} />
            <SrmsStatCard index={2} label="Rata-Rata Durasi" value={`${avgDays.toFixed(1)} Hari`} sublabel="Waktu penyelesaian tiket" tone="violet" icon={<Clock size={21} />} />
            <SrmsStatCard index={3} label="Indeks Kepuasan" value={`${avgRating.toFixed(1)} / 5.0`} sublabel="Umpan balik pelapor" tone="amber" icon={<Star size={21} />} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <MotionCard as="section" index={0} interactive={false} className="card space-y-3">
              <WordRevealHeading as="h2" text="Distribusi per Kategori Aduan" className="text-base font-semibold text-slate-900" />
              {kategoriEntries.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada data kategori aduan.</p>
              ) : (
                <div className="space-y-3">
                  {kategoriEntries.map(([key, n]) => {
                    const pct = totalAduan > 0 ? Math.round((n / totalAduan) * 100) : 0;
                    return (
                      <div key={key} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">{key.replaceAll('_', ' ')}</span>
                          <span className="font-semibold text-slate-900">{n} ({pct}%)</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </MotionCard>

            <MotionCard as="section" index={1} interactive={false} className="card space-y-3">
              <WordRevealHeading as="h2" text="Distribusi Status Penanganan" className="text-base font-semibold text-slate-900" />
              {statusEntries.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada data status aduan.</p>
              ) : (
                <div className="space-y-3">
                  {statusEntries.map(([key, n]) => {
                    const pct = totalAduan > 0 ? Math.round((n / totalAduan) * 100) : 0;
                    return (
                      <div key={key} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">{key.replaceAll('_', ' ')}</span>
                          <span className="font-semibold text-slate-900">{n} ({pct}%)</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </MotionCard>
          </div>
        </>
      )}
    </div>
  );
}
