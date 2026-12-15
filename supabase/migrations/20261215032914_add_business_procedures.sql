-- ============================================================
-- SIMPRO — Prosedur aturan bisnis
-- Biaya perjalanan per komponen, penerapan versi kerja RKA, konfirmasi selesai
-- perjalanan (dengan realisasi otomatis ke RKA), serta tenggat & eskalasi aduan.
-- ============================================================

-- Biaya perjalanan per komponen.
CREATE OR REPLACE FUNCTION app.save_trip_costs(trip uuid, lines jsonb, actual boolean) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE t travel_orders%rowtype; line record; affected int;
BEGIN
  SELECT * INTO STRICT t FROM travel_orders WHERE id = trip FOR UPDATE;
  IF actual AND (NOT app.is_trip_participant(trip) OR t.status NOT IN ('DISETUJUI','DISETUJUI_KAPRODI'))
  OR NOT actual AND (t.diajukan_oleh <> app.uid() OR t.status NOT IN ('DRAFT','DRAF','DITOLAK','PERLU_REVISI')) THEN
    RAISE EXCEPTION 'unauthorized costs';
  END IF;
  IF jsonb_typeof(lines) <> 'array' OR (SELECT count(*) <> count(DISTINCT e->>'komponen') FROM jsonb_array_elements(lines) e) THEN
    RAISE EXCEPTION 'invalid components';
  END IF;
  IF NOT actual THEN DELETE FROM travel_costs WHERE travel_order_id = trip; END IF;
  FOR line IN SELECT * FROM jsonb_to_recordset(lines) AS l(komponen text, nominal_estimasi numeric, nominal_realisasi numeric, keterangan text, bukti_url text) LOOP
    IF line.komponen NOT IN ('TRANSPORTASI','AKOMODASI','UANG_HARIAN','LAINNYA') THEN RAISE EXCEPTION 'unknown component'; END IF;
    IF actual THEN
      UPDATE travel_costs SET nominal_realisasi = line.nominal_realisasi, realisasi_diisi = true, keterangan = line.keterangan, bukti_url = line.bukti_url
       WHERE travel_order_id = trip AND komponen = line.komponen;
      GET DIAGNOSTICS affected = ROW_COUNT;
      IF affected <> 1 THEN RAISE EXCEPTION 'component missing or ambiguous'; END IF;
    ELSE
      INSERT INTO travel_costs(travel_order_id, komponen, nominal_estimasi, keterangan) VALUES (trip, line.komponen, line.nominal_estimasi, line.keterangan);
    END IF;
  END LOOP;
  UPDATE travel_orders SET
    total_estimasi_biaya = (SELECT coalesce(sum(nominal_estimasi),0) FROM travel_costs WHERE travel_order_id = trip),
    total_realisasi_biaya = (SELECT coalesce(sum(nominal_realisasi),0) FROM travel_costs WHERE travel_order_id = trip)
  WHERE id = trip;
END $$;

-- Penerapan versi kerja RKA secara atomik, hanya oleh Kaprodi.
CREATE OR REPLACE FUNCTION app.apply_rka_version_impl(p_version uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_version record; v_item jsonb; v_activity jsonb; v_total numeric(15,2) := 0;
  v_existing numeric(15,2); v_item_id uuid; v_activity_id uuid; v_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  SELECT * INTO v_version FROM rka_versions WHERE id = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'Versi RKA dengan ID % tidak ditemukan', p_version; END IF;
  IF NOT EXISTS (SELECT 1 FROM rka_documents WHERE id = v_version.rka_id) THEN RAISE EXCEPTION 'Dokumen RKA tidak ditemukan'; END IF;

  IF v_version.draft_payload ? 'activities' THEN
    FOR v_activity IN SELECT * FROM jsonb_array_elements(v_version.draft_payload->'activities') LOOP
      IF coalesce(v_activity->>'id','') <> '' THEN
        UPDATE rka_activities SET
          nama_kegiatan = coalesce(v_activity->>'nama_kegiatan', nama_kegiatan),
          indikator_kinerja = coalesce(v_activity->>'indikator_kinerja', indikator_kinerja),
          target_kinerja = v_activity->>'target_kinerja',
          jadwal_mulai = (v_activity->>'jadwal_mulai')::date,
          jadwal_selesai = (v_activity->>'jadwal_selesai')::date,
          triwulan = coalesce((v_activity->>'triwulan')::smallint, triwulan),
          is_active = true
        WHERE id = (v_activity->>'id')::uuid;
      ELSE
        INSERT INTO rka_activities (rka_id, nama_kegiatan, indikator_kinerja, target_kinerja, jadwal_mulai, jadwal_selesai, triwulan, is_active)
        VALUES (v_version.rka_id, v_activity->>'nama_kegiatan', coalesce(v_activity->>'indikator_kinerja','-'), v_activity->>'target_kinerja',
                (v_activity->>'jadwal_mulai')::date, (v_activity->>'jadwal_selesai')::date, coalesce((v_activity->>'triwulan')::smallint,1), true);
      END IF;
    END LOOP;
  END IF;

  IF v_version.draft_payload ? 'budget_items' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_version.draft_payload->'budget_items') LOOP
      IF coalesce(v_item->>'id','') <> '' THEN
        v_item_id := (v_item->>'id')::uuid;
        UPDATE rka_budget_items SET
          kode_mata_anggaran = coalesce(v_item->>'kode_mata_anggaran', kode_mata_anggaran),
          nama_kegiatan = coalesce(v_item->>'nama_kegiatan', nama_kegiatan),
          kategori = coalesce(v_item->>'kategori', kategori),
          sumber_dana = coalesce(v_item->>'sumber_dana', sumber_dana),
          triwulan = coalesce((v_item->>'triwulan')::smallint, triwulan),
          anggaran_alokasi = (v_item->>'anggaran_alokasi')::numeric(15,2),
          is_active = true
        WHERE id = v_item_id;
      ELSE
        INSERT INTO rka_budget_items (rka_id, kode_mata_anggaran, nama_kegiatan, kategori, sumber_dana, triwulan, anggaran_alokasi, is_active)
        VALUES (v_version.rka_id, v_item->>'kode_mata_anggaran', v_item->>'nama_kegiatan', coalesce(v_item->>'kategori','OPERASIONAL'),
                coalesce(v_item->>'sumber_dana','RKAT_UNIVERSITAS'), coalesce((v_item->>'triwulan')::smallint,1),
                (v_item->>'anggaran_alokasi')::numeric(15,2), true)
        RETURNING id INTO v_item_id;
      END IF;
      v_ids := array_append(v_ids, v_item_id);
      v_total := v_total + (v_item->>'anggaran_alokasi')::numeric(15,2);
    END LOOP;
    FOR v_item_id IN SELECT id FROM rka_budget_items WHERE rka_id = v_version.rka_id AND is_active AND NOT (id = ANY(v_ids)) LOOP
      SELECT coalesce(sum(nominal),0) INTO v_existing FROM rka_realizations WHERE budget_item_id = v_item_id;
      IF v_existing > 0 THEN RAISE EXCEPTION 'Pos anggaran % tidak boleh dihapus karena sudah memiliki realisasi Rp %', v_item_id, v_existing; END IF;
      IF EXISTS (SELECT 1 FROM travel_orders WHERE rka_budget_item_id = v_item_id) THEN
        RAISE EXCEPTION 'Pos anggaran % tidak boleh dihapus karena tertaut perjalanan dinas', v_item_id;
      END IF;
      UPDATE rka_budget_items SET is_active = false WHERE id = v_item_id;
    END LOOP;
  END IF;

  UPDATE rka_versions SET status = 'DIGANTIKAN' WHERE rka_id = v_version.rka_id AND id <> p_version AND status = 'DISETUJUI';
  UPDATE rka_versions SET status = 'DISETUJUI' WHERE id = p_version;
  UPDATE rka_documents SET status = 'AKTIF', pagu_total = CASE WHEN v_total > 0 THEN v_total ELSE pagu_total END,
    versi_aktif_id = p_version, updated_at = now()
  WHERE id = v_version.rka_id;
  RETURN jsonb_build_object('success', true, 'rka_id', v_version.rka_id, 'version_id', p_version, 'total_anggaran', v_total);
END $$;
CREATE OR REPLACE FUNCTION app.apply_rka_version(p_version uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF app.acting('KAPRODI') IS NOT TRUE THEN RAISE EXCEPTION 'unauthorized decision'; END IF;
  RETURN app.apply_rka_version_impl(p_version);
END $$;

-- Konfirmasi selesai perjalanan + realisasi otomatis ke RKA.
CREATE OR REPLACE FUNCTION app.confirm_business_trip(p_trip uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_trip record; v_total numeric(15,2) := 0; v_actor uuid := app.uid(); v_realization_id uuid;
BEGIN
  IF app.acting('KAPRODI','ADMIN_PRODI') IS NOT TRUE OR app.is_trip_participant(p_trip) THEN RAISE EXCEPTION 'unauthorized confirmation'; END IF;
  SELECT * INTO STRICT v_trip FROM travel_orders WHERE id = p_trip FOR UPDATE;
  IF v_trip.status <> 'DILAPORKAN' THEN RAISE EXCEPTION 'report required'; END IF;
  SELECT coalesce(sum(nominal_realisasi),0) INTO v_total FROM travel_costs WHERE travel_order_id = p_trip;
  IF EXISTS (SELECT FROM travel_costs WHERE travel_order_id = p_trip AND NOT realisasi_diisi) THEN RAISE EXCEPTION 'actuals required'; END IF;
  IF (SELECT count(DISTINCT komponen) FROM travel_costs WHERE travel_order_id = p_trip AND komponen IN ('TRANSPORTASI','AKOMODASI','UANG_HARIAN')) <> 3
     OR NOT EXISTS (SELECT FROM travel_reports WHERE travel_order_id = p_trip AND trim(ringkasan_hasil) <> '')
     OR NOT EXISTS (SELECT FROM travel_proofs p JOIN attachments a ON a.id::text = p.file_url
                    WHERE p.travel_order_id = p_trip AND p.kategori = 'FOTO_KEGIATAN' AND a.entity_type = 'BUSINESS_TRIP'
                      AND a.entity_id = p_trip AND a.object_key IS NOT NULL AND a.mime_type IN ('image/jpeg','image/png'))
     OR EXISTS (SELECT FROM travel_costs c WHERE c.travel_order_id = p_trip AND c.nominal_realisasi > 0 AND NOT EXISTS (
                SELECT FROM travel_proofs p JOIN attachments a ON a.id::text = p.file_url WHERE p.travel_order_id = p_trip
                  AND a.entity_type = 'BUSINESS_TRIP' AND a.entity_id = p_trip AND a.object_key IS NOT NULL
                  AND (p.kategori = 'KUITANSI' OR (c.komponen = 'TRANSPORTASI' AND p.kategori = 'TIKET')
                       OR (c.komponen = 'AKOMODASI' AND p.kategori = 'BUKTI_PENGINAPAN'))))
  THEN RAISE EXCEPTION 'incomplete trip evidence'; END IF;

  UPDATE travel_orders SET status = 'SELESAI', total_realisasi_biaya = v_total,
    dikonfirmasi_oleh = coalesce(v_actor, dikonfirmasi_oleh), dikonfirmasi_at = now(), updated_at = now()
  WHERE id = p_trip;

  IF v_trip.sumber_dana IN ('RKA_PRODI','RKAT_PRODI','RKA') AND v_trip.rka_budget_item_id IS NOT NULL THEN
    PERFORM 1 FROM rka_documents d JOIN rka_budget_items b ON b.rka_id = d.id WHERE b.id = v_trip.rka_budget_item_id FOR UPDATE OF d, b;
    INSERT INTO rka_realizations (budget_item_id, travel_order_id, sumber_pencatatan, uraian, nominal, tanggal_realisasi, dicatat_oleh)
    VALUES (v_trip.rka_budget_item_id, p_trip, 'PERJALANAN_DINAS',
            'Realisasi Perjalanan Dinas: ' || coalesce(v_trip.nomor_surat_tugas, v_trip.tujuan) || ' - ' || v_trip.keperluan,
            v_total, current_date, v_actor)
    ON CONFLICT (travel_order_id) DO UPDATE SET nominal = excluded.nominal, uraian = excluded.uraian, tanggal_realisasi = excluded.tanggal_realisasi
    RETURNING id INTO v_realization_id;
    UPDATE rka_budget_items SET anggaran_terpakai = (SELECT coalesce(sum(nominal),0) FROM rka_realizations WHERE budget_item_id = v_trip.rka_budget_item_id)
     WHERE id = v_trip.rka_budget_item_id;
    UPDATE rka_documents SET total_terpakai = (SELECT coalesce(sum(r.nominal),0) FROM rka_realizations r
      JOIN rka_budget_items bi ON bi.id = r.budget_item_id WHERE bi.rka_id = rka_documents.id)
     WHERE id IN (SELECT rka_id FROM rka_budget_items WHERE id = v_trip.rka_budget_item_id);
  END IF;
  RETURN jsonb_build_object('success', true, 'trip_id', p_trip, 'status', 'SELESAI', 'total_realisasi', v_total, 'realization_id', v_realization_id);
END $$;

-- Tenggat & eskalasi aduan otomatis.
CREATE OR REPLACE FUNCTION app.process_complaint_deadlines(close_completed boolean) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE changed integer; verify_days jsonb; close_days integer;
BEGIN
  IF close_completed THEN
    SELECT coalesce((value#>>'{}')::integer, 14) INTO close_days FROM app_settings WHERE key = 'autoclose_aduan_hari';
    UPDATE complaints SET status = 'DITUTUP', alasan_penutupan = 'Penutupan otomatis', tanggal_selesai = current_date
     WHERE status = 'SELESAI' AND coalesce(tanggal_penyelesaian, tanggal_selesai) <= current_date - coalesce(close_days, 14);
  ELSE
    SELECT value INTO verify_days FROM app_settings WHERE key = 'aduan_sla_verifikasi_hari';
    UPDATE complaints c SET is_escalated_kaprodi = true, escalated_at = now()
     WHERE NOT is_escalated_kaprodi AND status NOT IN ('DITUTUP','SELESAI') AND (
       EXISTS (SELECT FROM complaint_dispositions d WHERE d.complaint_id = c.id AND d.status = 'AKTIF' AND d.deadline_tindak_lanjut < current_date)
       OR (status = 'DITERIMA' AND coalesce(tanggal_diterima, tanggal_pengaduan) <= current_date -
           CASE WHEN is_sensitif THEN coalesce((verify_days->>'sensitif')::integer, 1) ELSE coalesce((verify_days->>'non_sensitif')::integer, 3) END));
  END IF;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END $$;
