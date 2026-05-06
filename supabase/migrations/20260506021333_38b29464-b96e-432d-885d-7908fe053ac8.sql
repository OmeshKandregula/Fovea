
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS cleaned_content TEXT,
  ADD COLUMN IF NOT EXISTS cover_url TEXT,
  ADD COLUMN IF NOT EXISTS source_url TEXT;
