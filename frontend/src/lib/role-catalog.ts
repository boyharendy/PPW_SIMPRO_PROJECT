/**
 * Katalog peran untuk Pengaturan > Peran & Penugasan.
 * Cermin aturan backend (usecase.CanManageRole): backend tetap penentu akhir.
 *
 * - Admin Prodi & Kaprodi: semua peran operasional.
 * - Kaprodi saja: mandat Pengelola Aduan (termasuk PGL-K) & Dosen Verifikator.
 * - KAPRODI & ADMIN_PRODI: jabatan struktural, tidak dicentang per akun. Kaprodi dipindah Admin Prodi lewat Ganti Kaprodi.
 */
export type RoleAuthority = 'OPERASIONAL' | 'MANDAT_KAPRODI' | 'STRUKTURAL';

export interface RoleCatalogEntry {
  role: string;
  label: string;
  hint: string;
  authority: RoleAuthority;
}

export interface RoleCatalogGroup {
  title: string;
  roles: RoleCatalogEntry[];
}

export const ROLE_CATALOG: RoleCatalogGroup[] = [
  {
    title: 'Akademik',
    roles: [
      { role: 'MAHASISWA', label: 'Mahasiswa', hint: 'Publikasi mahasiswa & kirim aduan anonim', authority: 'OPERASIONAL' },
      { role: 'DOSEN', label: 'Dosen', hint: 'Publikasi, perjalanan dinas, RPS, evaluasi', authority: 'OPERASIONAL' },
      { role: 'DOSEN_WALI', label: 'Dosen Wali', hint: 'Perwalian mahasiswa', authority: 'OPERASIONAL' },
      { role: 'DOSEN_PEMBINA', label: 'Dosen Pembina', hint: 'Pembina UKM', authority: 'OPERASIONAL' },
      { role: 'KETUA_KELAS', label: 'Ketua Kelas', hint: 'Perwakilan kelas', authority: 'OPERASIONAL' },
      { role: 'PENGURUS_HIMPUNAN', label: 'Pengurus Himpunan', hint: 'Pengurus organisasi mahasiswa', authority: 'OPERASIONAL' },
    ],
  },
  {
    title: 'Mutu & Koordinasi',
    roles: [
      { role: 'GKM', label: 'GKM', hint: 'Rekap RPS & evaluasi perkuliahan', authority: 'OPERASIONAL' },
      { role: 'KOORDINATOR_KP_PSI_PDLK', label: 'Koordinator KP / PSI / PDLK', hint: 'Survei kepuasan mitra semua program', authority: 'OPERASIONAL' },
      { role: 'KOORDINATOR_KP', label: 'Koordinator KP', hint: 'Survei mitra program KP', authority: 'OPERASIONAL' },
      { role: 'KOORDINATOR_PSI', label: 'Koordinator PSI', hint: 'Survei mitra program PSI', authority: 'OPERASIONAL' },
      { role: 'KOORDINATOR_PDLK', label: 'Koordinator PDLK', hint: 'Survei mitra program PDLK', authority: 'OPERASIONAL' },
    ],
  },
  {
    title: 'Mandat Kaprodi',
    roles: [
      { role: 'PENGELOLA_ADUAN', label: 'Pengelola Aduan', hint: 'Verifikasi & disposisi aduan', authority: 'MANDAT_KAPRODI' },
      { role: 'DOSEN_VERIFIKATOR', label: 'Dosen Verifikator', hint: 'Verifikasi publikasi mahasiswa', authority: 'MANDAT_KAPRODI' },
    ],
  },
  {
    title: 'Jabatan Struktural',
    roles: [
      { role: 'KAPRODI', label: 'Kaprodi', hint: 'Dipindah lewat Ganti Kaprodi oleh Admin Prodi', authority: 'STRUKTURAL' },
      { role: 'ADMIN_PRODI', label: 'Admin Prodi', hint: 'Disinkronkan dari data induk prodi', authority: 'STRUKTURAL' },
    ],
  },
];

const ENTRY_BY_ROLE = new Map(ROLE_CATALOG.flatMap((g) => g.roles).map((r) => [r.role, r]));

// Peran lama/milik modul lain yang tidak dikelola di sini, tetap diberi label rapi.
const EXTRA_LABELS: Record<string, string> = {
  HIMPUNAN: 'Himpunan',
  PETUGAS_KEKERASAN: 'Petugas Kekerasan (lama)',
};

export function roleLabel(role: string): string {
  return ENTRY_BY_ROLE.get(role)?.label ?? EXTRA_LABELS[role] ?? role.replaceAll('_', ' ');
}

export function roleAuthority(role: string): RoleAuthority {
  return ENTRY_BY_ROLE.get(role)?.authority ?? 'STRUKTURAL';
}

/** Apakah peran aktif `actorRole` boleh menambah/mencabut `role` pada akun lain. */
export function canManageRole(actorRole: string, role: string): boolean {
  const authority = roleAuthority(role);
  if (actorRole === 'KAPRODI') return authority === 'OPERASIONAL' || authority === 'MANDAT_KAPRODI';
  if (actorRole === 'ADMIN_PRODI') return authority === 'OPERASIONAL';
  return false;
}

// ----- Peran menurut jenis akun -----
// Cermin aturan backend (usecase.rolesByAccountType): backend tetap penentu akhir.

const ACCOUNT_TYPES: Record<string, { label: string; roles: string[] }> = {
  MAHASISWA: { label: 'Mahasiswa', roles: ['MAHASISWA', 'KETUA_KELAS', 'PENGURUS_HIMPUNAN'] },
  DOSEN: {
    label: 'Dosen',
    roles: [
      'DOSEN', 'DOSEN_WALI', 'DOSEN_PEMBINA', 'GKM', 'KOORDINATOR_KP_PSI_PDLK', 'KOORDINATOR_KP',
      'KOORDINATOR_PSI', 'KOORDINATOR_PDLK', 'DOSEN_VERIFIKATOR', 'PENGELOLA_ADUAN',
    ],
  },
  TENDIK: { label: 'Tenaga Kependidikan', roles: ['PENGELOLA_ADUAN'] },
};

export function accountTypeLabel(type: string | undefined): string {
  return ACCOUNT_TYPES[type ?? '']?.label ?? '';
}

/** Apakah peran cocok untuk jenis akun; akun tanpa jenis yang dikenal menerima semua peran. */
export function fitsAccountType(type: string | undefined, role: string): boolean {
  return ACCOUNT_TYPES[type ?? '']?.roles.includes(role) ?? true;
}

// ----- Pergantian Kaprodi -----

type KaprodiAccount = { id: string; nama_lengkap: string; tipe_pengguna?: string; roles: string[]; is_active: boolean };

export function kaprodiHolders<T extends KaprodiAccount>(accounts: T[]): T[] {
  return accounts.filter((a) => a.roles.includes('KAPRODI'));
}

/** Dosen aktif yang dapat menggantikan Kaprodi, urut nama. Backend tetap penentu akhir. */
export function kaprodiCandidates<T extends KaprodiAccount>(accounts: T[]): T[] {
  return accounts
    .filter((a) => a.tipe_pengguna === 'DOSEN' && a.is_active && !a.roles.includes('KAPRODI'))
    .sort((a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap, 'id'));
}

// ----- Koordinator: satu peran di layar, disimpan per program -----

export const COORDINATOR_PROGRAMS = ['KP', 'PSI', 'PDLK'] as const;
const COORDINATOR_ALL = 'KOORDINATOR_KP_PSI_PDLK';

export function isCoordinatorRole(role: string): boolean {
  return role === COORDINATOR_ALL || COORDINATOR_PROGRAMS.some((p) => role === `KOORDINATOR_${p}`);
}

export function coordinatorPrograms(roles: Iterable<string>): string[] {
  const held = new Set(roles);
  return COORDINATOR_PROGRAMS.filter((p) => held.has(COORDINATOR_ALL) || held.has(`KOORDINATOR_${p}`));
}

/**
 * Ganti program koordinator pada daftar peran. Bila programnya kembali sama dengan `original`,
 * kode peran semula dipakai lagi agar tidak tercatat sebagai perubahan.
 */
export function withCoordinatorPrograms(roles: string[], programs: string[], original: string[]): string[] {
  const others = roles.filter((r) => !isCoordinatorRole(r));
  const wanted = COORDINATOR_PROGRAMS.filter((p) => programs.includes(p));
  if (wanted.join() === coordinatorPrograms(original).join()) return [...others, ...original.filter(isCoordinatorRole)];
  if (wanted.length === COORDINATOR_PROGRAMS.length) return [...others, COORDINATOR_ALL];
  return [...others, ...wanted.map((p) => `KOORDINATOR_${p}`)];
}

/** Nama peran untuk ditampilkan; semua kode koordinator diringkas menjadi satu entri. */
export function roleSummary(roles: string[]): { role: string; label: string }[] {
  const out = roles.filter((r) => !isCoordinatorRole(r)).map((role) => ({ role, label: roleLabel(role) }));
  const programs = coordinatorPrograms(roles);
  if (programs.length > 0) out.push({ role: COORDINATOR_ALL, label: `Koordinator ${programs.join(', ')}` });
  return out;
}

/** Nama peran yang ada di `after` tetapi belum ada di `before`. */
export function addedRoleLabels(before: string[], after: string[]): string[] {
  const programs = coordinatorPrograms(after).filter((p) => !coordinatorPrograms(before).includes(p));
  return [
    ...after.filter((r) => !isCoordinatorRole(r) && !before.includes(r)).map(roleLabel),
    ...(programs.length > 0 ? [`Koordinator ${programs.join(', ')}`] : []),
  ];
}
