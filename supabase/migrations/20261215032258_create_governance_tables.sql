-- ============================================================
-- SIMPRO — Tabel fitur mutu & tata kelola prodi
-- (kepuasan mitra, publikasi, perjalanan dinas, RKA, review RPS,
--  evaluasi perkuliahan, layanan aduan)
--
-- Latar belakang: database berisi versi rancangan awal tabel-tabel ini yang kolomnya
-- tidak cocok dengan backend, dan sebagian tabel belum ada. Migrasi ini menyusunnya ulang.
--
-- Batasan:
--   * Tabel fitur kemahasiswaan (himpunan, perwalian, beasiswa, pelanggaran, UKM,
--     sertifikat, roles, simpro_audit_logs) tidak disentuh.
--   * Tabel bersama (profiles, user_roles, academic_periods, courses, course_classes)
--     hanya ditambah: satu kolom di user_roles dan dua nilai enum app_role.
--   * Pengaman: migrasi berhenti bila ada tabel yang akan dibangun ulang sudah berisi data.
--
-- Akses: backend memakai kunci rahasia (service_role) lewat HTTPS. RLS dinyalakan tanpa
-- policy, sehingga kunci publik (anon) tidak bisa membaca/mengubah data.
-- ============================================================

-- 0. Pengaman: jangan pernah menghapus tabel yang sudah berisi data.
DO $$
DECLARE t text; n bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'partner_institutions','student_placements','partner_surveys','survey_questions','partner_invitations',
    'partner_responses','partner_response_items','publications','publication_authors','publication_stage_logs',
    'publication_reviews','travel_orders','travel_members','travel_costs','travel_proofs','travel_reports',
    'rka_documents','rka_versions','rka_activities','rka_budget_items','rka_realizations','rps_submissions',
    'rps_versions','rps_reviews','rps_review_items','course_evaluations','cpmk_evaluations',
    'course_evaluation_grades','course_improvement_plans','course_feedback_summaries','complaints',
    'complaint_messages','complaint_dispositions','attachments','app_settings','audit_logs']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
      IF n > 0 THEN
        RAISE EXCEPTION 'Tabel % sudah berisi % baris. Migrasi dihentikan agar data tidak hilang.', t, n;
      END IF;
    END IF;
  END LOOP;
END $$;

-- 1. Hapus tabel & tipe versi lama (semuanya kosong, dicek di atas).
DROP TABLE IF EXISTS
  partner_response_items, partner_responses, partner_invitations, survey_questions, partner_surveys,
  student_placements, partner_institutions,
  publication_reviews, publication_stage_logs, publication_authors, publications,
  rka_realizations, travel_reports, travel_proofs, travel_costs, travel_members, travel_orders,
  rka_budget_items, rka_activities, rka_versions, rka_documents,
  rps_review_items, rps_reviews, rps_versions,
  course_improvement_plans, course_evaluation_grades, cpmk_evaluations, course_feedback_summaries,
  course_evaluations, rps_submissions,
  complaint_dispositions, complaint_messages, complaints,
  attachments, app_settings, audit_logs
CASCADE;

DROP TYPE IF EXISTS partner_program_type, publication_type, publication_status, travel_status,
  budget_status, rps_status, complaint_status, complaint_category CASCADE;

CREATE TYPE partner_program_type AS ENUM ('KP','PSI','PDLK','KERJA_PRAKTIK','PROYEK_SISTEM_INFORMASI','PEMBELAJARAN_DILUAR_KAMPUS');
CREATE TYPE publication_type AS ENUM ('JURNAL','PROSIDING','BUKU','HKI','JURNAL_INTERNASIONAL','JURNAL_NASIONAL_TERAKREDITASI','PROSIDING_INTERNASIONAL','PROSIDING_NASIONAL');
CREATE TYPE publication_status AS ENUM ('DRAFT','DRAF','REVIEW_INTERNAL','DIAJUKAN','DALAM_REVIEW','REVISI','DITERIMA','TERBIT','DITOLAK','MENUNGGU_VERIFIKASI','TERVERIFIKASI');
CREATE TYPE travel_status AS ENUM ('DRAFT','DRAF','DIAJUKAN','DISETUJUI','DISETUJUI_KAPRODI','DITOLAK','PERLU_REVISI','DILAPORKAN','SELESAI','LAPORAN_TERVERIFIKASI');
CREATE TYPE budget_status AS ENUM ('DRAFT','DRAF','DIAJUKAN','DISETUJUI','AKTIF','REVISI','DITUTUP');
CREATE TYPE rps_status AS ENUM ('DRAFT','DRAF','DIAJUKAN','DIREVIEW','SEDANG_DIREVIEW','PERLU_REVISI','REVISI','DISETUJUI','DISETUJUI_GKM','DISAHKAN','DISAHKAN_KAPRODI');
CREATE TYPE complaint_status AS ENUM ('DITERIMA','DIVERIFIKASI','DIDISPOSISIKAN','DITINDAKLANJUTI','SELESAI','DITUTUP','DITOLAK');
CREATE TYPE complaint_category AS ENUM ('AKADEMIK','LAYANAN_ADMINISTRASI','KEUANGAN_ADMINISTRASI','FASILITAS','DOSEN_TENDIK','PERUNDUNGAN_KEKERASAN','LAINNYA');

-- 2. Tambahan (aditif) pada objek bersama.
ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'KOORDINATOR_KP_PSI_PDLK';
ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'HIMPUNAN';
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS penanganan_kekerasan boolean NOT NULL DEFAULT false;

CREATE SCHEMA IF NOT EXISTS app;

-- ------------------------------------------------------------ Lintas fitur
CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  modul text NOT NULL,
  entitas_id text NOT NULL,
  aksi text NOT NULL,
  status_lama text,
  status_baru text,
  aktor_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  catatan text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_modul_entitas ON audit_logs (modul, entitas_id);

CREATE TABLE app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text,
  is_secret boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO app_settings (key, value, description) VALUES
 ('max_upload_mb', '10', 'Batas maksimal ukuran berkas unggahan (MB)'),
 ('complaint_sla_days', '5', 'Batas hari kerja SLA penanganan aduan'),
 ('aduan_kaprodi_lihat_isi_sensitif', 'false', 'Kaprodi melihat isi aduan kekerasan/perundungan'),
 ('survey_invitation_expiry_days', '30', 'Masa aktif tautan kuesioner mitra (hari)'),
 ('aduan_sla_verifikasi_hari', '{"sensitif":1,"non_sensitif":3}', 'Batas verifikasi aduan sebelum eskalasi'),
 ('autoclose_aduan_hari', '14', 'Hari sebelum aduan selesai ditutup otomatis');

CREATE TABLE attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  file_name text NOT NULL,
  file_url text NOT NULL DEFAULT '',
  file_size bigint NOT NULL,
  mime_type text NOT NULL,
  uploaded_by uuid REFERENCES profiles(id),
  object_key text,
  created_at timestamptz NOT NULL DEFAULT current_date
);
CREATE INDEX attachments_parent ON attachments(entity_type, entity_id);

-- ------------------------------------------------------------ Kepuasan Mitra
CREATE TABLE partner_institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama_instansi text NOT NULL,
  bidang_industri text,
  nama_kontak text NOT NULL,
  email_kontak text NOT NULL,
  no_telepon text,
  alamat text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE student_placements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES partner_institutions(id) ON DELETE CASCADE,
  academic_period_id uuid NOT NULL REFERENCES academic_periods(id) ON DELETE CASCADE,
  program partner_program_type NOT NULL DEFAULT 'KP',
  tanggal_mulai date NOT NULL DEFAULT current_date,
  tanggal_selesai date NOT NULL DEFAULT current_date,
  pembimbing_dosen_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE partner_surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  judul text NOT NULL,
  program partner_program_type NOT NULL,
  tahun_akademik text NOT NULL,
  skala_maks smallint NOT NULL DEFAULT 5,
  status text NOT NULL DEFAULT 'AKTIF',
  is_active boolean NOT NULL DEFAULT true,
  dibuat_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE survey_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES partner_surveys(id) ON DELETE CASCADE,
  aspek text NOT NULL,
  pertanyaan text NOT NULL,
  bobot numeric(5,2) NOT NULL DEFAULT 25.00,
  urutan smallint NOT NULL DEFAULT 1,
  skala_min smallint NOT NULL DEFAULT 1,
  skala_max smallint NOT NULL DEFAULT 5,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE partner_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES partner_surveys(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES partner_institutions(id) ON DELETE CASCADE,
  placement_id uuid REFERENCES student_placements(id) ON DELETE SET NULL,
  academic_period_id uuid REFERENCES academic_periods(id) ON DELETE SET NULL,
  token text UNIQUE NOT NULL,
  token_hash text,
  nama_pembimbing_lapangan text NOT NULL,
  email_tujuan text NOT NULL,
  dikirim_via text NOT NULL DEFAULT 'EMAIL',
  status text NOT NULL DEFAULT 'TERKIRIM',
  is_completed boolean NOT NULL DEFAULT false,
  expired_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  kedaluwarsa_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE partner_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id uuid UNIQUE REFERENCES partner_invitations(id) ON DELETE CASCADE,
  survey_id uuid NOT NULL REFERENCES partner_surveys(id) ON DELETE CASCADE,
  partner_id uuid REFERENCES partner_institutions(id) ON DELETE SET NULL,
  placement_id uuid REFERENCES student_placements(id) ON DELETE SET NULL,
  academic_period_id uuid REFERENCES academic_periods(id) ON DELETE SET NULL,
  nama_pengisi text NOT NULL DEFAULT 'Pembimbing Lapangan',
  jabatan_pengisi text DEFAULT 'Pembimbing Lapangan',
  sumber text NOT NULL DEFAULT 'TAUTAN_MITRA',
  diinput_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  alasan_input_manual text,
  bukti_dokumen_url text,
  status text NOT NULL DEFAULT 'VALID',
  skor_rata_rata numeric(4,2) NOT NULL DEFAULT 0.00,
  saran_masukan text,
  is_void boolean NOT NULL DEFAULT false,
  alasan_void text,
  divoid_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  divoid_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE partner_response_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES partner_responses(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES survey_questions(id) ON DELETE CASCADE,
  nilai smallint NOT NULL CHECK (nilai BETWEEN 1 AND 5),
  catatan text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------ Publikasi
CREATE TABLE publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  judul text NOT NULL,
  tipe publication_type NOT NULL,
  status publication_status NOT NULL DEFAULT 'DRAFT',
  nama_jurnal_konferensi text NOT NULL,
  peringkat text NOT NULL DEFAULT 'NON_PERINGKAT',
  tahun_terbit smallint NOT NULL,
  doi text,
  url_publikasi text,
  file_naskah_url text,
  bukti_submit_url text,
  loa_url text,
  status_verifikasi text NOT NULL DEFAULT 'TERVERIFIKASI',
  verifikator_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  catatan_verifikasi text,
  diverifikasi_at timestamptz,
  is_forwarded_to_kinerja boolean NOT NULL DEFAULT false,
  forwarded_to_kinerja_at timestamptz,
  created_by uuid NOT NULL REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE publication_authors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id uuid NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  nama_penulis text NOT NULL,
  tipe_penulis text NOT NULL DEFAULT 'DOSEN',
  peran text NOT NULL DEFAULT 'PENULIS_UTAMA',
  afiliasi text NOT NULL DEFAULT 'Universitas',
  urutan smallint NOT NULL DEFAULT 1,
  is_corresponding boolean NOT NULL DEFAULT false,
  persentase_kontribusi numeric(6,3) CHECK (persentase_kontribusi BETWEEN 0 AND 100)
);
CREATE TABLE publication_stage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id uuid NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  tahap publication_status NOT NULL,
  tanggal_tahap date NOT NULL DEFAULT current_date,
  jenis_bukti text,
  tautan_bukti text,
  nama_berkas_bukti text,
  catatan text,
  dicatat_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  status_verifikasi text NOT NULL DEFAULT 'TERVERIFIKASI',
  diverifikasi_oleh uuid REFERENCES profiles(id),
  diverifikasi_at timestamptz,
  catatan_verifikasi text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE publication_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id uuid NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES profiles(id),
  ditetapkan_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'SELESAI_REVIEW',
  tenggat_review date,
  catatan text NOT NULL,
  rekomendasi text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------ RKA (dibuat sebelum Perjalanan Dinas karena direferensikan)
CREATE TABLE rka_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tahun_anggaran smallint NOT NULL UNIQUE,
  judul text NOT NULL DEFAULT 'Rencana Kerja dan Anggaran (RKA) Prodi',
  status budget_status NOT NULL DEFAULT 'DRAFT',
  pagu_total numeric(15,2) NOT NULL DEFAULT 0 CHECK (pagu_total >= 0),
  total_terpakai numeric(15,2) NOT NULL DEFAULT 0 CHECK (total_terpakai >= 0),
  versi_aktif_id uuid,
  dibuat_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rka_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rka_id uuid NOT NULL REFERENCES rka_documents(id) ON DELETE CASCADE,
  nomor_versi smallint NOT NULL DEFAULT 1,
  catatan_perubahan text,
  snapshot_json jsonb,
  status text NOT NULL DEFAULT 'DRAFT',
  row_version integer NOT NULL DEFAULT 1,
  draft_payload jsonb,
  created_by uuid NOT NULL REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rka_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rka_id uuid NOT NULL REFERENCES rka_documents(id) ON DELETE CASCADE,
  nama_kegiatan text NOT NULL,
  indikator_kinerja text NOT NULL,
  target_kinerja text,
  jadwal_mulai date,
  jadwal_selesai date,
  triwulan smallint NOT NULL DEFAULT 1 CHECK (triwulan BETWEEN 1 AND 4),
  penanggung_jawab_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  status_pelaksanaan text NOT NULL DEFAULT 'BELUM_TERLAKSANA',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rka_budget_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rka_id uuid NOT NULL REFERENCES rka_documents(id) ON DELETE CASCADE,
  activity_id uuid REFERENCES rka_activities(id) ON DELETE CASCADE,
  kode_mata_anggaran text NOT NULL,
  nama_kegiatan text NOT NULL,
  kategori text NOT NULL,
  sumber_dana text NOT NULL DEFAULT 'RKAT_UNIVERSITAS',
  triwulan smallint NOT NULL DEFAULT 1 CHECK (triwulan BETWEEN 1 AND 4),
  anggaran_alokasi numeric(15,2) NOT NULL DEFAULT 0 CHECK (anggaran_alokasi >= 0),
  anggaran_terpakai numeric(15,2) NOT NULL DEFAULT 0 CHECK (anggaran_terpakai >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------ Perjalanan Dinas
CREATE TABLE travel_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor_surat_tugas text,
  tujuan text NOT NULL,
  keperluan text NOT NULL,
  tanggal_berangkat date NOT NULL,
  tanggal_kembali date NOT NULL,
  batas_laporan date,
  sumber_dana text NOT NULL DEFAULT 'RKA_PRODI',
  rka_budget_item_id uuid REFERENCES rka_budget_items(id) ON DELETE SET NULL,
  status travel_status NOT NULL DEFAULT 'DRAFT',
  total_estimasi_biaya numeric(15,2) NOT NULL DEFAULT 0 CHECK (total_estimasi_biaya >= 0),
  total_realisasi_biaya numeric(15,2) DEFAULT 0 CHECK (total_realisasi_biaya >= 0),
  catatan_keputusan text,
  catatan_kelengkapan text,
  diajukan_oleh uuid NOT NULL REFERENCES profiles(id),
  disetujui_oleh uuid REFERENCES profiles(id),
  disetujui_at timestamptz,
  dikonfirmasi_oleh uuid REFERENCES profiles(id),
  dikonfirmasi_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE travel_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  travel_order_id uuid NOT NULL REFERENCES travel_orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id),
  peran_tugas text NOT NULL DEFAULT 'Pelaksana'
);
CREATE TABLE travel_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  travel_order_id uuid NOT NULL REFERENCES travel_orders(id) ON DELETE CASCADE,
  komponen text NOT NULL,
  nominal_estimasi numeric(15,2) NOT NULL DEFAULT 0 CHECK (nominal_estimasi >= 0),
  nominal_realisasi numeric(15,2) DEFAULT 0 CHECK (nominal_realisasi >= 0),
  realisasi_diisi boolean NOT NULL DEFAULT false,
  keterangan text,
  bukti_url text
);
CREATE TABLE travel_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  travel_order_id uuid NOT NULL REFERENCES travel_orders(id) ON DELETE CASCADE,
  kategori text NOT NULL,
  file_name text NOT NULL,
  file_url text,
  uploaded_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE travel_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  travel_order_id uuid UNIQUE NOT NULL REFERENCES travel_orders(id) ON DELETE CASCADE,
  ringkasan_hasil text NOT NULL,
  file_laporan_url text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  verified_by uuid REFERENCES profiles(id),
  verified_at timestamptz
);
CREATE TABLE rka_realizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_item_id uuid NOT NULL REFERENCES rka_budget_items(id) ON DELETE CASCADE,
  travel_order_id uuid UNIQUE REFERENCES travel_orders(id) ON DELETE SET NULL,
  sumber_pencatatan text NOT NULL DEFAULT 'MANUAL',
  uraian text NOT NULL,
  nominal numeric(15,2) NOT NULL CHECK (nominal >= 0),
  tanggal_realisasi date NOT NULL DEFAULT current_date,
  bukti_transaksi_url text,
  dicatat_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------ Review RPS & Evaluasi Perkuliahan
CREATE TABLE rps_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  academic_period_id uuid NOT NULL REFERENCES academic_periods(id) ON DELETE CASCADE,
  tahun_akademik text NOT NULL DEFAULT '2024/2025',
  status rps_status NOT NULL DEFAULT 'DRAFT',
  versi_terbaru smallint NOT NULL DEFAULT 1,
  dosen_penyusun_id uuid NOT NULL REFERENCES profiles(id),
  gkm_reviewer_id uuid REFERENCES profiles(id),
  disahkan_oleh uuid REFERENCES profiles(id),
  disahkan_at timestamptz,
  catatan_pengesahan text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unique_rps_course_period UNIQUE (course_id, academic_period_id)
);
CREATE TABLE rps_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rps_submission_id uuid NOT NULL REFERENCES rps_submissions(id) ON DELETE CASCADE,
  nomor_versi smallint NOT NULL DEFAULT 1,
  dokumen_url text NOT NULL,
  catatan_revisi text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rps_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rps_submission_id uuid NOT NULL REFERENCES rps_submissions(id) ON DELETE CASCADE,
  rps_version_id uuid REFERENCES rps_versions(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES profiles(id),
  komentar text NOT NULL,
  rekomendasi text NOT NULL,
  status text NOT NULL DEFAULT 'DITUGASKAN',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rps_review_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rps_review_id uuid NOT NULL REFERENCES rps_reviews(id) ON DELETE CASCADE,
  komponen text NOT NULL,
  hasil text NOT NULL DEFAULT 'SESUAI',
  catatan text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE course_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_class_id uuid UNIQUE NOT NULL REFERENCES course_classes(id) ON DELETE CASCADE,
  diisi_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'DRAF',
  indeks_kepuasan_mhs numeric(3,2) NOT NULL DEFAULT 0,
  persentase_kelulusan numeric(5,2) NOT NULL DEFAULT 0,
  kesesuaian_rps text NOT NULL DEFAULT 'SESUAI',
  penjelasan_kesesuaian text,
  kendala_pembelajaran text,
  solusi_rekomendasi text,
  catatan_gkm text,
  ditinjau_oleh uuid REFERENCES profiles(id) ON DELETE SET NULL,
  ditinjau_at timestamptz,
  is_submitted boolean NOT NULL DEFAULT false,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE cpmk_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_id uuid NOT NULL REFERENCES course_evaluations(id) ON DELETE CASCADE,
  kode_cpmk text NOT NULL,
  deskripsi text NOT NULL,
  target_ketercapaian numeric(5,2) NOT NULL DEFAULT 75,
  realisasi_ketercapaian numeric(5,2) NOT NULL DEFAULT 0,
  persentase_lulus numeric(5,2) NOT NULL DEFAULT 0
);
CREATE TABLE course_evaluation_grades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_id uuid NOT NULL REFERENCES course_evaluations(id) ON DELETE CASCADE,
  nilai_huruf text NOT NULL,
  jumlah_mahasiswa smallint NOT NULL DEFAULT 0 CHECK (jumlah_mahasiswa >= 0)
);
CREATE TABLE course_improvement_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_id uuid NOT NULL REFERENCES course_evaluations(id) ON DELETE CASCADE,
  course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
  uraian text NOT NULL,
  target_komponen_rps text,
  status text NOT NULL DEFAULT 'BELUM_DITERAPKAN',
  applied_in_rps_id uuid REFERENCES rps_submissions(id) ON DELETE SET NULL,
  catatan_penerapan text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE course_feedback_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_class_id uuid UNIQUE NOT NULL REFERENCES course_classes(id) ON DELETE CASCADE,
  jumlah_responden smallint NOT NULL DEFAULT 0,
  rata_rata_nilai numeric(3,2) NOT NULL DEFAULT 0,
  ringkasan_komentar text,
  aspek_json jsonb,
  synced_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------ Layanan Aduan (tanpa identitas pelapor)
CREATE TABLE complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor_aduan text UNIQUE,
  kode_tiket text UNIQUE,
  kode_tiket_hash text,
  kategori complaint_category NOT NULL DEFAULT 'AKADEMIK',
  judul text NOT NULL,
  isi_aduan text NOT NULL,
  lampiran_url text,
  status complaint_status NOT NULL DEFAULT 'DITERIMA',
  is_sensitif boolean NOT NULL DEFAULT false,
  kontak_sukarela text,
  diteruskan_ke_satgas_tanggal date,
  nomor_referensi_satgas text,
  petugas_satgas text,
  is_escalated_kaprodi boolean NOT NULL DEFAULT false,
  escalated_at timestamptz,
  petugas_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  tanggal_pengaduan date NOT NULL DEFAULT current_date,
  tanggal_diterima date DEFAULT current_date,
  tanggal_selesai date,
  tanggal_penyelesaian date,
  solusi_tindak_lanjut text,
  alasan_penutupan text,
  rating_kepuasan smallint CHECK (rating_kepuasan BETWEEN 1 AND 5),
  komentar_kepuasan text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX complaints_ticket_digest ON complaints(kode_tiket_hash) WHERE kode_tiket_hash IS NOT NULL;
CREATE TABLE complaint_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('PELAPOR','PETUGAS','SISTEM')),
  sender_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  is_catatan_internal boolean NOT NULL DEFAULT false,
  pesan text NOT NULL,
  lampiran_url text,
  message_order bigint GENERATED BY DEFAULT AS IDENTITY,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX complaint_thread_order ON complaint_messages(complaint_id, created_at, message_order);
CREATE TABLE complaint_dispositions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  dari_petugas_id uuid NOT NULL REFERENCES profiles(id),
  kepada_petugas_id uuid NOT NULL REFERENCES profiles(id),
  catatan_disposisi text NOT NULL,
  deadline_tindak_lanjut date,
  status text NOT NULL DEFAULT 'AKTIF',
  unit_tujuan text,
  created_at timestamptz NOT NULL DEFAULT now()
);
