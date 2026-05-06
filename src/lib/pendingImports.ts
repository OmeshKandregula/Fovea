// Tracks in-flight imports so the Library can show placeholder cards/rows
// with a status + percentage while a file/article is being processed.
import { create } from 'zustand';

export type ImportStage = 'uploading' | 'extracting' | 'cleaning' | 'detecting' | 'finalizing' | 'failed';

export interface PendingImport {
  id: string;
  title: string;
  kind: 'pdf' | 'epub' | 'txt' | 'article' | 'paste';
  stage: ImportStage;
  /** 0–100 */
  progress: number;
  message?: string;
  startedAt: number;
}

interface State {
  items: Record<string, PendingImport>;
  start: (p: Omit<PendingImport, 'startedAt' | 'progress' | 'stage'> & { stage?: ImportStage; progress?: number }) => void;
  update: (id: string, patch: Partial<PendingImport>) => void;
  finish: (id: string) => void;
}

export const usePendingImports = create<State>((set) => ({
  items: {},
  start: (p) => set((s) => ({
    items: {
      ...s.items,
      [p.id]: {
        id: p.id,
        title: p.title,
        kind: p.kind,
        stage: p.stage ?? 'uploading',
        progress: p.progress ?? 5,
        message: p.message,
        startedAt: Date.now(),
      },
    },
  })),
  update: (id, patch) => set((s) => {
    const cur = s.items[id];
    if (!cur) return s;
    return { items: { ...s.items, [id]: { ...cur, ...patch } } };
  }),
  finish: (id) => set((s) => {
    const next = { ...s.items };
    delete next[id];
    return { items: next };
  }),
}));

export const stageLabel: Record<ImportStage, string> = {
  uploading: 'Uploading',
  extracting: 'Extracting text',
  cleaning: 'AI cleaning',
  detecting: 'Detecting chapters',
  finalizing: 'Finalizing',
  failed: 'Failed',
};
