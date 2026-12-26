import type {
  AuthorRole,
  AuthorType,
  Publication,
  PublicationAuthor,
  PublicationRank,
  PublicationType,
} from '@/lib/types';

export interface PublicationActorIdentity {
  id?: string;
  nama_lengkap?: string;
  name?: string;
}

export const PUBLICATION_RANK_OPTIONS: Record<
  PublicationType,
  Array<{ value: PublicationRank; label: string }>
> = {
  JURNAL: [
    { value: 'SINTA_1', label: 'SINTA 1' },
    { value: 'SINTA_2', label: 'SINTA 2' },
    { value: 'SINTA_3', label: 'SINTA 3' },
    { value: 'SINTA_4', label: 'SINTA 4' },
    { value: 'SINTA_5', label: 'SINTA 5' },
    { value: 'SINTA_6', label: 'SINTA 6' },
    { value: 'SCOPUS_Q1', label: 'Scopus Q1' },
    { value: 'SCOPUS_Q2', label: 'Scopus Q2' },
    { value: 'SCOPUS_Q3', label: 'Scopus Q3' },
    { value: 'SCOPUS_Q4', label: 'Scopus Q4' },
    { value: 'WOS', label: 'WoS' },
    { value: 'NON_PERINGKAT', label: 'Nasional Non-Peringkat / Lainnya' },
  ],
  PROSIDING: [
    { value: 'SCOPUS_Q1', label: 'Terindeks Scopus (Q1)' },
    { value: 'SCOPUS_Q2', label: 'Terindeks Scopus (Q2)' },
    { value: 'SCOPUS_Q3', label: 'Terindeks Scopus (Q3)' },
    { value: 'SCOPUS_Q4', label: 'Terindeks Scopus / IEEE (Q4)' },
    { value: 'WOS', label: 'Terindeks WoS' },
    { value: 'NON_PERINGKAT', label: 'Prosiding Nasional / Internasional Non-Indeks' },
  ],
  BUKU: [
    { value: 'NON_PERINGKAT', label: 'Buku Ber-ISBN Nasional' },
    { value: 'SINTA_2', label: 'Buku Referensi / Monograf Terakreditasi' },
    { value: 'SCOPUS_Q1', label: 'Buku / Book Chapter Internasional (Scopus)' },
    { value: 'WOS', label: 'Buku Internasional (WoS)' },
  ],
  HKI: [
    { value: 'NON_PERINGKAT', label: 'Hak Cipta / HKI Terdaftar Nasional' },
    { value: 'SINTA_1', label: 'Paten Sederhana / Paten Nasional Granted' },
    { value: 'WOS', label: 'Paten Internasional' },
  ],
};

export const PUBLICATION_AUTHOR_ROLE_LABELS: Record<AuthorRole, string> = {
  PENULIS_PERTAMA: 'Penulis Pertama',
  KORESPONDENSI: 'Korespondensi',
  ANGGOTA: 'Anggota / Pendamping',
  PEMBIMBING: 'Pembimbing',
};

export const PUBLICATION_AUTHOR_TYPE_LABELS: Record<AuthorType, string> = {
  DOSEN: 'Dosen',
  MAHASISWA: 'Mahasiswa',
  EKSTERNAL: 'Eksternal',
};

const EDITABLE_PUBLICATION_STATUSES = new Set<string>([
  'DRAF',
  'DRAFT',
  'REVIEW_INTERNAL',
  'DIAJUKAN',
  'DALAM_REVIEW',
  'REVISI',
  'MENUNGGU_VERIFIKASI',
]);

const DELETABLE_PUBLICATION_STATUSES = new Set<string>([
  'DRAF',
  'DRAFT',
  'DIAJUKAN',
  'REVISI',
  'MENUNGGU_VERIFIKASI',
]);

/**
 * Periksa apakah publikasi masih boleh diedit:
 * hanya DRAF, REVIEW_INTERNAL, DIAJUKAN, DALAM_REVIEW, REVISI, atau MENUNGGU_VERIFIKASI,
 * serta belum TERVERIFIKASI dan belum final (TERBIT / DITOLAK).
 */
export function isPublicationEditable(pub: Publication | null | undefined): boolean {
  if (!pub) return false;
  if (pub.status_verifikasi === 'TERVERIFIKASI') return false;
  return EDITABLE_PUBLICATION_STATUSES.has(pub.status);
}

/**
 * Periksa apakah publikasi aman untuk dihapus:
 * hanya pada status DRAF, DIAJUKAN, REVISI, atau MENUNGGU_VERIFIKASI,
 * selama status_verifikasi !== 'TERVERIFIKASI' dan belum TERBIT.
 */
export function isPublicationDeletable(pub: Publication | null | undefined): boolean {
  if (!pub) return false;
  if (pub.status_verifikasi === 'TERVERIFIKASI') return false;
  return DELETABLE_PUBLICATION_STATUSES.has(pub.status);
}

/**
 * Periksa apakah pengguna aktif adalah pencatat atau salah satu penulis publikasi.
 */
export function isPublicationAuthor(
  pub: Publication,
  actor: string | PublicationActorIdentity
): boolean {
  const identity: PublicationActorIdentity =
    typeof actor === 'string' ? { id: actor } : actor || {};
  const cleanId = identity.id?.trim().toLowerCase();
  if (cleanId) {
    if ((pub.dicatat_oleh || '').trim().toLowerCase() === cleanId) return true;
    const rawCreatedBy = (pub as Publication & { created_by?: string }).created_by;
    if ((rawCreatedBy || '').trim().toLowerCase() === cleanId) return true;
    if (pub.authors?.some((a) => (a.user_id || '').trim().toLowerCase() === cleanId)) {
      return true;
    }
  }
  const cleanName = (identity.nama_lengkap || identity.name || '').trim().toLowerCase();
  if (cleanName) {
    if (pub.authors?.some((a) => (a.nama_penulis || '').trim().toLowerCase() === cleanName)) {
      return true;
    }
  }
  return false;
}

/**
 * Periksa apakah pengguna berwenang mengedit metadata & daftar penulis publikasi.
 */
export function canUserEditPublication(
  pub: Publication | null | undefined,
  actor: string | PublicationActorIdentity,
  currentRole: string
): boolean {
  if (!pub || !isPublicationEditable(pub)) return false;
  if (currentRole === 'KAPRODI') return true;
  // Verifikator menilai naskah, bukan mengubahnya; aturan ini sama dengan backend.
  if (currentRole === 'DOSEN_VERIFIKATOR') return false;
  return isPublicationAuthor(pub, actor);
}

/**
 * Periksa apakah pengguna berwenang menghapus publikasi (pembuat/penulis atau KAPRODI).
 * Dosen yang harus memverifikasi karya orang lain tidak boleh menghapusnya.
 */
export function canUserDeletePublication(
  pub: Publication | null | undefined,
  actor: string | PublicationActorIdentity,
  currentRole: string
): boolean {
  if (!pub || !isPublicationDeletable(pub)) return false;
  if (currentRole === 'KAPRODI') return true;
  if (currentRole === 'DOSEN_VERIFIKATOR') return false;
  const actorId = typeof actor === 'string' ? actor : actor.id;
  if (pub.verifikator_id === actorId && pub.dicatat_oleh !== actorId) return false;
  return isPublicationAuthor(pub, actor);
}

/** Tahap berikutnya yang diizinkan; urutannya sama dengan aturan di backend. */
const NEXT_PUBLICATION_STAGES: Record<string, string[]> = {
  DRAF: ['DIAJUKAN'],
  DRAFT: ['DIAJUKAN'],
  REVIEW_INTERNAL: ['DIAJUKAN'],
  MENUNGGU_VERIFIKASI: ['DALAM_REVIEW', 'DITOLAK'],
  DIAJUKAN: ['DALAM_REVIEW', 'DITOLAK'],
  DALAM_REVIEW: ['REVISI', 'DITERIMA', 'DITOLAK'],
  REVISI: ['DALAM_REVIEW', 'DIAJUKAN', 'DITERIMA', 'DITOLAK'],
  DITERIMA: ['TERBIT'],
};

export function nextPublicationStages(status: string): string[] {
  return NEXT_PUBLICATION_STAGES[status] || [];
}

/** Reviewer internal hanya relevan sebelum naskah diajukan (atau saat direvisi). */
export function canAssignInternalReviewer(status: string): boolean {
  return ['DRAF', 'DRAFT', 'REVIEW_INTERNAL', 'REVISI'].includes(status);
}

/** Draf dan naskah yang masih direview internal belum menjadi tugas verifikator. */
export function isPublicationSubmitted(status: string): boolean {
  return !['DRAF', 'DRAFT', 'REVIEW_INTERNAL'].includes(status);
}

/**
 * Normalisasi jenis publikasi ke 4 nilai dropdown standar (JURNAL/PROSIDING/BUKU/HKI).
 */
export function normalizePublicationType(raw?: string): PublicationType {
  const upper = (raw || '').toUpperCase();
  if (upper.startsWith('PROSIDING')) return 'PROSIDING';
  if (upper === 'BUKU') return 'BUKU';
  if (upper === 'HKI') return 'HKI';
  return 'JURNAL';
}

/**
 * Normalisasi peran penulis agar kompatibel dengan opsi dropdown standar.
 */
export function normalizeAuthorRole(raw?: string): AuthorRole {
  const upper = (raw || '').toUpperCase();
  if (upper === 'PENULIS_UTAMA' || upper === 'PENULIS_PERTAMA') return 'PENULIS_PERTAMA';
  if (upper === 'KORESPONDENSI') return 'KORESPONDENSI';
  if (upper === 'PEMBIMBING') return 'PEMBIMBING';
  return 'ANGGOTA';
}

/** Kontribusi boleh dikosongkan semua (dibagi rata); bila diisi, semua penulis harus > 0 dan totalnya 100%. */
export function contributionProblem(values: Array<number | undefined>): string | null {
  const filled = values.filter((v) => v !== undefined);
  if (filled.length === 0) return null;
  if (values.some((v) => v === undefined || !(v > 0))) {
    return 'Isi kontribusi semua penulis dengan angka di atas 0, atau kosongkan semuanya agar dibagi rata.';
  }
  const total = values.reduce<number>((sum, v) => sum + (v || 0), 0);
  return Math.abs(total - 100) > 0.01 ? `Total kontribusi penulis harus 100% (saat ini ${Number(total.toFixed(2))}%).` : null;
}

/** Membaca isian kontribusi; kosong berarti belum ditentukan. */
export function parseContribution(value: string): number | undefined {
  return value.trim() === '' ? undefined : Number(value);
}

/**
 * Pastikan seluruh penulis memiliki persentase_kontribusi > 0 dengan total tepat 100.00
 * agar sesuai validasi endpoint PUT /api/v1/publications/:id/authors.
 */
export function ensureBalancedAuthorContributions(
  authors: Array<PublicationAuthor & { persentase_kontribusi?: number }>
): Array<PublicationAuthor & { persentase_kontribusi: number }> {
  const count = authors.length;
  if (count === 0) return [];

  const allPositive = authors.every(
    (a) => typeof a.persentase_kontribusi === 'number' && a.persentase_kontribusi > 0
  );
  const currentSum = authors.reduce((sum, a) => sum + (a.persentase_kontribusi || 0), 0);

  if (allPositive && Math.abs(currentSum - 100) <= 0.01) {
    return authors.map((a, idx) => ({
      ...a,
      urutan: idx + 1,
      persentase_kontribusi: Number((a.persentase_kontribusi || 0).toFixed(2)),
    }));
  }

  const baseShare = Math.floor((100 / count) * 100) / 100;
  const remainder = Number((100 - baseShare * count).toFixed(2));
  return authors.map((a, idx) => ({
    ...a,
    urutan: idx + 1,
    persentase_kontribusi: idx === 0 ? Number((baseShare + remainder).toFixed(2)) : baseShare,
  }));
}
