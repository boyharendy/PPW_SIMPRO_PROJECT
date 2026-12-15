/**
 * Katalog peran untuk Pengaturan > Peran & Penugasan.
 * Cermin aturan backend (usecase.CanManageRole): backend tetap penentu akhir.
 *
 * - Admin Prodi & Kaprodi: semua peran operasional.
 * - Kaprodi saja: mandat Pengelola Aduan (termasuk PGL-K) & Dosen Verifikator.
 * - KAPRODI & ADMIN_PRODI: jabatan struktural dari data induk, tidak diubah dari halaman ini.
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
      { role: 'DOSEN_PEMBINA', label: 'Dosen Pembina', hint: 'Pembina himpunan / UKM', authority: 'OPERASIONAL' },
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
    title: 'Jabatan Struktural (data induk)',
    roles: [
      { role: 'KAPRODI', label: 'Kaprodi', hint: 'Disinkronkan dari data induk prodi', authority: 'STRUKTURAL' },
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
