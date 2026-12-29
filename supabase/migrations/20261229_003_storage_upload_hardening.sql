-- Server-side upload hardening: allowed MIME types, allowed file extensions, and owned-project path checks.
-- Applied only after Stuart approves merge.
-- Note: The full paid Stage 2 paywall on uploads will be enforced via public.subscriptions once Stripe billing is live.

-- 1. Ensure the private project-documents bucket enforces 25 MB limit and matches UploadGuard's allowed MIME types.
UPDATE storage.buckets
   SET public = false,
       file_size_limit = 26214400,
       allowed_mime_types = ARRAY[
         'application/pdf',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/msword',
         'application/rtf',
         'text/rtf',
         'image/png',
         'image/jpeg',
         'image/vnd.dwg'
       ]
 WHERE id = 'project-documents';

-- 2. Tighten storage.objects policies: enforce user folder, owned project folder, and allowed stored file extensions.
DROP POLICY IF EXISTS "private project document upload" ON storage.objects;
CREATE POLICY "private project document upload"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'project-documents'::text
    AND (storage.foldername(name))[1] = ((select auth.uid()))::text
    AND lower(storage.extension(name)) IN ('pdf', 'docx', 'doc', 'rtf', 'dwg', 'png', 'jpg')
    AND EXISTS (
      SELECT 1
        FROM public.projects p
       WHERE p.id::text = (storage.foldername(name))[2]
         AND p.owner_id = (select auth.uid())
         AND (
           p.project_data -> 'stage1Complete' = 'true'::jsonb
           OR p.project_data -> 'stage2Complete' = 'true'::jsonb
         )
    )
  );

DROP POLICY IF EXISTS "private project document read" ON storage.objects;
CREATE POLICY "private project document read"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'project-documents'::text
    AND (storage.foldername(name))[1] = ((select auth.uid()))::text
  );

DROP POLICY IF EXISTS "private project document delete" ON storage.objects;
CREATE POLICY "private project document delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'project-documents'::text
    AND (storage.foldername(name))[1] = ((select auth.uid()))::text
  );

-- 3. Tighten public.documents INSERT policy to enforce allowed extension and matching owner/project storage path prefix.
DROP POLICY IF EXISTS "own documents insert" ON public.documents;
CREATE POLICY "own documents insert"
  ON public.documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    ((select auth.uid()) = owner_id)
    AND split_part(storage_path, '/', 1) = ((select auth.uid()))::text
    AND split_part(storage_path, '/', 2) = project_id::text
    AND lower(regexp_replace(storage_path, '^.*\.', '')) IN ('pdf', 'docx', 'doc', 'rtf', 'dwg', 'png', 'jpg')
    AND EXISTS (
      SELECT 1
        FROM public.projects p
       WHERE p.id = documents.project_id
         AND p.owner_id = (select auth.uid())
         AND (
           p.project_data -> 'stage1Complete' = 'true'::jsonb
           OR p.project_data -> 'stage2Complete' = 'true'::jsonb
         )
    )
  );

-- Insert policies above allow new uploads only after Stage 1 is complete.
-- Existing files remain readable and deletable, including files saved earlier in Stage 1.
