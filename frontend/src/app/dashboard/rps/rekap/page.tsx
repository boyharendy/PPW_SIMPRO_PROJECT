'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Eye } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { ExportMenu } from '@/components/ui/ExportMenu';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useApp } from '@/lib/context';
import { rpsService, referenceService, type EnrichedRpsSubmission } from '@/lib/api';
import { currentPeriodValue, semesterLabel } from '@/lib/academic-period';
import type { AcademicPeriod, Course } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const RPS_RECAP_KEYS = ['ALL', 'DISAHKAN', 'PERLU_REVISI', 'PENDING'] as const;

interface RpsComplianceRow {
  id: string;
  submissionId?: string;
  kodeMk: string;
  namaMk: string;
  sks?: number;
  periode: string;
  dosen: string;
  versi: string;
  reviewer: string;
  status: string;
}

export default function Page() {
  const { user } = useApp();
  const [submissions, setSubmissions] = useState<EnrichedRpsSubmission[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('ALL');
  const [filter, setFilter] = useState<string>('ALL');

  useEffect(() => {
    let active = true;
    Promise.all([
      rpsService.getSubmissions(),
      referenceService.getCourses(),
      referenceService.getAcademicPeriods(),
    ]).then(([subRes, cRes, pRes]) => {
      if (!active) return;
      setSubmissions(subRes.data || []);
      setCourses(cRes.data || []);
      const list = pRes.data || [];
      setPeriods(list);
      // Rekap dibuka pada semester berjalan bila periodenya sudah terdaftar.
      const current = currentPeriodValue(list);
      if (list.some((p) => p.id === current)) setSelectedPeriod(current);
    }).catch(() => {
      if (!active) return;
      setSubmissions([]);
    });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  // Kaprodi & GKM memantau seluruh mata kuliah, Dosen hanya RPS miliknya.
  const isOwnScope = user.activeRole !== 'KAPRODI' && user.activeRole !== 'GKM';

  const periodFilteredSubs = useMemo(() => {
    const scoped = isOwnScope ? submissions.filter((s) => s.dosen_pengampu_id === user.id) : submissions;
    if (selectedPeriod === 'ALL') return scoped;
    return scoped.filter((s) => s.academic_period_id === selectedPeriod);
  }, [submissions, selectedPeriod, isOwnScope, user.id]);

  const periodNames = useMemo(
    () => new Map(periods.map((p) => [p.id, `${p.tahun_ajaran || p.tahun_akademik || '-'} ${semesterLabel(p.semester)}`])),
    [periods]
  );

  const rows: RpsComplianceRow[] = useMemo(() => {
    const toRow = (s: EnrichedRpsSubmission): RpsComplianceRow => {
      const course = s.course || courses.find((c) => c.id === s.course_id);
      return {
        id: s.id,
        submissionId: s.id,
        kodeMk: course?.kode_mk || s.course_id.toUpperCase(),
        namaMk: course?.nama_mk || s.course_name || 'Mata Kuliah',
        sks: course?.sks,
        periode: periodNames.get(s.academic_period_id) || '',
        dosen: s.dosen_pengampu_nama || s.dosen_pengampu?.nama_lengkap || '-',
        versi: `v${s.versi_terbaru}.0`,
        reviewer: s.reviewer_nama || 'Menunggu Penugasan',
        status: s.status,
      };
    };
    // Satu baris per pengajuan: satu mata kuliah bisa punya RPS di lebih dari satu semester.
    const submitted = periodFilteredSubs.map(toRow);
    // Dosen tidak melihat mata kuliah lain yang belum diajukan; hanya pengajuannya sendiri.
    const missing: RpsComplianceRow[] = isOwnScope
      ? []
      : courses
          .filter((c) => !periodFilteredSubs.some((s) => s.course_id === c.id))
          .map((c) => ({
            id: c.id,
            kodeMk: c.kode_mk,
            namaMk: c.nama_mk,
            sks: c.sks,
            periode: '',
            dosen: '-',
            versi: '-',
            reviewer: '-',
            status: 'BELUM',
          }));
    return [...submitted, ...missing].sort((a, b) => a.kodeMk.localeCompare(b.kodeMk));
  }, [courses, periodFilteredSubs, isOwnScope, periodNames]);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return rows;
    if (filter === 'DISAHKAN') return rows.filter((r) => r.status === 'DISAHKAN');
    if (filter === 'PERLU_REVISI') return rows.filter((r) => r.status === 'PERLU_REVISI');
    return rows.filter((r) => r.status !== 'DISAHKAN' && r.status !== 'PERLU_REVISI');
  }, [rows, filter]);

  const disahkanCount = rows.filter((r) => r.status === 'DISAHKAN').length;
  const revisiCount = rows.filter((r) => r.status === 'PERLU_REVISI').length;
  const pendingCount = rows.length - disahkanCount - revisiCount;


  const columns: DataTableColumn<RpsComplianceRow>[] = [
    {
      key: 'mk',
      header: 'Kode & Nama Mata Kuliah',
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-bold text-blue-700 mr-2">{r.kodeMk}</span>
          <span className="font-semibold text-slate-900 text-sm">{r.namaMk}</span>
          <div className="text-xs text-slate-500 mt-0.5">{[r.sks && `${r.sks} SKS`, r.periode].filter(Boolean).join(' • ')}</div>
        </div>
      ),
    },
    { key: 'dosen', header: 'Dosen Pengampu', render: (r) => <span className="text-sm font-medium text-slate-700">{r.dosen}</span> },
    { key: 'versi', header: 'Versi', className: 'text-center', render: (r) => <span className="font-mono text-xs text-slate-600">{r.versi}</span> },
    { key: 'reviewer', header: 'Reviewer', render: (r) => <span className="text-xs text-slate-600">{r.reviewer}</span> },
    { key: 'status', header: 'Status Kepatuhan', render: (r) => <StatusBadge status={r.status} size="sm" /> },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) =>
        r.submissionId ? (
          <Link href={`/dashboard/rps/${r.submissionId}`} className="btn-secondary text-xs px-2.5 py-1">
            <Eye size={13} /> Detail
          </Link>
        ) : (
          <span className="text-xs text-slate-400">Belum Diajukan</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isOwnScope ? 'Rekap RPS Saya' : 'Rekapitulasi Status RPS'}
        description={
          isOwnScope
            ? 'Status review, revisi, dan pengesahan RPS mata kuliah yang Anda ampu.'
            : 'Pemantauan kepatuhan pengumpulan, status revisi 5 pilar mutu, dan pengesahan RPS seluruh mata kuliah per semester.'
        }
        backHref="/dashboard/rps"
        backLabel="Kembali ke Daftar RPS"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="select-compact"
              aria-label="Filter Periode Semester RPS"
            >
              <option value="ALL">Semua Semester</option>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.tahun_ajaran || p.tahun_akademik || '-'} — {p.semester}
                </option>
              ))}
            </select>
            {/* Berkas ekspor mengikuti semester dan status yang sedang ditampilkan. */}
            <ExportMenu serverRender filename={isOwnScope ? 'rekap-rps-saya' : 'rekap-kepatuhan-rps-prodi'} />
          </div>
        }
      />

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <MorphingTabBar
            layoutId="rps-rekap-filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'ALL', label: 'Semua Mata Kuliah' },
              { value: 'DISAHKAN', label: `Disahkan (${disahkanCount})` },
              { value: 'PERLU_REVISI', label: `Belum Direvisi (${revisiCount})` },
              { value: 'PENDING', label: `Belum Diajukan / Proses (${pendingCount})` },
            ]}
          />
          <span className="text-xs text-slate-500 font-medium tabular-nums">Menampilkan {filtered.length} RPS</span>
        </div>

        <MorphingTabContent activeKey={filter} orderedKeys={RPS_RECAP_KEYS}>
          <DataTable columns={columns} data={filtered} emptyMessage="Tidak ada mata kuliah untuk filter ini." />
        </MorphingTabContent>
      </MotionCard>
    </div>
  );
}
