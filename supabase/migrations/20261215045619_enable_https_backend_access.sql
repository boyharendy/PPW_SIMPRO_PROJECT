-- ============================================================
-- SIMPRO — Mode backend lewat HTTPS (fitur mutu & tata kelola)
--
-- Latar belakang: jaringan pengembang memblokir port database (5432/6543), sehingga
-- backend Go tidak selalu bisa tersambung langsung ke PostgreSQL. Dalam mode HTTPS,
-- backend memakai REST API Supabase (port 443) dengan kunci rahasia (service_role).
--
-- Isi migrasi ini:
--   1. Konteks pengguna per permintaan dibaca dari header X-Simpro-* — HANYA bila
--      permintaan memakai service_role. Kunci publik (anon) tidak bisa memalsukannya.
--   2. Fungsi pembungkus terbatas di skema public (bukan SQL bebas) agar REST API bisa
--      memanggil aturan bisnis di skema app. Hanya service_role yang boleh menjalankannya.
--   3. Sesi login (peran aktif per sesi Supabase Auth).
--   4. View aduan yang tersaring sesuai peran.
--   5. Hak akses: menutup view fitur mutu & tata kelola yang masih terbaca kunci publik, dan memberi
--      service_role akses ke skema app.
--   6. Bucket privat untuk lampiran.
--
-- BATASAN: tabel modul 1–6 dan tabel bersama tidak diubah. Aman dijalankan ulang.
-- ============================================================

-- 1. Konteks permintaan --------------------------------------------------------
-- Urutan sumber: set_config dalam transaksi (jalur PostgreSQL langsung), lalu header
-- X-Simpro-* dari REST API yang hanya dipercaya untuk service_role.
CREATE OR REPLACE FUNCTION app.ctx(name text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(
    nullif(current_setting('app.' || name, true), ''),
    CASE WHEN coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
              OR current_setting('role', true) = 'service_role'
         THEN nullif(nullif(current_setting('request.headers', true), '')::jsonb ->> ('x-simpro-' || replace(name, '_', '-')), '')
    END);
$$;

CREATE OR REPLACE FUNCTION app.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN app.ctx('user_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN app.ctx('user_id')::uuid END;
$$;

CREATE OR REPLACE FUNCTION app.acting(VARIADIC allowed text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT app.ctx('active_role') = ANY(allowed) AND app.has_role(app.ctx('active_role'));
$$;

-- 2. Pembungkus terbatas untuk REST API ------------------------------------------
-- Setiap fungsi hanya meneruskan ke satu aturan bisnis yang sudah ada. Tidak ada
-- yang menerima teks SQL.
CREATE OR REPLACE FUNCTION public.simpro_apply_rka_version(p_version uuid) RETURNS jsonb
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$ SELECT app.apply_rka_version(p_version); $$;

CREATE OR REPLACE FUNCTION public.simpro_confirm_business_trip(p_trip uuid) RETURNS jsonb
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$ SELECT app.confirm_business_trip(p_trip); $$;

CREATE OR REPLACE FUNCTION public.simpro_save_trip_costs(p_trip uuid, p_lines jsonb, p_actual boolean) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$ SELECT app.save_trip_costs(p_trip, p_lines, p_actual); $$;

CREATE OR REPLACE FUNCTION public.simpro_spend_permit(p_digest text, p_expiry timestamptz, p_ticket text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$ SELECT app.spend_permit(p_digest, p_expiry, p_ticket); $$;

CREATE OR REPLACE FUNCTION public.simpro_process_complaint_deadlines(p_close_completed boolean) RETURNS integer
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$ SELECT app.process_complaint_deadlines(p_close_completed); $$;

-- 3. Sesi login --------------------------------------------------------------------
-- Akun Supabase Auth ditautkan ke profil dengan ID yang sama (profiles.id = auth.users.id),
-- sehingga tabel bersama profiles tidak perlu kolom tambahan.
CREATE TABLE IF NOT EXISTS app.session_preferences (
  session_id   uuid PRIMARY KEY REFERENCES auth.sessions(id) ON DELETE CASCADE,
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  active_role  text,
  revoked      boolean NOT NULL DEFAULT false
);

CREATE OR REPLACE FUNCTION app.session_profile(subject uuid, sid uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT jsonb_build_object('id', p.id, 'nama_lengkap', p.nama_lengkap, 'email', p.email, 'is_active', true,
    'status_akademik', CASE WHEN p.tipe_pengguna = 'MAHASISWA' THEN p.status_akademik END,
    'roles', roles.role_names, 'active_role', coalesce(pref.active_role, roles.role_names[1]),
    'penanganan_kekerasan', coalesce(pref.active_role, roles.role_names[1]) IN ('PENGELOLA_ADUAN','PETUGAS_KEKERASAN') AND roles.can_handle)
  FROM auth.sessions s
  JOIN auth.users u ON u.id = s.user_id
  JOIN profiles p ON p.id = u.id
  LEFT JOIN app.session_preferences pref ON pref.session_id = s.id
  CROSS JOIN LATERAL (
    SELECT array_agg(r.role::text ORDER BY r.berlaku_dari, r.id) AS role_names,
           bool_or(r.penanganan_kekerasan AND r.role::text = 'PENGELOLA_ADUAN' OR r.role::text = 'PETUGAS_KEKERASAN') AS can_handle
    FROM user_roles r
    WHERE r.user_id = p.id AND r.berlaku_dari <= current_date AND (r.berlaku_sampai IS NULL OR r.berlaku_sampai >= current_date)) roles
  WHERE s.id = sid AND u.id = subject AND u.email_confirmed_at IS NOT NULL AND p.is_active
    AND NOT coalesce(pref.revoked, false) AND roles.role_names IS NOT NULL
    AND (pref.active_role IS NULL OR pref.active_role = ANY(roles.role_names));
$$;

CREATE OR REPLACE FUNCTION app.switch_session_role(subject uuid, sid uuid, requested text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT coalesce((app.session_profile(subject, sid) -> 'roles') ? requested, false) THEN RETURN false; END IF;
  INSERT INTO app.session_preferences(session_id, auth_user_id, active_role) VALUES (sid, subject, requested)
  ON CONFLICT (session_id) DO UPDATE SET active_role = excluded.active_role WHERE NOT session_preferences.revoked;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION app.revoke_session(subject uuid, sid uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO app.session_preferences(session_id, auth_user_id, revoked)
  SELECT id, user_id, true FROM auth.sessions WHERE id = sid AND user_id = subject
  ON CONFLICT (session_id) DO UPDATE SET revoked = true;
$$;

CREATE OR REPLACE FUNCTION public.simpro_session_profile(p_subject uuid, p_sid uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT app.session_profile(p_subject, p_sid); $$;

CREATE OR REPLACE FUNCTION public.simpro_switch_session_role(p_subject uuid, p_sid uuid, p_role text) RETURNS boolean
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$ SELECT app.switch_session_role(p_subject, p_sid, p_role); $$;

CREATE OR REPLACE FUNCTION public.simpro_revoke_session(p_subject uuid, p_sid uuid) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$ SELECT app.revoke_session(p_subject, p_sid); $$;

-- 4. Aduan yang tersaring sesuai peran ----------------------------------------
-- Kasus sensitif yang tidak boleh dibuka hanya tampil sebagai metadata untuk Kaprodi.
CREATE OR REPLACE VIEW simpro_visible_complaints WITH (security_barrier = true) AS
  SELECT c.* FROM complaints c WHERE app.case_access(c.id)
  UNION ALL
  SELECT masked.* FROM complaints c CROSS JOIN LATERAL jsonb_populate_record(NULL::complaints,
    jsonb_build_object('id', c.id, 'nomor_aduan', c.nomor_aduan, 'kategori', c.kategori, 'status', c.status,
    'is_sensitif', true, 'tanggal_pengaduan', c.tanggal_pengaduan, 'tanggal_diterima', c.tanggal_diterima,
    'is_escalated_kaprodi', c.is_escalated_kaprodi, 'created_at', c.tanggal_pengaduan::timestamptz)) masked
  WHERE c.is_sensitif AND app.acting('KAPRODI') AND NOT app.case_access(c.id);

-- 5. Hak akses ----------------------------------------------------------------------
REVOKE ALL ON SCHEMA app FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA app TO service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA app TO service_role;

REVOKE ALL ON FUNCTION
  public.simpro_apply_rka_version(uuid), public.simpro_confirm_business_trip(uuid),
  public.simpro_save_trip_costs(uuid, jsonb, boolean), public.simpro_spend_permit(text, timestamptz, text),
  public.simpro_process_complaint_deadlines(boolean), public.simpro_session_profile(uuid, uuid),
  public.simpro_switch_session_role(uuid, uuid, text), public.simpro_revoke_session(uuid, uuid)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.simpro_apply_rka_version(uuid), public.simpro_confirm_business_trip(uuid),
  public.simpro_save_trip_costs(uuid, jsonb, boolean), public.simpro_spend_permit(text, timestamptz, text),
  public.simpro_process_complaint_deadlines(boolean), public.simpro_session_profile(uuid, uuid),
  public.simpro_switch_session_role(uuid, uuid, text), public.simpro_revoke_session(uuid, uuid)
TO service_role;

DO $$
DECLARE t text;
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
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
  -- View dijalankan dengan hak pemiliknya, jadi wajib ditutup dari kunci publik.
  FOREACH t IN ARRAY ARRAY['v_rka_pos_picker','v_complaint_metadata','simpro_case_metadata','simpro_lecturers',
                           'simpro_trip_budget_options','simpro_visible_complaints'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- 6. Bucket privat untuk lampiran ------------------------------------------
INSERT INTO storage.buckets (id, name, public) VALUES ('simpro-private', 'simpro-private', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Muat ulang cache skema REST API agar fungsi baru langsung bisa dipanggil.
NOTIFY pgrst, 'reload schema';
