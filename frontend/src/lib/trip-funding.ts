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
