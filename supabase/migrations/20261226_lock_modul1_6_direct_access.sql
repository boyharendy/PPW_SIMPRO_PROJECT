-- =============================================================================
-- SIMPRO - Kunci akses langsung tabel Modul 1-6 (backend-only data path)
-- =============================================================================
-- Latar belakang:
--   * Frontend tidak punya sesi Supabase Auth, sehingga panggilan langsung dari
--     browser selalu berjalan sebagai role `anon`.
--   * Modul 1-2 punya policy `USING (true)` / `WITH CHECK (true)` sehingga siapa
--     pun yang memegang anon key bisa membaca & mengubah laporan perwalian,
--     sesi bimbingan, penerima beasiswa, dan log jam karya.
--   * Tabel Modul 4 (UKM) belum mengaktifkan RLS sama sekali.
--   * Semua akses data Modul 1-6 sekarang lewat backend Go (service_role) yang
--     sudah memeriksa peran dan kepemilikan data (NIM) mahasiswa.
--
-- Migrasi ini:
--   1. Menghapus policy permisif Modul 1-2.
--   2. Mengaktifkan RLS di semua tabel Modul 1-6.
--   3. Mencabut hak anon/authenticated dan memberi hak penuh ke service_role,
--      sejalan dengan pola migrasi kelompok Modul 7-13 (20261122_backend_scope).
--   4. Mengunci search_path fungsi SECURITY DEFINER milik Modul 1-6.
--
-- Idempoten: aman dijalankan ulang, dan melewati tabel yang belum ada.
-- =============================================================================

-- 1. Hapus policy permisif Modul 1 (perwalian) & Modul 2 (beasiswa)
DO $$
DECLARE
    p RECORD;
BEGIN
    FOR p IN
        SELECT * FROM (VALUES
            ('laporan_perwalian_kelas',  'allow_select_laporan_perwalian'),
            ('laporan_perwalian_kelas',  'allow_insert_laporan_perwalian'),
            ('laporan_perwalian_kelas',  'allow_update_laporan_perwalian'),
            ('sesi_bimbingan_perwalian', 'allow_select_sesi_bimbingan'),
            ('sesi_bimbingan_perwalian', 'allow_insert_sesi_bimbingan'),
            ('sesi_bimbingan_perwalian', 'allow_update_sesi_bimbingan'),
            ('beasiswa_penerima',        'allow_select_beasiswa'),
            ('beasiswa_penerima',        'allow_insert_beasiswa'),
            ('beasiswa_penerima',        'allow_update_beasiswa'),
            ('jam_karya_logs',           'allow_select_jam_karya'),
            ('jam_karya_logs',           'allow_insert_jam_karya'),
            ('jam_karya_logs',           'allow_update_jam_karya')
        ) AS t(tbl, pol)
    LOOP
        IF to_regclass('public.' || p.tbl) IS NOT NULL THEN
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p.pol, p.tbl);
        END IF;
    END LOOP;
END $$;

-- 2 & 3. RLS aktif + hanya service_role (backend) yang boleh akses
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        -- Modul 1
        'laporan_perwalian_kelas',
        'sesi_bimbingan_perwalian',
        -- Modul 2
        'beasiswa_penerima',
        'jam_karya_logs',
        -- Modul 3
        'student_violations',
        'sanction_activity_logs',
        'violation_retention_logs',
        -- Modul 4
        'ukm_directories',
        'ukm_memberships',
        'ukm_participation_stats',
        -- Modul 5
        'himpunan_prokers',
        'himpunan_proposals',
        'himpunan_lpjs',
        'himpunan_budget_lines',
        'himpunan_funding_sources',
        -- Modul 6
        'student_certificates',
        'certificate_batch_stats',
        'certificate_audit_logs',
        -- Pendukung RBAC/audit Modul 1-6
        'simpro_audit_logs'
    ]
    LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
            EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
            EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
        END IF;
    END LOOP;
END $$;

-- 4. Kunci search_path fungsi SECURITY DEFINER (cegah hijack lewat objek
--    bernama sama di schema lain) dan cabut eksekusi dari publik.
DO $$
DECLARE
    f TEXT;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'public.simpro_current_user_has_role(text[])',
        'public.simpro_is_admin_prodi()',
        'public.purge_inactive_student_violations_uu_pdp()',
        'public.log_simpro_audit_event()'
    ]
    LOOP
        IF to_regprocedure(f) IS NOT NULL THEN
            EXECUTE format('ALTER FUNCTION %s SET search_path = public, auth, pg_temp', f);
        END IF;
    END LOOP;

    IF to_regprocedure('public.simpro_current_user_has_role(text[])') IS NOT NULL THEN
        REVOKE ALL ON FUNCTION public.simpro_current_user_has_role(text[]) FROM PUBLIC, anon;
        GRANT EXECUTE ON FUNCTION public.simpro_current_user_has_role(text[]) TO authenticated, service_role;
    END IF;
    IF to_regprocedure('public.simpro_is_admin_prodi()') IS NOT NULL THEN
        REVOKE ALL ON FUNCTION public.simpro_is_admin_prodi() FROM PUBLIC, anon;
        GRANT EXECUTE ON FUNCTION public.simpro_is_admin_prodi() TO authenticated, service_role;
    END IF;
END $$;
