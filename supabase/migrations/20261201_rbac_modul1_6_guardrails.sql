-- ============================================================
-- SIMPRO — Migrasi Langkah 1: Finalisasi RBAC Modul 1–6,
-- Penyelarasan Modul 5 (Kaprodi), RLS Guardrails & Trigger UU PDP
-- ============================================================
-- Catatan:
-- 1. Idempoten (aman dijalankan ulang di Supabase SQL Editor).
-- 2. Tetap kompatibel dengan tabel `profiles` & `user_roles` yang
--    digunakan backend Golang (`supabase_user_repository.go`).
-- 3. Menggabungkan peran Pembina Himpunan ke KAPRODI (tanpa peran
--    DOSEN_PEMBINA_HIMPUNAN terpisah). `DOSEN_PEMBINA` khusus UKM.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. PENYESUAIAN `profiles` (3 TIPE AKUN UTAMA MODUL 1–6)
--    admin_prodi | dosen | mahasiswa
-- ============================================================
ALTER TABLE profiles
    ADD COLUMN IF NOT EXISTS tipe_akun VARCHAR(30),
    ADD COLUMN IF NOT EXISTS password_hash TEXT;

-- Backfill `tipe_akun` dari `tipe_pengguna` yang sudah ada
UPDATE profiles
SET tipe_akun = CASE
    WHEN tipe_pengguna = 'TENDIK' THEN 'admin_prodi'
    WHEN tipe_pengguna = 'DOSEN' THEN 'dosen'
    ELSE 'mahasiswa'
END
WHERE tipe_akun IS NULL;

-- Pastikan constraint tipe_akun hanya mengizinkan 3 tipe akun utama
DO $$ BEGIN
    ALTER TABLE profiles
        ADD CONSTRAINT chk_profiles_tipe_akun
        CHECK (tipe_akun IN ('admin_prodi', 'dosen', 'mahasiswa'));
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE profiles
    ALTER COLUMN tipe_akun SET DEFAULT 'mahasiswa';

-- ============================================================
-- 2. TABEL MASTER `roles` (KHUSUS MODUL 1–6) & EKSTENSI `user_roles`
-- ============================================================
CREATE TABLE IF NOT EXISTS roles (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode_role           TEXT UNIQUE NOT NULL,
    nama_role           TEXT NOT NULL,
    kategori            TEXT NOT NULL,
    tipe_akun_izinkan   VARCHAR(30) NOT NULL CHECK (tipe_akun_izinkan IN ('admin_prodi', 'dosen', 'mahasiswa')),
    deskripsi           TEXT NOT NULL DEFAULT '',
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed peran resmi Modul 1–6 (tanpa DOSEN_PEMBINA_HIMPUNAN dan tanpa Modul 7–13)
INSERT INTO roles (kode_role, nama_role, kategori, tipe_akun_izinkan, deskripsi) VALUES
(
    'ADMIN_PRODI',
    'Admin Prodi',
    'Administrasi & Data Master',
    'admin_prodi',
    'Mengelola akun pengguna, penetapan peran awal, daftar penerima beasiswa (FR-05), dan direktori UKM (FR-14). Dilarang mengakses Modul 3 Pelanggaran.'
),
(
    'KAPRODI',
    'Ketua Program Studi (Kaprodi)',
    'Pimpinan Program Studi',
    'dosen',
    'Otorisasi rekap perwalian, penetapan dosen verifikator, persetujuan & pengesahan proposal/LPJ serta analisis deviasi Himpunan (Modul 5), dan pengawasan mutu kemahasiswaan.'
),
(
    'DOSEN',
    'Dosen',
    'Akademik & Pencatatan Pelanggaran',
    'dosen',
    'Peran dasar dosen untuk pencatatan pelanggaran mahasiswa (FR-09) dan aktivitas akademik prodi.'
),
(
    'DOSEN_WALI',
    'Dosen Wali',
    'Perwalian & Pembimbingan (Modul 1)',
    'dosen',
    'Menyusun notulen perwalian berkala, memverifikasi laporan ketua kelas (FR-01/FR-02), dan meninjau kasus mahasiswa perwaliannya.'
),
(
    'DOSEN_VERIFIKATOR',
    'Dosen Verifikator',
    'Verifikasi & Validasi (Modul 2, 3, 6)',
    'dosen',
    'Memverifikasi log jam karya beasiswa (FR-07), pelaksanaan jam sanksi sosial (FR-11), dan keabsahan sertifikat bahasa/profesi (FR-24).'
),
(
    'DOSEN_PEMBINA',
    'Dosen Pembina UKM',
    'Unit Kegiatan Mahasiswa (Modul 4)',
    'dosen',
    'Membimbing Unit Kegiatan Mahasiswa dan memverifikasi pendaftaran keanggotaan UKM mahasiswa (FR-15).'
),
(
    'MAHASISWA',
    'Mahasiswa',
    'Kemahasiswaan Umum',
    'mahasiswa',
    'Mengisi log jam karya beasiswa, pelaksanaan sanksi sosial pribadi, mendaftar keanggotaan UKM, dan mengunggah sertifikat bahasa/profesi.'
),
(
    'KETUA_KELAS',
    'Ketua Kelas',
    'Perwakilan Kelas (Modul 1)',
    'mahasiswa',
    'Menyusun dan mengirimkan laporan kondisi perkuliahan kelas kepada Dosen Wali (FR-01).'
),
(
    'PENGURUS_HIMPUNAN',
    'Pengurus Himpunan',
    'Organisasi Kemahasiswaan (Modul 5)',
    'mahasiswa',
    'Menginput program kerja tahunan, mengajukan proposal kegiatan terstruktur, dan melaporkan LPJ kepada Kaprodi (FR-17 s.d. FR-19).'
)
ON CONFLICT (kode_role) DO UPDATE SET
    nama_role = EXCLUDED.nama_role,
    kategori = EXCLUDED.kategori,
    tipe_akun_izinkan = EXCLUDED.tipe_akun_izinkan,
    deskripsi = EXCLUDED.deskripsi;

-- Perluas tabel `user_roles` untuk mendukung multi-peran berbasis SK & periode
ALTER TABLE user_roles
    ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES roles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS nomor_sk TEXT,
    ADD COLUMN IF NOT EXISTS periode TEXT,
    ADD COLUMN IF NOT EXISTS status_aktif BOOLEAN NOT NULL DEFAULT TRUE;

-- Isi `role_id` otomatis untuk assignment yang sudah ada bila kode peran cocok
UPDATE user_roles ur
SET role_id = r.id
FROM roles r
WHERE ur.role::TEXT = r.kode_role
  AND ur.role_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_status ON user_roles(status_aktif);

-- ============================================================
-- 3. SEED DATA AKUN PERSONA MODUL 1–6 (IDEMPOTEN)
-- ============================================================
INSERT INTO profiles (id, nomor_induk, nama_lengkap, email, tipe_pengguna, tipe_akun, angkatan, status_akademik, is_active) VALUES
('a0000000-0000-0000-0000-000000000006', '199104122019031006', 'Bambang Sudarsono, S.Kom.', 'admin.prodi@univ.ac.id', 'TENDIK', 'admin_prodi', NULL, NULL, TRUE),
('a0000000-0000-0000-0000-000000000007', '199006142018012007', 'Dewi Lestari, M.T.', 'dewi.lestari@univ.ac.id', 'DOSEN', 'dosen', NULL, NULL, TRUE),
('a0000000-0000-0000-0000-000000000008', '2211521010', 'Muhammad Rizky Pratama', 'rizky.mhs@student.univ.ac.id', 'MAHASISWA', 'mahasiswa', 2022, 'AKTIF', TRUE),
('a0000000-0000-0000-0000-000000000009', '230201012', 'Anisa Putri Maharani', 'anisa.mhs@student.univ.ac.id', 'MAHASISWA', 'mahasiswa', 2023, 'AKTIF', TRUE)
ON CONFLICT (nomor_induk) DO NOTHING;

-- Pastikan akun dasar `000001..000005` juga memiliki `tipe_akun` tepat
UPDATE profiles SET tipe_akun = 'dosen' WHERE id IN ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004');
UPDATE profiles SET tipe_akun = 'admin_prodi' WHERE id = 'a0000000-0000-0000-0000-000000000003';
UPDATE profiles SET tipe_akun = 'mahasiswa' WHERE id = 'a0000000-0000-0000-0000-000000000005';

-- Penetapan multi-peran Modul 1–6 (termasuk nomor SK)
INSERT INTO user_roles (user_id, role, role_id, nomor_sk, periode, status_aktif)
SELECT p.id, v.role::app_role, r.id, v.nomor_sk, v.periode, TRUE
FROM (VALUES
    ('a0000000-0000-0000-0000-000000000001', 'KAPRODI', 'SK-REKTOR/2024/01/001', '2024 - 2028'),
    ('a0000000-0000-0000-0000-000000000001', 'DOSEN', 'SK-REKTOR/2024/01/001', '2024 - 2028'),
    ('a0000000-0000-0000-0000-000000000003', 'ADMIN_PRODI', 'SK-REKTOR/2023/12/044', '2024 - 2026'),
    ('a0000000-0000-0000-0000-000000000006', 'ADMIN_PRODI', 'SK-REKTOR/2023/12/045', '2024 - 2026'),
    ('a0000000-0000-0000-0000-000000000004', 'DOSEN', 'SK-DEKAN/2024/08/018', '2024 - 2025'),
    ('a0000000-0000-0000-0000-000000000004', 'DOSEN_WALI', 'SK-DEKAN/2024/08/020', '2024 - 2025'),
    ('a0000000-0000-0000-0000-000000000004', 'DOSEN_VERIFIKATOR', 'SK-DEKAN/2024/08/018', '2024 - 2025'),
    ('a0000000-0000-0000-0000-000000000004', 'DOSEN_PEMBINA', 'SK-DEKAN/2024/08/022', '2024 - 2026'),
    ('a0000000-0000-0000-0000-000000000007', 'DOSEN', 'SK-DEKAN/2024/08/019', '2024 - 2025'),
    ('a0000000-0000-0000-0000-000000000005', 'MAHASISWA', NULL, '2024/2025'),
    ('a0000000-0000-0000-0000-000000000008', 'MAHASISWA', NULL, '2024/2025'),
    ('a0000000-0000-0000-0000-000000000008', 'KETUA_KELAS', 'SK-WALI/2024/09/01', '2024/2025 Ganjil'),
    ('a0000000-0000-0000-0000-000000000008', 'PENGURUS_HIMPUNAN', 'SK-KAPRODI/2024/07/012', '2024 - 2025'),
    ('a0000000-0000-0000-0000-000000000009', 'MAHASISWA', NULL, '2024/2025')
) AS v(user_id_txt, role, nomor_sk, periode)
JOIN profiles p ON p.id = v.user_id_txt::UUID
JOIN roles r ON r.kode_role = v.role
ON CONFLICT (user_id, role) DO UPDATE SET
    role_id = EXCLUDED.role_id,
    nomor_sk = COALESCE(EXCLUDED.nomor_sk, user_roles.nomor_sk),
    periode = COALESCE(EXCLUDED.periode, user_roles.periode),
    status_aktif = TRUE;

-- ============================================================
-- 4. PENYELARASAN SKEMA MODUL 5 (HIMPUNAN -> PENGGABUNGAN KAPRODI)
-- ============================================================
ALTER TABLE himpunan_proposals
    ADD COLUMN IF NOT EXISTS nomor_revisi INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS audit_trail JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS kaprodi_id UUID REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE himpunan_lpjs
    ADD COLUMN IF NOT EXISTS nomor_revisi INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS audit_trail JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS kaprodi_id UUID REFERENCES profiles(id) ON DELETE SET NULL;

COMMENT ON COLUMN himpunan_proposals.catatan_pembina IS
    'Kolom historis (legacy). Pembina Himpunan telah digabung menjadi Kaprodi; persetujuan aktif disimpan pada catatan_kaprodi & disetujui_kaprodi_at.';
COMMENT ON COLUMN himpunan_lpjs.catatan_pembina IS
    'Kolom historis (legacy). Pembina Himpunan telah digabung menjadi Kaprodi; pengesahan aktif disimpan pada catatan_kaprodi & disetujui_kaprodi_at.';

-- ============================================================
-- 5. FUNGSI HELPER OTORISASI RLS (BERBASIS JWT & `user_roles`)
-- ============================================================
CREATE OR REPLACE FUNCTION simpro_current_user_has_role(target_roles TEXT[])
RETURNS BOOLEAN AS $$
DECLARE
    jwt_role TEXT;
BEGIN
    jwt_role := COALESCE(auth.jwt() ->> 'role', '');
    IF jwt_role = ANY(target_roles) THEN
        RETURN TRUE;
    END IF;

    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.status_aktif = TRUE
          AND ur.role::TEXT = ANY(target_roles)
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION simpro_is_admin_prodi()
RETURNS BOOLEAN AS $$
BEGIN
    IF COALESCE(auth.jwt() ->> 'role', '') = 'ADMIN_PRODI' THEN
        RETURN TRUE;
    END IF;

    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM profiles p
        LEFT JOIN user_roles ur ON ur.user_id = p.id AND ur.status_aktif = TRUE
        WHERE p.id = auth.uid()
          AND (p.tipe_akun = 'admin_prodi' OR ur.role::TEXT = 'ADMIN_PRODI')
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ============================================================
-- 6. GUARDRAILS MODUL 3: BLOKIR ADMIN PRODI (FR-12) &
--    PENGHAPUSAN PERMANEN MAHASISWA NON-AKTIF UU PDP (FR-13)
-- ============================================================

-- Perluas constraint `alasan_status` di violation_retention_logs agar menerima DIKELUARKAN & NON_AKTIF
DO $$ BEGIN
    ALTER TABLE violation_retention_logs
        DROP CONSTRAINT IF EXISTS violation_retention_logs_alasan_status_check;
    ALTER TABLE violation_retention_logs
        ADD CONSTRAINT violation_retention_logs_alasan_status_check
        CHECK (alasan_status IN ('LULUS', 'KELUAR', 'MENGUNDURKAN_DIRI', 'DIKELUARKAN', 'NON_AKTIF'));
EXCEPTION
    WHEN undefined_table THEN NULL;
END $$;

-- Aktifkan RLS pada seluruh tabel Modul 3
ALTER TABLE student_violations ENABLE ROW LEVEL SECURITY;
ALTER TABLE sanction_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE violation_retention_logs ENABLE ROW LEVEL SECURITY;

-- Kebijakan FR-12: Admin Prodi DIBLOKIR TOTAL; hanya Dosen/Kaprodi berwenang atau Mahasiswa ybs
DROP POLICY IF EXISTS "modul3_violations_select_authorized" ON student_violations;
CREATE POLICY "modul3_violations_select_authorized"
    ON student_violations FOR SELECT
    TO authenticated
    USING (
        NOT simpro_is_admin_prodi()
        AND (
            simpro_current_user_has_role(ARRAY['KAPRODI', 'DOSEN', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR'])
            OR EXISTS (
                SELECT 1 FROM profiles p
                WHERE p.id = auth.uid() AND p.nomor_induk = student_violations.mahasiswa_nim
            )
        )
    );

DROP POLICY IF EXISTS "modul3_violations_write_lecturers_only" ON student_violations;
CREATE POLICY "modul3_violations_write_lecturers_only"
    ON student_violations FOR ALL
    TO authenticated
    USING (
        NOT simpro_is_admin_prodi()
        AND simpro_current_user_has_role(ARRAY['KAPRODI', 'DOSEN', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR'])
    )
    WITH CHECK (
        NOT simpro_is_admin_prodi()
        AND simpro_current_user_has_role(ARRAY['KAPRODI', 'DOSEN', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR'])
    );

DROP POLICY IF EXISTS "modul3_sanctions_select_authorized" ON sanction_activity_logs;
CREATE POLICY "modul3_sanctions_select_authorized"
    ON sanction_activity_logs FOR SELECT
    TO authenticated
    USING (
        NOT simpro_is_admin_prodi()
        AND (
            simpro_current_user_has_role(ARRAY['KAPRODI', 'DOSEN', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR'])
            OR EXISTS (
                SELECT 1 FROM profiles p
                WHERE p.id = auth.uid() AND p.nomor_induk = sanction_activity_logs.mahasiswa_nim
            )
        )
    );

DROP POLICY IF EXISTS "modul3_sanctions_insert_student_or_lecturer" ON sanction_activity_logs;
CREATE POLICY "modul3_sanctions_insert_student_or_lecturer"
    ON sanction_activity_logs FOR INSERT
    TO authenticated
    WITH CHECK (
        NOT simpro_is_admin_prodi()
        AND (
            simpro_current_user_has_role(ARRAY['KAPRODI', 'DOSEN', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR'])
            OR EXISTS (
                SELECT 1 FROM profiles p
                WHERE p.id = auth.uid() AND p.nomor_induk = sanction_activity_logs.mahasiswa_nim
            )
        )
    );

DROP POLICY IF EXISTS "modul3_sanctions_update_lecturers_only" ON sanction_activity_logs;
CREATE POLICY "modul3_sanctions_update_lecturers_only"
    ON sanction_activity_logs FOR UPDATE
    TO authenticated
    USING (
        NOT simpro_is_admin_prodi()
        AND simpro_current_user_has_role(ARRAY['KAPRODI', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR'])
    )
    WITH CHECK (
        NOT simpro_is_admin_prodi()
        AND simpro_current_user_has_role(ARRAY['KAPRODI', 'DOSEN_WALI', 'DOSEN_VERIFIKATOR'])
    );

DROP POLICY IF EXISTS "modul3_retention_logs_kaprodi_only" ON violation_retention_logs;
CREATE POLICY "modul3_retention_logs_kaprodi_only"
    ON violation_retention_logs FOR SELECT
    TO authenticated
    USING (
        NOT simpro_is_admin_prodi()
        AND simpro_current_user_has_role(ARRAY['KAPRODI', 'DOSEN_VERIFIKATOR'])
    );

-- RLS Master `roles`
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "roles_read_authenticated" ON roles;
CREATE POLICY "roles_read_authenticated" ON roles FOR SELECT TO authenticated USING (true);

-- RLS Modul 5 (Himpunan: Pengurus Himpunan & Kaprodi)
ALTER TABLE himpunan_prokers ENABLE ROW LEVEL SECURITY;
ALTER TABLE himpunan_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE himpunan_lpjs ENABLE ROW LEVEL SECURITY;
ALTER TABLE himpunan_budget_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE himpunan_funding_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "modul5_himpunan_select" ON himpunan_prokers;
CREATE POLICY "modul5_himpunan_select" ON himpunan_prokers FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "modul5_himpunan_manage" ON himpunan_prokers;
CREATE POLICY "modul5_himpunan_manage" ON himpunan_prokers FOR ALL TO authenticated
    USING (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']))
    WITH CHECK (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']));

DROP POLICY IF EXISTS "modul5_proposals_select" ON himpunan_proposals;
CREATE POLICY "modul5_proposals_select" ON himpunan_proposals FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "modul5_proposals_manage" ON himpunan_proposals;
CREATE POLICY "modul5_proposals_manage" ON himpunan_proposals FOR ALL TO authenticated
    USING (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']))
    WITH CHECK (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']));

DROP POLICY IF EXISTS "modul5_lpjs_select" ON himpunan_lpjs;
CREATE POLICY "modul5_lpjs_select" ON himpunan_lpjs FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "modul5_lpjs_manage" ON himpunan_lpjs;
CREATE POLICY "modul5_lpjs_manage" ON himpunan_lpjs FOR ALL TO authenticated
    USING (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']))
    WITH CHECK (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']));

DROP POLICY IF EXISTS "modul5_budget_lines_select" ON himpunan_budget_lines;
CREATE POLICY "modul5_budget_lines_select" ON himpunan_budget_lines FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "modul5_budget_lines_manage" ON himpunan_budget_lines;
CREATE POLICY "modul5_budget_lines_manage" ON himpunan_budget_lines FOR ALL TO authenticated
    USING (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']))
    WITH CHECK (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']));

DROP POLICY IF EXISTS "modul5_funding_sources_select" ON himpunan_funding_sources;
CREATE POLICY "modul5_funding_sources_select" ON himpunan_funding_sources FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "modul5_funding_sources_manage" ON himpunan_funding_sources;
CREATE POLICY "modul5_funding_sources_manage" ON himpunan_funding_sources FOR ALL TO authenticated
    USING (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']))
    WITH CHECK (simpro_current_user_has_role(ARRAY['KAPRODI', 'PENGURUS_HIMPUNAN', 'HIMPUNAN']));

-- Trigger Otomatis UU PDP No. 27/2022 (FR-13):
-- Saat mahasiswa menjadi LULUS / MENGUNDURKAN_DIRI / DIKELUARKAN atau is_active = FALSE,
-- hapus permanen seluruh catatan pelanggaran & catat hash anonim di `violation_retention_logs`.
CREATE OR REPLACE FUNCTION purge_inactive_student_violations_uu_pdp()
RETURNS TRIGGER AS $$
DECLARE
    deleted_count INT := 0;
    mapped_reason VARCHAR(50);
    nim_hash VARCHAR(100);
BEGIN
    IF (
        (NEW.tipe_akun = 'mahasiswa' OR NEW.tipe_pengguna = 'MAHASISWA')
        AND (
            NEW.status_akademik IN ('LULUS', 'MENGUNDURKAN_DIRI', 'DIKELUARKAN')
            OR NEW.is_active = FALSE
        )
        AND (
            OLD.status_akademik IS DISTINCT FROM NEW.status_akademik
            OR OLD.is_active IS DISTINCT FROM NEW.is_active
        )
    ) THEN
        DELETE FROM student_violations
        WHERE mahasiswa_nim = NEW.nomor_induk;

        GET DIAGNOSTICS deleted_count = ROW_COUNT;

        IF deleted_count > 0 THEN
            mapped_reason := CASE
                WHEN NEW.status_akademik = 'LULUS' THEN 'LULUS'
                WHEN NEW.status_akademik = 'MENGUNDURKAN_DIRI' THEN 'MENGUNDURKAN_DIRI'
                WHEN NEW.status_akademik = 'DIKELUARKAN' THEN 'DIKELUARKAN'
                ELSE 'NON_AKTIF'
            END;

            nim_hash := 'SHA256:' || encode(sha256(convert_to(NEW.nomor_induk, 'UTF8')), 'hex');

            INSERT INTO violation_retention_logs (
                alasan_status, mahasiswa_hash, operator, catatan_audit
            ) VALUES (
                mapped_reason,
                nim_hash,
                'SYSTEM_TRIGGER_UU_PDP',
                format(
                    'Penghapusan permanen otomatis %s rekaman pelanggaran mahasiswa non-aktif (%s) sesuai FR-13 & UU PDP No. 27/2022.',
                    deleted_count, mapped_reason
                )
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_uu_pdp_purge_violations ON profiles;
CREATE TRIGGER trg_uu_pdp_purge_violations
    AFTER UPDATE OF status_akademik, is_active ON profiles
    FOR EACH ROW
    EXECUTE FUNCTION purge_inactive_student_violations_uu_pdp();

-- ============================================================
-- 7. AUDIT TRAIL LOGGING TERPUSAT (`simpro_audit_logs`)
-- ============================================================
CREATE TABLE IF NOT EXISTS simpro_audit_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name  TEXT NOT NULL,
    record_id   TEXT NOT NULL,
    action      VARCHAR(20) NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
    actor_id    UUID REFERENCES profiles(id) ON DELETE SET NULL,
    actor_role  TEXT,
    old_value   JSONB,
    new_value   JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_simpro_audit_table_record ON simpro_audit_logs(table_name, record_id);
CREATE INDEX IF NOT EXISTS idx_simpro_audit_created_at ON simpro_audit_logs(created_at DESC);

ALTER TABLE simpro_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "simpro_audit_logs_kaprodi_select" ON simpro_audit_logs;
CREATE POLICY "simpro_audit_logs_kaprodi_select"
    ON simpro_audit_logs FOR SELECT
    TO authenticated
    USING (
        simpro_current_user_has_role(ARRAY['KAPRODI', 'ADMIN_PRODI'])
        AND (table_name <> 'student_violations' OR NOT simpro_is_admin_prodi())
    );

CREATE OR REPLACE FUNCTION log_simpro_audit_event()
RETURNS TRIGGER AS $$
DECLARE
    v_record_id TEXT;
    v_old JSONB;
    v_new JSONB;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_record_id := COALESCE(OLD.id::TEXT, 'unknown');
        v_old := to_jsonb(OLD);
        v_new := NULL;
    ELSIF TG_OP = 'INSERT' THEN
        v_record_id := COALESCE(NEW.id::TEXT, 'unknown');
        v_old := NULL;
        v_new := to_jsonb(NEW);
    ELSE
        v_record_id := COALESCE(NEW.id::TEXT, OLD.id::TEXT, 'unknown');
        v_old := to_jsonb(OLD);
        v_new := to_jsonb(NEW);
    END IF;

    INSERT INTO simpro_audit_logs (table_name, record_id, action, actor_id, actor_role, old_value, new_value)
    VALUES (
        TG_TABLE_NAME,
        v_record_id,
        TG_OP,
        (SELECT id FROM profiles WHERE id = auth.uid() LIMIT 1),
        NULLIF(auth.jwt() ->> 'role', ''),
        v_old,
        v_new
    );

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Pasang audit trigger pada tabel-tabel kritis Modul 1–6
DROP TRIGGER IF EXISTS trg_audit_user_roles ON user_roles;
CREATE TRIGGER trg_audit_user_roles
    AFTER INSERT OR UPDATE OR DELETE ON user_roles
    FOR EACH ROW EXECUTE FUNCTION log_simpro_audit_event();

DROP TRIGGER IF EXISTS trg_audit_himpunan_proposals ON himpunan_proposals;
CREATE TRIGGER trg_audit_himpunan_proposals
    AFTER INSERT OR UPDATE OR DELETE ON himpunan_proposals
    FOR EACH ROW EXECUTE FUNCTION log_simpro_audit_event();

DROP TRIGGER IF EXISTS trg_audit_himpunan_lpjs ON himpunan_lpjs;
CREATE TRIGGER trg_audit_himpunan_lpjs
    AFTER INSERT OR UPDATE OR DELETE ON himpunan_lpjs
    FOR EACH ROW EXECUTE FUNCTION log_simpro_audit_event();

DROP TRIGGER IF EXISTS trg_audit_student_violations ON student_violations;
CREATE TRIGGER trg_audit_student_violations
    AFTER INSERT OR UPDATE OR DELETE ON student_violations
    FOR EACH ROW EXECUTE FUNCTION log_simpro_audit_event();
