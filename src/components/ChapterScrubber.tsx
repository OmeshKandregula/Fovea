import { memo, useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';

interface Props {
  chapter: Chapter | null;
  wordIndex: number;
  wpm: number;
  onSeek: (wordIndex: number) => void;
}

function fmt(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export const ChapterScrubber = memo(function ChapterScrubber({ chapter, wordIndex, wpm, onSeek }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const chapterRef = useRef(chapter);
  chapterRef.current = chapter;

  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const data = useMemo(() => {
    if (!chapter) return null;
    const total = Math.max(1, chapter.endPosition - chapter.startPosition);
    const elapsedWords = Math.min(total, Math.max(0, wordIndex - chapter.startPosition));
    const pct = elapsedWords / total;
    const totalSec = (total / Math.max(60, wpm)) * 60;
    const elapsedSec = (elapsedWords / Math.max(60, wpm)) * 60;
    return { total, elapsedWords, pct, totalSec, elapsedSec };
  }, [chapter, wordIndex, wpm]);

  const seekFromEvent = useCallback((clientX: number) => {
    const ch = chapterRef.current;
    if (!ch || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const target = ch.startPosition + Math.floor(ratio * (ch.endPosition - ch.startPosition));
    onSeekRef.current(target);
  }, []);

  // Use pointer events so drag works across mouse, touch, and pen
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => seekFromEvent(e.clientX);
    const onUp = () => setDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, seekFromEvent]);

  if (!chapter || !data) return null;

  const hoverSec = hover != null ? hover * data.totalSec : null;

  return (
    <div className="w-full max-w-xl mx-auto select-none">
      <div className="flex items-center justify-between mb-1.5 font-mono text-[10px] tracking-[0.2em] uppercase text-text-3">
        <span className="truncate max-w-[60%]">Ch {chapterLabel(chapter)} · {chapter.title}</span>
        <span className="text-text-2 tabular-nums">
          {fmt(hoverSec ?? data.elapsedSec)} <span className="text-text-3">/ {fmt(data.totalSec)}</span>
        </span>
      </div>
      <div
        ref={trackRef}
        className="relative h-6 flex items-center cursor-pointer group"
        // onPointerDown handles seek + gesture blocking in one event,
        // avoiding the mousedown-suppression issue when pointerdown fires first
        onPointerDown={(e) => {
          e.stopPropagation();
          setDragging(true);
          seekFromEvent(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!dragging) {
            const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
            setHover(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)));
          }
        }}
        onPointerLeave={() => setHover(null)}>
        <div className="absolute inset-x-0 h-[3px] rounded-full bg-foreground/[0.08] overflow-hidden">
          <div
            className="h-full"
            style={{
              width: `${data.pct * 100}%`,
              background: 'hsl(var(--accent))',
              boxShadow: '0 0 10px hsl(var(--accent) / 0.5)',
            }} />
          {hover != null && (
            <div className="absolute top-0 h-full bg-foreground/[0.10]"
              style={{
                left: `${Math.min(hover * 100, data.pct * 100)}%`,
                width: `${Math.abs(hover * 100 - data.pct * 100)}%`,
              }} />
          )}
        </div>
        <div
          className="absolute w-3 h-3 rounded-full transition-transform group-hover:scale-110 pointer-events-none"
          style={{
            left: `${data.pct * 100}%`,
            transform: 'translateX(-50%)',
            background: 'hsl(var(--accent))',
            boxShadow: '0 0 0 3px hsl(var(--background)), 0 0 12px hsl(var(--accent) / 0.6)',
          }} />
      </div>
    </div>
  );
});
