-- ============================================================
-- SIMPRO — Izinkan edit pengajuan perjalanan dinas pada status
-- DRAF / DRAFT, DIAJUKAN, atau PERLU_REVISI (sebelum disetujui Kaprodi),
-- dan blokir edit pada DISETUJUI, DILAPORKAN, SELESAI, dan DITOLAK.
-- ============================================================

CREATE OR REPLACE FUNCTION app.save_trip_costs(trip uuid, lines jsonb, actual boolean) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE t travel_orders%rowtype; line record; affected int;
BEGIN
  SELECT * INTO STRICT t FROM travel_orders WHERE id = trip FOR UPDATE;
  IF actual AND (NOT app.is_trip_participant(trip) OR t.status NOT IN ('DISETUJUI','DISETUJUI_KAPRODI'))
  OR NOT actual AND (
    (NOT app.is_trip_participant(trip) AND NOT app.acting('ADMIN_PRODI','KAPRODI'))
    OR t.status NOT IN ('DRAFT','DRAF','DIAJUKAN','PERLU_REVISI')
  ) THEN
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

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_orders' AND policyname = 'trip_change') THEN
    EXECUTE $pol$
      ALTER POLICY trip_change ON public.travel_orders
      USING (
        ((app.is_trip_participant(id) OR app.acting('ADMIN_PRODI','KAPRODI')) AND status IN ('DRAFT','DRAF','DIAJUKAN','PERLU_REVISI'))
        OR (app.is_trip_participant(id) AND status IN ('DISETUJUI','DISETUJUI_KAPRODI'))
        OR (app.acting('KAPRODI') AND status = 'DIAJUKAN')
      )
      WITH CHECK (app.is_trip_participant(id) OR app.acting('ADMIN_PRODI','KAPRODI'))
    $pol$;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_members' AND policyname = 'draft_write') THEN
    EXECUTE $pol$
      ALTER POLICY draft_write ON public.travel_members
      USING (
        EXISTS (
          SELECT 1 FROM public.travel_orders t
          WHERE t.id = travel_order_id
            AND (app.is_trip_participant(t.id) OR app.acting('ADMIN_PRODI','KAPRODI'))
            AND t.status IN ('DRAFT','DRAF','DIAJUKAN','PERLU_REVISI')
        )
      )
    $pol$;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_costs' AND policyname = 'draft_write') THEN
    EXECUTE $pol$
      ALTER POLICY draft_write ON public.travel_costs
      USING (
        EXISTS (
          SELECT 1 FROM public.travel_orders t
          WHERE t.id = travel_order_id
            AND (app.is_trip_participant(t.id) OR app.acting('ADMIN_PRODI','KAPRODI'))
            AND t.status IN ('DRAFT','DRAF','DIAJUKAN','PERLU_REVISI')
        )
      )
    $pol$;
  END IF;
END $$;
