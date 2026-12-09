'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, CheckCircle2, Clock, AlertTriangle, Eye } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { SrmsStatCard } from '@/components/srms/SrmsComponents';
import { ExportMenu } from '@/components/ui/ExportMenu';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useApp } from '@/lib/context';
import { rpsService, referenceService, type EnrichedRpsSubmission } from '@/lib/api';
import type { AcademicPeriod, Course } from '@/lib/types';
import type { RpsRecap } from '@/lib/types/api';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const RPS_RECAP_KEYS = ['ALL', 'DISAHKAN', 'PERLU_REVISI', 'PENDING'] as const;

interface RpsComplianceRow {
  id: string;
  submissionId?: string;
  kodeMk: string;
  namaMk: string;
  sks: number;
  dosen: string;
  versi: string;
  reviewer: string;
  status: string;
}

export default function Page() {
  const { user } = useApp();
  const [recap, setRecap] = useState<RpsRecap | null>(null);
  const [submissions, setSubmissions] = useState<EnrichedRpsSubmission[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('ALL');
  const [filter, setFilter] = useState<string>('ALL');

  useEffect(() => {
    let active = true;
    Promise.all([
      rpsService.getRecap(),
      rpsService.getSubmissions(),
      referenceService.getCourses(),
      referenceService.getAcademicPeriods(),
    ]).then(([recRes, subRes, cRes, pRes]) => {
      if (!active) return;
      setRecap(recRes.data || null);
      setSubmissions(subRes.data || []);
      setCourses(cRes.data || []);
      setPeriods(pRes.data || []);
    }).catch(() => {
      if (!active) return;
      setRecap(null);
      setSubmissions([]);
    });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  const periodFilteredSubs = useMemo(() => {
    if (selectedPeriod === 'ALL') return submissions;
    return submissions.filter((s) => s.academic_period_id === selectedPeriod);
  }, [submissions, selectedPeriod]);

  const rows: RpsComplianceRow[] = useMemo(() => {
    const subByCourse = new Map(periodFilteredSubs.map((s) => [s.course_id, s]));
    const courseRows: RpsComplianceRow[] = courses.map((c) => {
      const sub = subByCourse.get(c.id);
      return {
        id: c.id,
        submissionId: sub?.id,
        kodeMk: c.kode_mk,
        namaMk: c.nama_mk,
        sks: c.sks,
        dosen: sub?.dosen_pengampu_nama || sub?.dosen_pengampu?.nama_lengkap || 'Tim Pengampu MK',
        versi: sub ? `v${sub.versi_terbaru}.0` : '-',
        reviewer: sub?.reviews?.[0]?.reviewer?.nama_lengkap || (sub ? 'Menunggu Penugasan' : '-'),
        status: sub?.status || 'BELUM',
      };
    });

    const extraSubs: RpsComplianceRow[] = periodFilteredSubs
      .filter((s) => !courses.some((c) => c.id === s.course_id))
      .map((s) => ({
        id: s.id,
        submissionId: s.id,
        kodeMk: s.course?.kode_mk || s.course_id.toUpperCase(),
        namaMk: s.course?.nama_mk || s.course_name || 'Mata Kuliah',
        sks: s.course?.sks || 3,
        dosen: s.dosen_pengampu_nama || s.dosen_pengampu?.nama_lengkap || 'Dosen Pengampu',
        versi: `v${s.versi_terbaru}.0`,
        reviewer: s.reviews?.[0]?.reviewer?.nama_lengkap || 'Menunggu Penugasan',
        status: s.status,
      }));

    return [...courseRows, ...extraSubs];
  }, [courses, periodFilteredSubs]);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return rows;
    if (filter === 'DISAHKAN') return rows.filter((r) => r.status === 'DISAHKAN' || r.status === 'DISETUJUI');
    if (filter === 'PERLU_REVISI') return rows.filter((r) => r.status === 'PERLU_REVISI');
    return rows.filter((r) => r.status === 'BELUM' || r.status === 'DRAF' || r.status === 'DIAJUKAN' || r.status === 'DIREVIEW');
  }, [rows, filter]);

  const totalMk = rows.length || recap?.total_mata_kuliah || recap?.total_rps || 0;
  const disahkanCount = rows.filter((r) => r.status === 'DISAHKAN' || r.status === 'DISETUJUI').length;
  const revisiCount = rows.filter((r) => r.status === 'PERLU_REVISI').length;
  const dalamProsesCount = rows.filter((r) => ['DIAJUKAN', 'DIREVIEW', 'PERLU_REVISI', 'DRAF'].includes(r.status)).length;
  const belumCount = rows.filter((r) => r.status === 'BELUM').length;
  const pctKepatuhan = totalMk > 0 ? Math.round((disahkanCount / totalMk) * 100) : Math.round(recap?.persentase_kepatuhan || 0);

  const selectedPeriodLabel = useMemo(() => {
    if (selectedPeriod === 'ALL') return 'Semua Semester';
    const found = periods.find((p) => p.id === selectedPeriod);
    return found ? `${found.tahun_ajaran || found.tahun_akademik || '2024/2025'} ${found.semester}` : 'Semester Terpilih';
  }, [periods, selectedPeriod]);

  const columns: DataTableColumn<RpsComplianceRow>[] = [
    {
      key: 'mk',
      header: 'Kode & Nama Mata Kuliah',
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-bold text-blue-700 mr-2">{r.kodeMk}</span>
          <span className="font-semibold text-slate-900 text-sm">{r.namaMk}</span>
          <div className="text-xs text-slate-500 mt-0.5">{r.sks} SKS</div>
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
      <div>
        <Link href="/dashboard/rps" className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium">
          <ArrowLeft size={14} /> Kembali ke Daftar RPS
        </Link>
      </div>

      <PageHeader
        title="Rekapitulasi Status RPS"
        description="Pemantauan kepatuhan pengumpulan, status revisi 5 pilar mutu, dan pengesahan RPS seluruh mata kuliah per semester."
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
                  {p.tahun_ajaran || p.tahun_akademik || '2024/2025'} — {p.semester}
                </option>
              ))}
            </select>
            <ExportMenu exportEndpoint="/rps/recap" filename="rekap-kepatuhan-rps-prodi" />
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SrmsStatCard index={0} label="Total Mata Kuliah" value={`${totalMk} MK`} sublabel={selectedPeriodLabel} tone="blue" icon={<BookOpen size={21} />} />
        <SrmsStatCard index={1} label="Disetujui / Disahkan" value={`${disahkanCount} MK`} sublabel={`${pctKepatuhan}% kepatuhan mutu`} tone="emerald" icon={<CheckCircle2 size={21} />} />
        <SrmsStatCard index={2} label="Dalam Telaah / Revisi" value={`${dalamProsesCount} MK`} sublabel={`${revisiCount} MK belum direvisi`} tone="amber" icon={<Clock size={21} />} />
        <SrmsStatCard index={3} label="Belum Mengajukan" value={`${belumCount} MK`} sublabel="Belum unggah dokumen" tone="rose" icon={<AlertTriangle size={21} />} />
      </div>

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
              { value: 'PENDING', label: `Belum Diajukan / Proses (${belumCount + dalamProsesCount - revisiCount})` },
            ]}
          />
          <span className="text-xs text-slate-500 font-medium tabular-nums">Menampilkan {filtered.length} mata kuliah</span>
        </div>

        <MorphingTabContent activeKey={filter} orderedKeys={RPS_RECAP_KEYS}>
          <DataTable columns={columns} data={filtered} emptyMessage="Tidak ada mata kuliah untuk filter ini." />
        </MorphingTabContent>
      </MotionCard>
    </div>
  );
}
