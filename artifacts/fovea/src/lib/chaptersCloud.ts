// Persistence + local cache for chapters & chapter sessions.
import { create } from "zustand";
import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { db, currentUid } from "./firebase";
import type { DetectedChapter, DetectionMethod } from "./chapters";

// Stored in Firestore at users/{uid}/chapters/{id}, with a documentId field.
const chaptersCol = (uid: string) => collection(db, "users", uid, "chapters");
const chapterSessionsCol = (uid: string) => collection(db, "users", uid, "chapterSessions");

export type ChapterStatus = "not_started" | "in_progress" | "completed" | "skipped";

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
  set: (docId, chapters) =>
    set((s) => ({ byDoc: { ...s.byDoc, [docId]: chapters } })),
  patch: (docId, chapterId, patch) =>
    set((s) => ({
      byDoc: {
        ...s.byDoc,
        [docId]: (s.byDoc[docId] ?? []).map((c) =>
          c.id === chapterId ? { ...c, ...patch } : c,
        ),
      },
    })),
}));

function toChapter(id: string, r: DocumentData): Chapter {
  return {
    id,
    documentId: r.documentId,
    title: r.title,
    chapterNumber: r.chapterNumber,
    startPosition: r.startPosition,
    endPosition: r.endPosition,
    wordCount: r.wordCount,
    detectionMethod: r.detectionMethod,
    isInQueue: r.isInQueue,
    queueOrder: r.queueOrder,
    isBookmarked: r.isBookmarked,
    status: r.status,
    completedAt: r.completedAt ?? undefined,
  };
}

// Chapter fields that may be changed after creation.
const UPDATABLE: (keyof Chapter)[] = [
  "title", "chapterNumber", "isInQueue", "queueOrder", "isBookmarked",
  "status", "completedAt", "startPosition", "endPosition", "wordCount",
];

export const chaptersCloud = {
  async insertDetected(
    _userId: string,
    documentId: string,
    detected: DetectedChapter[],
    method: DetectionMethod,
    totalWords: number,
  ): Promise<Chapter[]> {
    if (detected.length === 0) return [];
    const uid = currentUid();

    const chapters: Chapter[] = detected.map((c, i) => {
      const start = c.startPosition;
      const end =
        i + 1 < detected.length ? detected[i + 1].startPosition : totalWords;
      return {
        id: doc(chaptersCol(uid)).id,
        documentId,
        title: c.title,
        chapterNumber: i + 1,
        startPosition: start,
        endPosition: end,
        wordCount: Math.max(0, end - start),
        detectionMethod: method,
        queueOrder: i,
        isInQueue: true,
        isBookmarked: false,
        status: "not_started" as const,
      };
    });

    for (let i = 0; i < chapters.length; i += 400) {
      const batch = writeBatch(db);
      chapters.slice(i, i + 400).forEach(({ id, ...data }) => {
        batch.set(doc(chaptersCol(uid), id), { ...data, completedAt: null });
      });
      await batch.commit();
    }
    return chapters;
  },

  async load(documentId: string): Promise<Chapter[]> {
    try {
      const snap = await getDocs(
        query(chaptersCol(currentUid()), where("documentId", "==", documentId)),
      );
      return snap.docs
        .map((d) => toChapter(d.id, d.data()))
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
    } catch {
      return [];
    }
  },

  async update(chapterId: string, patch: Partial<Chapter>): Promise<void> {
    const row: Record<string, unknown> = {};
    for (const key of UPDATABLE) {
      if (key in patch) row[key] = patch[key] ?? null;
    }
    if (Object.keys(row).length === 0) return;
    await updateDoc(doc(chaptersCol(currentUid()), chapterId), row);
  },

  async deleteMany(chapterIds: string[]): Promise<void> {
    if (chapterIds.length === 0) return;
    const uid = currentUid();
    for (let i = 0; i < chapterIds.length; i += 400) {
      const batch = writeBatch(db);
      chapterIds.slice(i, i + 400).forEach((id) => batch.delete(doc(chaptersCol(uid), id)));
      await batch.commit();
    }
  },

  async recordSession(s: {
    chapterId: string;
    userId: string;
    startedAt: number;
    endedAt: number;
    wordsRead: number;
    avgWpm: number;
    completionPercentage: number;
  }) {
    await setDoc(doc(chapterSessionsCol(currentUid())), {
      chapterId: s.chapterId,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      wordsRead: s.wordsRead,
      avgWpm: s.avgWpm,
      completionPercentage: s.completionPercentage,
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

const NUM_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};
const ROMAN: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
  xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20,
};

export function chapterLabel(c: Pick<Chapter, "title" | "chapterNumber">): string {
  const t = c.title.trim().toLowerCase();
  const m = t.match(
    /^(chapter|book|ch\.?)\s*(\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/,
  );
  if (m) {
    const raw = m[2];
    if (/^\d+$/.test(raw)) return String(Number(raw));
    if (NUM_WORDS[raw] != null) return String(NUM_WORDS[raw]);
    if (ROMAN[raw] != null) return String(ROMAN[raw]);
  }
  if (/^front\s*matter/.test(t)) return "—";
  if (/^introduction|^intro\b/.test(t)) return "Intro";
  if (/^prologue/.test(t)) return "Prol";
  if (/^preface/.test(t)) return "Pref";
  if (/^foreword/.test(t)) return "Fwd";
  if (/^epilogue/.test(t)) return "Epi";
  if (/^conclusion/.test(t)) return "End";
  if (/^acknowledg/.test(t)) return "Ack";
  if (/^appendix/.test(t)) return "App";
  return String(c.chapterNumber);
}

export function fmtTime(words: number, wpm: number): string {
  const mins = Math.max(1, Math.round(words / Math.max(60, wpm)));
  if (mins < 60) return `~${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `~${h}h` : `~${h}h ${m}min`;
}
