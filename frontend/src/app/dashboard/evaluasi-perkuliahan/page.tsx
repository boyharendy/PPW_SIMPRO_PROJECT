'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, Edit3, BarChart3, Plus, Search, Trash2, CheckCircle2 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import LoadErrorNotice, { errorText, loadOk } from '@/components/ui/LoadErrorNotice';
import { AddCourseClassModal } from '@/components/srms/QuickReferenceModals';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useApp } from '@/lib/context';
import { evaluationService, referenceService } from '@/lib/api';
import type { CourseEvaluation, CourseClass, Course, AcademicPeriod } from '@/lib/types';
import { useStaff } from '@/lib/hooks/useStaff';
import type { EligibleLecturerOption } from '@/lib/publication-verifiers';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const EVAL_STATUS_KEYS = ['ALL', 'BELUM', 'DRAF', 'TERKIRIM', 'DITINJAU'] as const;

const EVAL_TAB_LABELS: Record<string, string> = {
  ALL: 'Semua Kelas',
  BELUM: 'Belum Diisi',
  DRAF: 'Draf',
  TERKIRIM: 'Sudah Dilaporkan',
  DITINJAU: 'Selesai Ditinjau',
};

interface KelasEvalRow {
  id: string;
  kodeMk: string;
  namaMk: string;
  kelas: string;
  dosen: string;
  dosenId: string;
  peserta: number;
  cpmkTercapai: string;
  status: 'BELUM' | 'DRAF' | 'TERKIRIM' | 'DITINJAU';
}

export default function Page() {
  const router = useRouter();
  const { user } = useApp();
  const isDosen = user.activeRole === 'DOSEN' || user.activeRole === 'DOSEN_VERIFIKATOR';
  const isGkm = user.activeRole === 'GKM';
  const isKaprodi = user.activeRole === 'KAPRODI';
  const isAdminProdi = user.activeRole === 'ADMIN_PRODI';
  const isGkmOrKaprodi = isGkm || isKaprodi;
  const teaches = isDosen || user.roles.includes('DOSEN');

  const [evaluations, setEvaluations] = useState<CourseEvaluation[]>([]);
  const [classes, setClasses] = useState<CourseClass[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [lecturers, setLecturers] = useState<EligibleLecturerOption[]>([]);
  // Tenaga kependidikan yang ikut mengajar tidak ada di daftar dosen, jadi namanya dari daftar staf.
  const staff = useStaff(!isDosen);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [addClassOpen, setAddClassOpen] = useState(false);
  const [classToDelete, setClassToDelete] = useState<KelasEvalRow | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadOk(evaluationService.getEvaluations()),
      referenceService.getCourseClasses(),
      referenceService.getCourses(),
      referenceService.getAcademicPeriods(),
      referenceService.getLecturers(),
    ]).then(([evalRes, classRes, courseRes, periodRes, lecRes]) => {
      if (!active) return;
      setEvaluations(evalRes.data || []);
      setClasses(classRes.data || []);
      setCourses(courseRes.data || []);
      setPeriods(periodRes.data || []);
      setLecturers(lecRes.data || []);
      setLoadError(null);
      setIsLoading(false);
    }).catch((err) => {
      if (!active) return;
      setEvaluations([]);
      setLoadError(errorText(err, 'Data evaluasi perkuliahan gagal dimuat.'));
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.activeRole, reloadKey]);

  const rows: KelasEvalRow[] = useMemo(() => {
    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const lecMap = new Map(lecturers.map((l) => [l.id, l.nama_lengkap || l.nama]));
    const evalByClass = new Map(evaluations.map((e) => [e.course_class_id, e]));

    const mappedFromClasses: KelasEvalRow[] = classes.map((cls) => {
      const ev = evalByClass.get(cls.id);
      const c = cls.course || courseMap.get(cls.course_id);
      const cpmkList = ev?.cpmk_list || [];
      const achieved = cpmkList.filter((cp) => {
        const raw = cp as unknown as { capaian_persen?: number; target_persen?: number; realisasi_ketercapaian?: number; target_ketercapaian?: number };
        const cap = raw.capaian_persen ?? raw.realisasi_ketercapaian ?? 0;
        const tgt = raw.target_persen ?? raw.target_ketercapaian ?? 70;
        return cap >= tgt;
      }).length;

      const normStatus: KelasEvalRow['status'] = !ev
        ? 'BELUM'
        : ev.status === 'DITINJAU'
          ? 'DITINJAU'
          : ev.status === 'TERKIRIM' || (ev.status as string) === 'SUBMITTED'
            ? 'TERKIRIM'
            : 'DRAF';

      return {
        id: cls.id,
        kodeMk: c?.kode_mk || cls.course_id.replace('course-', '').toUpperCase(),
        namaMk: c?.nama_mk || 'Mata Kuliah Program Studi',
        kelas: cls.kode_kelas || 'A',
        dosen: cls.dosen_pengampu?.nama_lengkap || lecMap.get(cls.dosen_pengampu_id) || staff.find((s) => s.id === cls.dosen_pengampu_id)?.nama_lengkap || 'Dosen Pengampu',
        dosenId: cls.dosen_pengampu_id,
        peserta: cls.jumlah_mahasiswa || 35,
        cpmkTercapai: cpmkList.length > 0 ? `${achieved} / ${cpmkList.length} CPMK` : '-',
        status: normStatus,
      };
    });

    if (isDosen) {
      return mappedFromClasses.filter((r) => r.dosenId === user.id);
    }
    return mappedFromClasses;
  }, [classes, courses, evaluations, isDosen, lecturers, staff, user.id]);


  const filtered = useMemo(() => {
    const byStatus = filterStatus === 'ALL' ? rows : rows.filter((k) => k.status === filterStatus);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter(
      (k) =>
        k.kodeMk.toLowerCase().includes(q) ||
        k.namaMk.toLowerCase().includes(q) ||
        k.dosen.toLowerCase().includes(q)
    );
  }, [rows, filterStatus, searchQuery]);

  const handleDeleteClass = async () => {
    if (!classToDelete) return;
    const deletedId = classToDelete.id;
    const label = `${classToDelete.kodeMk} — ${classToDelete.namaMk} (Kelas ${classToDelete.kelas})`;
    await referenceService.deleteCourseClass(deletedId);
    setClasses((prev) => prev.filter((c) => c.id !== deletedId));
    setClassToDelete(null);
    setSuccessNotice(`Kelas perkuliahan ${label} berhasil dihapus.`);
  };

  const columns: DataTableColumn<KelasEvalRow>[] = [
    {
      key: 'mk',
      header: 'Mata Kuliah & Kelas',
      render: (r) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-blue-700">{r.kodeMk}</span>
            <span className="font-semibold text-slate-900 text-sm">{r.namaMk}</span>
          </div>
          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700">
            Kelas {r.kelas} • {r.peserta} Mahasiswa
          </span>
        </div>
      ),
    },
    { key: 'dosen', header: 'Dosen Pengampu', render: (r) => <span className="text-sm font-medium text-slate-700">{r.dosen}</span> },
    {
      key: 'cpmk',
      header: 'Ketercapaian CPMK',
      render: (r) => (
        <span className="font-semibold text-xs text-slate-800 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200">
          {r.cpmkTercapai}
        </span>
      ),
    },
    { key: 'status', header: 'Status Evaluasi', render: (r) => <StatusBadge status={r.status} size="sm" /> },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) => {
        const isOwner = !r.dosenId || r.dosenId.toLowerCase() === (user.id || '').toLowerCase();
        const editable = teaches && isOwner && (r.status === 'BELUM' || r.status === 'DRAF');
        const canDeleteClass =
          r.status === 'BELUM' && (isKaprodi || isGkm || isAdminProdi || (isDosen && isOwner));
        return (
          <div className="flex items-center justify-end gap-2 whitespace-nowrap">
            <Link
              href={`/dashboard/evaluasi-perkuliahan/${r.id}`}
              onClick={(e) => e.stopPropagation()}
              className={editable ? 'btn-primary text-xs px-3 py-1.5' : 'btn-secondary text-xs px-3 py-1.5'}
            >
              {editable ? <Edit3 size={13} /> : <Eye size={13} />}
              {editable ? 'Isi Evaluasi' : 'Buka Detail'}
            </Link>
            {canDeleteClass && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setClassToDelete(r);
                }}
                className="btn-secondary text-xs px-2.5 py-1.5 text-rose-700 border-rose-200 hover:bg-rose-50"
                title="Hapus Kelas"
                aria-label={`Hapus kelas ${r.kodeMk} kelas ${r.kelas}`}
              >
                <Trash2 size={13} /> Hapus Kelas
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isDosen ? 'Evaluasi Kelas Saya' : 'Evaluasi Perkuliahan'}
        description={
          isDosen
            ? 'Isi laporan ketercapaian CPMK, distribusi nilai, kesesuaian RPS, dan rencana perbaikan untuk kelas yang Anda ampu.'
            : isGkm
              ? 'Pantau laporan evaluasi perkuliahan yang masuk dan tinjau kelengkapan capaian CPMK per kelas.'
              : 'Pemantauan kepatuhan pelaporan evaluasi perkuliahan dan ketercapaian CPMK seluruh kelas program studi.'
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {isGkmOrKaprodi && (
              <Link
                href="/dashboard/evaluasi-perkuliahan/rekap"
                className={isKaprodi ? 'btn-primary text-sm' : 'btn-secondary text-sm'}
              >
                <BarChart3 size={15} /> Rekap CPMK &amp; Evaluasi
              </Link>
            )}
            {(teaches || isGkm) && (
              <button type="button" onClick={() => setAddClassOpen(true)} className="btn-primary text-sm">
                <Plus size={16} /> Tambah Kelas Perkuliahan
              </button>
            )}
          </div>
        }
      />

      {loadError && <LoadErrorNotice message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />}

      {successNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            <span className="font-medium">{successNotice}</span>
          </div>
          <button type="button" onClick={() => setSuccessNotice(null)} className="font-bold text-emerald-700 hover:underline">
            Tutup
          </button>
        </div>
      )}

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <MorphingTabBar
            layoutId="evaluasi-status-filter"
            value={filterStatus}
            onChange={setFilterStatus}
            options={EVAL_STATUS_KEYS.map((st) => ({
              value: st,
              label: EVAL_TAB_LABELS[st] || st,
            }))}
          />
          <div className="relative w-full lg:w-64 shrink-0">
            <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Cari kode MK, mata kuliah, atau dosen"
              placeholder="Cari mata kuliah atau dosen…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field pl-9 py-1.5 text-sm"
            />
          </div>
        </div>

        <MorphingTabContent activeKey={filterStatus} orderedKeys={EVAL_STATUS_KEYS}>
          {isLoading ? (
            <div className="py-12 text-center text-sm text-slate-500">Memuat daftar kelas perkuliahan...</div>
          ) : (
            <DataTable
              columns={columns}
              data={filtered}
              onRowClick={(row) => router.push(`/dashboard/evaluasi-perkuliahan/${row.id}`)}
              emptyMessage={loadError ? 'Data belum dapat ditampilkan.' : 'Tidak ada kelas perkuliahan untuk filter ini.'}
            />
          )}
        </MorphingTabContent>
      </MotionCard>

      <AddCourseClassModal
        open={addClassOpen}
        onClose={() => setAddClassOpen(false)}
        courses={courses}
        periods={periods}
        lecturers={lecturers}
        defaultDosenId={teaches ? user.id : lecturers[0]?.id}
        onCourseCreated={(c) => setCourses((prev) => [...prev.filter((x) => x.id !== c.id), c])}
        onLecturerCreated={(l) => setLecturers((prev) => [...prev.filter((x) => x.id !== l.id), l])}
        onCreated={(cls) => {
          setClasses((prev) => [cls, ...prev]);
          // Kelas bisa memakai periode yang baru saja dibuat.
          referenceService.getAcademicPeriods().then((res) => setPeriods(res.data)).catch(() => undefined);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(classToDelete)}
        title="Hapus Kelas Perkuliahan"
        description="Apakah Anda yakin ingin menghapus kelas perkuliahan ini? Hanya kelas yang belum memiliki evaluasi maupun umpan balik mahasiswa yang dapat dihapus."
        itemLabel={classToDelete ? `${classToDelete.kodeMk} — ${classToDelete.namaMk} (Kelas ${classToDelete.kelas})` : undefined}
        confirmLabel="Hapus Kelas"
        onClose={() => setClassToDelete(null)}
        onConfirm={handleDeleteClass}
      />
    </div>
  );
}
