'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useStaff } from '@/lib/hooks/useStaff';
import Link from 'next/link';
import {  Eye } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { ExportMenu } from '@/components/ui/ExportMenu';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useApp } from '@/lib/context';
import { adminService, evaluationService, referenceService } from '@/lib/api';
import type { AcademicPeriod, CourseEvaluation, CourseClass, Course } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const VIEW_MODES = ['MATA_KULIAH', 'KELAS'] as const;
type EvalRecapMode = (typeof VIEW_MODES)[number];

interface RecapEvalRow {
  id: string;
  classId: string;
  courseId: string;
  kodeMk: string;
  namaMk: string;
  kelas: string;
  dosen: string;
  status: string;
  cpmkRatio: string;
  cpmkPct: number;
  kesesuaianRps: string;
  catatanGkm: string;
}

interface CourseAggregateRow {
  courseId: string;
  kodeMk: string;
  namaMk: string;
  jumlahKelas: number;
  kelasTerlapor: number;
  avgCpmkPct: number;
  statusAgregat: string;
}

/** Rata-rata capaian CPMK (persen), bukan proporsi CPMK yang mencapai target. */
function averageCpmk(list: CourseEvaluation['cpmk_list']): number {
  if (!list || list.length === 0) return 0;
  const total = list.reduce((sum, cp) => {
    const raw = cp as unknown as { capaian_persen?: number; realisasi_ketercapaian?: number };
    return sum + (raw.capaian_persen ?? raw.realisasi_ketercapaian ?? 0);
  }, 0);
  return Math.round(total / list.length);
}

export default function Page() {
  const { user } = useApp();
  const [evaluations, setEvaluations] = useState<CourseEvaluation[]>([]);
  const [classes, setClasses] = useState<CourseClass[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('ALL');
  const [lecturerNames, setLecturerNames] = useState<Map<string, string>>(new Map());
  const [cpmkTarget, setCpmkTarget] = useState(70);
  const [viewMode, setViewMode] = useState<EvalRecapMode>('MATA_KULIAH');

  useEffect(() => {
    let active = true;
    Promise.all([
      evaluationService.getEvaluations(),
      referenceService.getCourseClasses(),
      referenceService.getCourses(),
      referenceService.getAcademicPeriods(),
      referenceService.getLecturers(),
      adminService.getQualitySettings(),
    ]).then(([evRes, clsRes, crsRes, perRes, lecRes, quality]) => {
      if (!active) return;
      setCpmkTarget(quality.cpmkTarget);
      setEvaluations(evRes.data || []);
      setClasses(clsRes.data || []);
      setCourses(crsRes.data || []);
      setPeriods(perRes.data || []);
      setLecturerNames(new Map((lecRes.data || []).map((l) => [l.id, l.nama])));
    }).catch(() => {
      if (!active) return;
      setEvaluations([]);
    });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  // Tenaga kependidikan yang ikut mengajar tidak ada di daftar dosen, jadi namanya dari daftar staf.
  const staff = useStaff();

  const rows: RecapEvalRow[] = useMemo(() => {
    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const evByClass = new Map(evaluations.map((ev) => [ev.course_class_id, ev]));
    const filteredClasses =
      selectedPeriod === 'ALL'
        ? classes
        : classes.filter((cl) => cl.academic_period_id === selectedPeriod);

    if (filteredClasses.length > 0) {
      return filteredClasses.map((cls) => {
        const ev = evByClass.get(cls.id);
        const crs = cls.course || courseMap.get(cls.course_id);
        const list = ev?.cpmk_list || [];
        const achieved = list.filter((cp) => {
          const raw = cp as unknown as {
            capaian_persen?: number;
            target_persen?: number;
            realisasi_ketercapaian?: number;
            target_ketercapaian?: number;
          };
          return (raw.capaian_persen ?? raw.realisasi_ketercapaian ?? 0) >= (raw.target_persen ?? raw.target_ketercapaian ?? 70);
        }).length;
        const pct = averageCpmk(list);
        const normStatus = !ev
          ? 'BELUM'
          : (ev.status as string) === 'SUBMITTED'
            ? 'TERKIRIM'
            : ev.status;

        return {
          id: ev?.id || cls.id,
          classId: cls.id,
          courseId: cls.course_id,
          kodeMk: crs?.kode_mk || cls.course_id.toUpperCase(),
          namaMk: crs?.nama_mk || 'Mata Kuliah',
          kelas: cls.kode_kelas ? `Kelas ${cls.kode_kelas}` : 'Kelas A',
          dosen: cls.dosen_pengampu?.nama_lengkap || lecturerNames.get(cls.dosen_pengampu_id) || staff.find((s) => s.id === cls.dosen_pengampu_id)?.nama_lengkap || 'Dosen Pengampu',
          status: normStatus,
          cpmkRatio: list.length > 0 ? `${achieved} / ${list.length}` : '-',
          cpmkPct: pct,
          kesesuaianRps: ev?.kesesuaian_rps || '-',
          catatanGkm: ev?.catatan_gkm || (ev ? 'Menunggu peninjauan GKM' : 'Belum dilaporkan dosen'),
        };
      });
    }

    return evaluations.map((ev) => {
      const list = ev.cpmk_list || [];
      const achieved = list.filter((cp) => (cp.capaian_persen ?? 0) >= (cp.target_persen ?? 70)).length;
      const pct = averageCpmk(list);
      return {
        id: ev.id,
        classId: ev.course_class_id,
        courseId: ev.course_class?.course_id || ev.course_class_id,
        kodeMk: ev.course_class?.course?.kode_mk || ev.course_class_id.toUpperCase(),
        namaMk: ev.course_class?.course?.nama_mk || 'Mata Kuliah',
        kelas: ev.course_class?.kode_kelas ? `Kelas ${ev.course_class.kode_kelas}` : 'Kelas A',
        dosen: ev.course_class?.dosen_pengampu?.nama_lengkap || 'Dosen Pengampu',
        status: (ev.status as string) === 'SUBMITTED' ? 'TERKIRIM' : ev.status,
        cpmkRatio: list.length > 0 ? `${achieved} / ${list.length}` : '-',
        cpmkPct: pct,
        kesesuaianRps: ev.kesesuaian_rps || 'SESUAI',
        catatanGkm: ev.catatan_gkm || 'Menunggu peninjauan GKM',
      };
    });
  }, [evaluations, classes, courses, selectedPeriod, lecturerNames, staff]);

  const courseRows: CourseAggregateRow[] = useMemo(() => {
    const map = new Map<string, { kodeMk: string; namaMk: string; total: number; reported: number; sumPct: number }>();
    for (const r of rows) {
      const cur = map.get(r.courseId) || { kodeMk: r.kodeMk, namaMk: r.namaMk, total: 0, reported: 0, sumPct: 0 };
      cur.total += 1;
      if (r.status === 'TERKIRIM' || r.status === 'DITINJAU') {
        cur.reported += 1;
        cur.sumPct += r.cpmkPct;
      }
      map.set(r.courseId, cur);
    }
    return Array.from(map.entries()).map(([courseId, v]) => ({
      courseId,
      kodeMk: v.kodeMk,
      namaMk: v.namaMk,
      jumlahKelas: v.total,
      kelasTerlapor: v.reported,
      avgCpmkPct: v.reported > 0 ? Math.round(v.sumPct / v.reported) : 0,
      statusAgregat: v.reported === v.total ? 'TERKIRIM' : v.reported > 0 ? 'DRAF' : 'BELUM',
    }));
  }, [rows]);


  const classColumns: DataTableColumn<RecapEvalRow>[] = [
    {
      key: 'mk',
      header: 'Mata Kuliah & Kelas',
      render: (r) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-bold text-blue-700">{r.kodeMk}</span>
            <span className="font-semibold text-slate-900 text-sm">{r.namaMk}</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">{r.kelas} • {r.dosen}</div>
        </div>
      ),
    },
    {
      key: 'cpmk',
      header: 'Ketercapaian CPMK',
      render: (r) =>
        r.cpmkRatio === '-' ? (
          <span className="text-xs text-slate-400">Belum dilaporkan</span>
        ) : (
          <div className="w-36">
            <div className="flex items-center justify-between text-xs mb-1 tabular-nums">
              <span className="font-semibold text-slate-800" title="CPMK yang mencapai target">{r.cpmkRatio} tercapai</span>
              <span className="font-semibold text-blue-700">{r.cpmkPct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full ${r.cpmkPct >= cpmkTarget ? 'bg-emerald-500' : 'bg-amber-500'} rounded-full`} style={{ width: `${r.cpmkPct}%` }} />
            </div>
          </div>
        ),
    },
    {
      key: 'kesesuaianRps',
      header: 'Kesesuaian RPS',
      render: (r) => (r.kesesuaianRps === '-' ? <span className="text-xs text-slate-400">-</span> : <StatusBadge status={r.kesesuaianRps} size="sm" />),
    },
    { key: 'status', header: 'Status Evaluasi', render: (r) => <StatusBadge status={r.status} size="sm" /> },
    {
      key: 'catatanGkm',
      header: 'Catatan GKM',
      render: (r) => <span className="text-xs text-slate-600 line-clamp-1 max-w-xs">{r.catatanGkm}</span>,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) => (
        <Link href={`/dashboard/evaluasi-perkuliahan/${r.classId}`} className="btn-secondary text-xs px-2.5 py-1">
          <Eye size={13} /> Detail
        </Link>
      ),
    },
  ];

  const courseColumns: DataTableColumn<CourseAggregateRow>[] = [
    {
      key: 'mk',
      header: 'Mata Kuliah',
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-bold text-blue-700 mr-2">{r.kodeMk}</span>
          <span className="font-semibold text-slate-900 text-sm">{r.namaMk}</span>
        </div>
      ),
    },
    {
      key: 'kepatuhan',
      header: 'Kelas Melapor',
      render: (r) => (
        <span className="text-xs font-semibold text-slate-700 tabular-nums">
          {r.kelasTerlapor} / {r.jumlahKelas} Kelas
        </span>
      ),
    },
    {
      key: 'avgCpmk',
      header: 'Rata-Rata Ketercapaian CPMK',
      render: (r) =>
        r.kelasTerlapor === 0 ? (
          <span className="text-xs text-slate-400">Belum ada evaluasi masuk</span>
        ) : (
          <div className="w-36">
            <div className="flex justify-between text-xs mb-1 tabular-nums">
              <span className="text-slate-600">Capaian MK</span>
              <span className="font-bold text-blue-700">{r.avgCpmkPct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full ${r.avgCpmkPct >= cpmkTarget ? 'bg-emerald-500' : 'bg-amber-500'} rounded-full`} style={{ width: `${r.avgCpmkPct}%` }} />
            </div>
          </div>
        ),
    },
    {
      key: 'statusAgregat',
      header: 'Status Pengisian MK',
      render: (r) => <StatusBadge status={r.statusAgregat} size="sm" />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rekap CPMK & Evaluasi"
        description="Rekapitulasi status pengisian evaluasi akhir perkuliahan dan ketercapaian CPMK per mata kuliah serta per semester."
        backHref="/dashboard/evaluasi-perkuliahan"
        backLabel="Kembali ke Evaluasi Perkuliahan"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="select-compact"
              aria-label="Filter Semester Evaluasi"
            >
              <option value="ALL">Semua Semester</option>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.tahun_ajaran || p.tahun_akademik || '-'} — {p.semester}
                </option>
              ))}
            </select>
            <ExportMenu serverRender filename="rekap-cpmk-evaluasi-prodi" />
          </div>
        }
      />

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <MorphingTabBar
            layoutId="eval-recap-view-mode"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: 'MATA_KULIAH', label: `Per Mata Kuliah (${courseRows.length})` },
              { value: 'KELAS', label: `Per Kelas (${rows.length})` },
            ]}
          />
          <span className="text-xs text-slate-500 font-medium">
            {viewMode === 'MATA_KULIAH' ? 'Agregasi ketercapaian CPMK per mata kuliah' : 'Rincian pengisian per kelas paralel'}
          </span>
        </div>

        <MorphingTabContent activeKey={viewMode} orderedKeys={VIEW_MODES}>
          {viewMode === 'MATA_KULIAH' ? (
            <DataTable columns={courseColumns} data={courseRows} emptyMessage="Belum ada data mata kuliah pada periode ini." />
          ) : (
            <DataTable columns={classColumns} data={rows} emptyMessage="Belum ada data kelas perkuliahan pada periode ini." />
          )}
        </MorphingTabContent>
      </MotionCard>
    </div>
  );
}
