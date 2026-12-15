-- ============================================================
-- SIMPRO — Jejak audit perubahan status (fitur mutu & tata kelola)
-- Setiap perubahan status / keputusan (persetujuan, penolakan, verifikasi,
-- pengesahan, penutupan) tercatat otomatis di audit_logs beserta pelaku,
-- waktu, nilai lama, dan nilai baru. Dicatat oleh trigger database sehingga
-- berlaku untuk semua jalur perubahan (API, job terjadwal, maupun SQL langsung).
--
-- perubahan pada aduan yang dilakukan tanpa akun (pelapor anonim)
-- TIDAK dicatat, agar tidak ada jejak yang mengaitkan pelapor dengan aduan.
-- ============================================================

-- 1. Fungsi trigger generik.
--    TG_ARGV[0]   = nama modul (mis. 'perjalanan_dinas')
--    TG_ARGV[1..] = kolom yang diaudit (mis. 'status', 'status_verifikasi')
CREATE OR REPLACE FUNCTION app.audit_status_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_modul  text := TG_ARGV[0];
  v_actor  uuid := app.uid();
  v_old    jsonb := to_jsonb(OLD);
  v_new    jsonb := to_jsonb(NEW);
  v_col    text;
  i        int;
BEGIN
  -- aksi pelapor anonim pada aduan tidak meninggalkan jejak audit.
  IF v_modul = 'aduan' AND v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  FOR i IN 1 .. TG_NARGS - 1 LOOP
    v_col := TG_ARGV[i];
    IF (v_old ->> v_col) IS DISTINCT FROM (v_new ->> v_col) THEN
      INSERT INTO audit_logs (modul, entitas_id, aksi, status_lama, status_baru, aktor_id, catatan)
      VALUES (
        v_modul,
        v_new ->> 'id',
        upper(TG_TABLE_NAME || '.' || v_col),
        v_old ->> v_col,
        v_new ->> v_col,
        v_actor,
        CASE WHEN v_actor IS NULL THEN 'Perubahan oleh sistem (job terjadwal)' END
      );
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

-- 2. Pasang trigger pada tabel fitur mutu & tata kelola (hanya bila tabel ada).
DO $$
DECLARE
  spec text[];
  specs text[][] := ARRAY[
    -- tabel,                    modul,                   kolom yang diaudit
    ARRAY['partner_surveys',          'kepuasan_mitra',        'status'],
    ARRAY['partner_invitations',      'kepuasan_mitra',        'status'],
    ARRAY['partner_responses',        'kepuasan_mitra',        'status'],
    ARRAY['publications',             'publikasi',             'status'],
    ARRAY['publications',             'publikasi',             'status_verifikasi'],
    ARRAY['publication_stage_logs',   'publikasi',             'status_verifikasi'],
    ARRAY['publication_reviews',      'publikasi',             'status'],
    ARRAY['travel_orders',            'perjalanan_dinas',      'status'],
    ARRAY['rka_documents',            'rka',                   'status'],
    ARRAY['rka_versions',             'rka',                   'status'],
    ARRAY['rka_activities',           'rka',                   'status_pelaksanaan'],
    ARRAY['rps_submissions',          'review_rps',            'status'],
    ARRAY['rps_reviews',              'review_rps',            'status'],
    ARRAY['course_evaluations',       'evaluasi_perkuliahan',  'status'],
    ARRAY['course_improvement_plans', 'evaluasi_perkuliahan',  'status'],
    ARRAY['complaints',               'aduan',                 'status'],
    ARRAY['complaint_dispositions',   'aduan',                 'status']
  ];
  trg text;
BEGIN
  FOREACH spec SLICE 1 IN ARRAY specs LOOP
    IF to_regclass('public.' || spec[1]) IS NULL THEN
      CONTINUE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = spec[1] AND column_name = spec[3]
    ) THEN
      CONTINUE;
    END IF;
    trg := 'zz_audit_' || spec[1] || '_' || spec[3];
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', trg, spec[1]);
    EXECUTE format(
      'CREATE TRIGGER %I AFTER UPDATE OF %I ON %I FOR EACH ROW EXECUTE FUNCTION app.audit_status_change(%L, %L)',
      trg, spec[3], spec[1], spec[2], spec[3]
    );
  END LOOP;
END $$;

-- 3. Log audit tidak dapat diubah atau dihapus oleh peran aplikasi (AC-X.4).
CREATE OR REPLACE FUNCTION app.audit_logs_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Peran aplikasi (jalur PostgreSQL langsung maupun backend lewat HTTPS/service_role)
  -- hanya boleh menambah log, tidak mengubah atau menghapus.
  IF current_user IN ('simpro_api', 'simpro_public', 'service_role', 'anon', 'authenticated') THEN
    RAISE EXCEPTION 'audit_logs bersifat append-only';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS zz_audit_logs_immutable ON audit_logs;
CREATE TRIGGER zz_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION app.audit_logs_immutable();

REVOKE ALL ON FUNCTION app.audit_status_change(), app.audit_logs_immutable() FROM PUBLIC, anon, authenticated;

-- 4. Pada jalur PostgreSQL langsung (peran simpro_api), Admin Prodi boleh membaca log modul yang dikelolanya.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'simpro_api') THEN
    DROP POLICY IF EXISTS audit_reader_admin ON audit_logs;
    CREATE POLICY audit_reader_admin ON audit_logs FOR SELECT TO simpro_api
      USING (app.acting('ADMIN_PRODI') AND modul IN ('perjalanan_dinas', 'rka'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_modul_entitas ON audit_logs (modul, entitas_id);
