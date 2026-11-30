-- Audit M3: "reminder sent" marks live in the database instead of one phone's localStorage,
-- so two managers see the same state and do not send the same reminder twice.
-- Additive: one new table, manager-only through RLS. The client keeps its local copy as a fallback.
CREATE TABLE IF NOT EXISTS public.arrears_reminders_sent (
    building_id uuid NOT NULL REFERENCES public.buildings(id) ON DELETE CASCADE,
    resident_id uuid NOT NULL REFERENCES public.residents(id) ON DELETE CASCADE,
    sent_on date NOT NULL,
    sent_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (building_id, resident_id)
);

ALTER TABLE public.arrears_reminders_sent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.arrears_reminders_sent FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.arrears_reminders_sent TO authenticated;

DROP POLICY IF EXISTS arrears_reminders_sent_select ON public.arrears_reminders_sent;
CREATE POLICY arrears_reminders_sent_select ON public.arrears_reminders_sent
FOR SELECT TO authenticated
USING (private.is_building_manager(building_id));

DROP POLICY IF EXISTS arrears_reminders_sent_insert ON public.arrears_reminders_sent;
CREATE POLICY arrears_reminders_sent_insert ON public.arrears_reminders_sent
FOR INSERT TO authenticated
WITH CHECK (
    private.is_building_manager(building_id)
    AND sent_by = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.residents r WHERE r.id = resident_id AND r.building_id = arrears_reminders_sent.building_id)
);

DROP POLICY IF EXISTS arrears_reminders_sent_update ON public.arrears_reminders_sent;
CREATE POLICY arrears_reminders_sent_update ON public.arrears_reminders_sent
FOR UPDATE TO authenticated
USING (private.is_building_manager(building_id))
WITH CHECK (
    private.is_building_manager(building_id)
    AND sent_by = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.residents r WHERE r.id = resident_id AND r.building_id = arrears_reminders_sent.building_id)
);
