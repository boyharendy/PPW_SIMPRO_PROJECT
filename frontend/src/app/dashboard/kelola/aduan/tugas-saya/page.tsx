'use client';

import PageHeader from '@/components/ui/PageHeader';
import CaseList from '@/components/aduan/CaseList';

export default function Page() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Tindak Lanjut Aduan Saya"
        description="Daftar tiket aduan yang didisposisikan kepada Anda untuk ditindaklanjuti sesuai batas waktu penyelesaian."
      />
      <CaseList assigned />
    </div>
  );
}
