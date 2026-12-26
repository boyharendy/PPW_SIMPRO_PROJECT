import type { TripFundingSource } from './types';

const FUNDING_NOTE = '\n\nSumber dana lainnya: ';

/** Penjelasan sumber dana "Lainnya" disimpan di akhir maksud kegiatan agar ikut terbaca Kaprodi. */
export function withFundingNote(maksud: string, note: string): string {
  const text = maksud.trim();
  return note.trim() ? `${text}${FUNDING_NOTE}${note.trim()}` : text;
}

export function splitFundingNote(maksud: string): { maksud: string; note: string } {
  const at = maksud.lastIndexOf(FUNDING_NOTE);
  return at < 0 ? { maksud, note: '' } : { maksud: maksud.slice(0, at), note: maksud.slice(at + FUNDING_NOTE.length) };
}

interface TripFundingText {
  sumber_dana: TripFundingSource;
  maksud_kegiatan?: string;
}

const SOURCE_LABELS: Record<TripFundingSource, string> = {
  RKA_PRODI: 'RKA Prodi',
  LAINNYA: 'Lainnya',
  FAKULTAS: 'Fakultas',
  HIBAH: 'Hibah',
  MANDIRI: 'Mandiri',
};

export function fundingSourceLabel(source: TripFundingSource): string {
  return SOURCE_LABELS[source] || source || '-';
}

/** Sumber dana beserta keterangannya, mis. "Lainnya: Hibah penelitian". */
export function tripFundingLabel(trip: TripFundingText): string {
  const { note } = splitFundingNote(trip.maksud_kegiatan || '');
  return note ? `${fundingSourceLabel(trip.sumber_dana)}: ${note}` : fundingSourceLabel(trip.sumber_dana);
}

/** Maksud kegiatan tanpa keterangan sumber dana yang disimpan di belakangnya. */
export function tripPurpose(trip: TripFundingText): string {
  return splitFundingNote(trip.maksud_kegiatan || '').maksud;
}

const OLD_SOURCES: TripFundingSource[] = ['FAKULTAS', 'HIBAH', 'MANDIRI'];

/** Pilihan lama (Fakultas, Hibah, Mandiri) dibuka di formulir sebagai "Lainnya" dengan keterangan terisi. */
export function formFundingSource(
  source: TripFundingSource | undefined,
  note: string
): { source: TripFundingSource | ''; note: string } {
  if (source && OLD_SOURCES.includes(source)) return { source: 'LAINNYA', note: note || fundingSourceLabel(source) };
  return { source: source || '', note };
}
