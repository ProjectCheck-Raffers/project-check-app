-- Per-user daily AI drawing-reading quota table and atomic counter RPC.
-- Applied only after Stuart approves merge.

CREATE TABLE IF NOT EXISTS public.ai_reading_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, usage_date)
);

ALTER TABLE public.ai_reading_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ai_reading_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ai_reading_usage TO authenticated;

DROP POLICY IF EXISTS "own ai reading usage read" ON public.ai_reading_usage;
CREATE POLICY "own ai reading usage read"
  ON public.ai_reading_usage
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- Atomically consumes 1 daily reading slot for the verified JWT user (auth.uid()).
-- Works without SUPABASE_SERVICE_ROLE_KEY because serverless routes call it with the user's verified Bearer JWT.
CREATE OR REPLACE FUNCTION public.consume_ai_reading_quota(p_limit integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 30), 1000));
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.ai_reading_usage (user_id, usage_date, request_count, updated_at)
  VALUES (v_uid, v_today, 1, now())
  ON CONFLICT (user_id, usage_date) DO UPDATE
    SET request_count = public.ai_reading_usage.request_count + 1,
        updated_at = now()
    WHERE public.ai_reading_usage.request_count < v_limit
  RETURNING request_count INTO v_count;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'used', v_count,
      'limit', v_limit,
      'usage_date', v_today
    );
  END IF;

  SELECT request_count
    INTO v_count
    FROM public.ai_reading_usage
   WHERE user_id = v_uid AND usage_date = v_today;

  RETURN jsonb_build_object(
    'allowed', false,
    'used', COALESCE(v_count, v_limit),
    'limit', v_limit,
    'usage_date', v_today
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_reading_quota(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_ai_reading_quota(integer) TO authenticated;
