-- ============================================================
-- SIMPRO — Kunci search_path fungsi skema app (Supabase lint 0011).
-- Perilaku fungsi tidak berubah.
-- ============================================================

ALTER FUNCTION app.uid() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION app.acting(VARIADIC text[]) SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION app.is_kaprodi() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION app.anonymous_date() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION app.audit_logs_immutable() SET search_path = pg_catalog, public, pg_temp;
