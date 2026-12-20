'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Save, Send, CheckCircle2, AlertTriangle, Plus, Trash2, Edit3 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { EvalCpmkSection, EvalEdomSummaryCard, EvalGkmReviewCard, type CpmkRowItem } from '@/components/evaluasi/EvalSidebarCards';
import { useApp } from '@/lib/context';
import { evaluationService, referenceService, type StudentFeedbackSummary } from '@/lib/api';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

type CpmkRow = CpmkRowItem;

const DEFAULT_CPMK: CpmkRow[] = [
  { id: 'c1', kode: 'CPMK-1', deskripsi: 'Mampu menjelaskan konsep analisis dan perancangan sistem informasi', target: 75, capaian: 82 },
  { id: 'c2', kode: 'CPMK-2', deskripsi: 'Mampu memodelkan kebutuhan sistem menggunakan diagram terstandar', target: 75, capaian: 78 },
  { id: 'c3', kode: 'CPMK-3', deskripsi: 'Mampu mengimplementasikan arsitektur aplikasi secara modular', target: 70, capaian: 74 },
  { id: 'c4', kode: 'CPMK-4', deskripsi: 'Mampu menguji kualitas fungsional perangkat lunak berdasarkan skenario uji', target: 75, capaian: 68 },
];

const GRADE_KEYS = ['A', 'AB', 'B', 'BC', 'C', 'D', 'E'] as const;
type GradeKey = (typeof GRADE_KEYS)[number];

export default function Page() {
  const { kelasId } = useParams<{ kelasId: string }>();
  const router = useRouter();
  const { user } = useApp();

  const isDosen = user.activeRole === 'DOSEN' || user.activeRole === 'DOSEN_VERIFIKATOR';
  const isGkmOrKaprodi = user.activeRole === 'GKM' || user.activeRole === 'KAPRODI';

  const [evalId, setEvalId] = useState<string>('');
  const [evalStatus, setEvalStatus] = useState<'DRAF' | 'TERKIRIM' | 'DITINJAU'>('DRAF');
  const [classLabel, setClassLabel] = useState<string>('SI-301 (Kelas A)');
  const [jumlahMhs, setJumlahMhs] = useState<number>(35);
  const [cpmkList, setCpmkList] = useState<CpmkRow[]>(DEFAULT_CPMK);
  const [distribusiNilai, setDistribusiNilai] = useState<Record<GradeKey, number>>({
    A: 10, AB: 8, B: 9, BC: 4, C: 3, D: 1, E: 0,
  });
  const [kesesuaianRps, setKesesuaianRps] = useState<'SESUAI' | 'SEBAGIAN' | 'TIDAK_SESUAI'>('SESUAI');
  const [penjelasanKesesuaian, setPenjelasanKesesuaian] = useState('');
  const [kendala, setKendala] = useState('');
  const [rencanaList, setRencanaList] = useState<Array<{ id: string; kategori: string; uraian: string }>>([
    { id: 'rp-1', kategori: 'CPMK_RPS', uraian: '' },
  ]);
  const [catatanGkm, setCatatanGkm] = useState('');
  const [feedback, setFeedback] = useState<StudentFeedbackSummary | null>(null);
  const [isEditingSubmitted, setIsEditingSubmitted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!kelasId) return;
    let active = true;
    Promise.all([
      evaluationService.getEvaluationByClass(kelasId),
      evaluationService.getStudentFeedback(kelasId),
      referenceService.getCourseClasses(),
      referenceService.getCourses(),
    ]).then(([evRes, fbRes, clsRes, crsRes]) => {
      if (!active) return;
      const cls = (clsRes.data || []).find((c) => c.id === kelasId);
      const crs = (crsRes.data || []).find((c) => c.id === cls?.course_id);
      if (cls) {
        setJumlahMhs(cls.jumlah_mahasiswa || 35);
        setClassLabel(`${crs?.kode_mk || cls.course_id.toUpperCase()} — ${crs?.nama_mk || 'Mata Kuliah'} (Kelas ${cls.kode_kelas})`);
      }
      if (fbRes.data) setFeedback(fbRes.data);

      const ev = evRes.data;
      if (ev) {
        setEvalId(ev.id);
        const st = ev.status === 'DITINJAU' ? 'DITINJAU' : ev.status === 'TERKIRIM' || (ev.status as string) === 'SUBMITTED' ? 'TERKIRIM' : 'DRAF';
        setEvalStatus(st);
        setIsEditingSubmitted(false);
        setKesesuaianRps(ev.kesesuaian_rps === 'TIDAK_SESUAI' ? 'TIDAK_SESUAI' : ev.kesesuaian_rps === 'SEBAGIAN' ? 'SEBAGIAN' : 'SESUAI');
        setPenjelasanKesesuaian(ev.penjelasan_kesesuaian || '');
        setKendala(ev.kendala || '');
        setCatatanGkm(ev.catatan_gkm || '');
        if (ev.improvement_plans && ev.improvement_plans.length > 0) {
          setRencanaList(
            ev.improvement_plans.map((p, idx) => ({
              id: p.id || `rp-${idx + 1}`,
              kategori: p.kategori || 'CPMK_RPS',
              uraian: p.uraian || '',
            }))
          );
        }
        if (ev.cpmk_list && ev.cpmk_list.length > 0) {
          setCpmkList(
            ev.cpmk_list.map((c, idx) => {
              const raw = c as unknown as {
                id?: string;
                kode_cpmk?: string;
                deskripsi_cpmk?: string;
                deskripsi?: string;
                target_persen?: number;
                target_ketercapaian?: number;
                capaian_persen?: number;
                realisasi_ketercapaian?: number;
              };
              return {
                id: raw.id || `cp-${idx}`,
                kode: raw.kode_cpmk || `CPMK-${idx + 1}`,
                deskripsi: raw.deskripsi_cpmk || raw.deskripsi || 'Capaian pembelajaran mata kuliah',
                target: raw.target_persen ?? raw.target_ketercapaian ?? 75,
                capaian: raw.capaian_persen ?? raw.realisasi_ketercapaian ?? 80,
              };
            })
          );
        }
        if (ev.grades && ev.grades.length > 0) {
          const nextGrades: Record<GradeKey, number> = { A: 0, AB: 0, B: 0, BC: 0, C: 0, D: 0, E: 0 };
          ev.grades.forEach((g) => {
            if (GRADE_KEYS.includes(g.nilai_huruf as GradeKey)) {
              nextGrades[g.nilai_huruf as GradeKey] = g.jumlah_mahasiswa;
            }
          });
          setDistribusiNilai(nextGrades);
        }
      }
    }).catch(() => {
      if (active) setNotice('Gagal memuat sebagian data evaluasi kelas.');
    });
    return () => {
      active = false;
    };
  }, [kelasId, user.activeRole]);

  // Status DRAF dan TERKIRIM tetap dapat diedit oleh dosen selama belum DITINJAU oleh GKM/Kaprodi.
  const canEditEvaluation = isDosen && evalStatus !== 'DITINJAU';
  const isLockedForDosen = !canEditEvaluation || (evalStatus === 'TERKIRIM' && !isEditingSubmitted);
  const totalDistribusi = GRADE_KEYS.reduce((sum, g) => sum + (distribusiNilai[g] || 0), 0);
  const gradeMismatch = totalDistribusi !== jumlahMhs;

  const handleAddCpmk = () => {
    setCpmkList((prev) => [
      ...prev,
      {
        id: `cp-${Date.now()}-${prev.length + 1}`,
        kode: `CPMK-${prev.length + 1}`,
        deskripsi: '',
        target: 75,
        capaian: 75,
      },
    ]);
  };

  const handleUpdateCpmk = (idx: number, patch: Partial<CpmkRow>) => {
    setCpmkList((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleRemoveCpmk = (idx: number) => {
    setCpmkList((prev) => prev.filter((_, i) => i !== idx));
  };

  const buildPayload = (statusTarget: 'DRAF' | 'TERKIRIM') => ({
    id: evalId || `eval-${kelasId}`,
    course_class_id: kelasId,
    diisi_oleh: user.id,
    status: statusTarget,
    kesesuaian_rps: kesesuaianRps,
    penjelasan_kesesuaian: kesesuaianRps !== 'SESUAI' ? penjelasanKesesuaian.trim() : undefined,
    kendala,
    cpmk_list: cpmkList.map((c) => ({
      id: c.id,
      evaluation_id: evalId || `eval-${kelasId}`,
      kode_cpmk: c.kode,
      deskripsi_cpmk: c.deskripsi,
      deskripsi: c.deskripsi,
      target_persen: c.target,
      target_ketercapaian: c.target,
      capaian_persen: c.capaian,
      realisasi_ketercapaian: c.capaian,
      tercapai: c.capaian >= c.target,
    })),
    grades: GRADE_KEYS.map((g, idx) => ({
      id: `grd-${idx}`,
      evaluation_id: evalId || `eval-${kelasId}`,
      nilai_huruf: g,
      jumlah_mahasiswa: distribusiNilai[g] || 0,
    })),
    improvement_plans: rencanaList
      .filter((r) => r.uraian.trim())
      .map((r, idx) => ({
        id: r.id || `plan-${kelasId}-${idx + 1}`,
        evaluation_id: evalId || `eval-${kelasId}`,
        uraian: r.uraian.trim(),
        kategori: (r.kategori || 'CPMK_RPS') as 'CPMK_RPS',
        target_komponen_rps: r.kategori || 'CPMK_RPS',
        status: 'BARU' as const,
        created_at: new Date().toISOString(),
      })),
  });

  const handleSaveDraft = async () => {
    setIsSaving(true);
    try {
      const saved = await evaluationService.saveEvaluation(buildPayload('DRAF'));
      if (saved.data?.id) setEvalId(saved.data.id);
      setEvalStatus('DRAF');
      setIsEditingSubmitted(false);
      setNotice('Draf evaluasi perkuliahan berhasil disimpan.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menyimpan draf evaluasi.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitFinal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kelasId) return;
    if (kesesuaianRps !== 'SESUAI' && !penjelasanKesesuaian.trim()) {
      setNotice('Penjelasan ketidaksesuaian pelaksanaan terhadap RPS wajib diisi.');
      return;
    }
    setIsSaving(true);
    try {
      const wasSubmitted = evalStatus === 'TERKIRIM';
      const saved = await evaluationService.saveEvaluation(buildPayload('TERKIRIM'));
      if (saved.data?.id) setEvalId(saved.data.id);
      if (!wasSubmitted) {
        await evaluationService.submitEvaluation(kelasId);
      }
      setEvalStatus('TERKIRIM');
      setIsEditingSubmitted(false);
      setNotice(
        wasSubmitted
          ? 'Perubahan evaluasi perkuliahan berhasil disimpan.'
          : 'Laporan evaluasi perkuliahan berhasil dikirimkan untuk ditinjau GKM.'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal mengirim evaluasi perkuliahan.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleGkmReview = async () => {
    if (!catatanGkm.trim()) return;
    setIsSaving(true);
    try {
      await evaluationService.reviewEvaluation(evalId || kelasId, catatanGkm.trim());
      setEvalStatus('DITINJAU');
      setNotice('Catatan peninjauan GKM berhasil disimpan dan status evaluasi ditandai Ditinjau.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menyimpan peninjauan GKM.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Formulir Evaluasi Perkuliahan Kelas"
        description={`${classLabel} • ${jumlahMhs} Mahasiswa Terdaftar • Status: ${evalStatus}`}
        backHref="/dashboard/evaluasi-perkuliahan"
        backLabel="Kembali ke Daftar Evaluasi"
        actions={
          canEditEvaluation && evalStatus === 'TERKIRIM' ? (
            <button type="button" onClick={() => setIsEditingSubmitted((v) => !v)} className="btn-secondary text-sm">
              {isEditingSubmitted ? 'Batal Edit' : <><Edit3 size={15} /> Edit Evaluasi</>}
            </button>
          ) : undefined
        }
      />

      {canEditEvaluation && evalStatus === 'TERKIRIM' && !isEditingSubmitted && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-center justify-between gap-3 flex-wrap">
          <span>Evaluasi sudah dikirim ke GKM namun masih dapat diperbarui selama belum berstatus <strong>Ditinjau</strong>.</span>
          <button type="button" onClick={() => setIsEditingSubmitted(true)} className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1">
            <Edit3 size={13} /> Edit Evaluasi
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmitFinal(e)} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <EvalCpmkSection
            cpmkList={cpmkList}
            isLocked={isLockedForDosen}
            onAdd={handleAddCpmk}
            onUpdate={handleUpdateCpmk}
            onRemove={handleRemoveCpmk}
          />

          <MotionCard index={1} interactive={false} className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <WordRevealHeading as="h3" text="Distribusi Nilai Akhir" className="text-base font-semibold text-slate-900" />
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span>Total Input: <strong>{totalDistribusi}</strong> dari</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  disabled={isLockedForDosen}
                  value={jumlahMhs}
                  onChange={(e) => setJumlahMhs(Number(e.target.value) || 1)}
                  className="input-field py-1 px-2 w-18 text-center font-mono text-xs"
                  aria-label="Jumlah Mahasiswa Kelas"
                />
                <span>Mahasiswa</span>
              </div>
            </div>
            {gradeMismatch && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0 text-amber-600" />
                <span>Jumlah distribusi nilai ({totalDistribusi}) belum sama dengan jumlah peserta kelas ({jumlahMhs}). Pengiriman tetap diizinkan.</span>
              </div>
            )}
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {GRADE_KEYS.map((grade) => (
                <div key={grade} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-center">
                  <div className="text-xs font-bold text-slate-700">{grade}</div>
                  <input
                    type="number"
                    min={0}
                    disabled={isLockedForDosen}
                    value={distribusiNilai[grade]}
                    onChange={(e) => setDistribusiNilai((prev) => ({ ...prev, [grade]: Number(e.target.value) }))}
                    className="input-field py-1 px-1 text-center font-mono text-xs mt-1"
                  />
                </div>
              ))}
            </div>
          </MotionCard>

          <MotionCard index={2} interactive={false} className="card space-y-4">
            <WordRevealHeading as="h3" text="Keselarasan RPS & Rencana Perbaikan" className="text-base font-semibold text-slate-900" />
            <div>
              <label className="label">Kesesuaian Pelaksanaan terhadap RPS</label>
              <div className="flex flex-wrap gap-4 text-xs">
                {(['SESUAI', 'SEBAGIAN', 'TIDAK_SESUAI'] as const).map((opt) => (
                  <label key={opt} className="flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                    <input type="radio" name="kesesuaian" disabled={isLockedForDosen} checked={kesesuaianRps === opt} onChange={() => setKesesuaianRps(opt)} />
                    <span>{{ SESUAI: 'Sesuai', SEBAGIAN: 'Sebagian Sesuai', TIDAK_SESUAI: 'Tidak Sesuai' }[opt]}</span>
                  </label>
                ))}
              </div>
            </div>
            {kesesuaianRps !== 'SESUAI' && (
              <div>
                <label className="label">Penjelasan Ketidaksesuaian Pelaksanaan RPS <span className="text-rose-500">*</span></label>
                <textarea rows={2} disabled={isLockedForDosen} required={!isLockedForDosen} value={penjelasanKesesuaian} onChange={(e) => setPenjelasanKesesuaian(e.target.value)} placeholder="Jelaskan alasan pelaksanaan hanya sebagian atau tidak sesuai dengan rencana RPS..." className="textarea-field text-sm" />
              </div>
            )}
            <div>
              <label className="label">Kendala Proses Pembelajaran</label>
              <textarea rows={2} disabled={isLockedForDosen} value={kendala} onChange={(e) => setKendala(e.target.value)} className="textarea-field text-sm" />
            </div>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="label mb-0">Rencana Perbaikan Semester Berikutnya</label>
                {!isLockedForDosen && (
                  <button
                    type="button"
                    onClick={() => setRencanaList((prev) => [...prev, { id: `rp-${Date.now()}`, kategori: 'CPMK_RPS', uraian: '' }])}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                  >
                    <Plus size={12} /> Tambah Poin Perbaikan
                  </button>
                )}
              </div>
              {rencanaList.map((rp, idx) => (
                <div key={rp.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                  <select
                    disabled={isLockedForDosen}
                    value={rp.kategori}
                    onChange={(e) =>
                      setRencanaList((prev) => prev.map((item, i) => (i === idx ? { ...item, kategori: e.target.value } : item)))
                    }
                    className="select-field text-xs sm:col-span-4"
                  >
                    <option value="CPMK_RPS">CPMK &amp; RPS</option>
                    <option value="BAHAN_KAJIAN">Bahan Kajian</option>
                    <option value="METODE_PEMBELAJARAN">Metode Pembelajaran</option>
                    <option value="BENTUK_BOBOT_PENILAIAN">Penilaian Asesmen</option>
                    <option value="REFERENSI">Referensi Pustaka</option>
                  </select>
                  <div className="sm:col-span-8 flex items-center gap-2">
                    <input
                      type="text"
                      disabled={isLockedForDosen}
                      value={rp.uraian}
                      onChange={(e) =>
                        setRencanaList((prev) => prev.map((item, i) => (i === idx ? { ...item, uraian: e.target.value } : item)))
                      }
                      placeholder="Rencana perbaikan otomatis diteruskan ke RPS periode berikutnya..."
                      className="input-field text-xs flex-1"
                      required={!isLockedForDosen && idx === 0}
                    />
                    {!isLockedForDosen && rencanaList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setRencanaList((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </MotionCard>

          {!isLockedForDosen && (
            <div className="flex justify-end gap-2.5">
              <button type="button" onClick={() => (evalStatus === 'TERKIRIM' ? setIsEditingSubmitted(false) : router.back())} className="btn-secondary text-sm">
                {evalStatus === 'TERKIRIM' ? 'Batal Edit' : 'Batal'}
              </button>
              {evalStatus !== 'TERKIRIM' && (
                <button type="button" disabled={isSaving} onClick={() => void handleSaveDraft()} className="btn-secondary text-sm">
                  <Save size={15} /> Simpan Draf
                </button>
              )}
              <button type="submit" disabled={isSaving} className="btn-primary text-sm">
                {isSaving ? <CheckCircle2 size={15} /> : evalStatus === 'TERKIRIM' ? <Save size={15} /> : <Send size={15} />}
                {isSaving ? 'Menyimpan...' : evalStatus === 'TERKIRIM' ? 'Simpan Perubahan Evaluasi' : 'Kirim Evaluasi'}
              </button>
            </div>
          )}

          {isGkmOrKaprodi && (
            <EvalGkmReviewCard
              catatanGkm={catatanGkm}
              setCatatanGkm={setCatatanGkm}
              isSaving={isSaving}
              onSave={() => void handleGkmReview()}
            />
          )}
        </div>

        <div className="space-y-4">
          <EvalEdomSummaryCard feedback={feedback} />
        </div>
      </form>
    </div>
  );
}
