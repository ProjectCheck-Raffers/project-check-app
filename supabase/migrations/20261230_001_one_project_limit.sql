-- One project per account, except the two exempt accounts.
-- Applied only after Stuart approves merge.
-- Existing projects are kept, including accounts that already have several.
-- If Vercel PROJECT_LIMIT_EXEMPT_EMAILS changes, update the list below as well.

CREATE OR REPLACE FUNCTION public.enforce_one_project_per_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
BEGIN
  -- Serialise inserts for the same owner so two tabs cannot both add a first project.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('one_project_per_account:' || coalesce(NEW.owner_id::text, ''), 0));

  -- The app saves existing projects with upsert, which also fires BEFORE INSERT.
  -- Allow that path only for an existing project belonging to the same owner.
  IF EXISTS (
    SELECT 1 FROM public.projects p
     WHERE p.id = NEW.id AND p.owner_id = NEW.owner_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT lower(btrim(u.email)) INTO v_email
    FROM auth.users u
   WHERE u.id = NEW.owner_id;

  IF v_email IS NOT NULL AND v_email = ANY (ARRAY['home@srathbone.co.uk','stuart@srathbone.co.uk']::text[]) THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM public.projects p WHERE p.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'Your free plan covers one project. Open your existing project to carry on.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_one_project_per_account() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS projects_one_per_account ON public.projects;
CREATE TRIGGER projects_one_per_account
  BEFORE INSERT ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_one_project_per_account();
