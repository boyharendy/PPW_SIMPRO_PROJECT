'use client';

import Link from '@/components/layout/RoleLink';
import { BarChart3, ShieldAlert } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import CaseList from '@/components/aduan/CaseList';

export default function Page() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Antrean Aduan Masuk"
        description="Daftar laporan dan aspirasi anonim mahasiswa untuk diverifikasi, didisposisikan, dan dipantau kepatuhan SLA-nya."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/dashboard/kelola/aduan/sensitif" className="btn-secondary text-sm">
              <ShieldAlert size={15} /> Kanal Sensitif
            </Link>
            <Link href="/dashboard/kelola/aduan/rekap" className="btn-secondary text-sm">
              <BarChart3 size={15} /> Rekap Statistik
            </Link>
          </div>
        }
      />
      <CaseList />
    </div>
  );
}
