// ============================================================
// SIMPRO - Identitas akun demo (Modul 1-6)
// ------------------------------------------------------------
// Satu sumber identitas mahasiswa contoh untuk mode demo (tanpa login),
// supaya nama di header, data jam karya, sanksi, UKM, sertifikat, dan
// laporan perwalian merujuk ke orang yang sama. Saat login, identitas dan
// pembatasan data selalu berasal dari backend.
// ============================================================

export const DEMO_STUDENT = {
  id: 'u-mhs1',
  nim: '220101001',
  nama: 'Muhammad Farel',
  email: 'farel.mhs@student.univ.ac.id',
  angkatan: 2022,
  kelas: 'IF-2022-A',
} as const;
