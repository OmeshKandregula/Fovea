// Full-book Audible-style timeline. Chapter tick marks + seek across entire document.
import { memo, useCallback, useMemo, useRef } from 'react';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';
import { fmtClock, secondsBetween } from '@/lib/rsvp';
import { useScrubTrack } from '@/components/ChapterScrubber';

interface Props {
  chapters: Chapter[];
  totalWords: number;
  wordIndex: number;
  wpm: number;
  /** Prefix sums of word weights (see weightPrefix) for accurate time estimates. */
  prefix?: Float64Array;
  onSeek: (wordIndex: number) => void;
}

export const BookScrubber = memo(function BookScrubber({ chapters, totalWords, wordIndex, wpm, prefix, onSeek }: Props) {
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const totalRef = useRef(totalWords);
  totalRef.current = totalWords;
  const wordRef = useRef(wordIndex);
  wordRef.current = wordIndex;

  const seekRatio = useCallback((ratio: number) => {
    const total = Math.max(1, totalRef.current);
    onSeekRef.current(Math.min(total - 1, Math.floor(ratio * total)));
  }, []);
  const step = useCallback((dir: 1 | -1, big: boolean) => {
    const total = Math.max(1, totalRef.current);
    const delta = Math.max(1, Math.round(total * (big ? 0.05 : 0.01)));
    onSeekRef.current(Math.min(total - 1, Math.max(0, wordRef.current + dir * delta)));
  }, []);
  const { trackRef, handlers, dragging, hover } = useScrubTrack(seekRatio, step);

  const total = Math.max(1, totalWords);
  const pct = Math.min(1, Math.max(0, wordIndex / total));
  const secs = useCallback((to: number) => prefix
    ? secondsBetween(prefix, 0, to, wpm)
    : (Math.max(0, to) / Math.max(60, wpm)) * 60, [prefix, wpm]);
  const totalSec = useMemo(() => secs(total), [secs, total]);
  const elapsedSec = secs(Math.min(total, wordIndex));
  const hoverSec = hover != null ? secs(hover * total) : null;

  const hoverChapter = useMemo(() => {
    if (hover == null) return null;
    const target = hover * total;
    let cur: Chapter | null = null;
    for (const c of chapters) {
      if (c.startPosition <= target) cur = c;
    }
    return cur;
  }, [hover, total, chapters]);

  const shownPct = (dragging && hover != null ? hover : pct) * 100;

  return (
    <div className="w-full max-w-3xl mx-auto select-none">
      <div className="flex items-center justify-between gap-3 mb-1 font-mono text-[11px] tracking-[0.14em] uppercase">
        <span className="shrink-0 text-text-3">Whole book</span>
        <span className="truncate min-w-0 text-text-2 normal-case tracking-normal font-body text-[12px]">
          {hoverChapter ? `Ch ${chapterLabel(hoverChapter)} · ${hoverChapter.title}` : ''}
        </span>
        <span className="shrink-0 text-text-2 tabular-nums">
          {fmtClock(hoverSec ?? elapsedSec)} <span className="text-text-3">/ {fmtClock(totalSec)}</span>
        </span>
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Book position"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct * 100)}
        aria-valuetext={`${fmtClock(elapsedSec)} of ${fmtClock(totalSec)}`}
        data-no-tap
        className="relative h-8 flex items-center cursor-pointer group outline-none focus-visible:ring-1 focus-visible:ring-accent/50 rounded-full"
        style={{ touchAction: 'none' }}
        {...handlers}>
        <div className="absolute inset-x-0 h-[3px] rounded-full bg-foreground/[0.10] overflow-hidden pointer-events-none">
          <div className="h-full" style={{ width: `${pct * 100}%`, background: 'hsl(var(--accent))' }} />
        </div>
        {/* Chapter tick marks */}
        {chapters.map(c => {
          if (c.startPosition <= 0) return null;
          const left = (c.startPosition / total) * 100;
          return (
            <div key={c.id} aria-hidden
              className="absolute top-1/2 -translate-y-1/2 w-px h-2 bg-foreground/30 pointer-events-none"
              style={{ left: `${left}%` }} />
          );
        })}
        <div
          className={`absolute w-3 h-3 rounded-full pointer-events-none transition-transform ${dragging ? 'scale-125' : 'group-hover:scale-110'}`}
          style={{
            left: `${shownPct}%`,
            transform: 'translateX(-50%)',
            background: 'hsl(var(--accent))',
            boxShadow: '0 0 0 3px hsl(var(--background))',
          }} />
      </div>
    </div>
  );
});
