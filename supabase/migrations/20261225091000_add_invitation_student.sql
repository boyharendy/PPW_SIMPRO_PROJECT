-- Menyimpan data mahasiswa yang diisi koordinator saat membuat undangan kepuasan mitra.
-- Aman dijalankan ulang. Jalankan sebelum memakai backend versi ini dengan Supabase.
ALTER TABLE partner_invitations
  ADD COLUMN IF NOT EXISTS nama_mahasiswa text,
  ADD COLUMN IF NOT EXISTS nim text,
  ADD COLUMN IF NOT EXISTS periode text;

-- Undangan baru belum terkirim sampai koordinator membagikan tautannya.
ALTER TABLE partner_invitations ALTER COLUMN status SET DEFAULT 'DIBUAT';
