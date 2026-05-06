// Persistence + local cache for chapters & chapter sessions.
import { create } from 'zustand';
import { supabase } from '@/integrations/supabase/client';
import type { DetectedChapter, DetectionMethod } from './chapters';

export type ChapterStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export interface Chapter {
  id: string;
  documentId: string;
  title: string;
  chapterNumber: number;
  startPosition: number;
  endPosition: number;
  wordCount: number;
  detectionMethod: DetectionMethod;
  isInQueue: boolean;
  queueOrder: number;
  isBookmarked: boolean;
  status: ChapterStatus;
  completedAt?: number;
}

interface ChaptersState {
  /** Map: documentId -> chapters in chapterNumber order. */
  byDoc: Record<string, Chapter[]>;
  set: (docId: string, chapters: Chapter[]) => void;
  patch: (docId: string, chapterId: string, patch: Partial<Chapter>) => void;
}

export const useChaptersStore = create<ChaptersState>((set) => ({
  byDoc: {},
  set: (docId, chapters) => set(s => ({ byDoc: { ...s.byDoc, [docId]: chapters } })),
  patch: (docId, chapterId, patch) => set(s => ({
    byDoc: {
      ...s.byDoc,
      [docId]: (s.byDoc[docId] ?? []).map(c => c.id === chapterId ? { ...c, ...patch } : c),
    },
  })),
}));

function rowToChapter(r: any): Chapter {
  return {
    id: r.id,
    documentId: r.document_id,
    title: r.title,
    chapterNumber: r.chapter_number,
    startPosition: r.start_position,
    endPosition: r.end_position,
    wordCount: r.word_count,
    detectionMethod: r.detection_method,
    isInQueue: r.is_in_queue,
    queueOrder: r.queue_order,
    isBookmarked: r.is_bookmarked,
    status: r.status,
    completedAt: r.completed_at ? new Date(r.completed_at).getTime() : undefined,
  };
}

export const chaptersCloud = {
  /** Insert detected chapters for a freshly imported document. */
  async insertDetected(
    userId: string,
    documentId: string,
    detected: DetectedChapter[],
    method: DetectionMethod,
    totalWords: number,
  ): Promise<Chapter[]> {
    if (detected.length === 0) return [];
    const rows = detected.map((c, i) => {
      const start = c.startPosition;
      const end = i + 1 < detected.length ? detected[i + 1].startPosition : totalWords;
      return {
        document_id: documentId,
        user_id: userId,
        title: c.title,
        chapter_number: i + 1,
        start_position: start,
        end_position: end,
        word_count: Math.max(0, end - start),
        detection_method: method,
        queue_order: i,
        is_in_queue: true,
        is_bookmarked: false,
        status: 'not_started' as const,
      };
    });
    const { data, error } = await supabase.from('chapters').insert(rows).select();
    if (error) throw error;
    return (data ?? []).map(rowToChapter).sort((a, b) => a.chapterNumber - b.chapterNumber);
  },

  async load(documentId: string): Promise<Chapter[]> {
    const { data } = await supabase.from('chapters').select('*').eq('document_id', documentId).order('chapter_number');
    return (data ?? []).map(rowToChapter);
  },

  async update(chapterId: string, patch: Partial<Chapter>): Promise<void> {
    const map: Record<string, any> = {
      title: 'title', chapterNumber: 'chapter_number', isInQueue: 'is_in_queue', queueOrder: 'queue_order',
      isBookmarked: 'is_bookmarked', status: 'status', completedAt: 'completed_at',
      startPosition: 'start_position', endPosition: 'end_position', wordCount: 'word_count',
    };
    const row: any = {};
    for (const [k, v] of Object.entries(patch)) {
      if (map[k]) row[map[k]] = k === 'completedAt' && v ? new Date(v as number).toISOString() : v;
    }
    if (Object.keys(row).length === 0) return;
    await supabase.from('chapters').update(row).eq('id', chapterId);
  },

  async deleteMany(chapterIds: string[]): Promise<void> {
    if (chapterIds.length === 0) return;
    await supabase.from('chapters').delete().in('id', chapterIds);
  },

  async recordSession(s: {
    chapterId: string; userId: string; startedAt: number; endedAt: number;
    wordsRead: number; avgWpm: number; completionPercentage: number;
  }) {
    await supabase.from('chapter_sessions').insert({
      chapter_id: s.chapterId, user_id: s.userId,
      started_at: new Date(s.startedAt).toISOString(),
      ended_at: new Date(s.endedAt).toISOString(),
      words_read: s.wordsRead, avg_wpm: s.avgWpm,
      completion_percentage: s.completionPercentage,
    });
  },
};

/** Find the chapter containing a given word index. */
export function chapterAt(chapters: Chapter[], wordIndex: number): Chapter | undefined {
  for (let i = chapters.length - 1; i >= 0; i--) {
    if (wordIndex >= chapters[i].startPosition) return chapters[i];
  }
  return chapters[0];
}

/** Smart minutes formatting "~14 min" / "~1h 20min". */
export function fmtTime(words: number, wpm: number): string {
  const mins = Math.max(1, Math.round(words / Math.max(60, wpm)));
  if (mins < 60) return `~${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `~${h}h` : `~${h}h ${m}min`;
}
