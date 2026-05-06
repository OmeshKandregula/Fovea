// Pipeline: rule-clean -> (optional) AI clean -> save to cloud -> detect chapters.
import { supabase } from '@/integrations/supabase/client';
import { ruleClean, countWords, CleanOptions } from './clean';
import { cloud } from './cloud';
import { useStore, type Document } from './store';
import { toast } from 'sonner';
import { fromOffsets, detectPdfChapters, splitEqual, singleChapter, isPoorChapterSplit, type DetectionResult } from './chapters';
import { reanchorChapters } from './chapterAnchor';
import { detectChaptersFromText } from './textChapters';
import { chaptersCloud, useChaptersStore } from './chaptersCloud';
import { usePendingImports } from './pendingImports';
import type { PdfLine } from './pdf';

export interface ImportInput {
  title: string;
  author?: string;
  text: string;
  format?: string;
  storagePath?: string;
  coverUrl?: string;
  sourceUrl?: string;
  /** Optional detection hints from the importer. */
  detect?:
    | { kind: 'epub'; chapters: { title: string; wordOffset: number }[] }
    | { kind: 'html'; sections: { title: string; level: 2 | 3; wordOffset: number }[] }
    | { kind: 'pdf'; lines: PdfLine[] };
  /** Pending-import id so we can show a placeholder card while this runs. */
  pendingId?: string;
}

export async function importDocument(userId: string, input: ImportInput): Promise<Document> {
  const pid = input.pendingId;
  const pend = usePendingImports.getState();
  const updateP = (patch: Partial<{ stage: any; progress: number; message: string }>) => {
    if (pid) pend.update(pid, patch as any);
  };
  const settings = useStore.getState().settings;
  const opts: CleanOptions = {
    stripBibliography: settings.stripBibliography,
    stripFootnotes: settings.stripFootnotes,
  };

  updateP({ stage: 'extracting', progress: 25, message: 'Cleaning text…' });
  const ruled = ruleClean(input.text, opts);
  let finalText = ruled.text;
  let aiRemoved = 0;

  if (settings.autoClean && countWords(ruled.text) >= 500) {
    try {
      updateP({ stage: 'cleaning', progress: 45, message: 'AI cleaning…' });
      toast.info('AI is cleaning your document…');
      const { data, error } = await supabase.functions.invoke('clean-text', {
        body: { text: ruled.text },
      });
      if (error) throw error;
      if (data?.cleaned) {
        aiRemoved = Math.max(0, countWords(ruled.text) - countWords(data.cleaned));
        finalText = data.cleaned;
      }
    } catch (e: any) {
      console.warn('AI cleaning failed; using rule-cleaned text', e);
      toast.warning('Skipped AI cleanup (using rule-based only)');
    }
  }

  updateP({ stage: 'finalizing', progress: 75, message: 'Saving…' });
  const inserted = await cloud.addDocument(userId, {
    title: input.title,
    author: input.author,
    text: input.text,
    cleanedContent: finalText,
    format: input.format ?? 'text',
    storagePath: input.storagePath,
    coverUrl: input.coverUrl,
    sourceUrl: input.sourceUrl,
  });

  const doc: Document = {
    id: inserted.id,
    title: inserted.title,
    author: inserted.author ?? undefined,
    text: finalText,
    wordCount: inserted.word_count,
    position: 0,
    createdAt: new Date(inserted.created_at).getTime(),
    storagePath: inserted.storage_path ?? undefined,
    format: inserted.format,
    coverUrl: (inserted as any).cover_url ?? undefined,
    sourceUrl: (inserted as any).source_url ?? undefined,
  };
  useStore.setState(s => ({ documents: [doc, ...s.documents] }));
  updateP({ stage: 'detecting', progress: 88, message: 'Detecting chapters…' });

  // ---- Chapter detection ----
  try {
    const totalWords = doc.wordCount;
    let result: DetectionResult;
    if (input.detect?.kind === 'epub' && input.detect.chapters.length > 1) {
      result = fromOffsets(input.detect.chapters, 'epub_native');
    } else if (input.detect?.kind === 'html' && input.detect.sections.length > 0) {
      result = fromOffsets(input.detect.sections, 'html_heading');
    } else if (input.detect?.kind === 'pdf') {
      result = detectPdfChapters(input.detect.lines, finalText);
    } else if (totalWords < 1500) {
      result = singleChapter(doc.title);
    } else {
      result = detectChaptersFromText(finalText) ?? splitEqual(finalText);
    }
    // Re-anchor chapter offsets against the final cleaned text so positions
    // stay accurate after whitespace normalization & boilerplate removal.
    const anchored = reanchorChapters(result.chapters, finalText);
    let finalDetection: DetectionResult = isPoorChapterSplit(anchored, totalWords) && totalWords >= 1500
      ? (detectChaptersFromText(finalText) ?? splitEqual(finalText))
      : { ...result, chapters: anchored };
    // If EPUB native gave us only a couple sections but the body has clear
    // "Part I/Chapter N" headings, prefer the text-based detection.
    if (finalDetection.chapters.length <= 2 && totalWords >= 4000) {
      const fromText = detectChaptersFromText(finalText);
      if (fromText && fromText.chapters.length > finalDetection.chapters.length) finalDetection = fromText;
    }
    const inserted = await chaptersCloud.insertDetected(userId, doc.id, finalDetection.chapters, finalDetection.method, totalWords);
    useChaptersStore.getState().set(doc.id, inserted);
    if (finalDetection.method === 'pdf_heuristic') {
      toast.success(`We found ${inserted.length} chapters automatically.`);
    } else if (finalDetection.method === 'pdf_split') {
      toast.message('We split this into sections — chapters weren\'t detected.');
    } else if (finalDetection.method === 'epub_native') {
      toast.success(`Loaded ${inserted.length} chapters from EPUB.`);
    } else if (finalDetection.method === 'html_heading' && inserted.length > 1) {
      toast.success(`Found ${inserted.length} sections.`);
    }
  } catch (e) {
    console.warn('Chapter detection failed', e);
  }

  if (settings.showCleanSummary) {
    const total = ruled.removedWords + aiRemoved;
    if (total > 0) toast.success(`Cleaned ${total.toLocaleString()} words of boilerplate.`);
  }
  updateP({ progress: 100 });
  if (pid) setTimeout(() => usePendingImports.getState().finish(pid), 400);
  return doc;
}
