-- Supabase Performance Advisor fixes:
-- 1. Add covering indexes for the 6 unindexed foreign keys.
-- 2. Wrap auth.uid() in (select auth.uid()) in the 6 flagged RLS policies without changing access semantics.
-- Applied only after Stuart approves merge.

-- 1. Missing foreign-key indexes
CREATE INDEX IF NOT EXISTS client_questions_project_id_idx ON public.client_questions (project_id);
CREATE INDEX IF NOT EXISTS documents_owner_id_idx ON public.documents (owner_id);
CREATE INDEX IF NOT EXISTS documents_project_id_idx ON public.documents (project_id);
CREATE INDEX IF NOT EXISTS invites_invited_by_idx ON public.invites (invited_by);
CREATE INDEX IF NOT EXISTS project_events_actor_id_idx ON public.project_events (actor_id);
CREATE INDEX IF NOT EXISTS supplier_quotes_project_id_idx ON public.supplier_quotes (project_id);

-- 2. Auth RLS initplan optimisation (exact same access rules, evaluated once per statement instead of per row)
DROP POLICY IF EXISTS "own profile insert" ON public.profiles;
CREATE POLICY "own profile insert"
  ON public.profiles
  FOR INSERT
  TO public
  WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "own profile read" ON public.profiles;
CREATE POLICY "own profile read"
  ON public.profiles
  FOR SELECT
  TO public
  USING ((select auth.uid()) = id);

DROP POLICY IF EXISTS "own profile update" ON public.profiles;
CREATE POLICY "own profile update"
  ON public.profiles
  FOR UPDATE
  TO public
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "own project history append" ON public.project_events;
CREATE POLICY "own project history append"
  ON public.project_events
  FOR INSERT
  TO public
  WITH CHECK (
    (actor_id = (select auth.uid()))
    AND EXISTS (
      SELECT 1
        FROM public.projects p
       WHERE p.id = project_events.project_id
         AND p.owner_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "own project history read" ON public.project_events;
CREATE POLICY "own project history read"
  ON public.project_events
  FOR SELECT
  TO public
  USING (
    EXISTS (
      SELECT 1
        FROM public.projects p
       WHERE p.id = project_events.project_id
         AND p.owner_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "own projects" ON public.projects;
CREATE POLICY "own projects"
  ON public.projects
  FOR ALL
  TO public
  USING ((select auth.uid()) = owner_id)
  WITH CHECK ((select auth.uid()) = owner_id);
