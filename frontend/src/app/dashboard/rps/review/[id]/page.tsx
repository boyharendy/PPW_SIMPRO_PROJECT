'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { CheckCircle2, Send, AlertCircle } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import RpsDocumentLink from '@/components/rps/RpsDocumentLink';
import { useApp } from '@/lib/context';
import { rpsService, type EnrichedRpsSubmission } from '@/lib/api';
import type { RpsItemResult } from '@/lib/types';
import { RpsImprovementPlansCard } from '@/components/rps/RpsReviewCards';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

interface PilarCheck {
  komponen: string;
  nama: string;
  deskripsi: string;
  /** Kosong sampai reviewer memilih; tidak ada nilai bawaan. */
  hasil: 'SESUAI' | 'PERLU_PERBAIKAN' | 'TIDAK_SESUAI' | '';
  catatan: string;
}

const PILAR_DEFAULT: PilarCheck[] = [
  {
    komponen: 'KESELARASAN_CPL_CPMK',
    nama: '1. Keselarasan CPL – CPMK – Sub CPMK',
    deskripsi: 'Keterpaduan pemetaan Capaian Pembelajaran Lulusan terhadap CPMK dan tahapan Sub-CPMK.',
    hasil: '',
    catatan: '',
  },
  {
    komponen: 'BAHAN_KAJIAN',
    nama: '2. Bahan Kajian & Kedalaman Materi',
    deskripsi: 'Keluasan materi pembelajaran per minggu sesuai jenjang KKNI Level 6.',
    hasil: '',
    catatan: '',
  },
  {
    komponen: 'METODE_PEMBELAJARAN',
    nama: '3. Metode & Skenario Pembelajaran',
    deskripsi: 'Penerapan pembelajaran berpusat pada mahasiswa (studi kasus / proyek kolaboratif).',
    hasil: '',
    catatan: '',
  },
  {
    komponen: 'BENTUK_BOBOT_PENILAIAN',
    nama: '4. Bentuk & Bobot Penilaian Asesmen',
    deskripsi: 'Proporsi bobot asesmen objektif, transparan, dan terukur terhadap masing-masing CPMK.',
    hasil: '',
    catatan: '',
  },
  {
    komponen: 'REFERENSI',
    nama: '5. Referensi Pustaka Terkini',
    deskripsi: 'Kemutakhiran buku ajar utama dan jurnal ilmiah pendukung dalam 5–10 tahun terakhir.',
    hasil: '',
    catatan: '',
  },
];

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useApp();

  const [rps, setRps] = useState<EnrichedRpsSubmission | null>(null);
  const [pilars, setPilars] = useState<PilarCheck[]>(PILAR_DEFAULT);
  const [rekomendasi, setRekomendasi] = useState<'DISETUJUI' | 'PERLU_REVISI' | ''>('');
  const [isAssigned, setIsAssigned] = useState(true);
  const [catatanUmum, setCatatanUmum] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    rpsService.getSubmissionById(id).then((res) => {
      if (!active || !res.data) return;
      setRps(res.data);
      const existing = res.data.reviews?.find((r) => r.reviewer_id === user.id && r.status === 'DITUGASKAN');
      setIsAssigned(Boolean(existing) && res.data.status === 'DIREVIEW');
      if (existing?.catatan_umum) setCatatanUmum(existing.catatan_umum);
      if (existing?.rekomendasi) setRekomendasi(existing.rekomendasi);
      if (existing?.items && existing.items.length > 0) {
        const byKomp = new Map(existing.items.map((i) => [i.komponen, i]));
        setPilars((prev) =>
          prev.map((p) => {
            const matched = byKomp.get(p.komponen as never);
            if (!matched) return p;
            return {
              ...p,
              hasil:
                matched.hasil === 'TIDAK_SESUAI'
                  ? 'TIDAK_SESUAI'
                  : matched.hasil === 'PERLU_PERBAIKAN'
                    ? 'PERLU_PERBAIKAN'
                    : matched.hasil === 'SESUAI'
                      ? 'SESUAI'
                      : '',
              catatan: matched.catatan || '',
            };
          })
        );
      }
    }).catch((err) => {
      if (active) setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat detail RPS.');
    });
    return () => {
      active = false;
    };
  }, [id, user.activeRole, user.id]);

  const butuhPerbaikan = (p: PilarCheck) => p.hasil === 'PERLU_PERBAIKAN' || p.hasil === 'TIDAK_SESUAI';
  const hasPerbaikan = pilars.some(butuhPerbaikan);

  const handleUpdatePilar = (komponen: string, field: 'hasil' | 'catatan', val: string) => {
    const next = pilars.map((p) =>
      p.komponen === komponen ? { ...p, [field]: val } : p
    ) as PilarCheck[];
    setPilars(next);
    if (next.some(butuhPerbaikan)) {
      setRekomendasi('PERLU_REVISI');
    }
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;

    const unrated = pilars.find((p) => p.hasil === '');
    if (unrated) {
      setErrorMsg(`Pilih hasil telaah untuk komponen "${unrated.nama}".`);
      return;
    }
    const missingNote = pilars.find((p) => butuhPerbaikan(p) && !p.catatan.trim());
    if (missingNote) {
      setErrorMsg(`Catatan perbaikan wajib diisi untuk komponen "${missingNote.nama}".`);
      return;
    }
    if (hasPerbaikan && rekomendasi === 'DISETUJUI') {
      setErrorMsg('Rekomendasi tidak dapat Disetujui apabila masih terdapat komponen yang Perlu Perbaikan.');
      return;
    }
    if (!rekomendasi) {
      setErrorMsg('Pilih rekomendasi akhir: Disetujui atau Perlu Revisi.');
      return;
    }
    if (!catatanUmum.trim()) {
      setErrorMsg('Catatan umum hasil telaah wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await rpsService.reviewSubmission(id, {
        rekomendasi: hasPerbaikan ? 'PERLU_REVISI' : rekomendasi,
        komentar: catatanUmum.trim(),
        items: pilars.map((p) => ({
          komponen: p.komponen,
          hasil: p.hasil as RpsItemResult,
          catatan: p.catatan.trim() || undefined,
        })),
      });
      router.push(`/dashboard/rps/${id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan hasil review RPS.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Formulir Review RPS 5 Pilar"
        description="Penelaahan terstruktur dokumen RPS berbasis 5 komponen penjaminan mutu akademik."
        backHref="/dashboard/rps/review-saya"
        backLabel="Kembali ke Tugas Review Saya"
      />

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        <MotionCard index={0} interactive={false} className="card bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500 font-medium">Mata Kuliah Ditelaah</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">
              {rps ? `${rps.course?.kode_mk || rps.course_id.toUpperCase()} — ${rps.course?.nama_mk || rps.course_name}` : 'Memuat Mata Kuliah...'}
            </div>
            {rps && (
              <div className="text-xs text-slate-500 mt-0.5">
                Pengampu: {rps.dosen_pengampu_nama || rps.dosen_pengampu?.nama_lengkap || 'Dosen'} • Versi {rps.versi_terbaru}.0
              </div>
            )}
            {rps?.catatan_pengaju && (
              <p className="text-xs text-slate-600 mt-2 leading-relaxed whitespace-pre-line">
                <span className="font-semibold text-slate-700">Ringkasan pembaruan: </span>
                {rps.catatan_pengaju}
              </p>
            )}
          </div>
          {rps && (
            <RpsDocumentLink
              url={rps.dokumen_url || rps.versions?.[rps.versions.length - 1]?.file_path}
              label="Buka Dokumen RPS"
              className="btn-secondary text-sm disabled:opacity-60"
            />
          )}
        </MotionCard>

        <MotionCard index={1} interactive={false} className="card space-y-4">
          <WordRevealHeading as="h3" text="Instrumen Evaluasi 5 Pilar Mutu RPS" className="text-base font-semibold text-slate-900" />
          <div className="space-y-4 divide-y divide-slate-100">
            {pilars.map((p) => (
              <div key={p.komponen} className="pt-4 first:pt-0 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">{p.nama}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">{p.deskripsi}</p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name={`pilar-${p.komponen}`}
                        checked={p.hasil === 'SESUAI'}
                        onChange={() => handleUpdatePilar(p.komponen, 'hasil', 'SESUAI')}
                      />
                      <span className="font-semibold text-emerald-700">Sesuai</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name={`pilar-${p.komponen}`}
                        checked={p.hasil === 'PERLU_PERBAIKAN'}
                        onChange={() => handleUpdatePilar(p.komponen, 'hasil', 'PERLU_PERBAIKAN')}
                      />
                      <span className="font-semibold text-amber-700">Perlu Perbaikan</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name={`pilar-${p.komponen}`}
                        checked={p.hasil === 'TIDAK_SESUAI'}
                        onChange={() => handleUpdatePilar(p.komponen, 'hasil', 'TIDAK_SESUAI')}
                      />
                      <span className="font-semibold text-rose-700">Tidak Sesuai</span>
                    </label>
                  </div>
                </div>
                <input
                  type="text"
                  value={p.catatan}
                  onChange={(e) => handleUpdatePilar(p.komponen, 'catatan', e.target.value)}
                  placeholder={
                    butuhPerbaikan(p)
                      ? 'Wajib diisi: jelaskan bagian yang perlu diperbaiki atau tidak sesuai...'
                      : 'Catatan telaah tambahan (opsional)...'
                  }
                  className="input-field text-sm"
                  required={butuhPerbaikan(p)}
                />
              </div>
            ))}
          </div>
        </MotionCard>

        <RpsImprovementPlansCard plans={rps?.improvement_plans} />

        <MotionCard index={2} interactive={false} className="card space-y-4">
          <WordRevealHeading as="h3" text="Rekomendasi Akhir Reviewer" className="text-base font-semibold text-slate-900" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              className={`flex items-center gap-2.5 p-3.5 rounded-xl border cursor-pointer ${
                hasPerbaikan ? 'opacity-50 cursor-not-allowed border-slate-200 bg-slate-50' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="rekomendasi"
                disabled={hasPerbaikan}
                checked={!hasPerbaikan && rekomendasi === 'DISETUJUI'}
                onChange={() => setRekomendasi('DISETUJUI')}
              />
              <div>
                <div className="text-sm font-semibold text-emerald-700">Disetujui</div>
                <div className="text-xs text-slate-500">Seluruh 5 pilar sesuai dan siap disahkan Kaprodi</div>
              </div>
            </label>

            <label className="flex items-center gap-2.5 p-3.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
              <input
                type="radio"
                name="rekomendasi"
                checked={hasPerbaikan || rekomendasi === 'PERLU_REVISI'}
                onChange={() => setRekomendasi('PERLU_REVISI')}
              />
              <div>
                <div className="text-sm font-semibold text-amber-700">Perlu Revisi</div>
                <div className="text-xs text-slate-500">Dikembalikan ke dosen pengampu untuk perbaikan</div>
              </div>
            </label>
          </div>

          <div>
            <label className="label">Catatan Umum Evaluasi Reviewer</label>
            <textarea
              rows={3}
              value={catatanUmum}
              onChange={(e) => setCatatanUmum(e.target.value)}
              placeholder="Tuliskan kesimpulan umum hasil review dokumen RPS..."
              className="textarea-field text-sm"
              required
            />
          </div>
        </MotionCard>

        {!isAssigned && (
          <div role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
            Anda tidak memiliki penugasan review yang aktif untuk RPS ini, sehingga formulir tidak dapat dikirim.
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" onClick={() => router.back()} className="btn-secondary text-sm">Batal</button>
          <button type="submit" disabled={isSubmitting || !isAssigned} className="btn-primary text-sm">
            {isSubmitting ? <CheckCircle2 size={15} /> : <Send size={15} />}
            {isSubmitting ? 'Menyimpan...' : 'Selesaikan Review RPS'}
          </button>
        </div>
      </form>
    </div>
  );
}
