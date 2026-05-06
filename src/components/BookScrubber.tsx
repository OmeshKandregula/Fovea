// Full-book Audible-style timeline. Chapter tick marks + seek across entire document.
import { memo, useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';

interface Props {
  chapters: Chapter[];
  totalWords: number;
  wordIndex: number;
  wpm: number;
  onSeek: (wordIndex: number) => void;
}

function fmt(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${h}:${m.toString().padStart(2, '0')}:${r.toString().padStart(2, '0')}`
    : `${m}:${r.toString().padStart(2, '0')}`;
}

export const BookScrubber = memo(function BookScrubber({ chapters, totalWords, wordIndex, wpm, onSeek }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const totalWordsRef = useRef(totalWords);
  totalWordsRef.current = totalWords;

  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const total = Math.max(1, totalWords);
  const pct = Math.min(1, Math.max(0, wordIndex / total));
  const totalSec = (total / Math.max(60, wpm)) * 60;
  const elapsedSec = (wordIndex / Math.max(60, wpm)) * 60;

  // Stable — reads fresh totalWords + onSeek via refs
  const seekFromEvent = useCallback((clientX: number) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onSeekRef.current(Math.floor(ratio * Math.max(1, totalWordsRef.current)));
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => seekFromEvent(e.clientX);
    const onUp = () => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging, seekFromEvent]);

  const hoverChapter = useMemo(() => {
    if (hover == null) return null;
    const target = hover * total;
    let cur: Chapter | null = null;
    for (const c of chapters) {
      if (c.startPosition <= target) cur = c;
    }
    return cur;
  }, [hover, total, chapters]);

  const displayPct = (hover != null ? hover : pct) * 100;
  const hoverSec = hover != null ? hover * totalSec : null;

  return (
    <div className="w-full max-w-3xl mx-auto select-none">
      <div className="flex items-center justify-between mb-1.5 font-mono text-[10px] tracking-[0.2em] uppercase text-text-3">
        <span>Whole book</span>
        <span className="truncate max-w-[55%] text-text-2">
          {hoverChapter ? `Ch ${chapterLabel(hoverChapter)} · ${hoverChapter.title}` : ''}
        </span>
        <span className="text-text-2 tabular-nums">
          {fmt(hoverSec ?? elapsedSec)} <span className="text-text-3">/ {fmt(totalSec)}</span>
        </span>
      </div>
      <div
        ref={trackRef}
        className="relative h-6 flex items-center cursor-pointer group"
        // Stop propagation so Reader's useDrag doesn't intercept clicks as taps
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => { setDragging(true); seekFromEvent(e.clientX); }}
        onMouseMove={(e) => {
          const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
          setHover(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)));
        }}
        onMouseLeave={() => setHover(null)}
        onTouchStart={(e) => { e.stopPropagation(); const t = e.touches[0]; if (t) seekFromEvent(t.clientX); }}
        onTouchMove={(e) => { e.stopPropagation(); const t = e.touches[0]; if (t) seekFromEvent(t.clientX); }}>
        <div className="absolute inset-x-0 h-[3px] rounded-full bg-foreground/[0.08] overflow-hidden">
          {/* No CSS transition — keeps bar in sync with the time display */}
          <div
            className="h-full"
            style={{
              width: `${pct * 100}%`,
              background: 'hsl(var(--accent))',
              boxShadow: '0 0 10px hsl(var(--accent) / 0.5)',
            }} />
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
          className="absolute w-3 h-3 rounded-full transition-transform group-hover:scale-110"
          style={{
            left: `${displayPct}%`,
            transform: 'translateX(-50%)',
            background: 'hsl(var(--accent))',
            boxShadow: '0 0 0 3px hsl(var(--background)), 0 0 12px hsl(var(--accent) / 0.6)',
          }} />
      </div>
    </div>
  );
});
