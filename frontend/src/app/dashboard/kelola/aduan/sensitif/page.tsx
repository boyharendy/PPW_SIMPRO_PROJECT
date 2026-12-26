'use client';

import Link from 'next/link';
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import CaseList from '@/components/aduan/CaseList';
import { useApp } from '@/lib/context';

export default function Page() {
  const { user } = useApp();
  const isKaprodi = user.activeRole === 'KAPRODI';
  const isPglK =
    (user.activeRole === 'PENGELOLA_ADUAN' && Boolean(user.penanganan_kekerasan)) ||
    user.activeRole === 'PETUGAS_KEKERASAN';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Aduan Sensitif & Kekerasan"
        description="Penanganan khusus laporan kategori perundungan dan kekerasan dengan perlindungan kerahasiaan ketat."
        backHref="/dashboard/kelola/aduan"
        backLabel="Kembali ke Antrean Aduan"
      />

      {isPglK ? (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900">
          <ShieldCheck size={16} className="text-emerald-600 shrink-0 mt-0.5" />
          <span>
            Anda memiliki mandat aktif <strong>Penanganan Kekerasan (PGL-K)</strong> untuk menelaah uraian aduan sensitif dan mencatat penerusan ke Satgas PPKPT.
          </span>
        </div>
      ) : isKaprodi ? (
        <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-700">
          <Lock size={16} className="text-slate-500 shrink-0 mt-0.5" />
          <span>
            <strong>Mode Pemantauan Metadata Kaprodi:</strong> Demi perlindungan pelapor, isi narasi dan percakapan aduan sensitif dirahasiakan dan hanya menampilkan nomor tiket, status penanganan, serta rujukan Satgas.
          </span>
        </div>
      ) : (
        <div className="card p-6 flex items-start gap-3">
          <ShieldAlert size={20} className="text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">Mandat Khusus Diperlukan</h2>
            <p className="text-sm text-slate-600">
              Kanal aduan kategori Perundungan &amp; Kekerasan hanya dapat dibuka oleh Pengelola Aduan yang telah memiliki penunjukan PGL-K dari Ketua Program Studi.
            </p>
            <Link href="/dashboard/kelola/aduan" className="btn-secondary text-xs inline-flex">
              Kembali ke Antrean Aduan Umum
            </Link>
          </div>
        </div>
      )}

      {(isPglK || isKaprodi) && <CaseList sensitive />}
    </div>
  );
}
