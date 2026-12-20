-- ============================================================
-- RKA: simpan alur kerja dokumen di database (bukan localStorage browser)
-- ============================================================
-- Sebelumnya butir kegiatan, versi revisi, jejak audit, dan bukti realisasi RKA hanya
-- tersimpan di localStorage masing-masing browser, sehingga pengguna lain tidak
-- melihatnya. Kolom berikut menampung keadaan lengkap dokumen dan rincian realisasi
-- yang dikirim frontend; tabel relasional (rka_activities, rka_budget_items,
-- rka_realizations) tetap diisi backend untuk perhitungan serapan & perjalanan dinas.

ALTER TABLE public.rka_documents
  ADD COLUMN IF NOT EXISTS workflow_state jsonb;

ALTER TABLE public.rka_realizations
  ADD COLUMN IF NOT EXISTS client_state jsonb;

COMMENT ON COLUMN public.rka_documents.workflow_state IS
  'Dokumen RKA lengkap dari frontend: butir kegiatan, versi (draf/revisi/snapshot), jejak audit.';
COMMENT ON COLUMN public.rka_realizations.client_state IS
  'Rincian realisasi dari frontend: nama/jenis/ukuran berkas bukti, status pelaksanaan saat dicatat.';

-- Admin Prodi menyusun draf, mengajukan versi kerja, dan mencatat realisasi. Backend
-- menolak perubahan status/pengesahan oleh selain Kaprodi; kebijakan ini hanya membuka
-- pembaruan baris agar jalur PostgreSQL langsung (peran simpro_api) setara dengan jalur HTTPS.
-- Hanya bila peran simpro_api ada (basis data yang memakai jalur HTTPS saja tidak memilikinya).
DO $$ DECLARE t text; BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'simpro_api') THEN
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['rka_documents','rka_activities','rka_budget_items'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS budget_admin_update ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY budget_admin_update ON public.%I FOR UPDATE TO simpro_api USING (app.acting(''ADMIN_PRODI'')) WITH CHECK (app.acting(''ADMIN_PRODI''))',
      t);
  END LOOP;
  EXECUTE 'DROP POLICY IF EXISTS budget_admin_insert ON public.rka_activities';
  EXECUTE 'CREATE POLICY budget_admin_insert ON public.rka_activities FOR INSERT TO simpro_api WITH CHECK (app.acting(''ADMIN_PRODI''))';
  EXECUTE 'DROP POLICY IF EXISTS budget_admin_insert ON public.rka_budget_items';
  EXECUTE 'CREATE POLICY budget_admin_insert ON public.rka_budget_items FOR INSERT TO simpro_api WITH CHECK (app.acting(''ADMIN_PRODI''))';
END $$;
