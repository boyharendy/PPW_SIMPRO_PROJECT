-- Tenggat telaah RPS yang dipilih Kaprodi/GKM saat menetapkan reviewer.
ALTER TABLE rps_reviews ADD COLUMN IF NOT EXISTS tenggat_review date;

NOTIFY pgrst, 'reload schema';
