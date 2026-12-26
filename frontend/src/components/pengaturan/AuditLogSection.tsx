'use client';

import type React from 'react';
import { History } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import MotionCard from '@/components/motion/MotionCard';
import { ROLE_LABELS } from '@/components/layout/Header';
import { formatDateTime, getStatusLabel } from '@/lib/utils';
import type { AuditLogItem } from '@/lib/api';
import type { Role } from '@/lib/types';

const AUDIT_MODULE_LABELS: Record<string, string> = {
  kepuasan_mitra: 'Kepuasan Mitra',
  publikasi: 'Publikasi',
  perjalanan_dinas: 'Perjalanan Dinas',
  rka: 'RKA Prodi',
  review_rps: 'Review RPS',
  evaluasi_perkuliahan: 'Evaluasi Perkuliahan',
  aduan: 'Layanan Aduan',
  user_roles: 'Peran Pengguna',
  app_settings: 'Pengaturan Sistem',
};

/** "PENETAPAN_REVIEWER" / "TRAVEL_ORDERS.STATUS" → "Penetapan reviewer" / "Travel orders status". */
function humanizeAuditCode(code: string): string {
  const text = (code || '').replace(/[._]+/g, ' ').trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '–';
}

function roleLabel(role: string): string {
  if (role === 'PGL-K') return 'Mandat PGL-K';
  return ROLE_LABELS[role as Role] || humanizeAuditCode(role);
}

const asRoleList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** Perubahan peran akun: "+GKM −Dosen Wali" beserta nama akun. */
function describeRoleChange(r: AuditLogItem): React.ReactNode {
  if (r.tabel !== 'user_roles') return null;
  if (r.aksi === 'GANTI_KAPRODI') {
    return (
      <p className="text-xs text-slate-700">
        {String(r.data_lama?.kaprodi || 'Belum ada')} <span className="text-slate-400">→</span>{' '}
        <span className="font-semibold text-slate-900">{String(r.data_baru?.kaprodi ?? '–')}</span>
      </p>
    );
  }
  let added: string[] = [];
  let removed: string[] = [];
  let pglkChanged = false;
  if (r.aksi === 'SET_ACCOUNT_ROLES') {
    const before = asRoleList(r.data_lama?.roles);
    const after = asRoleList(r.data_baru?.roles);
    // Utamakan daftar yang dicatat backend; hitung dari sebelum/sesudah bila tidak ada.
    added = Array.isArray(r.data_baru?.ditambah) ? asRoleList(r.data_baru.ditambah) : after.filter((x) => !before.includes(x));
    removed = Array.isArray(r.data_baru?.dicabut) ? asRoleList(r.data_baru.dicabut) : before.filter((x) => !after.includes(x));
    const pglkBefore = r.data_lama?.penanganan_kekerasan;
    const pglkAfter = r.data_baru?.penanganan_kekerasan;
    pglkChanged = typeof pglkBefore === 'boolean' && typeof pglkAfter === 'boolean' && pglkBefore !== pglkAfter;
    if (pglkChanged && pglkAfter) added = [...added.filter((x) => x !== 'PGL-K'), 'PGL-K'];
    if (pglkChanged && !pglkAfter) removed = [...removed.filter((x) => x !== 'PGL-K'), 'PGL-K'];
  } else if (r.aksi === 'ASSIGN_ROLE' && typeof r.data_baru?.role === 'string') {
    added = [r.data_baru.role];
  } else if (r.aksi === 'REVOKE_ROLE' && typeof r.data_lama?.role === 'string') {
    removed = [r.data_lama.role];
  } else {
    return null;
  }
  const target = (r.data_baru?.nama_lengkap ?? r.data_lama?.nama_lengkap) as string | undefined;
  return (
    <div className="space-y-0.5 text-xs">
      {target && <p className="font-semibold text-slate-800">{target}</p>}
      {added.length > 0 && <p className="text-emerald-700">+ {added.map(roleLabel).join(', ')}</p>}
      {removed.length > 0 && <p className="text-rose-700">− {removed.map(roleLabel).join(', ')}</p>}
      {added.length === 0 && removed.length === 0 && <p className="text-slate-500">Detail perubahan tidak tercatat</p>}
    </div>
  );
}

const columns: DataTableColumn<AuditLogItem>[] = [
  {
    key: 'waktu',
    header: 'Waktu',
    render: (r) => <span className="text-xs text-slate-500 whitespace-nowrap">{formatDateTime(r.created_at)}</span>,
  },
  {
    key: 'aksi',
    header: 'Aktivitas',
    render: (r) => (
      <div className="space-y-0.5">
        <p className="text-xs font-semibold text-slate-800">{humanizeAuditCode(r.aksi)}</p>
        <p className="text-[11px] text-slate-500">{AUDIT_MODULE_LABELS[r.tabel] || humanizeAuditCode(r.tabel)}</p>
      </div>
    ),
  },
  {
    key: 'perubahan',
    header: 'Perubahan',
    render: (r) => {
      const roleChange = describeRoleChange(r);
      if (roleChange) return roleChange;
      const lama = r.data_lama?.status as string | undefined;
      const baru = r.data_baru?.status as string | undefined;
      if (!lama && !baru) return <span className="text-xs text-slate-400">–</span>;
      return (
        <span className="text-xs text-slate-700 whitespace-nowrap">
          {lama ? getStatusLabel(lama) : '–'} <span className="text-slate-400">→</span>{' '}
          <span className="font-semibold text-slate-900">{baru ? getStatusLabel(baru) : '–'}</span>
        </span>
      );
    },
  },
  {
    key: 'pelaku',
    header: 'Pelaku',
    render: (r) => (
      <div className="space-y-0.5 text-xs">
        <p className="text-slate-700">{r.nama_user || (r.user_id ? 'Pengguna terdaftar' : 'Sistem (job terjadwal)')}</p>
        {typeof r.data_baru?.peran === 'string' && <p className="text-[11px] text-slate-500">{roleLabel(r.data_baru.peran)}</p>}
      </div>
    ),
  },
  {
    key: 'entitas',
    header: 'ID Data',
    render: (r) => <span className="text-[11px] text-slate-500 break-all">{r.record_id || '–'}</span>,
  },
];

/** Jejak audit lintas modul: persetujuan, verifikasi, perubahan status, peran, dan pengaturan. */
export default function AuditLogSection({ logs }: { logs: AuditLogItem[] }) {
  if (logs.length === 0) return null;
  return (
    <MotionCard index={2} interactive={false} className="card space-y-3">
      <div className="flex items-center gap-2">
        <History size={16} className="text-slate-500" />
        <h3 className="text-base font-semibold text-slate-900">Jejak Audit</h3>
      </div>
      <p className="text-xs text-slate-500 -mt-1">
        Persetujuan, verifikasi, dan perubahan status di seluruh modul, serta perubahan peran dan pengaturan. Log tidak dapat diubah.
      </p>
      <DataTable columns={columns} data={logs} />
    </MotionCard>
  );
}
