// Chapter sidebar (desktop) + bottom drawer (mobile).
// Overlays the reader without pausing it. Click a chapter to seek.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Menu, Star, CheckCircle2, SkipForward, Bookmark, X, ListChecks, Clock } from 'lucide-react';
import { Chapter, chaptersCloud, fmtTime, chapterLabel, useChaptersStore } from '@/lib/chaptersCloud';
import { useStore } from '@/lib/store';

const EMPTY_CHAPTERS: Chapter[] = [];

interface Props {
  documentId: string;
  documentTitle: string;
  /** current word index */
  position: number;
  /** total words in doc */
  totalWords: number;
  /** average WPM */
  wpm: number;
  /** seek the reader to this word index (does not pause) */
  onSeek: (wordIndex: number) => void;
}

export function ChapterDrawer({ documentId, documentTitle, position, totalWords, wpm, onSeek }: Props) {
  const chaptersForDoc = useChaptersStore(s => s.byDoc[documentId]);
  const chapters = chaptersForDoc ?? EMPTY_CHAPTERS;
  const patchLocal = useChaptersStore(s => s.patch);
  const setLocal = useChaptersStore(s => s.set);
  const [open, setOpen] = useState(false);
  const [queueMode, setQueueMode] = useState(false);
  const [pendingJump, setPendingJump] = useState<Chapter | null>(null);

  // load on mount if not cached
  useEffect(() => {
    if (chapters.length === 0) {
      chaptersCloud.load(documentId).then(rows => { if (rows.length) setLocal(documentId, rows); });
    }
  }, [documentId]);

  // Keyboard: 'C' toggles
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyC' && !e.metaKey && !e.ctrlKey) {
        const t = e.target as HTMLElement;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        setOpen(o => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const currentChapter = useMemo(() => {
    let c: Chapter | undefined;
    for (let i = chapters.length - 1; i >= 0; i--) {
      if (position >= chapters[i].startPosition) { c = chapters[i]; break; }
    }
    return c;
  }, [chapters, position]);

  const chapterProgress = (c: Chapter): number => {
    if (position <= c.startPosition) return 0;
    if (position >= c.endPosition) return 1;
    return (position - c.startPosition) / Math.max(1, c.endPosition - c.startPosition);
  };

  const overall = totalWords ? Math.round((position / totalWords) * 100) : 0;
  const wordsLeft = Math.max(0, totalWords - position);

  const updateChapter = async (id: string, patch: Partial<Chapter>) => {
    patchLocal(documentId, id, patch);
    await chaptersCloud.update(id, patch);
  };

  const handleSelect = (c: Chapter) => {
    onSeek(c.startPosition);
    setOpen(false);
  };

  const confirmJump = () => {
    if (pendingJump) {
      onSeek(pendingJump.startPosition);
      setPendingJump(null);
      setOpen(false);
    }
  };

  const inQueueCount = chapters.filter(c => c.isInQueue).length;
  const hasChapters = chapters.length > 0;

  return (
    <>
      <button
        type="button"
        onPointerDown={(e) => { e.stopPropagation(); }}
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        title="Chapters (C)"
        className="text-text-2 hover:text-text-1 transition-colors p-2 rounded-full inline-flex items-center gap-2 cursor-pointer">
        <Menu className="w-4 h-4" />
        <span className="font-mono text-[10px] tracking-[0.25em] uppercase hidden sm:inline">
          {hasChapters ? (currentChapter ? `Ch ${chapterLabel(currentChapter)}` : 'Chapters') : 'Chapters'}
        </span>
      </button>

      {open && createPortal(
        <>
          <div
            className="fixed inset-0 z-[80] bg-background/60 backdrop-blur-[2px] animate-in fade-in"
            onClick={() => setOpen(false)}
          />
          <aside
            role="dialog" aria-label="Chapters"
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[90] border-hairline animate-in slide-in-from-left flex flex-col bottom-0 left-0 right-0 max-h-[75vh] rounded-t-2xl border-t md:top-0 md:bottom-0 md:right-auto md:w-[360px] md:max-h-none md:h-screen md:rounded-none md:border-t-0 md:border-r"
            style={{ background: 'hsl(240 12% 7%)' }}>

            {/* Mobile drag handle */}
            <div className="md:hidden flex justify-center pt-2 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-foreground/20" />
            </div>

            {/* Header */}
            <header className="px-5 pt-4 pb-4 border-b border-hairline shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[9px] tracking-[0.3em] uppercase text-text-3 mb-1">Reading</div>
                  <div className="font-display text-base font-medium text-text-1 truncate">{documentTitle}</div>
                </div>
                <button onClick={() => setOpen(false)} className="text-text-3 hover:text-text-1 p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2 text-[11px] text-text-2 font-mono">
                <span>Ch {currentChapter ? chapterLabel(currentChapter) : '—'} of {chapters.length}</span>
                <span className="text-text-3">·</span>
                <span>{overall}% complete</span>
              </div>
              <div className="mt-2 h-[2px] bg-foreground/[0.06] rounded overflow-hidden">
                <div className="h-full transition-[width] duration-300"
                  style={{ width: `${overall}%`, background: 'hsl(var(--accent))', boxShadow: '0 0 8px hsl(var(--accent) / 0.4)' }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-text-3 font-mono">
                <span className="inline-flex items-center gap-1.5"><Clock className="w-3 h-3" /> {fmtTime(wordsLeft, wpm)} left</span>
                <button
                  onClick={() => setQueueMode(q => !q)}
                  className={`inline-flex items-center gap-1 transition-colors ${queueMode ? 'text-accent' : 'hover:text-text-1'}`}>
                  <ListChecks className="w-3 h-3" />
                  {queueMode ? `${inQueueCount} of ${chapters.length}` : 'Custom queue'}
                </button>
              </div>
            </header>

            {/* List */}
            <div className="flex-1 overflow-y-auto md:max-h-none" style={{ maxHeight: 'calc(75vh - 140px)' }}>
              {chapters.length === 0 ? (
                <div className="px-5 py-12 text-center text-text-3 text-sm">
                  No chapters detected for this document.
                </div>
              ) : (
              <ul>
                {chapters.map(c => {
                  const isCurrent = currentChapter?.id === c.id;
                  const prog = chapterProgress(c);
                  const finished = c.status === 'completed' || prog >= 0.99;
                  const skipped = c.status === 'skipped';
                  const time = fmtTime(c.wordCount, wpm);
                  return (
                    <li key={c.id}>
                      <div
                        className={`relative w-full text-left px-5 py-4 border-b border-hairline transition-colors flex items-start gap-3 ${isCurrent ? 'bg-accent/[0.04]' : 'hover:bg-foreground/[0.02]'} ${finished ? 'opacity-60' : ''} ${skipped ? 'opacity-50' : ''}`}>
                        {/* Queue checkbox */}
                        {queueMode && (
                          <button
                            onClick={(e) => { e.stopPropagation(); updateChapter(c.id, { isInQueue: !c.isInQueue }); }}
                            className="mt-0.5 w-4 h-4 rounded border grid place-items-center"
                            style={{
                              borderColor: c.isInQueue ? 'hsl(var(--accent))' : 'hsl(var(--foreground) / 0.2)',
                              background: c.isInQueue ? 'hsl(var(--accent))' : 'transparent',
                            }}>
                            {c.isInQueue && <CheckCircle2 className="w-3 h-3 text-background" />}
                          </button>
                        )}

                        <button onClick={() => handleSelect(c)} className="flex-1 min-w-0 text-left">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-text-3 tracking-wider tabular-nums w-8 text-right">
                              {chapterLabel(c)}
                            </span>
                            <span className={`text-[13px] leading-snug line-clamp-2 ${isCurrent ? 'text-text-1' : 'text-text-2'} ${finished ? 'line-through decoration-foreground/20' : ''}`}>
                              {c.title}
                            </span>
                          </div>
                          <div className="mt-1 ml-8 flex items-center gap-2 font-mono text-[10px] text-text-3 tracking-wider">
                            <span>{time}</span>
                            {finished && <CheckCircle2 className="w-3 h-3 text-success" />}
                            {skipped && <SkipForward className="w-3 h-3" />}
                            {isCurrent && !finished && <span className="text-accent">{Math.round(prog * 100)}%</span>}
                          </div>
                          {/* Progress bar */}
                          {!finished && prog > 0 && (
                            <div className="ml-8 mt-1.5 h-[2px] rounded bg-foreground/[0.06] overflow-hidden">
                              <div className="h-full" style={{ width: `${prog * 100}%`, background: 'hsl(var(--accent))' }} />
                            </div>
                          )}
                        </button>

                        {/* Bookmark star */}
                        <button
                          onClick={(e) => { e.stopPropagation(); updateChapter(c.id, { isBookmarked: !c.isBookmarked }); }}
                          title="Bookmark this chapter"
                          className={`p-1 transition-colors ${c.isBookmarked ? 'text-accent' : 'text-text-3 hover:text-text-2'}`}>
                          <Star className="w-3.5 h-3.5" fill={c.isBookmarked ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              )}
            </div>
          </aside>

          {/* Tooltip-style jump confirmation */}
          {pendingJump && (
            <div
              className="fixed z-[60] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-hairline backdrop-blur-xl px-5 py-4 max-w-xs animate-fade-up"
              style={{ background: 'hsl(var(--surface) / 0.95)', boxShadow: 'var(--shadow-soft)' }}>
              <div className="font-mono text-[10px] tracking-[0.25em] uppercase text-accent mb-1.5">Confirm jump</div>
              <div className="text-[13px] text-text-1 leading-snug">
                Jump to <span className="text-accent">Chapter {chapterLabel(pendingJump)}</span>?
                You're {Math.round(chapterProgress(currentChapter!) * 100)}% through Chapter {currentChapter ? chapterLabel(currentChapter) : ''}.
              </div>
              <div className="flex gap-2 mt-3">
                <button onClick={() => setPendingJump(null)}
                  className="flex-1 px-3 py-2 rounded-full border border-hairline text-text-2 text-xs hover:text-text-1">Stay</button>
                <button onClick={confirmJump}
                  className="flex-1 px-3 py-2 rounded-full text-xs"
                  style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>Jump</button>
              </div>
            </div>
          )}
        </>,
        document.body
      )}
    </>
  );
}

/** Find the next in-queue chapter after current. Returns null if at the end. */
export function nextQueuedChapter(chapters: Chapter[], currentId?: string): Chapter | null {
  if (chapters.length === 0) return null;
  const idx = currentId ? chapters.findIndex(c => c.id === currentId) : -1;
  for (let i = idx + 1; i < chapters.length; i++) {
    if (chapters[i].isInQueue) return chapters[i];
  }
  return null;
}
