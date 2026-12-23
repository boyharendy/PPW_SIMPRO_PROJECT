'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UploadCloud, CheckCircle2, Send, Save, AlertCircle, Plus, Trash2, Paperclip, Link2 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { AddCourseModal, AddPeriodModal } from '@/components/srms/QuickReferenceModals';
import { useApp } from '@/lib/context';
import { referenceService, evaluationService } from '@/lib/api';
import { errorText } from '@/components/ui/LoadErrorNotice';
import { isValidRpsLink } from '@/lib/rps-document';
import { createRpsSubmission } from '@/lib/rps-submission';
import { withExtraFollowUps } from '@/lib/rps-utils';
import type { Course, AcademicPeriod, CourseImprovementPlan } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

interface PlanDraftItem {
  id: string;
  uraian: string;
  kategori: string;
  status: 'DITERAPKAN' | 'TIDAK_DITERAPKAN';
  catatanPenerapan: string;
  /** Poin tambahan dari form ini; disimpan pada ringkasan perubahan versi. */
  baru?: boolean;
}

const PLAN_CATEGORIES = [
  { value: 'CPMK_RPS', label: 'CPMK & Sub-CPMK' },
  { value: 'BAHAN_KAJIAN', label: 'Bahan Kajian' },
  { value: 'METODE_PEMBELAJARAN', label: 'Metode Pembelajaran' },
  { value: 'BENTUK_BOBOT_PENILAIAN', label: 'Instrumen & Bobot Penilaian' },
  { value: 'REFERENSI', label: 'Referensi Pustaka' },
];

export default function Page() {
  const router = useRouter();
  const { user } = useApp();

  const [courses, setCourses] = useState<Course[]>([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [courseId, setCourseId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [dokumenUrl, setDokumenUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [catatanVersi, setCatatanVersi] = useState('');
  const [rencanaList, setRencanaList] = useState<PlanDraftItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Diisi bila pengajuan sudah tersimpan tetapi langkah lanjutan gagal, agar tidak dibuat ganda.
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [addCourseOpen, setAddCourseOpen] = useState(false);
  const [addPeriodOpen, setAddPeriodOpen] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([referenceService.getCourses(), referenceService.getAcademicPeriods()])
      .then(([cRes, pRes]) => {
        if (!active) return;
        const cList = cRes.data || [];
        const pList = pRes.data || [];
        setCourses(cList);
        setPeriods(pList);
        if (cList[0]) setCourseId(cList[0].id);
        const activePeriod = pList.find((p) => p.is_aktif) || pList[0];
        if (activePeriod) setPeriodId(activePeriod.id);
      })
      .catch((err) => {
        if (active) setErrorMsg(errorText(err, 'Gagal memuat daftar mata kuliah atau periode akademik.'));
      });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    evaluationService.getImprovementPlansByCourse(courseId).then((res) => {
      if (!active) return;
      const apiPlans: CourseImprovementPlan[] = res.data || [];
      // Hanya rencana perbaikan nyata dari evaluasi perkuliahan sebelumnya yang ditampilkan.
      setRencanaList(
        apiPlans.filter((p) => String(p.status).toUpperCase() !== 'SUDAH_DITERAPKAN').map((p) => ({
          id: p.id,
          uraian: p.uraian,
          kategori: p.kategori || 'CPMK_RPS',
          // Status server: BELUM_ / SEBAGIAN_ / SUDAH_DITERAPKAN. Hanya SUDAH yang dianggap diterapkan.
          status: String(p.status).toUpperCase() === 'SUDAH_DITERAPKAN' ? 'DITERAPKAN' : 'TIDAK_DITERAPKAN',
          catatanPenerapan: p.catatan_penerapan || '',
        }))
      );
    }).catch(() => {
      if (active) setRencanaList([]);
    });
    return () => {
      active = false;
    };
  }, [courseId]);

  const handleUpdateRencana = (id: string, field: keyof PlanDraftItem, val: string) => {
    setRencanaList((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: val } : r)));
  };

  const handleAddRencana = () => {
    setRencanaList((prev) => [
      ...prev,
      {
        id: `plan-baru-${Date.now()}-${prev.length + 1}`,
        uraian: '',
        kategori: 'CPMK_RPS',
        status: 'DITERAPKAN',
        catatanPenerapan: '',
        baru: true,
      },
    ]);
  };

  const handleRemoveRencana = (id: string) => {
    setRencanaList((prev) => prev.filter((r) => r.id !== id));
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
  };

  const handleSave = async (submitImmediately: boolean) => {
    if (createdId) return;
    if (!courseId || !periodId) {
      setErrorMsg('Mata kuliah dan periode akademik wajib dipilih.');
      return;
    }
    if (!catatanVersi.trim()) {
      setErrorMsg('Catatan ringkasan perubahan RPS wajib diisi.');
      return;
    }
    const link = dokumenUrl.trim();
    if (!selectedFile && !link) {
      setErrorMsg('Unggah berkas RPS atau isi tautan dokumennya.');
      return;
    }
    if (!selectedFile && !isValidRpsLink(link)) {
      setErrorMsg('Tautan dokumen RPS harus berupa alamat lengkap yang diawali https://');
      return;
    }
    const missingPlanNote = rencanaList.some((r) => !r.uraian.trim() || !r.catatanPenerapan.trim());
    if (missingPlanNote) {
      setErrorMsg('Uraian dan catatan tindak lanjut rencana perbaikan wajib dilengkapi.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const { id: rpsId, problems } = await createRpsSubmission({
        courseId,
        periodId,
        link,
        file: selectedFile,
        catatan: withExtraFollowUps(catatanVersi, rencanaList.filter((r) => r.baru)),
        plans: rencanaList
          .filter((r) => !r.baru)
          .map((r) => ({ id: r.id, applied: r.status === 'DITERAPKAN', catatanPenerapan: r.catatanPenerapan })),
        submitImmediately,
      });
      if (problems.length > 0) {
        setCreatedId(rpsId);
        setErrorMsg(`Pengajuan tersimpan sebagai draf, tetapi ${problems.join('; ')}. Lanjutkan dari halaman edit RPS.`);
        return;
      }
      router.push('/dashboard/rps');
    } catch (err) {
      setErrorMsg(errorText(err, 'Gagal menyimpan pengajuan RPS.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title="Formulir Pengajuan RPS"
        description="Unggah dokumen Rencana Pembelajaran Semester baru atau pembaruan berbasis evaluasi perkuliahan."
        backHref="/dashboard/rps"
        backLabel="Kembali ke Daftar RPS"
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave(true);
        }}
        className="space-y-6"
      >
        <MotionCard index={0} interactive={false} className="card space-y-4">
          <WordRevealHeading as="h3" text="Mata Kuliah & Periode Akademik" className="text-base font-semibold text-slate-900" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label mb-0">Mata Kuliah</label>
                <button
                  type="button"
                  onClick={() => setAddCourseOpen(true)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                >
                  <Plus size={13} /> Tambah Mata Kuliah Baru
                </button>
              </div>
              <select
                value={courseId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCourseId(nextId);
                }}
                className="select-field"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.kode_mk} — {c.nama_mk} ({c.sks} SKS)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label mb-0">Periode Akademik</label>
                <button
                  type="button"
                  onClick={() => setAddPeriodOpen(true)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                >
                  <Plus size={13} /> Tambah Periode Baru
                </button>
              </div>
              <select value={periodId} onChange={(e) => setPeriodId(e.target.value)} className="select-field">
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.tahun_ajaran || p.tahun_akademik || '2024/2025'} — Semester {p.semester}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="label">Ringkasan Pembaruan Versi RPS</label>
              <textarea
                rows={2}
                value={catatanVersi}
                onChange={(e) => setCatatanVersi(e.target.value)}
                placeholder="Jelaskan pembaruan materi kajian, metode pembelajaran, atau instrumen asesmen..."
                className="textarea-field text-sm"
                required
              />
            </div>
          </div>
        </MotionCard>

        <MotionCard index={1} interactive={false} className="card space-y-3">
          <WordRevealHeading as="h3" text="Berkas Dokumen RPS" className="text-base font-semibold text-slate-900" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="sm:col-span-2">
              <label className="label inline-flex items-center gap-1.5" htmlFor="rps-link">
                <Link2 size={13} className="text-slate-500" /> Tautan Dokumen RPS
              </label>
              <input
                id="rps-link"
                type="url"
                value={dokumenUrl}
                onChange={(e) => setDokumenUrl(e.target.value)}
                disabled={Boolean(selectedFile)}
                placeholder={selectedFile ? 'Berkas dari komputer akan diunggah' : 'https://drive.google.com/...'}
                className="input-field font-mono text-sm disabled:opacity-60"
              />
              <p className="text-xs text-slate-500 mt-1">Unggah berkas, atau isi tautan bila dokumen disimpan di layanan lain.</p>
            </div>
            <label className="p-3 border border-dashed border-blue-300 hover:border-blue-500 hover:bg-blue-50/50 transition-colors rounded-xl bg-slate-50 flex items-center gap-3 cursor-pointer">
              <UploadCloud size={20} className="text-blue-600 shrink-0" />
              <div className="text-xs text-slate-600 min-w-0">
                <div className="font-semibold text-blue-700 truncate">
                  {selectedFile ? (
                    <span className="inline-flex items-center gap-1">
                      <Paperclip size={12} /> {selectedFile.name}
                    </span>
                  ) : (
                    'Pilih Berkas dari Komputer'
                  )}
                </div>
                <div>PDF / DOCX • Maks. 10 MB</div>
              </div>
              <input type="file" accept=".pdf,.docx" className="hidden" onChange={handleFilePicked} />
            </label>
          </div>
        </MotionCard>

        <MotionCard index={2} interactive={false} className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <WordRevealHeading as="h3" text="Tindak Lanjut Evaluasi Perkuliahan Sebelumnya" className="text-base font-semibold text-slate-900" />
              <p className="text-xs text-slate-500 mt-0.5">
                Tandai penerapan rencana perbaikan yang diteruskan dari evaluasi mata kuliah periode sebelumnya.
                Poin tambahan dicatat pada ringkasan perubahan versi.
              </p>
            </div>
            <button type="button" onClick={handleAddRencana} className="btn-secondary text-xs px-3 py-1.5">
              <Plus size={13} /> Tambah Tindak Lanjut
            </button>
          </div>

          {rencanaList.length === 0 && (
            <div className="p-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-xs text-slate-500 text-center">
              Belum ada rencana perbaikan dari evaluasi perkuliahan sebelumnya untuk mata kuliah ini.
            </div>
          )}

          <div className="space-y-3">
            {rencanaList.map((rec) => (
              <div key={rec.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-3">
                    <select
                      value={rec.kategori}
                      onChange={(e) => handleUpdateRencana(rec.id, 'kategori', e.target.value)}
                      className="select-field text-xs py-2 bg-white"
                    >
                      {PLAN_CATEGORIES.map((cat) => (
                        <option key={cat.value} value={cat.value}>{cat.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-5">
                    <input
                      type="text"
                      value={rec.uraian}
                      onChange={(e) => handleUpdateRencana(rec.id, 'uraian', e.target.value)}
                      placeholder="Uraian rencana perbaikan mata kuliah..."
                      className="input-field text-xs bg-white"
                      required
                    />
                  </div>
                  <div className="md:col-span-4 flex items-center justify-end gap-3 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name={`status-${rec.id}`}
                        checked={rec.status === 'DITERAPKAN'}
                        onChange={() => handleUpdateRencana(rec.id, 'status', 'DITERAPKAN')}
                      />
                      <span className="font-semibold text-emerald-700">Diterapkan</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name={`status-${rec.id}`}
                        checked={rec.status === 'TIDAK_DITERAPKAN'}
                        onChange={() => handleUpdateRencana(rec.id, 'status', 'TIDAK_DITERAPKAN')}
                      />
                      <span className="font-semibold text-slate-600">Belum</span>
                    </label>
                    {rencanaList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRencana(rec.id)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Hapus poin tindak lanjut"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 block mb-1">Catatan Penerapan pada RPS:</label>
                  <input
                    type="text"
                    value={rec.catatanPenerapan}
                    onChange={(e) => handleUpdateRencana(rec.id, 'catatanPenerapan', e.target.value)}
                    placeholder="Jelaskan bagian pertemuan atau rubrik yang diperbarui..."
                    className="input-field text-sm bg-white"
                    required
                  />
                </div>
              </div>
            ))}
          </div>
        </MotionCard>

        {errorMsg && (
          <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>
              {errorMsg}
              {createdId && (
                <>
                  {' '}
                  <Link href={`/dashboard/rps/${createdId}/edit`} className="font-semibold underline">
                    Buka halaman edit RPS
                  </Link>
                </>
              )}
            </span>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" onClick={() => router.back()} className="btn-secondary text-sm">
            Batal
          </button>
          <button type="button" disabled={isSaving || Boolean(createdId)} onClick={() => void handleSave(false)} className="btn-secondary text-sm">
            <Save size={15} /> Simpan Draf
          </button>
          <button type="submit" disabled={isSaving || Boolean(createdId)} className="btn-primary text-sm">
            {isSaving ? <CheckCircle2 size={15} /> : <Send size={15} />}
            {isSaving ? 'Menyimpan...' : 'Ajukan untuk Direview'}
          </button>
        </div>
      </form>

      <AddCourseModal
        open={addCourseOpen}
        onClose={() => setAddCourseOpen(false)}
        onCreated={(newCourse) => {
          setCourses((prev) => [...prev.filter((c) => c.id !== newCourse.id), newCourse]);
          setCourseId(newCourse.id);
        }}
      />

      <AddPeriodModal
        open={addPeriodOpen}
        onClose={() => setAddPeriodOpen(false)}
        onCreated={(newPeriod) => {
          setPeriods((prev) => [newPeriod, ...prev.filter((p) => p.id !== newPeriod.id)]);
          setPeriodId(newPeriod.id);
        }}
      />
    </div>
  );
}
