-- WhatsApp contact log: which receipt or reminder was opened for which number, and whether the
-- manager confirmed sending it. This is a communication log only. No amount here feeds any report.
-- Additive: one new table, manager-only through RLS. The client keeps a local copy as a fallback.
CREATE TABLE IF NOT EXISTS public.whatsapp_message_log (
    id uuid PRIMARY KEY,
    building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('receipt', 'reminder')),
    resident_id uuid REFERENCES public.residents(id) ON DELETE SET NULL,
    -- income_id is a loose reference on purpose, with no foreign key: a payment can be deleted
    -- later, and the contact log must keep the fact that a receipt was opened for it.
    income_id uuid,
    receipt_ref text CHECK (receipt_ref IS NULL OR char_length(receipt_ref) <= 64),
    apartment text CHECK (apartment IS NULL OR char_length(apartment) <= 40),
    owner_name text CHECK (owner_name IS NULL OR char_length(owner_name) <= 120),
    phone text NOT NULL CHECK (char_length(phone) BETWEEN 6 AND 20),
    result text NOT NULL DEFAULT 'opened' CHECK (result IN ('opened', 'confirmed', 'failed')),
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_message_log_building_created_idx
    ON public.whatsapp_message_log (building_id, created_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_message_log_resident_idx
    ON public.whatsapp_message_log (resident_id);
CREATE INDEX IF NOT EXISTS whatsapp_message_log_created_by_idx
    ON public.whatsapp_message_log (created_by);

ALTER TABLE public.whatsapp_message_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.whatsapp_message_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.whatsapp_message_log TO authenticated;
-- After the row is written, only the result can change.
GRANT UPDATE (result, updated_at) ON TABLE public.whatsapp_message_log TO authenticated;

DROP POLICY IF EXISTS whatsapp_message_log_select ON public.whatsapp_message_log;
CREATE POLICY whatsapp_message_log_select ON public.whatsapp_message_log
FOR SELECT TO authenticated
USING (private.is_building_manager(building_id));

DROP POLICY IF EXISTS whatsapp_message_log_insert ON public.whatsapp_message_log;
CREATE POLICY whatsapp_message_log_insert ON public.whatsapp_message_log
FOR INSERT TO authenticated
WITH CHECK (
    private.is_building_manager(building_id)
    AND created_by = (SELECT auth.uid())
    AND (resident_id IS NULL OR EXISTS (
        SELECT 1 FROM public.residents r
        WHERE r.id = resident_id AND r.building_id = whatsapp_message_log.building_id))
);

DROP POLICY IF EXISTS whatsapp_message_log_update ON public.whatsapp_message_log;
CREATE POLICY whatsapp_message_log_update ON public.whatsapp_message_log
FOR UPDATE TO authenticated
USING (private.is_building_manager(building_id) AND created_by = (SELECT auth.uid()))
WITH CHECK (private.is_building_manager(building_id) AND created_by = (SELECT auth.uid()));
