-- Undo 20261229_004_performance_indexes_and_rls.sql
DROP INDEX IF EXISTS public.client_questions_project_id_idx;
DROP INDEX IF EXISTS public.documents_owner_id_idx;
DROP INDEX IF EXISTS public.documents_project_id_idx;
DROP INDEX IF EXISTS public.invites_invited_by_idx;
DROP INDEX IF EXISTS public.project_events_actor_id_idx;
DROP INDEX IF EXISTS public.supplier_quotes_project_id_idx;

DROP POLICY IF EXISTS "own profile insert" ON public.profiles;
CREATE POLICY "own profile insert"
  ON public.profiles
  FOR INSERT
  TO public
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "own profile read" ON public.profiles;
CREATE POLICY "own profile read"
  ON public.profiles
  FOR SELECT
  TO public
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "own profile update" ON public.profiles;
CREATE POLICY "own profile update"
  ON public.profiles
  FOR UPDATE
  TO public
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "own project history append" ON public.project_events;
CREATE POLICY "own project history append"
  ON public.project_events
  FOR INSERT
  TO public
  WITH CHECK (
    (actor_id = auth.uid())
    AND EXISTS (
      SELECT 1
        FROM public.projects p
       WHERE p.id = project_events.project_id
         AND p.owner_id = auth.uid()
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
         AND p.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "own projects" ON public.projects;
CREATE POLICY "own projects"
  ON public.projects
  FOR ALL
  TO public
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);
