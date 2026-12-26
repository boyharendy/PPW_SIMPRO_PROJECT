'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Eye, FileCheck, BarChart3, Search } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import LoadErrorNotice, { errorText, loadOk } from '@/components/ui/LoadErrorNotice';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useApp } from '@/lib/context';
import { rpsPeriodLabel, rpsService, referenceService, type EnrichedRpsSubmission } from '@/lib/api';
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
  const router = useRouter();
  const { user } = useApp();
  const isDosen = user.activeRole === 'DOSEN' || user.activeRole === 'DOSEN_VERIFIKATOR';
  const isGkm = user.activeRole === 'GKM';
  const isKaprodi = user.activeRole === 'KAPRODI';
  const isGkmOrKaprodi = isGkm || isKaprodi;
  const teaches = isDosen || user.roles.includes('DOSEN');

  const [submissions, setSubmissions] = useState<EnrichedRpsSubmission[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [dosenScope, setDosenScope] = useState<'ALL' | 'MINE'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([loadOk(rpsService.getSubmissions()), referenceService.getCourses()])
      .then(([subRes, courseRes]) => {
        if (!active) return;
        setSubmissions(subRes.data || []);
        setCourses(courseRes.data || []);
        setLoadError(null);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setSubmissions([]);
        setLoadError(errorText(err, 'Daftar pengajuan RPS gagal dimuat.'));
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.activeRole, reloadKey]);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const scopedSubmissions = useMemo(() => {
    if (!teaches || dosenScope === 'ALL') return submissions;
    const own = submissions.filter(
      (r) =>
        r.dosen_pengampu_id === user.id ||
        (r.dosen_pengampu_nama || r.dosen_pengampu?.nama_lengkap || '')
          .toLowerCase()
          .includes((user.nama_lengkap || '').toLowerCase())
    );
    return own;
  }, [submissions, teaches, dosenScope, user.id, user.nama_lengkap]);

  const filtered = useMemo(() => {
    const byStatus = filterStatus === 'ALL' ? scopedSubmissions : scopedSubmissions.filter((r) => r.status === filterStatus);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter((r) => {
      const c = r.course || courseMap.get(r.course_id);
      const code = (c?.kode_mk || r.course_id || '').toLowerCase();
      const name = (c?.nama_mk || r.course_name || '').toLowerCase();
      const dosen = (r.dosen_pengampu_nama || r.dosen_pengampu?.nama_lengkap || '').toLowerCase();
      return code.includes(q) || name.includes(q) || dosen.includes(q);
    });
  }, [scopedSubmissions, filterStatus, searchQuery, courseMap]);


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
              {c?.sks || 3} SKS • {rpsPeriodLabel(r)}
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
        return <span className="text-xs text-slate-600">{r.reviewer_nama || 'Belum Ditugaskan'}</span>;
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
        description={
          isDosen
            ? 'Ajukan RPS mata kuliah yang Anda ampu, lengkapi revisi hasil review, dan kerjakan penugasan review sejawat.'
            : isGkm
              ? 'Tetapkan reviewer RPS, pantau progres telaah 5 pilar mutu, dan rekap kepatuhan mata kuliah prodi.'
              : 'Tinjau RPS yang telah disetujui reviewer, lakukan pengesahan resmi Kaprodi, dan pantau rekap kepatuhan.'
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {(teaches || isGkm) && (
              <Link href="/dashboard/rps/review-saya" className="btn-secondary text-sm">
                <FileCheck size={15} /> Tugas Review
              </Link>
            )}
            {isGkmOrKaprodi && (
              <Link
                href="/dashboard/rps/rekap"
                className={isKaprodi ? 'btn-primary text-sm' : 'btn-secondary text-sm'}
              >
                <BarChart3 size={15} /> Rekap Kepatuhan
              </Link>
            )}
            {teaches && (
              <Link href="/dashboard/rps/ajukan" className="btn-primary text-sm">
                <Plus size={16} /> Ajukan RPS Baru
              </Link>
            )}
          </div>
        }
      />

      {loadError && <LoadErrorNotice message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />}

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <MorphingTabBar
            layoutId="rps-status-filter"
            value={filterStatus}
            onChange={setFilterStatus}
            options={RPS_STATUS_KEYS.map((st) => ({
              value: st,
              label: RPS_TAB_LABELS[st] || st,
            }))}
          />
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
            {teaches && (
              <MorphingTabBar
                layoutId="rps-dosen-scope"
                value={dosenScope}
                onChange={(v) => setDosenScope(v as 'ALL' | 'MINE')}
                options={[
                  { value: 'ALL', label: isDosen ? 'Semua Terkait Saya' : 'Semua RPS' },
                  { value: 'MINE', label: 'Mata Kuliah Saya' },
                ]}
              />
            )}
            <div className="relative w-full sm:w-60 shrink-0">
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
        </div>

        <MorphingTabContent activeKey={filterStatus} orderedKeys={RPS_STATUS_KEYS}>
          {isLoading ? (
            <div className="py-12 text-center text-sm text-slate-500">Memuat daftar dokumen RPS...</div>
          ) : (
            <DataTable
              columns={columns}
              data={filtered}
              onRowClick={(row) => router.push(`/dashboard/rps/${row.id}`)}
              emptyMessage={loadError ? 'Data belum dapat ditampilkan.' : 'Belum ada dokumen RPS untuk filter ini.'}
            />
          )}
        </MorphingTabContent>
      </MotionCard>
    </div>
  );
}
