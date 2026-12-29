-- Account deletion support and complete user-deletion cascades.
-- Applied only after Stuart approves merge.
-- Allows a signed-in user to delete their own account safely without needing SUPABASE_SERVICE_ROLE_KEY in Vercel.

-- 1. Fix incomplete foreign-key cascades that previously blocked deleting auth.users rows.
ALTER TABLE public.invites
  DROP CONSTRAINT IF EXISTS invites_invited_by_fkey;
ALTER TABLE public.invites
  ADD CONSTRAINT invites_invited_by_fkey
  FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.project_events
  ALTER COLUMN actor_id DROP NOT NULL;
ALTER TABLE public.project_events
  DROP CONSTRAINT IF EXISTS project_events_actor_id_fkey;
ALTER TABLE public.project_events
  ADD CONSTRAINT project_events_actor_id_fkey
  FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;

-- 2. Zero-argument SECURITY DEFINER RPC: strictly scoped to auth.uid(), impossible to target another user.
-- Requires uploaded storage files to be removed via the Storage API first so no orphaned blobs remain.
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_remaining_files bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501';
  END IF;

  -- Refuse deletion if uploaded files still exist in private storage (prevents orphaned blobs).
  SELECT count(*)
    INTO v_remaining_files
    FROM storage.objects
   WHERE bucket_id = 'project-documents'
     AND (storage.foldername(name))[1] = v_uid::text;

  IF v_remaining_files > 0 THEN
    RAISE EXCEPTION 'Uploaded files must be removed before deleting your account (% remaining).', v_remaining_files
      USING ERRCODE = 'P0001';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  -- Remove invites sent to this user and clear any invited_by links.
  IF v_email IS NOT NULL THEN
    DELETE FROM public.invites WHERE lower(email) = lower(v_email);
  END IF;
  UPDATE public.invites SET invited_by = NULL WHERE invited_by = v_uid;

  -- Remove user documents and projects (cascades client_questions, supplier_quotes, project_events).
  DELETE FROM public.documents WHERE owner_id = v_uid;
  DELETE FROM public.projects WHERE owner_id = v_uid;
  UPDATE public.project_events SET actor_id = NULL WHERE actor_id = v_uid;

  -- Remove optional tables if present in this environment.
  IF to_regclass('public.ai_reading_usage') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.ai_reading_usage WHERE user_id = $1' USING v_uid;
  END IF;
  IF to_regclass('public.subscriptions') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.subscriptions WHERE user_id = $1' USING v_uid;
  END IF;

  -- Remove profile and auth user atomically inside this transaction.
  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;

  RETURN jsonb_build_object('deleted', true, 'user_id', v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
