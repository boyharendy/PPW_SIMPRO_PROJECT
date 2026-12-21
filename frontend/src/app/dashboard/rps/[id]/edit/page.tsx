'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  UploadCloud,
  CheckCircle2,
  Save,
  AlertCircle,
  AlertTriangle,
  Plus,
  Trash2,
  Paperclip,
  Link2,
} from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AddCourseModal, AddPeriodModal } from '@/components/srms/QuickReferenceModals';
import { useApp } from '@/lib/context';
import { rpsService, referenceService, evaluationService, type EnrichedRpsSubmission } from '@/lib/api';
import { errorText } from '@/components/ui/LoadErrorNotice';
import RpsDocumentLink from '@/components/rps/RpsDocumentLink';
import { isValidRpsLink, rpsDocumentKind, uploadRpsDocument } from '@/lib/rps-document';
import { canUserEditRps, withExtraFollowUps } from '@/lib/rps-utils';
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

type RawPlanLike = Partial<CourseImprovementPlan> & {
  id?: string;
  uraian?: string;
  rekomendasi?: string;
  tindak_lanjut?: string;
  target_komponen_rps?: string;
  kategori?: string;
  status?: string;
  status_penerapan?: string;
  catatan_penerapan?: string;
};

const PLAN_CATEGORIES = [
  { value: 'CPMK_RPS', label: 'CPMK & Sub-CPMK' },
  { value: 'BAHAN_KAJIAN', label: 'Bahan Kajian' },
  { value: 'METODE_PEMBELAJARAN', label: 'Metode Pembelajaran' },
  { value: 'BENTUK_BOBOT_PENILAIAN', label: 'Instrumen & Bobot Penilaian' },
  { value: 'REFERENSI', label: 'Referensi Pustaka' },
];

function mapPlanToDraft(p: RawPlanLike, idx: number): PlanDraftItem {
  const statusRaw = String(p.status_penerapan || p.status || '').toUpperCase();
  const isApplied =
    statusRaw === 'DITERAPKAN' ||
    statusRaw === 'SUDAH_DITERAPKAN' ||
    statusRaw === '';
  return {
    id: p.id || `plan-${idx + 1}`,
    uraian: p.uraian || p.rekomendasi || '',
    kategori: p.target_komponen_rps || p.kategori || 'CPMK_RPS',
    status: isApplied ? 'DITERAPKAN' : 'TIDAK_DITERAPKAN',
    catatanPenerapan: p.catatan_penerapan || p.tindak_lanjut || '',
  };
}

export default function EditRpsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useApp();

  const [rps, setRps] = useState<EnrichedRpsSubmission | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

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
  const [addCourseOpen, setAddCourseOpen] = useState(false);
  const [addPeriodOpen, setAddPeriodOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setLoadError(null);

    Promise.all([
      rpsService.getSubmissionById(id),
      referenceService.getCourses(),
      referenceService.getAcademicPeriods(),
    ])
      .then(async ([subRes, cRes, pRes]) => {
        if (!active) return;
        const sub = subRes.data;
        const cList = cRes.data || [];
        const pList = pRes.data || [];

        setRps(sub);
        setCourses(cList);
        setPeriods(pList);

        setCourseId(sub.course_id || cList[0]?.id || '');
        setPeriodId(sub.academic_period_id || pList[0]?.id || '');

        const latestVer = sub.versions?.[sub.versions.length - 1];
        const initialUrl = sub.dokumen_url || latestVer?.file_path || '';
        // Kolom tautan hanya diisi bila dokumen saat ini memang tautan luar.
        setDokumenUrl(rpsDocumentKind(initialUrl) === 'link' ? initialUrl : '');
        setCatatanVersi(sub.catatan_pengaju || latestVer?.catatan_perubahan || '');

        const existingPlans = (sub.improvement_plans || []) as RawPlanLike[];
        if (existingPlans.length > 0) {
          setRencanaList(existingPlans.map(mapPlanToDraft));
        } else if (sub.course_id) {
          try {
            const evalPlansRes = await evaluationService.getImprovementPlansByCourse(sub.course_id);
            if (!active) return;
            const evalPlans = (evalPlansRes.data || []) as RawPlanLike[];
            setRencanaList(evalPlans.map(mapPlanToDraft));
          } catch {
            if (active) setRencanaList([]);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat data pengajuan RPS.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, user.activeRole]);

  const handleUpdateRencana = (planId: string, field: keyof PlanDraftItem, val: string) => {
    setRencanaList((prev) => prev.map((r) => (r.id === planId ? { ...r, [field]: val } : r)));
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

  const handleRemoveRencana = (planId: string) => {
    setRencanaList((prev) => prev.filter((r) => r.id !== planId));
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setDokumenUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rps) return;

    if (!courseId) {
      setErrorMsg('Mata kuliah wajib dipilih.');
      return;
    }
    if (!periodId) {
      setErrorMsg('Periode akademik wajib dipilih.');
      return;
    }
    const currentDoc = rps.dokumen_url || rps.versions?.[rps.versions.length - 1]?.file_path || '';
    const link = dokumenUrl.trim();
    if (!selectedFile && link && !isValidRpsLink(link)) {
      setErrorMsg('Tautan dokumen RPS harus berupa alamat lengkap yang diawali https://');
      return;
    }
    if (!selectedFile && !link && rpsDocumentKind(currentDoc) === 'none') {
      setErrorMsg('Unggah berkas RPS atau isi tautan dokumennya.');
      return;
    }
    const invalidPlan = rencanaList.some((r) => !r.uraian.trim() || !r.catatanPenerapan.trim());
    if (invalidPlan) {
      setErrorMsg('Uraian dan catatan tindak lanjut pada setiap rencana perbaikan wajib dilengkapi.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      let nextDoc: string | undefined;
      if (selectedFile) {
        try {
          nextDoc = await uploadRpsDocument(rps.id, selectedFile);
        } catch (err) {
          setErrorMsg(errorText(err, 'Berkas RPS gagal diunggah. Perubahan belum disimpan.'));
          return;
        }
      } else if (link && link !== currentDoc) {
        nextDoc = link;
      }

      const selectedCourse = courses.find((c) => c.id === courseId);
      const selectedPeriod = periods.find((p) => p.id === periodId);

      await rpsService.updateSubmission(rps.id, {
        course_id: courseId,
        course_name: selectedCourse?.nama_mk,
        academic_period_id: periodId,
        tahun_akademik: selectedPeriod?.tahun_ajaran || selectedPeriod?.tahun_akademik,
        dokumen_url: nextDoc,
        catatan_pengaju: withExtraFollowUps(catatanVersi, rencanaList.filter((r) => r.baru)),
      });

      const serverPlans = rencanaList.filter((r) => !r.baru);
      if (serverPlans.length > 0) {
        try {
          await rpsService.updateImprovementPlans(
            rps.id,
            serverPlans.map((r) => ({
              id: r.id,
              uraian: r.uraian.trim(),
              target_komponen_rps: r.kategori,
              status: r.status === 'DITERAPKAN' ? 'SUDAH_DITERAPKAN' : 'BELUM_DITERAPKAN',
              status_penerapan: r.status === 'DITERAPKAN' ? 'SUDAH_DITERAPKAN' : 'BELUM_DITERAPKAN',
              catatan_penerapan: r.catatanPenerapan.trim(),
            }))
          );
        } catch (err) {
          setErrorMsg(
            `Perubahan RPS tersimpan, tetapi status rencana perbaikan gagal disimpan: ${errorText(err, 'coba simpan ulang.')}`
          );
          return;
        }
      }

      router.push(`/dashboard/rps/${rps.id}`);
      router.refresh();
    } catch (err) {
      setErrorMsg(errorText(err, 'Gagal menyimpan perubahan pengajuan RPS.'));
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Edit Pengajuan RPS"
          description="Memuat data pengajuan RPS..."
          backHref={`/dashboard/rps/${id}`}
          backLabel="Kembali ke Detail RPS"
        />
        <div className="card py-12 text-center text-sm text-slate-500">Memuat formulir edit RPS...</div>
      </div>
    );
  }

  if (loadError || !rps) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Pengajuan RPS Tidak Ditemukan"
          description={loadError || 'Dokumen RPS yang diminta tidak tersedia.'}
          backHref="/dashboard/rps"
          backLabel="Kembali ke Daftar RPS"
        />
        <div className="card p-6 text-sm text-rose-700 bg-rose-50 border-rose-200">
          {loadError || 'Dokumen RPS tidak ditemukan.'}
        </div>
      </div>
    );
  }

  const canEdit = canUserEditRps(rps, user, user.activeRole);

  if (!canEdit) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Pengajuan RPS Tidak Dapat Diedit"
          description={`${rps.course?.kode_mk || rps.course_id.toUpperCase()} — ${rps.course?.nama_mk || rps.course_name || 'RPS'}`}
          backHref={`/dashboard/rps/${rps.id}`}
          backLabel="Kembali ke Detail RPS"
          badge={<StatusBadge status={rps.status} size="sm" />}
        />
        <div className="card border-amber-200 bg-amber-50/70 p-6 flex items-start gap-3">
          <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-2 text-sm text-amber-900">
            <p className="font-semibold">Perubahan pengajuan RPS tidak diizinkan.</p>
            <p className="text-xs text-amber-800 leading-relaxed">
              Pengajuan RPS hanya dapat diedit oleh dosen penyusun, Kaprodi, atau Admin Prodi saat status masih{' '}
              <strong>Draf</strong>, <strong>Diajukan</strong>, atau <strong>Perlu Revisi</strong>. Dokumen yang sudah
              masuk tahap <strong>Direview</strong>, <strong>Disetujui</strong>, atau <strong>Disahkan</strong> tidak
              dapat diubah lagi.
            </p>
            <div className="pt-1">
              <Link href={`/dashboard/rps/${rps.id}`} className="btn-secondary text-xs">
                Kembali ke Detail RPS
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title="Edit Pengajuan RPS"
        description="Perbarui informasi mata kuliah, periode akademik, berkas dokumen, ringkasan perubahan, atau rencana perbaikan RPS."
        backHref={`/dashboard/rps/${rps.id}`}
        backLabel="Kembali ke Detail RPS"
        badge={<StatusBadge status={rps.status} size="sm" />}
      />

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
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
                onChange={(e) => setCourseId(e.target.value)}
                className="select-field"
                required
              >
                {!courses.some((c) => c.id === courseId) && courseId && (
                  <option value={courseId}>
                    {rps.course?.kode_mk || courseId.toUpperCase()} — {rps.course?.nama_mk || rps.course_name || courseId}
                  </option>
                )}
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
              <select
                value={periodId}
                onChange={(e) => setPeriodId(e.target.value)}
                className="select-field"
                required
              >
                {!periods.some((p) => p.id === periodId) && periodId && (
                  <option value={periodId}>
                    {rps.tahun_akademik || rps.academic_period?.tahun_ajaran || periodId}
                  </option>
                )}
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
                rows={3}
                value={catatanVersi}
                onChange={(e) => setCatatanVersi(e.target.value)}
                placeholder="Jelaskan pembaruan materi kajian, metode pembelajaran, atau instrumen asesmen..."
                className="textarea-field text-sm"
              />
            </div>
          </div>
        </MotionCard>

        <MotionCard index={1} interactive={false} className="card space-y-4">
          <WordRevealHeading as="h3" text="Berkas & Tautan Dokumen RPS" className="text-base font-semibold text-slate-900" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="sm:col-span-2">
              <span className="label">Dokumen Saat Ini</span>
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-slate-700">
                  {selectedFile
                    ? `Akan diganti dengan ${selectedFile.name}`
                    : rps.versions?.[rps.versions.length - 1]?.file_name || 'Belum ada berkas'}
                </span>
                <RpsDocumentLink url={rps.dokumen_url || rps.versions?.[rps.versions.length - 1]?.file_path} />
              </div>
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
                    'Ganti Berkas dari Komputer'
                  )}
                </div>
                <div>PDF / DOCX • Maks. 10 MB</div>
              </div>
              <input type="file" accept=".pdf,.docx" className="hidden" onChange={handleFilePicked} />
            </label>
          </div>

          <div>
            <label className="label inline-flex items-center gap-1.5">
              <Link2 size={13} className="text-slate-500" /> Atau Tautan Dokumen RPS (opsional)
            </label>
            <input
              type="text"
              value={dokumenUrl}
              onChange={(e) => setDokumenUrl(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="input-field font-mono text-sm"
            />
            <p className="text-xs text-slate-500 mt-1">
              Kosongkan bila dokumen tidak berubah. Berkas atau tautan baru akan dicatat sebagai versi RPS berikutnya.
            </p>
          </div>
        </MotionCard>

        <MotionCard index={2} interactive={false} className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <WordRevealHeading as="h3" text="Tindak Lanjut & Rencana Perbaikan RPS" className="text-base font-semibold text-slate-900" />
              <p className="text-xs text-slate-500 mt-0.5">
                Tandai penerapan rencana perbaikan yang diteruskan dari evaluasi perkuliahan sebelumnya.
                Poin tambahan dicatat pada ringkasan perubahan versi.
              </p>
            </div>
            <button type="button" onClick={handleAddRencana} className="btn-secondary text-xs px-3 py-1.5">
              <Plus size={13} /> Tambah Tindak Lanjut
            </button>
          </div>

          {rencanaList.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-xs text-slate-500 text-center">
              Belum ada rencana perbaikan dari evaluasi perkuliahan sebelumnya untuk mata kuliah ini.
            </div>
          ) : (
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
                          <option key={cat.value} value={cat.value}>
                            {cat.label}
                          </option>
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
                      <button
                        type="button"
                        onClick={() => handleRemoveRencana(rec.id)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Hapus poin tindak lanjut"
                      >
                        <Trash2 size={14} />
                      </button>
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
          )}
        </MotionCard>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <Link href={`/dashboard/rps/${rps.id}`} className="btn-secondary text-sm">
            Batal
          </Link>
          <button type="submit" disabled={isSaving} className="btn-primary text-sm">
            {isSaving ? <CheckCircle2 size={15} /> : <Save size={15} />}
            {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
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
