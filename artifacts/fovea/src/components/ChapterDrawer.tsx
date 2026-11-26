// Chapter sidebar (desktop) + bottom sheet (mobile). Portalled to <body>.
// Selecting a chapter seeks the reader to its start.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ListOrdered, Star, CheckCircle2, SkipForward, X, ListChecks, Clock } from 'lucide-react';
import { Chapter, chaptersCloud, chapterLabel, useChaptersStore } from '@/lib/chaptersCloud';
import { fmtDuration, secondsBetween } from '@/lib/rsvp';
import { readerIconBtn } from '@/components/ReaderSettingsPanel';

const EMPTY_CHAPTERS: Chapter[] = [];

interface Props {
  documentId: string;
  documentTitle: string;
  /** current word index */
  position: number;
  /** total words in doc */
  totalWords: number;
  /** reading WPM */
  wpm: number;
  /** Prefix sums of word weights (see weightPrefix) for accurate time estimates. */
  prefix?: Float64Array;
  /** seek the reader to this chapter start (word index) */
  onSeek: (wordIndex: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Extra classes for the trigger button (e.g. to hide it on small screens). */
  triggerClassName?: string;
}

export function ChapterDrawer({ documentId, documentTitle, position, totalWords, wpm, prefix, onSeek, open, onOpenChange, triggerClassName = '' }: Props) {
  const chaptersForDoc = useChaptersStore(s => s.byDoc[documentId]);
  const rawChapters = chaptersForDoc ?? EMPTY_CHAPTERS;
  const chapters = useMemo(
    () => rawChapters.slice().sort((a, b) => a.startPosition - b.startPosition),
    [rawChapters],
  );
  const patchLocal = useChaptersStore(s => s.patch);
  const [queueMode, setQueueMode] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const currentRowRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus({ preventScroll: true });
    currentRowRef.current?.scrollIntoView({ block: 'center' });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onOpenChange(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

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

  const secs = (from: number, to: number) => prefix
    ? secondsBetween(prefix, from, to, wpm)
    : (Math.max(0, to - from) / Math.max(60, wpm)) * 60;

  const overall = totalWords ? Math.min(100, Math.round((position / totalWords) * 100)) : 0;
  const secondsLeft = secs(Math.min(position, totalWords), totalWords);

  const updateChapter = async (id: string, patch: Partial<Chapter>) => {
    patchLocal(documentId, id, patch);
    await chaptersCloud.update(id, patch).catch(() => {});
  };

  const handleSelect = (c: Chapter) => {
    onSeek(c.startPosition);
    onOpenChange(false);
  };

  const inQueueCount = chapters.filter(c => c.isInQueue).length;
  const hasChapters = chapters.length > 0;
  const label = hasChapters ? (currentChapter ? `Ch ${chapterLabel(currentChapter)}` : 'Chapters') : 'Chapters';

  return (
    <>
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        title="Chapters (C)"
        aria-label="Chapters"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`${readerIconBtn} xl:w-auto xl:px-3 xl:gap-2 ${open ? 'text-accent bg-accent/10' : 'text-text-2 hover:text-text-1 hover:bg-foreground/[0.06]'} ${triggerClassName}`}>
        <ListOrdered className="w-[18px] h-[18px]" />
        <span className="hidden xl:inline font-mono text-[11px] tracking-[0.16em] uppercase whitespace-nowrap">{label}</span>
      </button>

      {open && createPortal(
        <>
          <div
            className="fixed inset-0 z-[80] bg-background/60 backdrop-blur-[2px] animate-in fade-in"
            onClick={() => onOpenChange(false)}
            aria-hidden
          />
          <aside
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Chapters"
            className="fixed z-[90] outline-none flex flex-col border-hairline-2 animate-in slide-in-from-bottom md:slide-in-from-left
              inset-x-0 bottom-0 max-h-[80dvh] rounded-t-2xl border-t
              md:inset-x-auto md:left-0 md:top-0 md:bottom-0 md:w-[360px] md:max-h-none md:h-[100dvh] md:rounded-none md:border-t-0 md:border-r"
            style={{ background: 'hsl(var(--surface))' }}>

            {/* Mobile drag handle */}
            <div className="md:hidden flex justify-center pt-2 pb-1 shrink-0" aria-hidden>
              <div className="w-10 h-1 rounded-full bg-foreground/20" />
            </div>

            {/* Header */}
            <header className="px-5 pt-3 md:pt-5 pb-4 border-b border-hairline shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] tracking-[0.24em] uppercase text-text-3 mb-1">Chapters</div>
                  <div className="font-display text-base font-medium text-text-1 truncate">{documentTitle}</div>
                </div>
                <button onClick={() => onOpenChange(false)} aria-label="Close chapters" title="Close"
                  className="w-9 h-9 -mr-2 grid place-items-center rounded-full text-text-2 hover:text-text-1 hover:bg-foreground/[0.06]">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2 text-[11px] text-text-2 font-mono">
                {hasChapters && <span>Ch {currentChapter ? chapterLabel(currentChapter) : '—'} of {chapters.length}</span>}
                {hasChapters && <span className="text-text-3">·</span>}
                <span>{overall}% complete</span>
              </div>
              <div className="mt-2 h-[2px] bg-foreground/[0.08] rounded overflow-hidden">
                <div className="h-full transition-[width] duration-300"
                  style={{ width: `${overall}%`, background: 'hsl(var(--accent))' }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-text-2 font-mono">
                <span className="inline-flex items-center gap-1.5"><Clock className="w-3 h-3" /> {fmtDuration(secondsLeft)} left</span>
                {hasChapters && (
                  <button
                    onClick={() => setQueueMode(q => !q)}
                    aria-pressed={queueMode}
                    className={`inline-flex items-center gap-1 py-1 transition-colors ${queueMode ? 'text-accent' : 'hover:text-text-1'}`}>
                    <ListChecks className="w-3 h-3" />
                    {queueMode ? `${inQueueCount} of ${chapters.length} queued` : 'Custom queue'}
                  </button>
                )}
              </div>
            </header>

            {/* List */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain safe-bottom">
              {!hasChapters ? (
                <div className="px-5 py-12 text-center text-text-2 text-sm">
                  No chapters detected for this document.
                </div>
              ) : (
                <ul>
                  {chapters.map(c => {
                    const isCurrent = currentChapter?.id === c.id;
                    const prog = chapterProgress(c);
                    const finished = c.status === 'completed' || prog >= 0.99;
                    const skipped = c.status === 'skipped';
                    const time = fmtDuration(secs(c.startPosition, c.endPosition));
                    return (
                      <li key={c.id} ref={isCurrent ? currentRowRef : undefined}>
                        <div
                          className={`relative w-full text-left px-5 py-3.5 border-b border-hairline transition-colors flex items-start gap-3 ${isCurrent ? 'bg-accent/[0.06]' : 'hover:bg-foreground/[0.03]'} ${finished && !isCurrent ? 'opacity-70' : ''} ${skipped ? 'opacity-60' : ''}`}>
                          {queueMode && (
                            <button
                              onClick={() => updateChapter(c.id, { isInQueue: !c.isInQueue })}
                              role="checkbox"
                              aria-checked={c.isInQueue}
                              aria-label={`Include ${c.title} in queue`}
                              className="mt-0.5 w-5 h-5 rounded border grid place-items-center shrink-0"
                              style={{
                                borderColor: c.isInQueue ? 'hsl(var(--accent))' : 'hsl(var(--foreground) / 0.25)',
                                background: c.isInQueue ? 'hsl(var(--accent))' : 'transparent',
                              }}>
                              {c.isInQueue && <CheckCircle2 className="w-3.5 h-3.5 text-background" />}
                            </button>
                          )}

                          <button onClick={() => handleSelect(c)} className="flex-1 min-w-0 text-left" aria-current={isCurrent ? 'true' : undefined}>
                            <div className="flex items-baseline gap-2.5">
                              <span className={`font-mono text-[11px] tracking-wider tabular-nums w-9 shrink-0 text-right ${isCurrent ? 'text-accent' : 'text-text-3'}`}>
                                {chapterLabel(c)}
                              </span>
                              <span className={`text-[14px] leading-snug line-clamp-2 ${isCurrent ? 'text-text-1 font-medium' : 'text-text-2'}`}>
                                {c.title}
                              </span>
                            </div>
                            <div className="mt-1 ml-[2.875rem] flex items-center gap-2 font-mono text-[10px] text-text-3 tracking-wider">
                              <span>{time}</span>
                              {finished && <CheckCircle2 className="w-3 h-3 text-success" aria-label="Completed" />}
                              {skipped && <SkipForward className="w-3 h-3" aria-label="Skipped" />}
                              {isCurrent && !finished && <span className="text-accent">{Math.round(prog * 100)}%</span>}
                            </div>
                            {!finished && prog > 0 && (
                              <div className="ml-[2.875rem] mt-1.5 h-[2px] rounded bg-foreground/[0.08] overflow-hidden">
                                <div className="h-full" style={{ width: `${prog * 100}%`, background: 'hsl(var(--accent))' }} />
                              </div>
                            )}
                          </button>

                          <button
                            onClick={() => updateChapter(c.id, { isBookmarked: !c.isBookmarked })}
                            title={c.isBookmarked ? 'Remove bookmark' : 'Bookmark this chapter'}
                            aria-label={c.isBookmarked ? 'Remove bookmark' : 'Bookmark this chapter'}
                            aria-pressed={c.isBookmarked}
                            className={`w-8 h-8 -mr-2 -mt-1 grid place-items-center rounded-full transition-colors ${c.isBookmarked ? 'text-accent' : 'text-text-3 hover:text-text-2'}`}>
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
        </>,
        document.body,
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
