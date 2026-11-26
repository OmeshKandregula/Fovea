import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';
import { fmtClock, secondsBetween } from '@/lib/rsvp';

interface Props {
  chapter: Chapter | null;
  wordIndex: number;
  wpm: number;
  /** Prefix sums of word weights (see weightPrefix) for accurate time estimates. */
  prefix?: Float64Array;
  onSeek: (wordIndex: number) => void;
}

/**
 * Shared pointer handling for scrub tracks: pointer capture (so drags can't get
 * stuck when the finger leaves the track), pointercancel handling, and
 * touch-action:none on the track so the browser doesn't steal the gesture.
 */
export function useScrubTrack(onRatio: (ratio: number) => void, onStep?: (dir: 1 | -1, big: boolean) => void) {
  const trackRef = useRef<HTMLDivElement>(null);
  const cbRef = useRef(onRatio);
  cbRef.current = onRatio;
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  const ratioAt = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  const end = () => {
    draggingRef.current = false;
    setDragging(false);
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      draggingRef.current = true;
      setDragging(true);
      const r = ratioAt(e.clientX);
      setHover(r);
      cbRef.current(r);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const r = ratioAt(e.clientX);
      if (draggingRef.current) { setHover(r); cbRef.current(r); }
      else if (e.pointerType === 'mouse') setHover(r);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      end();
      if (e.pointerType !== 'mouse') setHover(null);
    },
    onPointerCancel: () => { end(); setHover(null); },
    onLostPointerCapture: () => end(),
    onPointerLeave: () => { if (!draggingRef.current) setHover(null); },
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!onStep) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); onStep(1, e.shiftKey); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); onStep(-1, e.shiftKey); }
    },
  };

  return { trackRef, handlers, dragging, hover };
}

export const ChapterScrubber = memo(function ChapterScrubber({ chapter, wordIndex, wpm, prefix, onSeek }: Props) {
  const chapterRef = useRef(chapter);
  chapterRef.current = chapter;
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const wordRef = useRef(wordIndex);
  wordRef.current = wordIndex;

  const seekRatio = useCallback((ratio: number) => {
    const ch = chapterRef.current;
    if (!ch) return;
    const span = Math.max(1, ch.endPosition - ch.startPosition);
    onSeekRef.current(Math.min(ch.endPosition - 1, ch.startPosition + Math.floor(ratio * span)));
  }, []);
  const step = useCallback((dir: 1 | -1, big: boolean) => {
    const ch = chapterRef.current;
    if (!ch) return;
    const span = Math.max(1, ch.endPosition - ch.startPosition);
    const delta = Math.max(1, Math.round(span * (big ? 0.1 : 0.02)));
    const next = Math.min(ch.endPosition - 1, Math.max(ch.startPosition, wordRef.current + dir * delta));
    onSeekRef.current(next);
  }, []);
  const { trackRef, handlers, dragging, hover } = useScrubTrack(seekRatio, step);

  const data = useMemo(() => {
    if (!chapter) return null;
    const span = Math.max(1, chapter.endPosition - chapter.startPosition);
    const elapsedWords = Math.min(span, Math.max(0, wordIndex - chapter.startPosition));
    const pct = elapsedWords / span;
    const secs = (from: number, to: number) => prefix
      ? secondsBetween(prefix, from, to, wpm)
      : (Math.max(0, to - from) / Math.max(60, wpm)) * 60;
    const totalSec = secs(chapter.startPosition, chapter.endPosition);
    const elapsedSec = secs(chapter.startPosition, chapter.startPosition + elapsedWords);
    const hoverSec = hover != null ? secs(chapter.startPosition, chapter.startPosition + hover * span) : null;
    return { pct, totalSec, elapsedSec, hoverSec };
  }, [chapter, wordIndex, wpm, prefix, hover]);

  if (!chapter || !data) return null;
  const shownPct = dragging && hover != null ? hover : data.pct;

  return (
    <div className="w-full max-w-xl mx-auto select-none">
      <div className="flex items-center justify-between gap-3 mb-1 font-mono text-[11px] tracking-[0.14em] uppercase">
        <span className="truncate min-w-0 text-text-2">
          <span className="text-text-3">Ch {chapterLabel(chapter)}</span>
          <span className="text-text-3"> · </span>
          <span className="normal-case tracking-normal font-body text-[12px]">{chapter.title}</span>
        </span>
        <span className="shrink-0 text-text-2 tabular-nums">
          {fmtClock(data.hoverSec ?? data.elapsedSec)} <span className="text-text-3">/ {fmtClock(data.totalSec)}</span>
        </span>
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Chapter position"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(data.pct * 100)}
        aria-valuetext={`${fmtClock(data.elapsedSec)} of ${fmtClock(data.totalSec)}`}
        data-no-tap
        className="relative h-8 flex items-center cursor-pointer group outline-none focus-visible:ring-1 focus-visible:ring-accent/50 rounded-full"
        style={{ touchAction: 'none' }}
        {...handlers}>
        <div className="absolute inset-x-0 h-[3px] rounded-full bg-foreground/[0.10] overflow-hidden pointer-events-none">
          <div className="h-full" style={{ width: `${data.pct * 100}%`, background: 'hsl(var(--accent))' }} />
          {hover != null && !dragging && (
            <div className="absolute top-0 h-full bg-foreground/[0.12]"
              style={{
                left: `${Math.min(hover, data.pct) * 100}%`,
                width: `${Math.abs(hover - data.pct) * 100}%`,
              }} />
          )}
        </div>
        <div
          className={`absolute w-3 h-3 rounded-full pointer-events-none transition-transform ${dragging ? 'scale-125' : 'group-hover:scale-110'}`}
          style={{
            left: `${shownPct * 100}%`,
            transform: 'translateX(-50%)',
            background: 'hsl(var(--accent))',
            boxShadow: '0 0 0 3px hsl(var(--background))',
          }} />
      </div>
    </div>
  );
});
