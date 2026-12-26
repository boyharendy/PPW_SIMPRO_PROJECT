-- ============================================================
-- SIMPRO - Modul 1: status REVISI untuk laporan perwalian kelas
-- ------------------------------------------------------------
-- Dosen Wali dapat mengembalikan laporan Ketua Kelas untuk diperbaiki
-- (keputusan REVISI + catatan), lalu Ketua Kelas mengirim ulang.
-- Idempoten: aman dijalankan ulang di Supabase SQL Editor.
-- ============================================================

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'perwalian_status') THEN
        ALTER TYPE perwalian_status ADD VALUE IF NOT EXISTS 'REVISI';
    END IF;
END $$;
