'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Plus, ShieldAlert, Trash2, Shield, Award, History } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { AddLecturerModal } from '@/components/srms/QuickReferenceModals';
import { formatDateShort, formatDateTime } from '@/lib/utils';
import { useApp } from '@/lib/context';
import {
  adminService,
  referenceService,
  type UserRoleAssignmentItem,
  type AuditLogItem,
} from '@/lib/api';
import type { EligibleLecturerOption } from '@/lib/publication-verifiers';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';

interface StaffOption {
  id: string;
  nama: string;
  email: string;
}

const ADMIN_PRODI_CANDIDATE: StaffOption = {
  id: 'a0000000-0000-0000-0000-000000000003',
  nama: 'Budi Santoso, S.Kom. (Admin Prodi)',
  email: 'admin.si@univ.ac.id',
};

export default function Page() {
  const { user } = useApp();
  const isKaprodi = user.activeRole === 'KAPRODI';

  const [assignments, setAssignments] = useState<UserRoleAssignmentItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [lecturers, setLecturers] = useState<EligibleLecturerOption[]>([]);

  const [modalPengelola, setModalPengelola] = useState(false);
  const [modalVerifikator, setModalVerifikator] = useState(false);
  const [addPersonelOpen, setAddPersonelOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [penangananKekerasan, setPenangananKekerasan] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [refreshTick, setRefreshTick] = useState(0);
  const loadAll = useCallback(async () => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      adminService.getUserRoles(),
      adminService.getAuditLogs(1, 10),
      referenceService.getLecturers(),
    ]).then(([rolesRes, logsRes, lecRes]) => {
      if (!active) return;
      setAssignments(rolesRes.data || []);
      setAuditLogs(logsRes.data || []);
      setLecturers(lecRes.data || []);
    }).catch(() => {
      if (!active) return;
      setAssignments([]);
      setAuditLogs([]);
    });
    return () => {
      active = false;
    };
  }, [user.activeRole, refreshTick]);

  const pengelolaList = assignments.filter((a) => a.role === 'PENGELOLA_ADUAN');
  const verifikatorList = assignments.filter((a) => a.role === 'DOSEN_VERIFIKATOR');

  const pengelolaCandidates: StaffOption[] = [
    ...lecturers.map((l) => ({ id: l.id, nama: l.nama, email: '' })),
    ADMIN_PRODI_CANDIDATE,
  ];

  const handleAssign = async (role: 'PENGELOLA_ADUAN' | 'DOSEN_VERIFIKATOR') => {
    if (!selectedUserId || !isKaprodi) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const candidate = pengelolaCandidates.find((c) => c.id === selectedUserId);
      await adminService.assignUserRole({
        user_id: selectedUserId,
        nama_lengkap: candidate?.nama.replace(' (Admin Prodi)', ''),
        email: candidate?.email || undefined,
        role,
        penanganan_kekerasan: role === 'PENGELOLA_ADUAN' ? penangananKekerasan : false,
      });
      await loadAll();
      setSelectedUserId('');
      setPenangananKekerasan(false);
      setModalPengelola(false);
      setModalVerifikator(false);
      setNotice(`Penugasan peran ${role === 'PENGELOLA_ADUAN' ? 'Pengelola Aduan' : 'Dosen Verifikator'} berhasil ditetapkan.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menetapkan penugasan peran.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRevoke = async (id: string, targetName?: string) => {
    if (!isKaprodi) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Cabut penugasan peran khusus untuk ${targetName || 'petugas ini'}?`)
    ) {
      return;
    }
    setIsBusy(true);
    try {
      await adminService.revokeUserRole(id);
      await loadAll();
      setNotice('Penugasan peran khusus telah dicabut.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencabut penugasan peran.');
    } finally {
      setIsBusy(false);
    }
  };

  const pengelolaColumns: DataTableColumn<UserRoleAssignmentItem>[] = [
    {
      key: 'nama',
      header: 'Pejabat / Petugas Ditunjuk',
      render: (r) => (
        <div>
          <span className="font-semibold text-slate-900 text-sm">{r.nama_lengkap || r.user_id}</span>
          {r.email && <div className="text-xs text-slate-500">{r.email}</div>}
        </div>
      ),
    },
    {
      key: 'pglk',
      header: 'Kewenangan Kanal Sensitif',
      render: (r) => (
        <span
          className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
            r.penanganan_kekerasan
              ? 'bg-rose-50 text-rose-700 border-rose-200'
              : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}
        >
          {r.penanganan_kekerasan ? 'Mandat Penanganan Kekerasan (PGL-K)' : 'Pengelola Aduan Umum'}
        </span>
      ),
    },
    {
      key: 'created_at',
      header: 'Ditetapkan Pada',
      render: (r) => <span className="text-xs text-slate-500">{formatDateShort(r.created_at)}</span>,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) =>
        isKaprodi ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleRevoke(r.id, r.nama_lengkap)}
            className="btn-secondary text-xs px-3 py-1.5 text-rose-700 border-rose-200 hover:bg-rose-50"
          >
            <Trash2 size={13} aria-hidden="true" /> Cabut Penugasan
          </button>
        ) : null,
    },
  ];

  const verifikatorColumns: DataTableColumn<UserRoleAssignmentItem>[] = [
    {
      key: 'nama',
      header: 'Nama Dosen Verifikator',
      render: (r) => (
        <div>
          <span className="font-semibold text-slate-900 text-sm">{r.nama_lengkap || r.user_id}</span>
          {r.email && <div className="text-xs text-slate-500">{r.email}</div>}
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Ruang Lingkup',
      render: () => <span className="text-xs font-medium text-slate-700">Verifikasi Publikasi &amp; Sertifikat Mahasiswa</span>,
    },
    {
      key: 'created_at',
      header: 'Ditetapkan Pada',
      render: (r) => <span className="text-xs text-slate-500">{formatDateShort(r.created_at)}</span>,
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (r) =>
        isKaprodi ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleRevoke(r.id, r.nama_lengkap)}
            className="btn-secondary text-xs px-3 py-1.5 text-rose-700 border-rose-200 hover:bg-rose-50"
          >
            <Trash2 size={13} aria-hidden="true" /> Cabut Penugasan
          </button>
        ) : null,
    },
  ];

  const auditColumns: DataTableColumn<AuditLogItem>[] = [
    { key: 'waktu', header: 'Waktu', render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.created_at)}</span> },
    { key: 'aksi', header: 'Aktivitas', render: (r) => <span className="font-mono text-xs font-semibold text-blue-700">{r.aksi}</span> },
    { key: 'tabel', header: 'Entitas', render: (r) => <span className="text-xs text-slate-700">{r.tabel}</span> },
  ];

  if (!isKaprodi) {
    return (
      <div className="space-y-6">
        <PageHeader title="Pengaturan Peran & Penugasan" description="Penetapan mandat Pengelola Layanan Aduan dan Dosen Verifikator oleh Ketua Program Studi." />
        <div className="card flex items-start gap-3 p-6">
          <ShieldAlert size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Wewenang Khusus Ketua Program Studi</h2>
            <p className="text-sm text-slate-600 mt-1">Penunjukan dan pencabutan peran Pengelola Aduan serta Dosen Verifikator hanya dapat dilakukan oleh Kaprodi.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Peran & Penugasan"
        description="Penunjukan resmi Pengelola Layanan Aduan (beserta mandat penanganan kekerasan) dan Dosen Verifikator tingkat Program Studi."
      />

      {notice && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">{notice}</div>}
      {errorMsg && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">{errorMsg}</div>}

      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Shield size={16} className="text-blue-600 shrink-0" />
              <WordRevealHeading as="h3" text="Penugasan Pengelola Layanan Aduan" className="text-base font-semibold text-slate-900" />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Petugas yang menangani verifikasi aduan, disposisi tindak lanjut, dan khusus penerima mandat PGL-K untuk kategori sensitif.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedUserId('');
              setPenangananKekerasan(false);
              setModalPengelola(true);
            }}
            className="btn-primary text-xs px-3.5 py-2 shrink-0"
          >
            <Plus size={14} /> Tunjuk Pengelola Aduan
          </button>
        </div>
        <DataTable columns={pengelolaColumns} data={pengelolaList} emptyMessage="Belum ada Pengelola Aduan yang ditunjuk." />
      </MotionCard>

      <MotionCard index={1} interactive={false} className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Award size={16} className="text-blue-600 shrink-0" />
              <WordRevealHeading as="h3" text="Penugasan Dosen Verifikator" className="text-base font-semibold text-slate-900" />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Dosen yang diberi kewenangan memvalidasi bukti publikasi ilmiah dan sertifikat kompetensi mahasiswa.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedUserId('');
              setModalVerifikator(true);
            }}
            className="btn-primary text-xs px-3.5 py-2 shrink-0"
          >
            <Plus size={14} /> Tunjuk Dosen Verifikator
          </button>
        </div>
        <DataTable columns={verifikatorColumns} data={verifikatorList} emptyMessage="Belum ada Dosen Verifikator yang ditunjuk." />
      </MotionCard>

      {auditLogs.length > 0 && (
        <MotionCard index={2} interactive={false} className="card space-y-3">
          <div className="flex items-center gap-2">
            <History size={16} className="text-slate-500" />
            <h3 className="text-base font-semibold text-slate-900">Jejak Audit Perubahan Konfigurasi &amp; Peran</h3>
          </div>
          <DataTable columns={auditColumns} data={auditLogs} />
        </MotionCard>
      )}

      <Modal open={modalPengelola} onClose={() => setModalPengelola(false)} title="Tunjuk Pengelola Layanan Aduan" size="md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAssign('PENGELOLA_ADUAN');
          }}
          className="space-y-4"
        >
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label mb-0">Pilih Dosen / Tenaga Kependidikan</label>
              <button
                type="button"
                onClick={() => setAddPersonelOpen(true)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
              >
                <Plus size={12} /> Tambah Personel Baru
              </button>
            </div>
            <select value={selectedUserId} onChange={(e) => setSelectedUserId(e.target.value)} className="select-field" required>
              <option value="">Pilih personel...</option>
              {pengelolaCandidates.map((c) => (
                <option key={c.id} value={c.id}>{c.nama}</option>
              ))}
            </select>
          </div>
          <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-xl space-y-1">
            <label className="flex items-center gap-2 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={penangananKekerasan}
                onChange={(e) => setPenangananKekerasan(e.target.checked)}
                className="checkbox-field"
              />
              <span className="font-semibold text-rose-900">Berikan Mandat Penanganan Kekerasan &amp; Aduan Sensitif (PGL-K)</span>
            </label>
            <p className="text-xs text-rose-700 pl-6">
              Hanya petugas dengan mandat ini yang dapat membaca uraian dan pesan pada tiket kategori Perundungan / Kekerasan.
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setModalPengelola(false)} className="btn-secondary text-sm">Batal</button>
            <button type="submit" disabled={isBusy} className="btn-primary text-sm">Simpan Penugasan</button>
          </div>
        </form>
      </Modal>

      <Modal open={modalVerifikator} onClose={() => setModalVerifikator(false)} title="Tunjuk Dosen Verifikator" size="md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAssign('DOSEN_VERIFIKATOR');
          }}
          className="space-y-4"
        >
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label mb-0">Pilih Dosen Program Studi</label>
              <button
                type="button"
                onClick={() => setAddPersonelOpen(true)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
              >
                <Plus size={12} /> Tambah Dosen Baru
              </button>
            </div>
            <select value={selectedUserId} onChange={(e) => setSelectedUserId(e.target.value)} className="select-field" required>
              <option value="">Pilih dosen...</option>
              {lecturers.map((l) => (
                <option key={l.id} value={l.id}>{l.nama}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setModalVerifikator(false)} className="btn-secondary text-sm">Batal</button>
            <button type="submit" disabled={isBusy} className="btn-primary text-sm">Simpan Penugasan</button>
          </div>
        </form>
      </Modal>

      <AddLecturerModal
        open={addPersonelOpen}
        onClose={() => setAddPersonelOpen(false)}
        title="Tambah Dosen / Personel Prodi Baru"
        onCreated={(lec) => {
          setLecturers((prev) => [...prev.filter((l) => l.id !== lec.id), lec]);
          setSelectedUserId(lec.id);
        }}
      />
    </div>
  );
}
