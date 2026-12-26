'use client';

import React, { useMemo, useState } from 'react';
import { Lock, Search, SlidersHorizontal, UserCog } from 'lucide-react';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import type { AccountRolesItem } from '@/lib/api';
import {
  COORDINATOR_PROGRAMS,
  ROLE_CATALOG,
  accountTypeLabel,
  addedRoleLabels,
  canManageRole,
  coordinatorPrograms,
  fitsAccountType,
  isCoordinatorRole,
  roleAuthority,
  roleLabel,
  roleSummary,
  withCoordinatorPrograms,
  type RoleCatalogEntry,
} from '@/lib/role-catalog';

const CATALOG_ROLES = ROLE_CATALOG.flatMap((g) => g.roles);
const KNOWN_ROLES = new Set(CATALOG_ROLES.map((r) => r.role));

const CHIP_STYLE: Record<string, string> = {
  OPERASIONAL: 'bg-blue-50 text-blue-700 border-blue-200',
  MANDAT_KAPRODI: 'bg-amber-50 text-amber-800 border-amber-200',
  STRUKTURAL: 'bg-slate-100 text-slate-700 border-slate-200',
};

interface AccountRoleSectionProps {
  accounts: AccountRolesItem[];
  actorRole: string;
  currentUserId: string;
  isBusy: boolean;
  loadError?: string | null;
  onSave: (account: AccountRolesItem, roles: string[], penangananKekerasan: boolean) => Promise<boolean>;
}

interface RoleOptionProps {
  label: string;
  hint: string;
  checked: boolean;
  locked: boolean;
  disabled: boolean;
  onToggle: () => void;
}

function RoleOption({ label, hint, checked, locked, disabled, onToggle }: RoleOptionProps) {
  return (
    <label
      className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs transition-colors ${
        checked ? 'border-blue-300 bg-blue-50/60' : 'border-slate-200'
      } ${locked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer hover:border-blue-300'}`}
    >
      <input
        type="checkbox"
        className="checkbox-field mt-0.5"
        aria-label={label}
        checked={checked}
        disabled={locked || disabled}
        onChange={onToggle}
      />
      <span className="min-w-0">
        <span className="flex items-center gap-1 font-semibold text-slate-900">
          {label}
          {locked && <Lock size={11} aria-hidden="true" className="text-slate-400" />}
        </span>
        <span className="block text-slate-500">{hint}</span>
      </span>
    </label>
  );
}

export default function AccountRoleSection({
  accounts,
  actorRole,
  currentUserId,
  isBusy,
  loadError,
  onSave,
}: AccountRoleSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editing, setEditing] = useState<AccountRolesItem | null>(null);
  const [draftRoles, setDraftRoles] = useState<Set<string>>(new Set());
  const [draftPglk, setDraftPglk] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.nama_lengkap.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        accountTypeLabel(a.tipe_pengguna).toLowerCase().includes(q) ||
        roleSummary(a.roles).some((r) => r.label.toLowerCase().includes(q))
    );
  }, [accounts, searchQuery]);

  const openEditor = (account: AccountRolesItem) => {
    setEditing(account);
    setDraftRoles(new Set(account.roles));
    setDraftPglk(account.penanganan_kekerasan);
  };

  const toggleRole = (role: string) => {
    setDraftRoles((prev) => {
      const next = new Set(prev);
      if (next.has(role)) next.delete(role);
      else next.add(role);
      return next;
    });
  };

  const setPrograms = (programs: string[]) => {
    if (!editing) return;
    setDraftRoles((prev) => new Set(withCoordinatorPrograms([...prev], programs, editing.roles)));
  };

  const added = editing ? addedRoleLabels(editing.roles, [...draftRoles]) : [];
  const removed = editing ? addedRoleLabels([...draftRoles], editing.roles) : [];
  const hasPgl = draftRoles.has('PENGELOLA_ADUAN');
  const pglkChanged = editing ? (hasPgl && draftPglk) !== editing.penanganan_kekerasan : false;
  const dirty = added.length > 0 || removed.length > 0 || pglkChanged;
  const otherRoles = editing ? editing.roles.filter((r) => !KNOWN_ROLES.has(r)) : [];

  const typeLabel = accountTypeLabel(editing?.tipe_pengguna);
  const structuralRoles = editing ? editing.roles.filter((r) => KNOWN_ROLES.has(r) && roleAuthority(r) === 'STRUKTURAL') : [];
  const fitting = CATALOG_ROLES.filter((r) => fitsAccountType(editing?.tipe_pengguna, r.role));
  const dutyRoles = fitting.filter((r) => r.authority === 'OPERASIONAL' && !isCoordinatorRole(r.role));
  const mandateRoles = fitting.filter((r) => r.authority === 'MANDAT_KAPRODI');
  const showCoordinator = fitting.some((r) => isCoordinatorRole(r.role));
  const programs = coordinatorPrograms(draftRoles);
  // Peran lama yang tidak cocok dengan jenis akun tetap terlihat supaya bisa dicabut.
  const misfitRoles = CATALOG_ROLES.filter(
    (r) => r.authority !== 'STRUKTURAL' && editing?.roles.includes(r.role) && !fitsAccountType(editing.tipe_pengguna, r.role)
  );

  const renderOption = (entry: RoleCatalogEntry) => {
    const locked = !canManageRole(actorRole, entry.role);
    return (
      <RoleOption
        key={entry.role}
        label={entry.label}
        hint={locked ? 'Hanya dapat ditetapkan Kaprodi' : entry.hint}
        checked={draftRoles.has(entry.role)}
        locked={locked}
        disabled={isBusy}
        onToggle={() => toggleRole(entry.role)}
      />
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !dirty || draftRoles.size === 0) return;
    const ok = await onSave(editing, [...draftRoles], hasPgl && draftPglk);
    if (ok) setEditing(null);
  };

  const columns: DataTableColumn<AccountRolesItem>[] = [
    {
      key: 'nama',
      header: 'Akun Pengguna',
      render: (a) => (
        <div>
          <span className="font-semibold text-slate-900 text-sm">{a.nama_lengkap}</span>
          {a.id === currentUserId && <span className="ml-2 text-[11px] font-semibold text-slate-500">(akun Anda)</span>}
          <div className="text-xs text-slate-500">
            {[accountTypeLabel(a.tipe_pengguna), a.email].filter(Boolean).join(' · ')}
          </div>
        </div>
      ),
    },
    {
      key: 'roles',
      header: 'Peran Dimiliki',
      render: (a) => (
        <div className="flex flex-wrap gap-1.5">
          {a.roles.length === 0 && <span className="text-xs text-slate-400">Belum ada peran</span>}
          {roleSummary(a.roles).map(({ role, label }) => (
            <span
              key={role}
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${CHIP_STYLE[roleAuthority(role)]}`}
            >
              {label}
              {role === 'PENGELOLA_ADUAN' && a.penanganan_kekerasan ? ' · PGL-K' : ''}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      className: 'text-right',
      render: (a) => {
        const isSelf = a.id === currentUserId;
        return (
          <button
            type="button"
            disabled={isBusy || isSelf}
            title={isSelf ? 'Peran akun sendiri tidak dapat diubah' : `Atur peran ${a.nama_lengkap}`}
            onClick={() => openEditor(a)}
            className="btn-secondary text-xs px-3 py-1.5 disabled:opacity-45"
          >
            <SlidersHorizontal size={13} aria-hidden="true" /> Atur Peran
          </button>
        );
      },
    },
  ];

  return (
    <>
      <MotionCard index={0} interactive={false} className="card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <UserCog size={16} className="text-blue-600 shrink-0" />
              <WordRevealHeading as="h3" text="Peran Akun Pengguna" className="text-base font-semibold text-slate-900" />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih akun, lalu centang perannya. Pilihan peran mengikuti jenis akun.
              {actorRole === 'KAPRODI'
                ? ' Kaprodi juga dapat menetapkan Pengelola Aduan (PGL-K) dan Dosen Verifikator.'
                : ' Mandat Pengelola Aduan dan Dosen Verifikator tetap ditetapkan Kaprodi.'}
            </p>
          </div>
          <div className="relative w-full sm:w-64 shrink-0">
            <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Cari akun atau peran"
              placeholder="Cari nama, email, peran…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field pl-9 py-1.5 text-sm"
            />
          </div>
        </div>

        {loadError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">{loadError}</div>
        )}

        <DataTable columns={columns} data={filtered} emptyMessage="Tidak ada akun yang cocok." />
      </MotionCard>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `Atur Peran: ${editing.nama_lengkap}` : 'Atur Peran'}
        size="lg"
      >
        {editing && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            {(typeLabel || structuralRoles.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                {typeLabel && <span>Jenis akun: <strong className="text-slate-900">{typeLabel}</strong></span>}
                {structuralRoles.map((r) => (
                  <span
                    key={r}
                    title={r === 'KAPRODI' ? 'Kaprodi dipindah lewat Ganti Kaprodi oleh Admin Prodi' : 'Jabatan ini tidak diubah dari halaman ini'}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${CHIP_STYLE.STRUKTURAL}`}
                  >
                    <Lock size={10} aria-hidden="true" /> {roleLabel(r)}
                  </span>
                ))}
              </div>
            )}

            {(dutyRoles.length > 0 || showCoordinator) && (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-slate-600">Peran</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {dutyRoles.map(renderOption)}
                  {showCoordinator && (
                    <RoleOption
                      label="Koordinator"
                      hint="Survei kepuasan mitra per program"
                      checked={programs.length > 0}
                      locked={!canManageRole(actorRole, 'KOORDINATOR_KP_PSI_PDLK')}
                      disabled={isBusy}
                      onToggle={() => setPrograms(programs.length > 0 ? [] : [...COORDINATOR_PROGRAMS])}
                    />
                  )}
                </div>
                {programs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-2.5 rounded-xl border border-blue-200 bg-blue-50/60 text-xs">
                    <span className="font-semibold text-slate-900">Program yang dikoordinasi</span>
                    {COORDINATOR_PROGRAMS.map((p) => (
                      <label key={p} className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          className="checkbox-field"
                          aria-label={`Koordinator ${p}`}
                          checked={programs.includes(p)}
                          disabled={isBusy}
                          onChange={() => setPrograms(programs.includes(p) ? programs.filter((x) => x !== p) : [...programs, p])}
                        />
                        {p}
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            )}

            {mandateRoles.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-slate-600">Mandat Kaprodi</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{mandateRoles.map(renderOption)}</div>
              </fieldset>
            )}

            {misfitRoles.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-amber-800">Tidak sesuai jenis akun, sebaiknya dicabut</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{misfitRoles.map(renderOption)}</div>
              </fieldset>
            )}

            {hasPgl && (
              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border border-rose-200 bg-rose-50/70 text-xs ${
                  actorRole === 'KAPRODI' ? 'cursor-pointer' : 'opacity-70 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  className="checkbox-field mt-0.5"
                  aria-label="Mandat penanganan kekerasan (PGL-K)"
                  checked={draftPglk}
                  disabled={actorRole !== 'KAPRODI' || isBusy}
                  onChange={(e) => setDraftPglk(e.target.checked)}
                />
                <span>
                  <span className="block font-semibold text-rose-900">Mandat penanganan kekerasan (PGL-K)</span>
                  <span className="block text-rose-700">
                    {actorRole === 'KAPRODI'
                      ? 'Hanya pemegang mandat ini yang dapat membaca isi aduan kategori perundungan/kekerasan.'
                      : 'Penunjukan PGL-K hanya dapat diubah Kaprodi.'}
                  </span>
                </span>
              </label>
            )}

            {otherRoles.length > 0 && (
              <p className="text-xs text-slate-500">
                Peran lain yang tetap dipertahankan: {otherRoles.map(roleLabel).join(', ')}.
              </p>
            )}

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-0.5">
              {!dirty && <span>Belum ada perubahan.</span>}
              {added.length > 0 && <div><strong>Ditambah:</strong> {added.join(', ')}</div>}
              {removed.length > 0 && <div><strong>Dicabut:</strong> {removed.join(', ')}</div>}
              {pglkChanged && <div><strong>PGL-K:</strong> {hasPgl && draftPglk ? 'diberikan' : 'dicabut'}</div>}
              {draftRoles.size === 0 && <div className="text-rose-700">Akun minimal memiliki satu peran.</div>}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setEditing(null)} className="btn-secondary text-sm">
                Batal
              </button>
              <button type="submit" disabled={isBusy || !dirty || draftRoles.size === 0} className="btn-primary text-sm">
                Simpan Peran
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
