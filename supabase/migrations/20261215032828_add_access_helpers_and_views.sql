-- ============================================================
-- SIMPRO — Fungsi bantu akses, validasi, dan tampilan (view)
-- Identitas & peran pengguna per permintaan, izin aduan anonim sekali pakai,
-- validasi pos anggaran perjalanan, penyamaran tanggal aduan anonim, serta view
-- terbatas yang dibaca backend.
-- ============================================================

-- Identitas dari konteks permintaan (diset backend per permintaan). Nilai bukan UUID → NULL.
CREATE OR REPLACE FUNCTION app.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN current_setting('app.user_id', true) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN current_setting('app.user_id', true)::uuid END;
$$;
CREATE OR REPLACE FUNCTION app.has_role(p_role text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = app.uid() AND r.role::text = p_role
    AND r.berlaku_dari <= current_date AND (r.berlaku_sampai IS NULL OR r.berlaku_sampai >= current_date));
$$;
CREATE OR REPLACE FUNCTION app.is_kaprodi() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT app.has_role('KAPRODI'); $$;
CREATE OR REPLACE FUNCTION app.acting(VARIADIC allowed text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT current_setting('app.active_role', true) = ANY(allowed) AND app.has_role(current_setting('app.active_role', true));
$$;
CREATE OR REPLACE FUNCTION app.is_trip_participant(p_trip uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM travel_members x WHERE x.travel_order_id = p_trip AND x.user_id = app.uid())
      OR EXISTS (SELECT 1 FROM travel_orders t WHERE t.id = p_trip AND t.diajukan_oleh = app.uid());
$$;
CREATE OR REPLACE FUNCTION app.is_violence_handler() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = app.uid() AND r.role::text = 'PENGELOLA_ADUAN'
    AND coalesce(r.penanganan_kekerasan, false) AND r.berlaku_dari <= current_date
    AND (r.berlaku_sampai IS NULL OR r.berlaku_sampai >= current_date));
$$;
CREATE OR REPLACE FUNCTION app.has_active_disposition(p_complaint uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM complaint_dispositions d WHERE d.complaint_id = p_complaint
    AND d.kepada_petugas_id = app.uid() AND d.status IN ('AKTIF','DIESKALASI'));
$$;
CREATE OR REPLACE FUNCTION app.case_access(cid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (SELECT FROM complaints c WHERE c.id = cid AND (
    app.acting('PETUGAS_KEKERASAN')
    OR (app.acting('PENGELOLA_ADUAN') AND app.is_violence_handler())
    OR (NOT c.is_sensitif AND (app.acting('PENGELOLA_ADUAN','KAPRODI') OR app.has_active_disposition(cid)))));
$$;
CREATE OR REPLACE FUNCTION app.eligible_lecturer(person uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT EXISTS (SELECT FROM profiles p JOIN user_roles r ON r.user_id = p.id WHERE p.id = person
    AND p.is_active AND p.tipe_pengguna = 'DOSEN' AND r.role::text IN ('DOSEN','DOSEN_VERIFIKATOR')
    AND r.berlaku_dari <= current_date AND (r.berlaku_sampai IS NULL OR r.berlaku_sampai >= current_date));
$$;

-- Izin aduan anonim sekali pakai.
CREATE TABLE IF NOT EXISTS app.spent_permits (digest text PRIMARY KEY, expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS spent_permits_expiry ON app.spent_permits(expires_at);
CREATE OR REPLACE FUNCTION app.spend_permit(digest text, expiry timestamptz, ticket text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF expiry <= clock_timestamp() OR expiry > clock_timestamp() + interval '15 minutes' OR length(ticket) <> 64 THEN
    RAISE EXCEPTION 'invalid permit';
  END IF;
  DELETE FROM app.spent_permits WHERE expires_at < now();
  INSERT INTO app.spent_permits VALUES (digest, expiry);
  PERFORM set_config('app.new_ticket', ticket, true), set_config('app.ticket_hash', ticket, true);
END $$;

-- Perjalanan yang diajukan wajib tertaut pos RKA aktif bila sumber dana RKA.
CREATE OR REPLACE VIEW v_rka_pos_picker AS
SELECT bi.id, bi.rka_id, bi.kode_mata_anggaran AS kode_pos, bi.nama_kegiatan AS nama_pos, bi.kategori, bi.triwulan,
       bi.anggaran_alokasi AS pagu, coalesce(sum(r.nominal),0) AS realisasi,
       bi.anggaran_alokasi - coalesce(sum(r.nominal),0) AS sisa_anggaran
FROM rka_budget_items bi
JOIN rka_documents d ON d.id = bi.rka_id AND d.status = 'AKTIF'
LEFT JOIN rka_realizations r ON r.budget_item_id = bi.id
WHERE bi.is_active
GROUP BY bi.id, bi.rka_id, bi.kode_mata_anggaran, bi.nama_kegiatan, bi.kategori, bi.triwulan, bi.anggaran_alokasi;

CREATE OR REPLACE FUNCTION app.check_trip_budget() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.sumber_dana IN ('RKA_PRODI','RKAT_PRODI','RKA') AND NOT EXISTS (SELECT FROM v_rka_pos_picker WHERE id = NEW.rka_budget_item_id) THEN
    RAISE EXCEPTION 'active budget line required';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER submitted_budget BEFORE UPDATE OF status ON travel_orders
  FOR EACH ROW WHEN (NEW.status = 'DIAJUKAN' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION app.check_trip_budget();

-- Tanggal aduan anonim hanya sampai hari, tanpa jam.
CREATE OR REPLACE FUNCTION app.anonymous_date() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'complaint_messages' THEN
    IF NEW.sender_type = 'PELAPOR' THEN NEW.created_at := current_date; END IF;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.created_at := current_date;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER zz_anonymous_case_date BEFORE INSERT ON complaints FOR EACH ROW EXECUTE FUNCTION app.anonymous_date();
CREATE TRIGGER zz_anonymous_message_date BEFORE INSERT ON complaint_messages FOR EACH ROW EXECUTE FUNCTION app.anonymous_date();

-- Tampilan terbatas yang dipakai backend.
CREATE OR REPLACE VIEW v_complaint_metadata AS
SELECT c.id, c.nomor_aduan, c.kategori, c.is_sensitif, c.status,
       c.tanggal_pengaduan AS tanggal_diterima, c.tanggal_selesai,
       (current_date - c.tanggal_pengaduan) AS umur_hari,
       d.deadline_tindak_lanjut AS tenggat_terakhir, d.status AS status_disposisi,
       p.nama_lengkap AS penanggung_jawab
FROM complaints c
LEFT JOIN LATERAL (SELECT * FROM complaint_dispositions x WHERE x.complaint_id = c.id ORDER BY x.created_at DESC LIMIT 1) d ON true
LEFT JOIN profiles p ON p.id = d.kepada_petugas_id;

CREATE VIEW simpro_case_metadata WITH (security_barrier = true) AS
  SELECT * FROM v_complaint_metadata WHERE app.acting('KAPRODI') OR app.case_access(id);
CREATE VIEW simpro_lecturers WITH (security_barrier = true) AS
  SELECT p.id, p.nama_lengkap FROM profiles p WHERE app.uid() IS NOT NULL AND app.eligible_lecturer(p.id);
CREATE VIEW simpro_trip_budget_options WITH (security_barrier = true) AS
  SELECT id, kode_pos, nama_pos, sisa_anggaran FROM v_rka_pos_picker WHERE app.acting('DOSEN','ADMIN_PRODI','KAPRODI');
