import { useEffect } from "react";
import { api } from "./api";
import { useStore } from "./store";

/** Hydrate the local Zustand store from the API once auth is ready. */
export function useCloudHydrate(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const res = await api.get("/hydrate");
      if (!res.ok || cancelled) return;
      const { documents, sessions, streakHistory, profile } = await res.json();

      const docs = (documents ?? []).map((d: any) => ({
        id: d.id,
        title: d.title,
        author: d.author ?? undefined,
        text: d.cleaned_content ?? d.content ?? "",
        wordCount: d.word_count,
        position: d.position,
        createdAt: new Date(d.created_at).getTime(),
        lastReadAt: d.last_read_at ? new Date(d.last_read_at).getTime() : undefined,
        storagePath: d.storage_path ?? undefined,
        format: d.format,
        coverUrl: d.cover_url ?? undefined,
        sourceUrl: d.source_url ?? undefined,
        summary: d.summary ?? undefined,
        quiz: d.quiz ?? undefined,
      }));

      const sesses = (sessions ?? []).map((s: any) => ({
        id: s.id,
        documentId: s.document_id ?? "",
        startedAt: new Date(s.started_at).getTime(),
        endedAt: new Date(s.ended_at).getTime(),
        wordsRead: s.words_read,
        wpm: s.avg_wpm,
      }));

      const history: Record<string, number> = {};
      (streakHistory ?? []).forEach((r: any) => {
        history[String(r.date).slice(0, 10)] = r.words_read;
      });

      useStore.setState({
        documents: docs as any,
        sessions: sesses,
        streak: {
          count: profile?.streak_count ?? 0,
          freezes: profile?.streak_freezes ?? 1,
          lastReadDate: profile?.last_read_date
            ? String(profile.last_read_date).slice(0, 10)
            : undefined,
          history,
        },
      });
    })();
    return () => { cancelled = true; };
  }, [userId]);
}

export const cloud = {
  async addDocument(
    _userId: string,
    d: {
      title: string;
      author?: string;
      text: string;
      format?: string;
      storagePath?: string;
      coverUrl?: string;
      sourceUrl?: string;
      cleanedContent?: string;
    },
  ) {
    const text = d.cleanedContent ?? d.text;
    const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
    const res = await api.post("/documents", {
      title: d.title,
      author: d.author,
      text: d.text,
      cleaned_content: d.cleanedContent ?? null,
      cover_url: d.coverUrl ?? null,
      source_url: d.sourceUrl ?? null,
      format: d.format ?? "text",
      storage_path: d.storagePath ?? null,
      word_count: wordCount,
    });
    if (!res.ok) throw new Error("Failed to add document");
    return res.json();
  },

  async setCleaned(id: string, cleaned: string) {
    const word_count = cleaned.trim().split(/\s+/).filter(Boolean).length;
    await api.patch(`/documents/${id}`, { cleaned_content: cleaned, word_count });
  },

  async deleteDocument(id: string) {
    await api.delete(`/documents/${id}`);
  },

  async updatePosition(id: string, position: number) {
    await api.patch(`/documents/${id}`, {
      position,
      last_read_at: new Date().toISOString(),
    });
  },

  async updateDocument(id: string, patch: Record<string, unknown>) {
    await api.patch(`/documents/${id}`, patch);
  },

  async recordSession(
    _userId: string,
    s: {
      documentId: string;
      startedAt: number;
      endedAt: number;
      wordsRead: number;
      wpm: number;
    },
  ) {
    await api.post("/sessions", {
      document_id: s.documentId,
      started_at: new Date(s.startedAt).toISOString(),
      ended_at: new Date(s.endedAt).toISOString(),
      words_read: s.wordsRead,
      avg_wpm: s.wpm,
    });
  },
};
