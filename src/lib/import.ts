// Pipeline: rule-clean -> (optional) AI clean -> save to cloud.
import { supabase } from '@/integrations/supabase/client';
import { ruleClean, countWords, CleanOptions } from './clean';
import { cloud } from './cloud';
import { useStore, type Document } from './store';
import { toast } from 'sonner';

export interface ImportInput {
  title: string;
  author?: string;
  text: string;
  format?: string;
  storagePath?: string;
  coverUrl?: string;
  sourceUrl?: string;
}

export async function importDocument(userId: string, input: ImportInput): Promise<Document> {
  const settings = useStore.getState().settings;
  const opts: CleanOptions = {
    stripBibliography: settings.stripBibliography,
    stripFootnotes: settings.stripFootnotes,
  };

  const ruled = ruleClean(input.text, opts);
  let finalText = ruled.text;
  let aiRemoved = 0;

  if (settings.autoClean && countWords(ruled.text) >= 500) {
    try {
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

  const inserted = await cloud.addDocument(userId, {
    title: input.title,
    author: input.author,
    text: input.text, // raw original kept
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

  if (settings.showCleanSummary) {
    const total = ruled.removedWords + aiRemoved;
    if (total > 0) toast.success(`Cleaned ${total.toLocaleString()} words of boilerplate.`);
  }
  return doc;
}
