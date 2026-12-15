'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import PublicShell from '@/components/layout/PublicShell';
import { surveyService } from '@/lib/api/services/survey.service';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import type { PartnerSurveyTemplate, PartnerSurveyInvitation, PartnerSurveyResponse, StudentPlacement } from '@/lib/types';
import { CheckCircle2, Building2, User, BookOpen, Send, ShieldCheck, AlertCircle } from 'lucide-react';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

export default function PublicMitraSurveyPage() {
  const params = useParams();
  const token = params.token as string;

  const [isLoading, setIsLoading] = useState(true);
  const [template, setTemplate] = useState<PartnerSurveyTemplate | null>(null);
  const [placement, setPlacement] = useState<StudentPlacement | null>(null);
  const [invitation, setInvitation] = useState<PartnerSurveyInvitation | null>(null);
  const [mitraLabel, setMitraLabel] = useState<string>('');
  const [mahasiswaLabel, setMahasiswaLabel] = useState<string>('');

  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [namaPengisi, setNamaPengisi] = useState('');
  const [jabatanPengisi, setJabatanPengisi] = useState('');
  const [komentar, setKomentar] = useState('');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadPublicForm() {
      try {
        const res = await surveyService.getPublicSurvey(token);
        if (active && res.data?.survey) {
          setTemplate(res.data.survey);
          setInvitation(res.data.invitation);
          if (res.data.invitation.status === 'DIISI') {
            setSubmitted(true);
          }
          if (res.data.invitation.placement) {
            setPlacement(res.data.invitation.placement);
          }
          setMitraLabel(res.data.invitation.nama_mitra || res.data.invitation.placement?.partner?.nama_mitra || 'Mitra Industri');
          setMahasiswaLabel(res.data.invitation.nama_mahasiswa || res.data.invitation.placement?.student?.nama_lengkap || 'Mahasiswa');
          if (res.data.invitation.nama_pembimbing) {
            setNamaPengisi(res.data.invitation.nama_pembimbing);
          }
          setIsLoading(false);
          return;
        }
      } catch {
        // Fallback ke undangan lokal bila token dibuat saat mode lokal
      }

      if (!active) return;
      const tmpls = storageSync.get<PartnerSurveyTemplate[]>(STORAGE_KEYS.SURVEYS, []);
      const invs = storageSync.get<PartnerSurveyInvitation[]>(STORAGE_KEYS.SURVEY_INVITATIONS, []);
      const matchedInv = invs.find(
        (i) => i.token_plain === token || i.id === token || i.token_hash === token || i.token_hash === `hash_${token}`
      );

      if (matchedInv) {
        setInvitation(matchedInv);
        if (matchedInv.status === 'DIISI') setSubmitted(true);
        if (matchedInv.placement) setPlacement(matchedInv.placement);
        const foundTmpl = tmpls.find((t) => t.id === matchedInv.template_id);
        if (foundTmpl) setTemplate(foundTmpl);
      } else {
        const directTmpl = tmpls.find((t) => t.id === token || t.id.toLowerCase() === token?.toLowerCase());
        if (directTmpl) setTemplate(directTmpl);
      }
      setIsLoading(false);
    }

    void loadPublicForm();
    return () => {
      active = false;
    };
  }, [token]);

  const handleScoreChange = (aspectId: string, score: number) => {
    setAnswers((prev) => ({ ...prev, [aspectId]: score }));
    if (errorMessage) setErrorMessage(null);
  };

  const templateId = template?.id ?? '';
  const activeAspects =
    template?.aspek && template.aspek.length > 0
      ? template.aspek
      : [
          { id: 'asp-1', template_id: templateId, nama_aspek: 'Integritas & Etika Profesi', bobot: 30, urutan: 1, is_active: true },
          { id: 'asp-2', template_id: templateId, nama_aspek: 'Kemampuan Teknis & Analisis Sistem', bobot: 40, urutan: 2, is_active: true },
          { id: 'asp-3', template_id: templateId, nama_aspek: 'Komunikasi & Kerja Sama Tim', bobot: 30, urutan: 3, is_active: true },
        ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!template) return;

    if (!namaPengisi.trim()) {
      setErrorMessage('Mohon lengkapi nama lengkap penilai / pembimbing lapangan.');
      return;
    }

    const missing = activeAspects.filter((asp) => typeof answers[asp.id] !== 'number');
    if (missing.length > 0) {
      setErrorMessage(`Mohon pilih skor penilaian untuk seluruh aspek (${missing.length} aspek belum dipilih).`);
      return;
    }

    setIsSubmitting(true);
    const respId = `resp-mitra-${Date.now()}`;
    const newResponse: PartnerSurveyResponse = {
      id: respId,
      invitation_id: invitation?.id || `inv-${token}`,
      template_id: templateId,
      placement_id: placement?.id ?? '',
      sumber: 'TAUTAN_MITRA',
      status: 'TERKIRIM',
      nama_pengisi: namaPengisi.trim(),
      jabatan_pengisi: jabatanPengisi.trim(),
      komentar: komentar.trim() || undefined,
      submitted_at: new Date().toISOString(),
      placement: placement ?? undefined,
      answers: Object.entries(answers).map(([aspectId, score]) => ({
        id: `ans-${Date.now()}-${aspectId}`,
        response_id: respId,
        aspect_id: aspectId,
        skor: score,
      })),
    };

    try {
      await surveyService.submitPublicResponse(token, {
        ...newResponse,
        registrar_answers: activeAspects.map((asp) => ({
          question_id: asp.id,
          aspek: asp.nama_aspek,
          nilai: answers[asp.id],
        })),
      });
    } catch {
      // Tetap simpan ke penyimpanan lokal jika server tidak terjangkau
    } finally {
      surveyService.saveResponseLocal(newResponse);
      if (invitation?.id) {
        storageSync.update<PartnerSurveyInvitation>(STORAGE_KEYS.SURVEY_INVITATIONS, invitation.id, { status: 'DIISI' }, []);
      }
      setIsSubmitting(false);
      setSubmitted(true);
    }
  };

  if (isLoading) {
    return (
      <PublicShell title="Instrumen Kepuasan Mitra Perusahaan" badgeText="Akses Bebas Akun">
        <div className="card text-center py-12 px-6 max-w-lg mx-auto space-y-3">
          <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
            <ShieldCheck size={24} />
          </div>
          <p className="text-sm font-semibold text-slate-700">Memuat Formulir Kuesioner Mitra...</p>
        </div>
      </PublicShell>
    );
  }

  if (submitted) {
    return (
      <PublicShell badgeText="Survei Kepuasan Mitra">
        <MotionCard index={0} interactive={false} className="card text-center py-12 px-6 max-w-lg mx-auto space-y-4">
          <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
            <CheckCircle2 size={30} />
          </div>
          <WordRevealHeading as="h2" text="Terima Kasih atas Penilaian Anda" className="text-xl font-bold text-slate-900" />
          <p className="text-sm text-slate-600 leading-relaxed">
            Evaluasi dari <strong>{mitraLabel || placement?.partner?.nama_mitra}</strong> telah tersimpan sebagai bahan peningkatan mutu lulusan Program Studi Sistem Informasi.
          </p>
          <div className="pt-3 border-t border-slate-200 text-xs text-slate-500">
            Tautan kuesioner ini telah ditandai selesai dan tidak dapat dikirim ulang.
          </div>
        </MotionCard>
      </PublicShell>
    );
  }

  if (!template) {
    return (
      <PublicShell title="Instrumen Kepuasan Mitra Perusahaan" badgeText="Akses Bebas Akun">
        <div className="card text-center py-12 px-6 max-w-lg mx-auto space-y-3">
          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <AlertCircle size={24} />
          </div>
          <p className="text-sm font-semibold text-slate-800">Tautan kuesioner tidak ditemukan atau sudah kedaluwarsa</p>
          <p className="text-sm text-slate-500">Mohon hubungi Koordinator KP/PSI/PDLK Program Studi untuk meminta tautan yang baru.</p>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell title="Instrumen Kepuasan Mitra Perusahaan" badgeText="Akses Bebas Akun">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        <MotionCard index={0} interactive={false} className="card space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 uppercase tracking-wider">
            <ShieldCheck size={15} className="text-blue-600" />
            <span>Keterangan Penempatan Mahasiswa</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 text-sm">
            <div className="flex items-start gap-2.5">
              <Building2 size={16} className="text-slate-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500">Mitra Perusahaan</p>
                <p className="font-semibold text-slate-900">{mitraLabel || placement?.partner?.nama_mitra || 'PT Mitra Industri'}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <User size={16} className="text-slate-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500">Nama Mahasiswa</p>
                <p className="font-semibold text-slate-900">{mahasiswaLabel || placement?.student?.nama_lengkap || 'Mahasiswa'}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <BookOpen size={16} className="text-slate-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500">Program</p>
                <p className="font-semibold text-slate-900">Program {template.program || placement?.program}</p>
              </div>
            </div>
          </div>
        </MotionCard>

        <MotionCard index={1} interactive={false} className="card space-y-4">
          <WordRevealHeading as="h3" text="Identitas Pembimbing Lapangan" className="text-base font-semibold text-slate-900" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Nama Lengkap Penilai</label>
              <input type="text" required value={namaPengisi} onChange={(e) => setNamaPengisi(e.target.value)} placeholder="Nama Bapak/Ibu penilai..." className="input-field" />
            </div>
            <div>
              <label className="label">Jabatan di Perusahaan</label>
              <input type="text" required value={jabatanPengisi} onChange={(e) => setJabatanPengisi(e.target.value)} placeholder="Contoh: Engineering Manager" className="input-field" />
            </div>
          </div>
        </MotionCard>

        <MotionCard index={2} interactive={false} className="card space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <WordRevealHeading as="h3" text="Penilaian Aspek Kompetensi Mahasiswa" className="text-base font-semibold text-slate-900" />
              <p className="text-xs text-slate-500 mt-0.5">Skala 1 (Sangat Kurang) hingga {template.skala_maks || 5} (Sangat Baik)</p>
            </div>
          </div>

          <div className="space-y-4 divide-y divide-slate-100">
            {activeAspects.map((asp, idx) => {
              const currentScore = answers[asp.id];
              const scaleButtons = Array.from({ length: template.skala_maks || 5 }, (_, i) => i + 1);
              return (
                <div key={asp.id} className="pt-4 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-slate-900">{idx + 1}. {asp.nama_aspek}</p>
                    {asp.deskripsi && <p className="text-xs text-slate-500 mt-0.5">{asp.deskripsi}</p>}
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <div className="flex items-center gap-1.5 bg-slate-50 p-1.5 rounded-xl border border-slate-200 w-full sm:w-auto justify-between sm:justify-start">
                      {scaleButtons.map((val) => {
                        const isSelected = currentScore === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-label={`Nilai ${val} dari ${template.skala_maks || 5} untuk ${asp.nama_aspek}`}
                            aria-pressed={isSelected}
                            onClick={() => handleScoreChange(asp.id, val)}
                            className={`w-11 h-11 rounded-xl flex items-center justify-center font-bold text-sm transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-blue-700 text-white shadow-xs'
                                : 'bg-white text-slate-700 hover:bg-blue-50 border border-slate-200'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </MotionCard>

        <MotionCard index={3} interactive={false} className="card space-y-2">
          <label className="label">Masukan Tambahan untuk Program Studi (Opsional)</label>
          <textarea rows={3} value={komentar} onChange={(e) => setKomentar(e.target.value)} placeholder="Tuliskan masukan penguatan kurikulum atau kompetensi lulusan..." className="textarea-field text-sm" />
        </MotionCard>

        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={isSubmitting} className="btn-primary text-sm px-6 py-2.5 w-full sm:w-auto">
            <Send size={15} aria-hidden="true" /> {isSubmitting ? 'Menyimpan Penilaian…' : 'Kirim Penilaian Mitra'}
          </button>
        </div>
      </form>
    </PublicShell>
  );
}
