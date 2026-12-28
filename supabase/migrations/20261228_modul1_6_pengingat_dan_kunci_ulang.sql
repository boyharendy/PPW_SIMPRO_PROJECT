-- =============================================================================
-- SIMPRO - Modul 1-6: kolom pengingat perwalian + kunci ulang akses langsung
-- =============================================================================
-- Latar belakang (pemeriksaan 2026-12-28 dengan anon key):
--   * Tabel Modul 1, 2, dan 4 masih dapat DIBACA siapa pun yang memegang anon
--     key (laporan_perwalian_kelas, sesi_bimbingan_perwalian, beasiswa_penerima,
--     jam_karya_logs, ukm_directories, ukm_memberships, ukm_participation_stats).
--   * Tabel Modul 3, 5, 6 dan `roles` masih memberi hak ke anon/authenticated
--     (baris tersaring RLS, tetapi policy `TO authenticated USING (true)` akan
--     terbuka untuk siapa pun yang mendaftar lewat Supabase Auth).
--   Artinya migrasi 20261226_lock_modul1_6_direct_access.sql belum berlaku di
--   database. Migrasi ini mengulang penguncian tersebut (ditambah tabel `roles`)
--   dan menambah kolom pengingat untuk fitur "Kirim Pengingat" perwalian.
--
-- Backend Go mengakses data Modul 1-6 dengan service_role, jadi aplikasi tidak
-- terpengaruh; frontend tidak memakai klien Supabase secara langsung.
-- Idempoten: aman dijalankan ulang dan melewati tabel yang belum ada.
-- =============================================================================

-- 1. Pengingat laporan perwalian (disimpan server, tampil di beranda penerima)
ALTER TABLE IF EXISTS public.laporan_perwalian_kelas
    ADD COLUMN IF NOT EXISTS pengingat_terakhir_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS pengingat_oleh        TEXT,
    ADD COLUMN IF NOT EXISTS jumlah_pengingat      INTEGER NOT NULL DEFAULT 0;

-- 2. Hapus policy permisif lama Modul 1-2 (USING/WITH CHECK true)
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

-- 3. RLS aktif + hanya service_role (backend) yang boleh mengakses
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
        -- Pendukung RBAC/audit Modul 1-6 (tabel `roles` dibuat 20261201_rbac_modul1_6_guardrails)
        'roles',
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

-- 4. Fungsi bantu Modul 1-6: search_path dikunci dan tidak dapat dipanggil anon
DO $$
DECLARE
    f TEXT;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'public.simpro_current_user_has_role(text[])',
        'public.simpro_is_admin_prodi()',
        'public.purge_inactive_student_violations_uu_pdp()',
        'public.log_simpro_audit_event()',
        'public.sync_jam_beasiswa()'
    ]
    LOOP
        IF to_regprocedure(f) IS NOT NULL THEN
            EXECUTE format('ALTER FUNCTION %s SET search_path = public, auth, pg_temp', f);
            EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
        END IF;
    END LOOP;

    -- Dua fungsi bantu RLS tetap boleh dipanggil authenticated (sama seperti migrasi 20261226).
    FOREACH f IN ARRAY ARRAY['public.simpro_current_user_has_role(text[])', 'public.simpro_is_admin_prodi()']
    LOOP
        IF to_regprocedure(f) IS NOT NULL THEN
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
        END IF;
    END LOOP;
END $$;
