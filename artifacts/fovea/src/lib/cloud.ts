// Cloud persistence in Firestore. Everything lives under users/{uid}/..., and the
// security rules only let a signed-in user read and write their own subtree.
//
//   users/{uid}                         profile: streak count, freezes, history
//   users/{uid}/documents/{id}          document metadata (title, position, …)
//   users/{uid}/documents/{id}/chunks/n document text, split into pieces
//   users/{uid}/sessions/{id}           reading sessions
//   users/{uid}/chapters/{id}           detected chapters (see chaptersCloud.ts)
import { useEffect } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
} from "firebase/firestore";
import { db, currentUid } from "./firebase";
import { useStore, type Document } from "./store";

// A Firestore document holds at most 1 MiB, so long texts are stored in pieces.
// 200k characters stays under the limit even for 4-byte characters.
const CHUNK_CHARS = 200_000;
// Covers (EPUB data URLs) larger than this are dropped to keep metadata small.
const MAX_COVER_CHARS = 300_000;
// Chunk writes per batch, keeping each commit well under Firestore's request limit.
const CHUNKS_PER_BATCH = 8;

const userDoc = (uid: string) => doc(db, "users", uid);
const documentsCol = (uid: string) => collection(db, "users", uid, "documents");
const documentRef = (uid: string, id: string) => doc(db, "users", uid, "documents", id);
const chunksCol = (ref: DocumentReference) => collection(ref, "chunks");
const sessionsCol = (uid: string) => collection(db, "users", uid, "sessions");
const chaptersCol = (uid: string) => collection(db, "users", uid, "chapters");

const todayKey = () => new Date().toISOString().slice(0, 10);
const countWords = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

function splitText(text: string): string[] {
  if (!text) return [""];
  const parts: string[] = [];
  for (let i = 0; i < text.length; i += CHUNK_CHARS) parts.push(text.slice(i, i + CHUNK_CHARS));
  return parts;
}

async function writeChunks(ref: DocumentReference, text: string, previousCount = 0): Promise<number> {
  const parts = splitText(text);
  for (let start = 0; start < parts.length; start += CHUNKS_PER_BATCH) {
    const batch = writeBatch(db);
    parts.slice(start, start + CHUNKS_PER_BATCH).forEach((t, j) => {
      const n = start + j;
      batch.set(doc(chunksCol(ref), String(n)), { n, text: t });
    });
    await batch.commit();
  }
  // Remove leftover pieces when the text got shorter.
  if (previousCount > parts.length) {
    const batch = writeBatch(db);
    for (let n = parts.length; n < previousCount; n++) batch.delete(doc(chunksCol(ref), String(n)));
    await batch.commit();
  }
  return parts.length;
}

async function readText(ref: DocumentReference): Promise<string> {
  const snap = await getDocs(chunksCol(ref));
  return snap.docs
    .map((d) => d.data() as { n: number; text: string })
    .sort((a, b) => a.n - b.n)
    .map((c) => c.text)
    .join("");
}

function toDocument(id: string, data: DocumentData, text: string): Document {
  return {
    id,
    title: data.title,
    author: data.author ?? undefined,
    text,
    wordCount: data.wordCount ?? countWords(text),
    position: data.position ?? 0,
    createdAt: data.createdAt ?? Date.now(),
    lastReadAt: data.lastReadAt ?? undefined,
    format: data.format ?? undefined,
    coverUrl: data.coverUrl ?? undefined,
    sourceUrl: data.sourceUrl ?? undefined,
  };
}

/** Load the signed-in user's library, sessions and streak into the local store. */
export function useCloudHydrate(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const [docsSnap, sessSnap, profSnap] = await Promise.all([
          getDocs(documentsCol(userId)),
          getDocs(query(sessionsCol(userId), orderBy("startedAt", "desc"), limit(200))),
          getDoc(userDoc(userId)),
        ]);
        const docs = await Promise.all(
          docsSnap.docs.map(async (d) => toDocument(d.id, d.data(), await readText(d.ref))),
        );
        if (cancelled) return;
        docs.sort(
          (a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0) || b.createdAt - a.createdAt,
        );
        const sessions = sessSnap.docs.map((s) => {
          const v = s.data();
          return {
            id: s.id,
            documentId: v.documentId ?? "",
            startedAt: v.startedAt,
            endedAt: v.endedAt,
            wordsRead: v.wordsRead,
            wpm: v.wpm,
          };
        });
        const prof = profSnap.exists() ? profSnap.data() : null;
        useStore.setState({
          documents: docs,
          sessions,
          streak: {
            count: prof?.streakCount ?? 0,
            freezes: prof?.streakFreezes ?? 1,
            lastReadDate: prof?.lastReadDate ?? undefined,
            history: prof?.history ?? {},
          },
        });
      } catch (e) {
        console.warn("Could not load your library from the cloud", e);
      }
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
      coverUrl?: string;
      sourceUrl?: string;
      cleanedContent?: string;
    },
  ): Promise<Document> {
    const uid = currentUid();
    const text = d.cleanedContent ?? d.text;
    const ref = doc(documentsCol(uid));
    // Text first, metadata last: a document only shows up once its text is saved.
    const chunkCount = await writeChunks(ref, text);
    const meta = {
      title: d.title,
      author: d.author ?? null,
      format: d.format ?? "text",
      sourceUrl: d.sourceUrl ?? null,
      coverUrl: d.coverUrl && d.coverUrl.length <= MAX_COVER_CHARS ? d.coverUrl : null,
      wordCount: countWords(text),
      position: 0,
      createdAt: Date.now(),
      lastReadAt: null,
      summary: null,
      quiz: null,
      chunkCount,
    };
    await setDoc(ref, meta);
    return toDocument(ref.id, meta, text);
  },

  async setCleaned(id: string, cleaned: string) {
    const ref = documentRef(currentUid(), id);
    const snap = await getDoc(ref);
    const chunkCount = await writeChunks(ref, cleaned, snap.data()?.chunkCount ?? 0);
    await updateDoc(ref, { wordCount: countWords(cleaned), chunkCount });
  },

  async deleteDocument(id: string) {
    const uid = currentUid();
    const ref = documentRef(uid, id);
    const [chunks, chapters] = await Promise.all([
      getDocs(chunksCol(ref)),
      getDocs(query(chaptersCol(uid), where("documentId", "==", id))),
    ]);
    const refs = [...chunks.docs, ...chapters.docs].map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
    const batch = writeBatch(db);
    batch.delete(ref);
    await batch.commit();
  },

  async updatePosition(id: string, position: number) {
    await updateDoc(documentRef(currentUid(), id), { position, lastReadAt: Date.now() });
  },

  /** Update metadata fields such as title, summary or quiz. */
  async updateDocument(id: string, patch: { title?: string; summary?: string; quiz?: unknown }) {
    await updateDoc(documentRef(currentUid(), id), patch);
  },

  /** Saved AI summary and quiz for a document, if any. */
  async getAiCache(id: string): Promise<{ summary?: string; quiz?: any }> {
    const snap = await getDoc(documentRef(currentUid(), id));
    const v = snap.data();
    return { summary: v?.summary ?? undefined, quiz: v?.quiz ?? undefined };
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
    const uid = currentUid();
    await setDoc(doc(sessionsCol(uid)), {
      documentId: s.documentId,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      wordsRead: s.wordsRead,
      wpm: s.wpm,
    });

    // Update daily history and the streak in one transaction.
    const day = todayKey();
    await runTransaction(db, async (tx) => {
      const ref = userDoc(uid);
      const snap = await tx.get(ref);
      const prof = snap.exists() ? snap.data() : {};
      const history: Record<string, number> = { ...(prof.history ?? {}) };
      history[day] = (history[day] ?? 0) + s.wordsRead;

      let count: number = prof.streakCount ?? 0;
      let freezes: number = prof.streakFreezes ?? 1;
      const last: string | null = prof.lastReadDate ?? null;
      if (last !== day) {
        if (last) {
          const diff = Math.floor((new Date(day).getTime() - new Date(last).getTime()) / 86400000);
          if (diff === 1) count += 1;
          else if (diff > 1) {
            if (freezes > 0) { freezes -= 1; count += 1; } else count = 1;
          }
        } else {
          count = 1;
        }
      }
      tx.set(ref, { history, streakCount: count, streakFreezes: freezes, lastReadDate: day }, { merge: true });
    });
  },
};
