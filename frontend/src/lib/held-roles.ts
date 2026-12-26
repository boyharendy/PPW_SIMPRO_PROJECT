import { CANONICAL_ROLES, type Role } from '@/lib/types';

/** Peran khusus yang sudah tercakup oleh peran gabungannya. */
const COVERED_BY: Partial<Record<Role, Role>> = {
  KOORDINATOR_KP: 'KOORDINATOR_KP_PSI_PDLK',
  KOORDINATOR_PSI: 'KOORDINATOR_KP_PSI_PDLK',
  KOORDINATOR_PDLK: 'KOORDINATOR_KP_PSI_PDLK',
  HIMPUNAN: 'PENGURUS_HIMPUNAN',
};

/** Peran di akun tanpa peran khusus yang sudah tercakup peran gabungannya. */
export function withoutCovered(held: Role[]): Role[] {
  return held.filter((role) => {
    const covering = COVERED_BY[role];
    return !(covering && held.includes(covering));
  });
}

/** Peran lain di akun yang perlu ikut dimuat, tanpa mengulang cakupan peran gabungan. */
export function otherRoles(held: Role[], active: Role): Role[] {
  return withoutCovered(held).filter((role) => role !== active);
}

/** Peran utama akun untuk isi beranda, supaya isinya tetap sama apa pun halaman terakhir yang dibuka. */
export function mainRole(held: Role[], active: Role): Role {
  return CANONICAL_ROLES.find((role) => held.includes(role)) ?? active;
}
