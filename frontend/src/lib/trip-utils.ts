import type { BusinessTrip, RkaBudgetItem, RkaDocument } from '@/lib/types';
import { mockProfiles } from '@/lib/mock-data';
import { DUMMY_VERIFIER_LECTURERS } from '@/lib/publication-verifiers';

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TripUserNameLookup =
  | Record<string, string>
  | ReadonlyMap<string, string>
  | ReadonlyArray<{ id: string; nama_lengkap?: string; nama?: string }>;

const FALLBACK_USER_NAMES: Record<string, string> = {
  'a0000000-0000-0000-0000-000000000001': 'Dr. Ahmad Fauzi, M.T.',
  'a0000000-0000-0000-0000-000000000002': 'Dr. Siti Nurhaliza, M.Kom.',
  'a0000000-0000-0000-0000-000000000003': 'Budi Santoso, S.Kom.',
  'a0000000-0000-0000-0000-000000000004': 'Ir. Hendra Wijaya, M.Sc.',
  'a0000000-0000-0000-0000-000000000005': 'Rian Pratama',
  'a0000000-0000-0000-0000-000000000006': 'Dr. Rina Fitriani, M.Kom.',
};

for (const lecturer of DUMMY_VERIFIER_LECTURERS) {
  const name = lecturer.nama_lengkap || lecturer.nama;
  if (lecturer.id && name) {
    FALLBACK_USER_NAMES[lecturer.id] = name;
  }
}

for (const profile of mockProfiles) {
  if (profile.id && profile.nama_lengkap) {
    FALLBACK_USER_NAMES[profile.id] = profile.nama_lengkap;
  }
}

function isUuidLike(value?: string | null): boolean {
  return Boolean(value && UUID_PATTERN.test(value.trim()));
}

function lookupNameById(userId?: string, userNames?: TripUserNameLookup): string | undefined {
  const cleanId = userId?.trim();
  if (!cleanId) return undefined;

  if (userNames) {
    if (userNames instanceof Map) {
      const found = userNames.get(cleanId)?.trim();
      if (found) return found;
    } else if (Array.isArray(userNames)) {
      const found = userNames.find((item) => item.id === cleanId);
      const name = (found?.nama_lengkap || found?.nama || '').trim();
      if (name) return name;
    } else {
      const record = userNames as Record<string, string>;
      const found = record[cleanId]?.trim();
      if (found) return found;
    }
  }

  return FALLBACK_USER_NAMES[cleanId];
}

/**
 * Selesaikan nama lengkap pengguna dari data relasi, peta lookup frontend, atau profil bawaan
 * agar UI tidak menampilkan UUID mentah.
 */
export function resolveTripUserName(
  userId?: string,
  explicitName?: string,
  userNames?: TripUserNameLookup
): string {
  const cleanExplicit = explicitName?.trim();
  if (cleanExplicit && !isUuidLike(cleanExplicit)) {
    return cleanExplicit;
  }

  const fromLookup = lookupNameById(userId, userNames);
  if (fromLookup) {
    return fromLookup;
  }

  if (cleanExplicit) {
    return cleanExplicit;
  }

  return userId?.trim() || '-';
}

/**
 * Hitung total estimasi biaya dari seluruh komponen biaya perjalanan dinas.
 */
export function getTripTotalEstimasi(trip: BusinessTrip): number {
  return (trip.costs || []).reduce((sum, c) => sum + (c.estimasi_biaya || 0), 0);
}

/**
 * Hitung total realisasi biaya perjalanan dinas.
 */
export function getTripTotalRealisasi(trip: BusinessTrip): number {
  return (trip.costs || []).reduce((sum, c) => sum + (c.realisasi_biaya || 0), 0);
}

/**
 * Ambil nama pelaksana utama (ketua rombongan atau pengaju) secara konsisten.
 */
export function getTripLeadName(trip: BusinessTrip, userNames?: TripUserNameLookup): string {
  const lead =
    trip.participants?.find((p) => p.peran === 'KETUA_ROMBONGAN') || trip.participants?.[0];

  if (lead) {
    const leadExplicitName =
      lead.user?.nama_lengkap ||
      (lead.user_id && lead.user_id === trip.diajukan_oleh ? trip.pengaju?.nama_lengkap : undefined);
    const resolvedLead = resolveTripUserName(lead.user_id, leadExplicitName, userNames);
    if (resolvedLead && resolvedLead !== '-' && !isUuidLike(resolvedLead)) {
      return resolvedLead;
    }
    if (lead.user_id && lead.user_id !== trip.diajukan_oleh) {
      return resolvedLead;
    }
  }

  return resolveTripUserName(trip.diajukan_oleh, trip.pengaju?.nama_lengkap, userNames);
}

/**
 * Ambil daftar peserta perjalanan dinas beserta perannya untuk tampilan UI.
 */
export function getTripParticipantsDisplay(
  trip: BusinessTrip,
  userNames?: TripUserNameLookup
): Array<{ id: string; nama: string; peran: 'KETUA_ROMBONGAN' | 'ANGGOTA' }> {
  if (trip.participants && trip.participants.length > 0) {
    return trip.participants.map((p) => {
      const explicitName =
        p.user?.nama_lengkap ||
        (p.user_id && p.user_id === trip.diajukan_oleh ? trip.pengaju?.nama_lengkap : undefined);
      return {
        id: p.id,
        nama: resolveTripUserName(p.user_id, explicitName, userNames),
        peran: p.peran,
      };
    });
  }
  return [
    {
      id: `lead-${trip.id}`,
      nama: getTripLeadName(trip, userNames),
      peran: 'KETUA_ROMBONGAN',
    },
  ];
}

/**
 * Temukan pos anggaran RKA yang tertaut ke perjalanan dinas.
 */
export function getTripBudgetItem(
  trip: BusinessTrip,
  rkaDocs: RkaDocument[]
): RkaBudgetItem | undefined {
  if (trip.budget_item) return trip.budget_item;
  if (!trip.rka_budget_item_id) return undefined;

  for (const doc of rkaDocs) {
    for (const act of doc.activities || []) {
      const found = act.budget_items?.find((b) => b.id === trip.rka_budget_item_id);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Evaluasi peringatan kebijakan pengajuan (keberangkatan mendadak & pagu pos RKA).
 */
export function getTripPolicyWarnings(
  trip: BusinessTrip,
  rkaDocs: RkaDocument[]
): string[] {
  const warnings: string[] = [];

  if (trip.status === 'DIAJUKAN' && trip.tanggal_berangkat) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const depart = new Date(trip.tanggal_berangkat);
    depart.setHours(0, 0, 0, 0);
    const diffDays = (depart.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
    if (!Number.isNaN(diffDays) && diffDays < 3) {
      warnings.push('Pengajuan mendadak (< 3 hari sebelum tanggal berangkat)');
    }
  }

  if (trip.sumber_dana === 'RKA_PRODI') {
    const budgetItem = getTripBudgetItem(trip, rkaDocs);
    const totalEstimasi = getTripTotalEstimasi(trip);
    if (budgetItem?.sisa_anggaran !== undefined && totalEstimasi > budgetItem.sisa_anggaran) {
      warnings.push('Total estimasi biaya melebihi sisa anggaran pos RKA');
    }
  }

  return warnings;
}

/**
 * Buat saran nomor surat tugas default berdasarkan tanggal keberangkatan dan ID usulan.
 */
export function suggestSuratTugasNumber(trip: BusinessTrip): string {
  if (trip.nomor_surat_tugas?.trim()) return trip.nomor_surat_tugas;
  const baseDate = trip.tanggal_berangkat ? new Date(trip.tanggal_berangkat) : new Date();
  const validDate = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;
  const romanMonth = ROMAN_MONTHS[validDate.getMonth()] || 'XI';
  const year = validDate.getFullYear();
  const digits = trip.id.replace(/\D/g, '').padStart(2, '0').slice(-2) || '01';
  return `ST/09${digits}/UNIV-SI/${romanMonth}/${year}`;
}

export interface TripActorIdentity {
  id?: string;
  nama_lengkap?: string;
  name?: string;
  email?: string;
}

/**
 * Periksa apakah status pengajuan perjalanan dinas masih boleh diedit
 * (hanya DRAF, DIAJUKAN, atau PERLU_REVISI).
 */
export function isTripEditable(trip: BusinessTrip): boolean {
  return trip.status === 'DRAF' || trip.status === 'DIAJUKAN' || trip.status === 'PERLU_REVISI';
}

/**
 * Periksa apakah pengguna aktif adalah pengaju atau peserta perjalanan dinas.
 * Mendukung pencocokan ID (case-insensitive) serta nama/email pada mode demo.
 */
export function isTripOwnedByUser(
  trip: BusinessTrip,
  userOrId: string | TripActorIdentity
): boolean {
  const actor: TripActorIdentity =
    typeof userOrId === 'string' ? { id: userOrId } : userOrId || {};

  const cleanId = actor.id?.trim().toLowerCase();
  if (cleanId) {
    if ((trip.diajukan_oleh || '').trim().toLowerCase() === cleanId) return true;
    if (trip.participants?.some((p) => (p.user_id || '').trim().toLowerCase() === cleanId)) {
      return true;
    }
  }

  const cleanName = (actor.nama_lengkap || actor.name || '').trim().toLowerCase();
  if (cleanName) {
    if ((trip.pengaju?.nama_lengkap || '').trim().toLowerCase() === cleanName) return true;
    if (
      trip.participants?.some(
        (p) => (p.user?.nama_lengkap || '').trim().toLowerCase() === cleanName
      )
    ) {
      return true;
    }
  }

  const cleanEmail = actor.email?.trim().toLowerCase();
  if (cleanEmail) {
    if ((trip.pengaju?.email || '').trim().toLowerCase() === cleanEmail) return true;
    if (
      trip.participants?.some((p) => (p.user?.email || '').trim().toLowerCase() === cleanEmail)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Periksa konsistensi izin edit pengajuan perjalanan dinas (status + peran/kepemilikan).
 */
export function canUserEditTrip(
  trip: BusinessTrip,
  actor: string | TripActorIdentity,
  role: string
): boolean {
  if (!isTripEditable(trip)) return false;
  if (role === 'ADMIN_PRODI' || role === 'KAPRODI') return true;
  return isTripOwnedByUser(trip, actor);
}

/**
 * Periksa apakah pengajuan perjalanan dinas aman untuk dihapus:
 * hanya pada status DRAF, DIAJUKAN, atau PERLU_REVISI,
 * belum disetujui Kaprodi, belum memiliki surat tugas, dan belum memiliki realisasi/laporan.
 */
export function isTripDeletable(trip: BusinessTrip | null | undefined): boolean {
  if (!trip || !isTripEditable(trip)) return false;
  if (trip.nomor_surat_tugas?.trim()) return false;
  if (getTripTotalRealisasi(trip) > 0) return false;
  if (trip.laporan_hasil?.trim() || trip.laporan_dikirim_at) return false;
  return true;
}

/**
 * Periksa apakah pengguna berwenang menghapus pengajuan perjalanan dinas.
 */
export function canUserDeleteTrip(
  trip: BusinessTrip | null | undefined,
  actor: string | TripActorIdentity,
  role: string
): boolean {
  if (!trip || !isTripDeletable(trip)) return false;
  if (role === 'ADMIN_PRODI' || role === 'KAPRODI') return true;
  if (role === 'DOSEN') return isTripOwnedByUser(trip, actor);
  return false;
}

/**
 * Periksa apakah bukti/laporan perjalanan dinas belum lengkap.
 */
export function isTripIncomplete(trip: BusinessTrip): boolean {
  if (trip.is_belum_lengkap) return true;
  if (trip.status === 'DISETUJUI') {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const returnDate = trip.tanggal_kembali ? new Date(trip.tanggal_kembali) : null;
    if (returnDate && !Number.isNaN(returnDate.getTime())) {
      returnDate.setHours(0, 0, 0, 0);
      if (returnDate < today && !trip.laporan_hasil) return true;
    }
  }
  if (trip.status === 'DILAPORKAN') {
    if (!trip.laporan_hasil?.trim()) return true;
    const hasPhoto = Boolean(trip.proofs?.some((p) => p.kategori === 'FOTO_KEGIATAN'));
    if (!hasPhoto) return true;
    const hasMissingProof = (trip.costs || []).some(
      (c) => (c.realisasi_biaya ?? 0) > 0 && !c.nama_berkas_bukti?.trim()
    );
    if (hasMissingProof) return true;
  }
  return false;
}

/**
 * Periksa apakah laporan perjalanan dinas dikirim melewati batas waktu.
 */
export function isTripLateReport(trip: BusinessTrip): boolean {
  if (trip.is_terlambat_lapor) return true;
  if (!trip.batas_laporan) return false;
  const deadline = new Date(trip.batas_laporan);
  if (Number.isNaN(deadline.getTime())) return false;
  deadline.setHours(23, 59, 59, 999);

  if (trip.laporan_dikirim_at) {
    const submittedAt = new Date(trip.laporan_dikirim_at);
    return !Number.isNaN(submittedAt.getTime()) && submittedAt > deadline;
  }

  if (trip.status === 'DISETUJUI') {
    return new Date() > deadline;
  }
  return false;
}

/**
 * Periksa apakah total realisasi melebihi total estimasi biaya.
 */
export function isTripOverEstimate(trip: BusinessTrip): boolean {
  if (trip.is_melebihi_estimasi) return true;
  const realisasi = getTripTotalRealisasi(trip);
  if (realisasi <= 0) return false;
  return realisasi > getTripTotalEstimasi(trip);
}

/**
 * Ambil seluruh pos anggaran RKA aktif, urutkan kategori PERJALANAN_DINAS terlebih dahulu.
 */
export function getAllRkaBudgetItems(rkaDocs: RkaDocument[]): RkaBudgetItem[] {
  const items: RkaBudgetItem[] = [];
  for (const doc of rkaDocs) {
    if (doc.status === 'DITUTUP') continue;
    for (const act of doc.activities || []) {
      if (!act.is_active) continue;
      for (const item of act.budget_items || []) {
        if (item.is_active) items.push(item);
      }
    }
  }
  return items.sort((a, b) => {
    if (a.kategori_pos === 'PERJALANAN_DINAS' && b.kategori_pos !== 'PERJALANAN_DINAS') return -1;
    if (a.kategori_pos !== 'PERJALANAN_DINAS' && b.kategori_pos === 'PERJALANAN_DINAS') return 1;
    return a.kode_pos.localeCompare(b.kode_pos);
  });
}
