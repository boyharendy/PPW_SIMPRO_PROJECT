'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Plus, BookOpen, CheckCircle2, Clock, Eye, FileCheck, BarChart3 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { SrmsStatCard } from '@/components/srms/SrmsComponents';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useApp } from '@/lib/context';
import { rpsService, referenceService, type EnrichedRpsSubmission } from '@/lib/api';
import type { Course } from '@/lib/types';
import MotionCard from '@/components/motion/MotionCard';
import MorphingTabBar from '@/components/motion/MorphingTabBar';
import MorphingTabContent from '@/components/motion/MorphingTabContent';

const RPS_STATUS_KEYS = ['ALL', 'DRAF', 'DIAJUKAN', 'DIREVIEW', 'PERLU_REVISI', 'DISETUJUI', 'DISAHKAN'] as const;

const RPS_TAB_LABELS: Record<string, string> = {
  ALL: 'Semua Status',
  DRAF: 'Draf',
  DIAJUKAN: 'Menunggu Review',
  DIREVIEW: 'Sedang Direview',
  PERLU_REVISI: 'Perlu Revisi',
  DISETUJUI: 'Siap Disahkan',
  DISAHKAN: 'Disahkan',
};

export default function Page() {
  const { user } = useApp();
  const isDosen = user.activeRole === 'DOSEN' || user.activeRole === 'DOSEN_VERIFIKATOR';
  const isGkmOrKaprodi = user.activeRole === 'GKM' || user.activeRole === 'KAPRODI';

  const [submissions, setSubmissions] = useState<EnrichedRpsSubmission[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([rpsService.getSubmissions(), referenceService.getCourses()])
      .then(([subRes, courseRes]) => {
        if (!active) return;
        setSubmissions(subRes.data || []);
        setCourses(courseRes.data || []);
        setIsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setSubmissions([]);
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.activeRole]);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const filtered = useMemo(() => {
    if (filterStatus === 'ALL') return submissions;
    return submissions.filter((r) => r.status === filterStatus);
  }, [submissions, filterStatus]);

  const totalRps = submissions.length;
  const disahkanCount = submissions.filter((r) => r.status === 'DISAHKAN').length;
  const reviewCount = submissions.filter((r) => r.status === 'DIAJUKAN' || r.status === 'DIREVIEW' || r.status === 'DISETUJUI').length;
  const revisiCount = submissions.filter((r) => r.status === 'PERLU_REVISI' || r.status === 'DRAF').length;

  const columns: DataTableColumn<EnrichedRpsSubmission>[] = [
    {
      key: 'mk',
      header: 'Mata Kuliah',
      render: (r) => {
        const c = r.course || courseMap.get(r.course_id);
        return (
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-blue-700">{c?.kode_mk || r.course_id.toUpperCase()}</span>
              <span className="font-semibold text-slate-900 text-sm">{c?.nama_mk || r.course_name || 'Mata Kuliah'}</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {c?.sks || 3} SKS • {r.tahun_akademik || r.academic_period?.tahun_ajaran || '2024/2025'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'dosen',
      header: 'Dosen Pengampu',
      render: (r) => (
        <span className="text-sm font-medium text-slate-700">
          {r.dosen_pengampu_nama || r.dosen_pengampu?.nama_lengkap || 'Dosen Pengampu'}
        </span>
      ),
    },
    {
      key: 'versi',
      header: 'Versi',
      className: 'w-20 text-center',
      render: (r) => (
        <span className="font-mono font-semibold text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200">
          v{r.versi_terbaru || 1}.0
        </span>
      ),
    },
    {
      key: 'reviewer',
      header: 'Reviewer Ditugaskan',
      render: (r) => {
        const revName = r.reviews?.[0]?.reviewer?.nama_lengkap;
        return <span className="text-xs text-slate-600">{revName || 'Belum Ditugaskan'}</span>;
      },
    },
    {
      key: 'status',
      header: 'Status Dokumen',
      render: (r) => <StatusBadge status={r.status} size="sm" />,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) => (
        <Link href={`/dashboard/rps/${r.id}`} className="btn-secondary text-xs px-3 py-1.5">
          <Eye size={13} /> Detail
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengajuan & Review RPS"
        description="Pengelolaan dokumen Rencana Pembelajaran Semester (RPS), telaah 5 komponen mutu oleh GKM/Reviewer, dan pengesahan Kaprodi."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {(isDosen || user.activeRole === 'GKM') && (
              <Link href="/dashboard/rps/review-saya" className="btn-secondary text-sm">
                <FileCheck size={15} /> Tugas Review
              </Link>
            )}
            {isGkmOrKaprodi && (
              <Link href="/dashboard/rps/rekap" className="btn-secondary text-sm">
                <BarChart3 size={15} /> Rekap Kepatuhan
              </Link>
            )}
            {isDosen && (
              <Link href="/dashboard/rps/ajukan" className="btn-primary text-sm">
                <Plus size={16} /> Ajukan RPS Baru
              </Link>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SrmsStatCard index={0} label="Total Dokumen RPS" value={`${totalRps} MK`} sublabel="Semester Ganjil 24/25" tone="blue" icon={<BookOpen size={21} />} />
        <SrmsStatCard index={1} label="Telah Disahkan" value={`${disahkanCount} MK`} sublabel="Disahkan Kaprodi" tone="emerald" icon={<CheckCircle2 size={21} />} />
        <SrmsStatCard index={2} label="Proses Telaah" value={`${reviewCount} MK`} sublabel="Menunggu review / sah" tone="violet" icon={<FileCheck size={21} />} />
        <SrmsStatCard index={3} label="Draf & Revisi" value={`${revisiCount} MK`} sublabel="Perlu kelengkapan dosen" tone="amber" icon={<Clock size={21} />} />
      </div>

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <MorphingTabBar
            layoutId="rps-status-filter"
            value={filterStatus}
            onChange={setFilterStatus}
            options={RPS_STATUS_KEYS.map((st) => ({
              value: st,
              label: RPS_TAB_LABELS[st] || st,
            }))}
          />
          <span className="text-xs text-slate-500 font-medium">Menampilkan {filtered.length} dokumen RPS</span>
        </div>

        <MorphingTabContent activeKey={filterStatus} orderedKeys={RPS_STATUS_KEYS}>
          {isLoading ? (
            <div className="py-12 text-center text-sm text-slate-500">Memuat daftar dokumen RPS...</div>
          ) : (
            <DataTable columns={columns} data={filtered} emptyMessage="Belum ada dokumen RPS untuk filter ini." />
          )}
        </MorphingTabContent>
      </MotionCard>
    </div>
  );
}
