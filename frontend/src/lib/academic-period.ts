// Periode akademik berjalan (sama dengan penanda semester di header aplikasi).
// Dipakai untuk aturan "satu laporan perwalian per kelas per semester" dan
// pengingat Ketua Kelas yang belum melapor.
export const CURRENT_SEMESTER = 'GANJIL';
export const CURRENT_TAHUN_AKADEMIK = '2024/2025';
export const CURRENT_PERIOD_LABEL = 'Semester Ganjil 2024/2025';

export function isCurrentPeriod(item: { semester?: string; tahun_akademik?: string }): boolean {
  return item.semester === CURRENT_SEMESTER && item.tahun_akademik === CURRENT_TAHUN_AKADEMIK;
}
