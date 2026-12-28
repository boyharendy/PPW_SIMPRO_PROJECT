-- =============================================================================
-- SIMPRO - Modul 1: satu laporan perwalian per kelas per semester
-- =============================================================================
-- Backend sudah menolak laporan kedua untuk kelas + semester + tahun akademik
-- yang sama. Indeks unik ini menjaga aturan yang sama di database, termasuk
-- bila dua pengiriman datang bersamaan.
--
-- `semester` bertipe enum semester_type (GANJIL/GENAP), jadi dipakai apa adanya;
-- `kelas` dan `tahun_akademik` bertipe text dan dirapikan dengan lower/btrim.
--
-- Laporan ganda lama sudah dibersihkan pada 2026-12-28. Bila masih ada data
-- ganda, indeks TIDAK dibuat dan migrasi hanya menampilkan NOTICE daftar
-- kelasnya. Aman dijalankan berulang kali.
--
-- Untuk melihat laporan ganda bila NOTICE muncul:
--   SELECT id, kelas, semester, tahun_akademik, status, ketua_kelas_nama,
--          dosen_wali_nama, created_at
--   FROM public.laporan_perwalian_kelas
--   WHERE (lower(btrim(kelas)), semester, btrim(tahun_akademik)) IN (
--     SELECT lower(btrim(kelas)), semester, btrim(tahun_akademik)
--     FROM public.laporan_perwalian_kelas
--     GROUP BY 1, 2, 3 HAVING count(*) > 1)
--   ORDER BY kelas, created_at;
-- =============================================================================

DO $$
DECLARE
  ganda text;
BEGIN
  SELECT string_agg(format('%s %s %s (%s laporan)', k, s, t, n), ', ')
    INTO ganda
  FROM (
    SELECT lower(btrim(kelas)) AS k, semester AS s,
           btrim(tahun_akademik) AS t, count(*) AS n
    FROM public.laporan_perwalian_kelas
    GROUP BY 1, 2, 3
    HAVING count(*) > 1
  ) d;

  IF ganda IS NOT NULL THEN
    RAISE NOTICE 'Indeks unik belum dibuat. Laporan ganda: %', ganda;
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS laporan_perwalian_kelas_satu_per_semester
      ON public.laporan_perwalian_kelas (lower(btrim(kelas)), semester, btrim(tahun_akademik));
    RAISE NOTICE 'Indeks unik laporan_perwalian_kelas_satu_per_semester sudah aktif.';
  END IF;
END $$;
