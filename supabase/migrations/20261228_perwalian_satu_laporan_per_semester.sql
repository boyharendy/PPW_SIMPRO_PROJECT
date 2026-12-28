-- =============================================================================
-- SIMPRO - Modul 1: satu laporan perwalian per kelas per semester
-- =============================================================================
-- Backend sudah menolak laporan kedua untuk kelas + semester + tahun akademik
-- yang sama. Indeks unik ini menjaga aturan yang sama di database, termasuk
-- bila dua pengiriman datang bersamaan.
--
-- Data lama (pemeriksaan 2026-12-28) masih berisi laporan ganda:
--   IF-2022-A GANJIL 2024/2025 (3 laporan) dan SI-2024-A GANJIL 2024/2025 (4).
-- Selama data ganda itu masih ada, indeks TIDAK dibuat; migrasi hanya
-- menampilkan NOTICE daftar kelasnya. Rapikan dulu datanya, lalu jalankan
-- ulang file ini. Aman dijalankan berulang kali.
--
-- Untuk melihat laporan ganda sebelum merapikan:
--   SELECT id, kelas, semester, tahun_akademik, status, ketua_kelas_nama,
--          dosen_wali_nama, created_at
--   FROM public.laporan_perwalian_kelas l
--   WHERE (lower(btrim(kelas)), upper(btrim(semester)), btrim(tahun_akademik)) IN (
--     SELECT lower(btrim(kelas)), upper(btrim(semester)), btrim(tahun_akademik)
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
    SELECT lower(btrim(kelas)) AS k, upper(btrim(semester)) AS s,
           btrim(tahun_akademik) AS t, count(*) AS n
    FROM public.laporan_perwalian_kelas
    GROUP BY 1, 2, 3
    HAVING count(*) > 1
  ) d;

  IF ganda IS NOT NULL THEN
    RAISE NOTICE 'Indeks unik belum dibuat. Laporan ganda: %', ganda;
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS laporan_perwalian_kelas_satu_per_semester
      ON public.laporan_perwalian_kelas (lower(btrim(kelas)), upper(btrim(semester)), btrim(tahun_akademik));
    RAISE NOTICE 'Indeks unik laporan_perwalian_kelas_satu_per_semester sudah aktif.';
  END IF;
END $$;
