-- Allow trip proposers/participants to attach supporting documents while a trip is still in draft or revision.
DROP POLICY IF EXISTS draft_proof_insert ON travel_proofs;
CREATE POLICY draft_proof_insert ON travel_proofs FOR INSERT TO simpro_api
WITH CHECK (
  app.is_trip_participant(travel_order_id)
  AND EXISTS (
    SELECT 1 FROM travel_orders t
    WHERE t.id = travel_order_id
      AND t.status IN ('DRAFT', 'DRAF', 'DITOLAK', 'PERLU_REVISI')
  )
);
