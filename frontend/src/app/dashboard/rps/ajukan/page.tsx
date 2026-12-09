'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, UploadCloud, CheckCircle2, Send, Save, AlertCircle, Plus, Trash2, Paperclip } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { AddCourseModal, AddPeriodModal } from '@/components/srms/QuickReferenceModals';
import { useApp } from '@/lib/context';
import { rpsService, referenceService, evaluationService } from '@/lib/api';
import { apiClient } from '@/lib/api/client';
import type { Course, AcademicPeriod, CourseImprovementPlan } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

interface PlanDraftItem {
  id: string;
  uraian: string;
  kategori: string;
  status: 'DITERAPKAN' | 'TIDAK_DITERAPKAN';
  catatanPenerapan: string;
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
  const [courseId, setCourseId] = useState('course-si301');
  const [periodId, setPeriodId] = useState('period-2024-ganjil');
  const [namaBerkas, setNamaBerkas] = useState('RPS_Mata_Kuliah_2024_v1.pdf');
  const [dokumenUrl, setDokumenUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [catatanVersi, setCatatanVersi] = useState('');
  const [rencanaList, setRencanaList] = useState<PlanDraftItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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
        if (cList[0]) {
          setCourseId(cList[0].id);
          setNamaBerkas(`RPS_${cList[0].kode_mk}_2024_v1.pdf`);
        }
        const activePeriod = pList.find((p) => p.is_aktif) || pList[0];
        if (activePeriod) setPeriodId(activePeriod.id);
      })
      .catch(() => {
        if (active) setErrorMsg('Gagal memuat daftar mata kuliah atau periode akademik.');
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
      if (apiPlans.length > 0) {
        setRencanaList(
          apiPlans.map((p) => ({
            id: p.id,
            uraian: p.uraian,
            kategori: p.kategori || 'CPMK_RPS',
            status: p.status === 'TIDAK_DITERAPKAN' ? 'TIDAK_DITERAPKAN' : 'DITERAPKAN',
            catatanPenerapan: p.catatan_penerapan || '',
          }))
        );
      } else {
        setRencanaList([
          {
            id: `plan-${courseId}-1`,
            uraian: 'Penguatan studi kasus praktis dan rubrik penilaian proyek akhir mata kuliah.',
            kategori: 'METODE_PEMBELAJARAN',
            status: 'DITERAPKAN',
            catatanPenerapan: 'Ditambahkan studi kasus terstruktur pada minggu ke-6 dan ke-11.',
          },
        ]);
      }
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
        id: `plan-${Date.now()}-${prev.length + 1}`,
        uraian: '',
        kategori: 'CPMK_RPS',
        status: 'DITERAPKAN',
        catatanPenerapan: '',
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
    setNamaBerkas(file.name);
  };

  const handleSave = async (submitImmediately: boolean) => {
    if (!catatanVersi.trim()) {
      setErrorMsg('Catatan ringkasan perubahan RPS wajib diisi.');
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
      let resolvedUrl = dokumenUrl;
      if (selectedFile && !resolvedUrl) {
        try {
          const fd = new FormData();
          fd.set('file', selectedFile);
          const upRes = await apiClient.upload<{ url?: string; id?: string }>('/attachments', fd);
          resolvedUrl = upRes.data?.url || (upRes.data?.id ? `/uploads/rps/${upRes.data.id}-${selectedFile.name}` : '');
          if (resolvedUrl) setDokumenUrl(resolvedUrl);
        } catch {
          // Gunakan path lokal bila endpoint lampiran belum tersedia
        }
      }

      const selectedCourse = courses.find((c) => c.id === courseId);
      const created = await rpsService.createSubmission({
        course_id: courseId,
        academic_period_id: periodId,
        dokumen_url: resolvedUrl || `/uploads/rps/${namaBerkas.trim() || 'RPS_Dokumen.pdf'}`,
        nama_berkas: namaBerkas.trim() || `RPS_${selectedCourse?.kode_mk || 'MK'}.pdf`,
        catatan_pengaju: catatanVersi.trim(),
        submit_immediately: submitImmediately,
      });
      if (created.data?.id && rencanaList.length > 0) {
        await rpsService
          .updateImprovementPlans(
            created.data.id,
            rencanaList.map((r) => ({
              id: r.id,
              status_penerapan: r.status === 'DITERAPKAN' ? 'SUDAH_DITERAPKAN' : 'BELUM_DITERAPKAN',
              catatan_penerapan: r.catatanPenerapan,
            }))
          )
          .catch(() => undefined);
      }
      router.push('/dashboard/rps');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengajuan RPS.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      <div>
        <Link href="/dashboard/rps" className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium">
          <ArrowLeft size={14} /> Kembali ke Daftar RPS
        </Link>
      </div>

      <PageHeader
        title="Formulir Pengajuan RPS"
        description="Unggah dokumen Rencana Pembelajaran Semester baru atau pembaruan berbasis evaluasi perkuliahan."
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
                  const found = courses.find((c) => c.id === nextId);
                  if (found && !selectedFile) setNamaBerkas(`RPS_${found.kode_mk}_2024_v1.pdf`);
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
              <label className="label">Nama Berkas Dokumen RPS</label>
              <input
                type="text"
                value={namaBerkas}
                onChange={(e) => setNamaBerkas(e.target.value)}
                className="input-field font-mono text-sm"
                required
              />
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
              <input type="file" accept=".pdf,.doc,.docx" className="hidden" onChange={handleFilePicked} />
            </label>
          </div>
        </MotionCard>

        <MotionCard index={2} interactive={false} className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <WordRevealHeading as="h3" text="Tindak Lanjut Evaluasi Perkuliahan Sebelumnya" className="text-base font-semibold text-slate-900" />
              <p className="text-xs text-slate-500 mt-0.5">
                Tandai atau tambahkan poin perbaikan dari evaluasi mata kuliah periode sebelumnya.
              </p>
            </div>
            <button type="button" onClick={handleAddRencana} className="btn-secondary text-xs px-3 py-1.5">
              <Plus size={13} /> Tambah Tindak Lanjut
            </button>
          </div>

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
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" onClick={() => router.back()} className="btn-secondary text-sm">
            Batal
          </button>
          <button type="button" disabled={isSaving} onClick={() => void handleSave(false)} className="btn-secondary text-sm">
            <Save size={15} /> Simpan Draf
          </button>
          <button type="submit" disabled={isSaving} className="btn-primary text-sm">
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
          if (!selectedFile) setNamaBerkas(`RPS_${newCourse.kode_mk}_v1.pdf`);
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
