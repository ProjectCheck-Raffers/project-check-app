-- Undo 20261229_003_storage_upload_hardening.sql
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY[
         'application/pdf',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'image/png',
         'image/jpeg',
         'image/vnd.dwg'
       ]
 WHERE id = 'project-documents';

DROP POLICY IF EXISTS "private project document upload" ON storage.objects;
CREATE POLICY "private project document upload"
  ON storage.objects
  FOR INSERT
  TO public
  WITH CHECK (
    (bucket_id = 'project-documents'::text)
    AND ((storage.foldername(name))[1] = (auth.uid())::text)
  );

DROP POLICY IF EXISTS "private project document read" ON storage.objects;
CREATE POLICY "private project document read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (
    (bucket_id = 'project-documents'::text)
    AND ((storage.foldername(name))[1] = (auth.uid())::text)
  );

DROP POLICY IF EXISTS "private project document delete" ON storage.objects;
CREATE POLICY "private project document delete"
  ON storage.objects
  FOR DELETE
  TO public
  USING (
    (bucket_id = 'project-documents'::text)
    AND ((storage.foldername(name))[1] = (auth.uid())::text)
  );

DROP POLICY IF EXISTS "own documents insert" ON public.documents;
CREATE POLICY "own documents insert"
  ON public.documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    ((select auth.uid()) = owner_id)
    AND EXISTS (
      SELECT 1
        FROM public.projects p
       WHERE p.id = documents.project_id
         AND p.owner_id = (select auth.uid())
    )
  );
