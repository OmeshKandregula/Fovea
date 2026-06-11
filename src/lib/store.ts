import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Document = {
  id: string;
  title: string;
  author?: string;
  text: string;
  wordCount: number;
  position: number;
  createdAt: number;
  lastReadAt?: number;
  storagePath?: string;
  format?: string;
  coverUrl?: string;
  sourceUrl?: string;
};

export type SessionRecord = {
  id: string;
  documentId: string;
  startedAt: number;
  endedAt: number;
  wordsRead: number;
  wpm: number;
};

export type Settings = {
  wpm: number;
  chunkSize: 1 | 2 | 3;
  fontSize: 'S' | 'M' | 'L' | 'XL';
  fontFamily: 'sans' | 'serif' | 'dyslexic';
  letterSpacing: number; // em, applied via inline style
  theme: 'light' | 'dark';
  lowStim: boolean;
  speedRamp: boolean;
  // Cleaning
  autoClean: boolean;
  showCleanSummary: boolean;
  stripBibliography: boolean;
  stripFootnotes: boolean;
  // TTS
  voiceover: boolean;
  voiceMode: 'word' | 'sentence';
  voiceURI?: string;
  voicePitch: number;
  voiceVolume: number;
  voiceRateBoost: number;
  // Ambient
  ambient: 'off' | 'brown' | 'pink' | 'rain' | 'cafe';
  ambientVolume: number;
  // Post-session
  showSummary: boolean;
  showQuiz: boolean;
};

type State = {
  documents: Document[];
  sessions: SessionRecord[];
  settings: Settings;
  streak: { count: number; freezes: number; lastReadDate?: string; history: Record<string, number> };
  addDocument: (d: Omit<Document, 'id' | 'createdAt' | 'position' | 'wordCount'>) => string;
  deleteDocument: (id: string) => void;
  updatePosition: (id: string, position: number) => void;
  recordSession: (s: Omit<SessionRecord, 'id'>) => void;
  setSettings: (s: Partial<Settings>) => void;
};


// Migrate data from the old FocusFlow store key BEFORE the store is created —
// persist hydrates synchronously on create, so a key copied after hydration
// never loads and gets overwritten by the first set().
try {
  if (!localStorage.getItem('fovea-store')) {
    const old = localStorage.getItem('focusflow-store');
    if (old) { localStorage.setItem('fovea-store', old); localStorage.removeItem('focusflow-store'); }
  }
} catch { /* ignore */ }

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      documents: [],
      sessions: [],
      settings: {
        wpm: 300, chunkSize: 1, fontSize: 'L', fontFamily: 'sans', letterSpacing: -0.03,
        theme: 'dark', lowStim: false, speedRamp: false,
        autoClean: true, showCleanSummary: true,
        stripBibliography: true, stripFootnotes: true,
        voiceover: false, voiceMode: 'sentence',
        voicePitch: 1, voiceVolume: 0.8, voiceRateBoost: 0,
        ambient: 'off', ambientVolume: 0.4,
        showSummary: true, showQuiz: true,
      },
      streak: { count: 0, freezes: 1, history: {} },
      addDocument: (d) => {
        const id = crypto.randomUUID();
        const wordCount = d.text.trim().split(/\s+/).filter(Boolean).length;
        set((s) => ({ documents: [{ ...d, id, wordCount, position: 0, createdAt: Date.now() }, ...s.documents] }));
        return id;
      },
      deleteDocument: (id) => set((s) => ({ documents: s.documents.filter(d => d.id !== id) })),
      updatePosition: (id, position) => set((s) => ({
        documents: s.documents.map(d => d.id === id ? { ...d, position, lastReadAt: Date.now() } : d),
      })),
      recordSession: (sess) => {
        const id = crypto.randomUUID();
        const today = new Date().toISOString().slice(0, 10);
        set((s) => {
          const history = { ...s.streak.history };
          history[today] = (history[today] || 0) + sess.wordsRead;
          // streak update
          let { count, freezes, lastReadDate } = s.streak;
          if (lastReadDate !== today) {
            if (lastReadDate) {
              const diffDays = Math.floor((new Date(today).getTime() - new Date(lastReadDate).getTime()) / 86400000);
              if (diffDays === 1) count += 1;
              else if (diffDays > 1) {
                if (freezes > 0) { freezes -= 1; count += 1; } else count = 1;
              }
            } else count = 1;
            lastReadDate = today;
          }
          return {
            sessions: [{ ...sess, id }, ...s.sessions].slice(0, 500),
            streak: { count, freezes, lastReadDate, history },
          };
        });
      },
      setSettings: (s) => set((state) => ({ settings: { ...state.settings, ...s } })),
    }),
    { name: 'fovea-store' }
  )
);

export const fontSizePx = (s: Settings['fontSize']) =>
  ({ S: 'text-4xl md:text-5xl', M: 'text-5xl md:text-6xl', L: 'text-6xl md:text-7xl', XL: 'text-7xl md:text-8xl' }[s]);

export const fontFamilyClass = (f: Settings['fontFamily']) =>
  ({ sans: 'font-reading', serif: 'font-serif-reading', dyslexic: 'font-mono' }[f]);
