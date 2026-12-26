-- ============================================================
-- SIMPRO - Modul 2: simpan berkas bukti jam karya
-- ------------------------------------------------------------
-- Sebelumnya hanya nama berkas yang tercatat, sehingga Dosen
-- Verifikator tidak dapat membuka bukti kegiatan. Kolom bukti_url
-- menyimpan berkas (data URL, maks. ~2 MB) seperti bukti sanksi.
-- Idempoten: aman dijalankan ulang di Supabase SQL Editor.
-- ============================================================

ALTER TABLE jam_karya_logs
    ADD COLUMN IF NOT EXISTS bukti_url TEXT;
