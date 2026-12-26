import { NAV_ITEMS, PROFILE_HREF, canAccess, isNavItemVisible } from '@/lib/navigation';
import { withoutCovered } from '@/lib/held-roles';
import type { NavItem, Role } from '@/lib/types';

interface Account {
  roles: Role[];
  activeRole: Role;
  penanganan_kekerasan?: boolean;
}

/**
 * Peran dengan cakupan data dan tindakan paling luas didahulukan. Tindakan milik peran lain di
 * akun yang sama tetap bisa dilakukan karena server memilih sendiri peran yang berhak.
 */
const WIDEST_FIRST: Role[] = [
  'PENGELOLA_ADUAN', 'PETUGAS_KEKERASAN', 'KOORDINATOR_KP_PSI_PDLK', 'KAPRODI', 'ADMIN_PRODI', 'GKM',
  'KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR', 'DOSEN_PEMBINA', 'DOSEN',
];

/** Halaman kerja yang lebih cocok dibuka sebagai pelaksananya daripada pemantaunya. */
const PAGE_ROLES: [RegExp, Role[]][] = [
  [/^\/dashboard\/(publikasi\/baru|rps\/ajukan)$/, ['DOSEN']],
  [/^\/dashboard\/publikasi(\/|$)/, ['KAPRODI', 'DOSEN']],
  [/^\/dashboard\/perwalian$/, ['DOSEN_WALI']],
  [/^\/dashboard\/kepuasan-mitra\/./, ['KOORDINATOR_KP_PSI_PDLK', 'KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK']],
];

/** Menu gabungan semua peran di akun ini. */
export function accountNavItems(user: Account): NavItem[] {
  return NAV_ITEMS.filter((item) => user.roles.some((role) => isNavItemVisible(item, { ...user, activeRole: role })));
}

export function accountCanOpen(pathname: string, user: Account): boolean {
  return user.roles.some((role) => canAccess(pathname, role));
}

/** Peran yang dipakai untuk membuka halaman ini, atau null bila akun tidak berhak. */
export function roleForPath(pathname: string, user: Account): Role | null {
  // Beranda dan profil sudah memuat semua peran, jadi tidak perlu berpindah.
  if (pathname === '/dashboard' || pathname === PROFILE_HREF) return user.activeRole;
  const allowed = withoutCovered(user.roles).filter((role) => canAccess(pathname, role));
  const order = [...(PAGE_ROLES.find(([page]) => page.test(pathname))?.[1] ?? []), ...WIDEST_FIRST];
  return order.find((role) => allowed.includes(role)) ?? allowed[0] ?? null;
}
