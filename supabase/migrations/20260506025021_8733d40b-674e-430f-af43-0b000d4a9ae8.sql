-- Chapters per document
CREATE TABLE public.chapters (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  document_id UUID NOT NULL,
  user_id UUID NOT NULL,
  title TEXT NOT NULL,
  chapter_number INTEGER NOT NULL,
  start_position INTEGER NOT NULL DEFAULT 0,
  end_position INTEGER NOT NULL DEFAULT 0,
  word_count INTEGER NOT NULL DEFAULT 0,
  detection_method TEXT NOT NULL DEFAULT 'pdf_split',
  is_in_queue BOOLEAN NOT NULL DEFAULT true,
  queue_order INTEGER NOT NULL DEFAULT 0,
  is_bookmarked BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'not_started',
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_chapters_doc ON public.chapters(document_id, chapter_number);
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View own chapters" ON public.chapters FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Insert own chapters" ON public.chapters FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Update own chapters" ON public.chapters FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Delete own chapters" ON public.chapters FOR DELETE USING (auth.uid() = user_id);

-- Per-chapter reading sessions
CREATE TABLE public.chapter_sessions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  chapter_id UUID NOT NULL,
  user_id UUID NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  words_read INTEGER NOT NULL DEFAULT 0,
  avg_wpm INTEGER NOT NULL DEFAULT 0,
  completion_percentage NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_chsess_chapter ON public.chapter_sessions(chapter_id);
ALTER TABLE public.chapter_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View own chapter sessions" ON public.chapter_sessions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Insert own chapter sessions" ON public.chapter_sessions FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Add chapter_id to highlights for chapter-aware bookmarks
ALTER TABLE public.highlights ADD COLUMN IF NOT EXISTS chapter_id UUID;