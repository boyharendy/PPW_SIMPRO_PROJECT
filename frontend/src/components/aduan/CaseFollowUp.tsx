import { CalendarClock, ShieldAlert, Star } from 'lucide-react';
import type { CaseRow } from '@/components/aduan/CaseList';
import type { StaffOption } from '@/lib/api/services/reference.service';
import { formatDateShort } from '@/lib/utils';

interface CaseFollowUpProps {
  data: CaseRow;
  staff: StaffOption[];
  userId: string;
}

/** Disposisi, rujukan Satgas, dan hasil akhir aduan yang perlu diketahui petugas. */
export default function CaseFollowUp({ data, staff, userId }: CaseFollowUpProps) {
  const dispositions = data.dispositions || [];
  const nameOf = (id?: string) => {
    if (id && id === userId) return 'Anda';
    return staff.find((s) => s.id === id)?.nama_lengkap || 'Penanggung jawab';
  };

  return (
    <>
      {dispositions.length > 0 && (
        <div className="space-y-2">
          <strong className="block text-xs text-slate-900">Disposisi Tindak Lanjut</strong>
          {dispositions.map((d) => (
            <div key={d.id} className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 text-sm text-slate-700 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-blue-900">Kepada: {nameOf(d.kepada_petugas_id)}</span>
                {d.deadline_tindak_lanjut && (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <CalendarClock size={13} aria-hidden="true" /> Tenggat {formatDateShort(d.deadline_tindak_lanjut)}
                  </span>
                )}
              </div>
              {d.catatan_disposisi && <p className="whitespace-pre-wrap">{d.catatan_disposisi}</p>}
            </div>
          ))}
        </div>
      )}
      {data.nomor_referensi_satgas && (
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
          <ShieldAlert size={13} aria-hidden="true" /> Diteruskan ke Satgas PPKPT — referensi {data.nomor_referensi_satgas}
          {data.petugas_satgas ? `, diterima ${data.petugas_satgas}` : ''}
        </p>
      )}
      {data.alasan_penutupan && data.status === 'DITUTUP' && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700">
          <strong className="block text-xs text-slate-900">Catatan Penutupan</strong>
          <p className="whitespace-pre-wrap">{data.alasan_penutupan}</p>
        </div>
      )}
      {Boolean(data.rating_kepuasan) && (
        <p className="text-xs text-slate-700 inline-flex items-center gap-1.5">
          <Star size={13} className="text-amber-500" aria-hidden="true" />
          Penilaian pelapor: <strong>{data.rating_kepuasan} dari 5</strong>
          {data.komentar_kepuasan ? ` — “${data.komentar_kepuasan}”` : ''}
        </p>
      )}
    </>
  );
}
