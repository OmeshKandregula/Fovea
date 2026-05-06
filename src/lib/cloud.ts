import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useStore } from './store';

const todayKey = () => new Date().toISOString().slice(0, 10);

/** Hydrate the local Zustand store from Cloud once auth is ready. */
export function useCloudHydrate(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const [docsRes, sessRes, streakRes, profRes] = await Promise.all([
        supabase.from('documents').select('*').order('last_read_at', { ascending: false, nullsFirst: false }),
        supabase.from('reading_sessions').select('*').order('started_at', { ascending: false }).limit(200),
        supabase.from('streak_history').select('*'),
        supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
      ]);
      if (cancelled) return;
      const docs = (docsRes.data ?? []).map(d => ({
        id: d.id, title: d.title, author: d.author ?? undefined,
        text: (d as any).cleaned_content ?? d.content ?? '', wordCount: d.word_count, position: d.position,
        createdAt: new Date(d.created_at).getTime(),
        lastReadAt: d.last_read_at ? new Date(d.last_read_at).getTime() : undefined,
        storagePath: d.storage_path ?? undefined,
        format: d.format,
        coverUrl: (d as any).cover_url ?? undefined,
        sourceUrl: (d as any).source_url ?? undefined,
      }));
      const sessions = (sessRes.data ?? []).map(s => ({
        id: s.id, documentId: s.document_id ?? '',
        startedAt: new Date(s.started_at).getTime(),
        endedAt: new Date(s.ended_at).getTime(),
        wordsRead: s.words_read, wpm: s.avg_wpm,
      }));
      const history: Record<string, number> = {};
      (streakRes.data ?? []).forEach(r => { history[r.date] = r.words_read; });
      useStore.setState({
        documents: docs as any,
        sessions,
        streak: {
          count: profRes.data?.streak_count ?? 0,
          freezes: profRes.data?.streak_freezes ?? 1,
          lastReadDate: profRes.data?.last_read_date ?? undefined,
          history,
        },
      });
    })();
    return () => { cancelled = true; };
  }, [userId]);
}

export const cloud = {
  async addDocument(userId: string, d: { title: string; author?: string; text: string; format?: string; storagePath?: string; coverUrl?: string; sourceUrl?: string; cleanedContent?: string }) {
    const wordCount = (d.cleanedContent ?? d.text).trim().split(/\s+/).filter(Boolean).length;
    const { data, error } = await supabase.from('documents').insert({
      user_id: userId, title: d.title, author: d.author, content: d.text,
      cleaned_content: d.cleanedContent ?? null,
      cover_url: d.coverUrl ?? null, source_url: d.sourceUrl ?? null,
      format: d.format ?? 'text', storage_path: d.storagePath, word_count: wordCount,
    } as any).select().single();
    if (error) throw error;
    return data;
  },
  async setCleaned(id: string, cleaned: string) {
    const wordCount = cleaned.trim().split(/\s+/).filter(Boolean).length;
    await supabase.from('documents').update({ cleaned_content: cleaned, word_count: wordCount } as any).eq('id', id);
  },
  async replaceDocumentContent(id: string, raw: string, cleaned: string) {
    const wordCount = cleaned.trim().split(/\s+/).filter(Boolean).length;
    await supabase.from('documents').update({ content: raw, cleaned_content: cleaned, word_count: wordCount } as any).eq('id', id);
  },
  async deleteDocument(id: string) {
    await supabase.from('documents').delete().eq('id', id);
  },
  async updatePosition(id: string, position: number) {
    await supabase.from('documents').update({ position, last_read_at: new Date().toISOString() }).eq('id', id);
  },
  async recordSession(userId: string, s: { documentId: string; startedAt: number; endedAt: number; wordsRead: number; wpm: number }) {
    await supabase.from('reading_sessions').insert({
      user_id: userId, document_id: s.documentId,
      started_at: new Date(s.startedAt).toISOString(),
      ended_at: new Date(s.endedAt).toISOString(),
      words_read: s.wordsRead, avg_wpm: s.wpm,
    });
    // upsert streak day
    const day = todayKey();
    const { data: existing } = await supabase.from('streak_history')
      .select('*').eq('user_id', userId).eq('date', day).maybeSingle();
    if (existing) {
      await supabase.from('streak_history').update({ words_read: existing.words_read + s.wordsRead }).eq('id', existing.id);
    } else {
      await supabase.from('streak_history').insert({ user_id: userId, date: day, words_read: s.wordsRead });
      // bump streak in profile
      const { data: prof } = await supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle();
      if (prof) {
        let count = prof.streak_count, freezes = prof.streak_freezes;
        if (prof.last_read_date) {
          const diff = Math.floor((new Date(day).getTime() - new Date(prof.last_read_date).getTime()) / 86400000);
          if (diff === 1) count += 1;
          else if (diff > 1) {
            if (freezes > 0) { freezes -= 1; count += 1; } else count = 1;
          }
        } else count = 1;
        await supabase.from('profiles').update({ streak_count: count, streak_freezes: freezes, last_read_date: day }).eq('user_id', userId);
      }
    }
  },
};
