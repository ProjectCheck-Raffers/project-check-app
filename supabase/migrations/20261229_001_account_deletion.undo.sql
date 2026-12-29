-- Undo 20261229_001_account_deletion.sql
REVOKE ALL ON FUNCTION public.delete_my_account() FROM authenticated;
DROP FUNCTION IF EXISTS public.delete_my_account();

ALTER TABLE public.invites
  DROP CONSTRAINT IF EXISTS invites_invited_by_fkey;
ALTER TABLE public.invites
  ADD CONSTRAINT invites_invited_by_fkey
  FOREIGN KEY (invited_by) REFERENCES auth.users(id);

ALTER TABLE public.project_events
  DROP CONSTRAINT IF EXISTS project_events_actor_id_fkey;
ALTER TABLE public.project_events
  ADD CONSTRAINT project_events_actor_id_fkey
  FOREIGN KEY (actor_id) REFERENCES auth.users(id);
-- Note: project_events.actor_id is left nullable on undo in case any rows now have NULL actor_id.
