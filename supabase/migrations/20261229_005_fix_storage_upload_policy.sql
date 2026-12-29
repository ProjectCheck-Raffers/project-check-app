-- Fix for 20261229_003: inside the EXISTS subquery an unqualified "name" resolved to public.projects.name,
-- so new uploads were blocked. Qualify it as objects.name (the uploaded file path). Applied to live 29 Dec 2026.
DROP POLICY IF EXISTS "private project document upload" ON storage.objects;
CREATE POLICY "private project document upload"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'project-documents'::text
    AND (storage.foldername(objects.name))[1] = ((select auth.uid()))::text
    AND lower(storage.extension(objects.name)) IN ('pdf', 'docx', 'doc', 'rtf', 'dwg', 'png', 'jpg')
    AND EXISTS (
      SELECT 1
        FROM public.projects p
       WHERE p.id::text = (storage.foldername(objects.name))[2]
         AND p.owner_id = (select auth.uid())
         AND (
           p.project_data -> 'stage1Complete' = 'true'::jsonb
           OR p.project_data -> 'stage2Complete' = 'true'::jsonb
         )
    )
  );
