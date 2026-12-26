/** Kode dari email selalu enam angka. */
export const isEmailCode = (value: string): boolean => /^\d{6}$/.test(value);

/** Kesalahan isian ganti kata sandi, atau null bila sudah benar. Batasnya sama dengan backend. */
export function passwordProblem({ current, next, confirm }: { current: string; next: string; confirm: string }): string | null {
  if (!current || !next || !confirm) return 'Isi ketiga kolom kata sandi terlebih dahulu.';
  if ([...next].length < 8 || new TextEncoder().encode(next).length > 72) return 'Kata sandi baru harus 8 sampai 72 karakter.';
  if (next === current) return 'Kata sandi baru harus berbeda dari yang sekarang.';
  if (next !== confirm) return 'Ulangan kata sandi baru tidak sama.';
  return null;
}
