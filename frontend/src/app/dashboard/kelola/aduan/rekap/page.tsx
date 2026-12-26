'use client';

import PageHeader from '@/components/ui/PageHeader';
import { ExportMenu } from '@/components/ui/ExportMenu';
import { useCaseData } from '@/components/aduan/CaseList';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import { formatDecimal } from '@/lib/utils';

interface Recap {
  total_aduan: number;
  total_selesai?: number;
  selesai?: number;
  rata_rata_waktu_penyelesaian_hari?: number;
  rata_rata_kepuasan_pelapor?: number;
  total_tereskalasi_kaprodi?: number;
  total_diteruskan_satgas?: number;
  kategori_distribusi: Record<string, number>;
  status_distribusi: Record<string, number>;
}

export default function Page() {
  const { data, error } = useCaseData<Recap>('/aduan/recap');

  const totalAduan = data?.total_aduan ?? 0;

  const kategoriEntries = Object.entries(data?.kategori_distribusi || {});
  const statusEntries = Object.entries(data?.status_distribusi || {});

  const selesai = data?.total_selesai ?? data?.selesai ?? 0;
  const lamaHari = data?.rata_rata_waktu_penyelesaian_hari ?? 0;
  const kepuasan = data?.rata_rata_kepuasan_pelapor ?? 0;
  const ringkasan = [
    { label: 'Total aduan', value: String(totalAduan) },
    { label: 'Selesai atau ditutup', value: String(selesai) },
    {
      label: 'Rata-rata waktu penyelesaian',
      value: selesai > 0 ? lamaHari < 1 ? 'Kurang dari 1 hari' : `${formatDecimal(lamaHari, 1)} hari` : 'Belum ada',
    },
    { label: 'Penilaian kepuasan pelapor', value: kepuasan > 0 ? `${formatDecimal(kepuasan, 2, 0)} dari 5` : 'Belum ada' },
    { label: 'Dieskalasi ke Kaprodi', value: String(data?.total_tereskalasi_kaprodi ?? 0) },
    { label: 'Diteruskan ke Satgas', value: String(data?.total_diteruskan_satgas ?? 0) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rekap Statistik Aduan"
        description="Statistik agregat penyelesaian tiket dan tingkat kepuasan pelapor tanpa memuat narasi individual."
        backHref="/dashboard/kelola/aduan"
        backLabel="Kembali ke Antrean Aduan"
        actions={<ExportMenu exportEndpoint="/aduan/recap" filename="rekap-statistik-aduan" />}
      />

      {error ? (
        <div role="alert" className="card p-6 text-sm text-amber-800 bg-amber-50 border-amber-200">{error}</div>
      ) : !data ? (
        <div className="card py-12 text-center text-sm text-slate-500">Memuat rekap statistik aduan...</div>
      ) : (
        <>
          <MotionCard as="section" index={0} interactive={false} className="card space-y-3">
            <WordRevealHeading as="h2" text="Ringkasan Penyelesaian" className="text-base font-semibold text-slate-900" />
            <dl className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
              {ringkasan.map((item) => (
                <div key={item.label}>
                  <dt className="text-xs text-slate-500">{item.label}</dt>
                  <dd className="text-lg font-semibold text-slate-900">{item.value}</dd>
                </div>
              ))}
            </dl>
          </MotionCard>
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
                          <span className="font-medium text-slate-700 capitalize">{key.replaceAll('_', ' ').toLowerCase()}</span>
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
                          <span className="font-medium text-slate-700 capitalize">{key.replaceAll('_', ' ').toLowerCase()}</span>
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
