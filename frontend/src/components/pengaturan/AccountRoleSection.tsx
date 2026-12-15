'use client';

import React, { useMemo, useState } from 'react';
import { Lock, Search, SlidersHorizontal, UserCog } from 'lucide-react';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import MotionCard from '@/components/motion/MotionCard';
import WordRevealHeading from '@/components/motion/WordRevealHeading';
import type { AccountRolesItem } from '@/lib/api';
import { ROLE_CATALOG, canManageRole, roleAuthority, roleLabel } from '@/lib/role-catalog';

const KNOWN_ROLES = new Set(ROLE_CATALOG.flatMap((g) => g.roles.map((r) => r.role)));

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

function lockReason(actorRole: string, role: string): string {
  const authority = roleAuthority(role);
  if (authority === 'STRUKTURAL') return 'Jabatan struktural dari data induk prodi';
  if (authority === 'MANDAT_KAPRODI' && actorRole !== 'KAPRODI') return 'Hanya dapat ditetapkan Kaprodi';
  return '';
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
        a.roles.some((r) => roleLabel(r).toLowerCase().includes(q))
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

  const added = editing ? [...draftRoles].filter((r) => !editing.roles.includes(r)) : [];
  const removed = editing ? editing.roles.filter((r) => !draftRoles.has(r)) : [];
  const hasPgl = draftRoles.has('PENGELOLA_ADUAN');
  const pglkChanged = editing ? (hasPgl && draftPglk) !== editing.penanganan_kekerasan : false;
  const dirty = added.length > 0 || removed.length > 0 || pglkChanged;
  const otherRoles = editing ? editing.roles.filter((r) => !KNOWN_ROLES.has(r)) : [];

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
          <div className="text-xs text-slate-500">{a.email}</div>
        </div>
      ),
    },
    {
      key: 'roles',
      header: 'Peran Dimiliki',
      render: (a) => (
        <div className="flex flex-wrap gap-1.5">
          {a.roles.length === 0 && <span className="text-xs text-slate-400">Belum ada peran</span>}
          {a.roles.map((r) => (
            <span
              key={r}
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${CHIP_STYLE[roleAuthority(r)]}`}
            >
              {roleLabel(r)}
              {r === 'PENGELOLA_ADUAN' && a.penanganan_kekerasan ? ' · PGL-K' : ''}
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
              Pilih akun, lalu centang semua peran yang dimilikinya.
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
            {ROLE_CATALOG.map((group) => (
              <fieldset key={group.title} className="space-y-2">
                <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group.title}</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {group.roles.map((entry) => {
                    const manageable = canManageRole(actorRole, entry.role);
                    const checked = draftRoles.has(entry.role);
                    const reason = lockReason(actorRole, entry.role);
                    return (
                      <label
                        key={entry.role}
                        title={reason || undefined}
                        className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs transition-colors ${
                          checked ? 'border-blue-300 bg-blue-50/60' : 'border-slate-200'
                        } ${manageable ? 'cursor-pointer hover:border-blue-300' : 'opacity-70 cursor-not-allowed'}`}
                      >
                        <input
                          type="checkbox"
                          className="checkbox-field mt-0.5"
                          aria-label={entry.label}
                          checked={checked}
                          disabled={!manageable || isBusy}
                          onChange={() => toggleRole(entry.role)}
                        />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1 font-semibold text-slate-900">
                            {entry.label}
                            {!manageable && <Lock size={11} aria-hidden="true" className="text-slate-400" />}
                          </span>
                          <span className="block text-slate-500">{reason || entry.hint}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}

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
              {added.length > 0 && <div><strong>Ditambah:</strong> {added.map(roleLabel).join(', ')}</div>}
              {removed.length > 0 && <div><strong>Dicabut:</strong> {removed.map(roleLabel).join(', ')}</div>}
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
