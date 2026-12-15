-- ============================================================
-- SIMPRO — Akun persona & data induk akademik untuk fitur mutu & tata kelola
-- Hanya MENAMBAH baris; tidak mengubah/menghapus data yang sudah ada.
-- Baris yang sudah ada (ID/email/kode sama) dilewati.
--
-- Akun persona sama dengan akun demo backend mode lokal (sesi peran otomatis),
-- sehingga data yang dibuat dari web tersambung ke profil yang benar.
-- ============================================================

-- Profil persona (tabel bersama: hanya ditambah bila belum ada).
INSERT INTO profiles (id, nomor_induk, nama_lengkap, email, tipe_pengguna, angkatan, is_active, tipe_akun) VALUES
 ('a0000000-0000-0000-0000-000000000001', '198501152010121001', 'Dr. Ahmad Fauzi, M.T.',      'kaprodi@univ.ac.id',   'DOSEN',     NULL, true, 'dosen'),
 ('a0000000-0000-0000-0000-000000000002', '198703202014042002', 'Dr. Siti Nurhaliza, M.Kom.', 'gkm@univ.ac.id',       'DOSEN',     NULL, true, 'dosen'),
 ('a0000000-0000-0000-0000-000000000003', '199208102019031003', 'Budi Santoso, S.Kom.',       'admin@univ.ac.id',     'TENDIK',    NULL, true, 'admin_prodi'),
 ('a0000000-0000-0000-0000-000000000004', '198911052018021004', 'Ir. Hendra Wijaya, M.Sc.',   'dosen@univ.ac.id',     'DOSEN',     NULL, true, 'dosen'),
 ('a0000000-0000-0000-0000-000000000005', '2211521001',         'Rian Pratama',               'mahasiswa@univ.ac.id', 'MAHASISWA', 2022, true, 'mahasiswa'),
 ('a0000000-0000-0000-0000-000000000006', '199004122017032006', 'Dr. Rina Fitriani, M.Kom.',  'rina@univ.ac.id',      'DOSEN',     NULL, true, 'dosen')
ON CONFLICT DO NOTHING;

INSERT INTO user_roles (user_id, role, penanganan_kekerasan)
SELECT v.user_id::uuid, v.role::app_role, v.pk
FROM (VALUES
 ('a0000000-0000-0000-0000-000000000001', 'KAPRODI', false),
 ('a0000000-0000-0000-0000-000000000001', 'DOSEN', false),
 ('a0000000-0000-0000-0000-000000000002', 'GKM', false),
 ('a0000000-0000-0000-0000-000000000002', 'DOSEN', false),
 ('a0000000-0000-0000-0000-000000000002', 'PENGELOLA_ADUAN', true),
 ('a0000000-0000-0000-0000-000000000002', 'PETUGAS_KEKERASAN', true),
 ('a0000000-0000-0000-0000-000000000003', 'ADMIN_PRODI', false),
 ('a0000000-0000-0000-0000-000000000003', 'PENGELOLA_ADUAN', false),
 ('a0000000-0000-0000-0000-000000000004', 'DOSEN', false),
 ('a0000000-0000-0000-0000-000000000004', 'DOSEN_VERIFIKATOR', false),
 ('a0000000-0000-0000-0000-000000000004', 'DOSEN_WALI', false),
 ('a0000000-0000-0000-0000-000000000004', 'DOSEN_PEMBINA', false),
 ('a0000000-0000-0000-0000-000000000004', 'KOORDINATOR_KP_PSI_PDLK', false),
 ('a0000000-0000-0000-0000-000000000004', 'KOORDINATOR_KP', false),
 ('a0000000-0000-0000-0000-000000000004', 'KOORDINATOR_PSI', false),
 ('a0000000-0000-0000-0000-000000000004', 'KOORDINATOR_PDLK', false),
 ('a0000000-0000-0000-0000-000000000005', 'MAHASISWA', false),
 ('a0000000-0000-0000-0000-000000000005', 'KETUA_KELAS', false),
 ('a0000000-0000-0000-0000-000000000005', 'PENGURUS_HIMPUNAN', false),
 ('a0000000-0000-0000-0000-000000000005', 'HIMPUNAN', false),
 ('a0000000-0000-0000-0000-000000000006', 'DOSEN', false),
 ('a0000000-0000-0000-0000-000000000006', 'DOSEN_VERIFIKATOR', false)
) AS v(user_id, role, pk)
WHERE EXISTS (SELECT 1 FROM profiles p WHERE p.id = v.user_id::uuid)
ON CONFLICT (user_id, role) DO NOTHING;

-- Data induk akademik (tabel bersama: hanya ditambah bila belum ada).
INSERT INTO academic_periods (id, tahun_akademik, semester, tanggal_mulai, tanggal_selesai, tanggal_selesai_perkuliahan, batas_pengisian_evaluasi, is_active) VALUES
 ('b0000000-0000-0000-0000-000000000001', '2024/2025', 'GANJIL', '2024-09-01', '2025-01-31', '2024-12-20', '2025-01-15', false),
 ('b0000000-0000-0000-0000-000000000002', '2025/2026', 'GANJIL', '2025-09-01', '2026-01-31', '2025-12-19', '2026-01-15', true)
ON CONFLICT DO NOTHING;

INSERT INTO courses (id, kode_mk, nama_mk, sks) VALUES
 ('c0000000-0000-0000-0000-000000000001', 'SI201', 'Basis Data & SQL', 3),
 ('c0000000-0000-0000-0000-000000000002', 'SI301', 'Rekayasa Perangkat Lunak Berorientasi Objek', 3),
 ('c0000000-0000-0000-0000-000000000003', 'SI302', 'Arsitektur & Integrasi Sistem Enterprise', 3)
ON CONFLICT DO NOTHING;

INSERT INTO course_classes (id, course_id, academic_period_id, kode_kelas, dosen_pengampu_id, jumlah_mahasiswa)
SELECT v.id::uuid, v.course::uuid, v.period::uuid, v.kode, v.dosen::uuid, v.jml
FROM (VALUES
 ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', 'A', 'a0000000-0000-0000-0000-000000000004', 32),
 ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'A', 'a0000000-0000-0000-0000-000000000006', 35),
 ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002', 'A', 'a0000000-0000-0000-0000-000000000006', 28)
) AS v(id, course, period, kode, dosen, jml)
WHERE EXISTS (SELECT 1 FROM courses c WHERE c.id = v.course::uuid)
  AND EXISTS (SELECT 1 FROM academic_periods p WHERE p.id = v.period::uuid)
  AND EXISTS (SELECT 1 FROM profiles d WHERE d.id = v.dosen::uuid)
ON CONFLICT DO NOTHING;

-- Data transaksi fitur mutu & tata kelola (mitra, survei, publikasi, RKA, RPS, evaluasi, aduan) TIDAK diisi:
-- semuanya dibuat lewat aplikasi agar pengujian memakai data asli.
