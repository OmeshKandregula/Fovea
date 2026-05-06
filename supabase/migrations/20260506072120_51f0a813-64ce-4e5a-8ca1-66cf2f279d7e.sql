-- Add missing UPDATE/DELETE policies for chapter_sessions
CREATE POLICY "Users can update their own chapter sessions"
ON public.chapter_sessions FOR UPDATE
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own chapter sessions"
ON public.chapter_sessions FOR DELETE
USING (auth.uid() = user_id);

-- Add missing UPDATE policy on storage.objects for documents bucket
CREATE POLICY "Users can update their own documents"
ON storage.objects FOR UPDATE
USING (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1])
WITH CHECK (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1]);
