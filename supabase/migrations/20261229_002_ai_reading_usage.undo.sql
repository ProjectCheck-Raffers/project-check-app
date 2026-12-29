-- Undo 20261229_002_ai_reading_usage.sql
REVOKE ALL ON FUNCTION public.consume_ai_reading_quota(integer) FROM authenticated;
DROP FUNCTION IF EXISTS public.consume_ai_reading_quota(integer);
DROP POLICY IF EXISTS "own ai reading usage read" ON public.ai_reading_usage;
DROP TABLE IF EXISTS public.ai_reading_usage;
