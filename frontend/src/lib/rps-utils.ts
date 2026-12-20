import type { EnrichedRpsSubmission } from '@/lib/api/services/rps.service';

export interface RpsActorIdentity {
  id?: string;
  nama_lengkap?: string;
  name?: string;
}

const EDITABLE_RPS_STATUSES = new Set<string>([
  'DRAF',
  'DRAFT',
  'DIAJUKAN',
  'PERLU_REVISI',
  'REVISI',
]);

/**
 * Periksa apakah pengajuan RPS masih boleh diedit:
 * hanya DRAF, DIAJUKAN, atau PERLU_REVISI.
 * Ditolak/disembunyikan pada DIREVIEW, DISETUJUI, atau DISAHKAN.
 */
export function isRpsEditable(rps: Pick<EnrichedRpsSubmission, 'status'> | null | undefined): boolean {
  if (!rps) return false;
  return EDITABLE_RPS_STATUSES.has(String(rps.status || '').trim().toUpperCase());
}

/**
 * Periksa apakah pengguna aktif adalah dosen pengampu / penyusun RPS.
 */
export function isRpsAuthor(
  rps: Pick<EnrichedRpsSubmission, 'dosen_pengampu_id' | 'dosen_penyusun_id' | 'dosen_pengampu_nama' | 'dosen_pengampu'>,
  actor: string | RpsActorIdentity
): boolean {
  const identity: RpsActorIdentity =
    typeof actor === 'string' ? { id: actor } : actor || {};
  const cleanId = identity.id?.trim().toLowerCase();
  if (cleanId) {
    if ((rps.dosen_pengampu_id || '').trim().toLowerCase() === cleanId) return true;
    if ((rps.dosen_penyusun_id || '').trim().toLowerCase() === cleanId) return true;
  }
  const cleanName = (identity.nama_lengkap || identity.name || '').trim().toLowerCase();
  if (cleanName) {
    const authorName = (rps.dosen_pengampu_nama || rps.dosen_pengampu?.nama_lengkap || '')
      .trim()
      .toLowerCase();
    if (authorName && authorName === cleanName) return true;
  }
  return false;
}

/**
 * Periksa apakah pengguna berwenang mengedit pengajuan RPS:
 * hanya pada status editable (DRAF, DIAJUKAN, PERLU_REVISI),
 * oleh DOSEN penyusun, KAPRODI, atau ADMIN_PRODI.
 */
export function canUserEditRps(
  rps: EnrichedRpsSubmission | null | undefined,
  actor: string | RpsActorIdentity,
  currentRole: string
): boolean {
  if (!rps || !isRpsEditable(rps)) return false;
  const role = String(currentRole || '').trim().toUpperCase();
  if (role === 'KAPRODI' || role === 'ADMIN_PRODI') return true;
  if (role === 'DOSEN') return isRpsAuthor(rps, actor);
  return false;
}
