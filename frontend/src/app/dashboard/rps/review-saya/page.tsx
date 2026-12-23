'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, FileCheck } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDateShort } from '@/lib/utils';
import { useApp } from '@/lib/context';
import { rpsService, type EnrichedRpsSubmission } from '@/lib/api';
import MotionCard from '@/components/motion/MotionCard';

export default function Page() {
  const router = useRouter();
  const { user } = useApp();
  const [tasks, setTasks] = useState<EnrichedRpsSubmission[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    rpsService.getSubmissions().then((res) => {
      if (!active) return;
      const all = res.data || [];
      const filtered = all.filter((s) => {
        if (s.dosen_pengampu_id === user.id) return false;
        if (user.activeRole === 'GKM' || user.activeRole === 'KAPRODI') {
          return s.status !== 'DRAF';
        }
        return (
          s.gkm_reviewer_id === user.id ||
          s.reviewer_ids?.includes(user.id) ||
          s.reviews?.some((r) => r.reviewer_id === user.id)
        );
      });
      setTasks(filtered);
      setIsLoading(false);
    }).catch(() => {
      if (!active) return;
      setTasks([]);
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.activeRole, user.id]);

  // Formulir telaah hanya untuk reviewer yang ditugaskan dan selama RPS masih direview.
  const canReview = (r: EnrichedRpsSubmission) =>
    r.status === 'DIREVIEW' && (r.gkm_reviewer_id === user.id || Boolean(r.reviewer_ids?.includes(user.id)));

  const columns: DataTableColumn<EnrichedRpsSubmission>[] = [
    {
      key: 'mk',
      header: 'Mata Kuliah',
      render: (r) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-blue-700">{r.course?.kode_mk || r.course_id.toUpperCase()}</span>
            <span className="font-semibold text-slate-900 text-sm">{r.course?.nama_mk || r.course_name}</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {r.course?.sks || 3} SKS • Pengampu: {r.dosen_pengampu_nama || r.dosen_pengampu?.nama_lengkap || 'Dosen'}
          </div>
        </div>
      ),
    },
    {
      key: 'versi',
      header: 'Versi RPS',
      className: 'w-24 text-center',
      render: (r) => (
        <span className="font-mono font-semibold text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200">
          v{r.versi_terbaru}.0
        </span>
      ),
    },
    {
      key: 'tenggat',
      header: 'Tenggat Telaah',
      render: (r) => {
        const tenggat = r.reviews?.[0]?.tenggat_review || r.updated_at;
        return <span className="text-xs text-slate-600">{formatDateShort(tenggat)}</span>;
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
      render: (r) => {
        const isDone = !canReview(r);
        return (
          <Link
            href={isDone ? `/dashboard/rps/${r.id}` : `/dashboard/rps/review/${r.id}`}
            className={isDone ? 'btn-secondary text-xs px-3 py-1.5' : 'btn-primary text-xs px-3 py-1.5'}
          >
            {isDone ? <Eye size={13} /> : <FileCheck size={13} />}
            {isDone ? 'Lihat Detail' : 'Telaah RPS'}
          </Link>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tugas Review RPS Saya"
        description="Daftar dokumen RPS yang memerlukan penelaahan 5 komponen mutu pembelajaran."
        backHref="/dashboard/rps"
        backLabel="Kembali ke Daftar RPS"
      />

      <MotionCard index={0} interactive={false} className="card">
        {isLoading ? (
          <div className="py-12 text-center text-sm text-slate-500">Memuat antrean review RPS...</div>
        ) : (
          <DataTable
            columns={columns}
            data={tasks}
            onRowClick={(r) => {
              const isDone = !canReview(r);
              router.push(isDone ? `/dashboard/rps/${r.id}` : `/dashboard/rps/review/${r.id}`);
            }}
            emptyMessage="Tidak ada tugas review RPS aktif saat ini."
          />
        )}
      </MotionCard>
    </div>
  );
}
