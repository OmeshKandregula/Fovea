// Spotify-lyrics-style full-text view. Current word is highlighted and auto-scrolls
// into view. Click any word to seek to it.
import { useEffect, useMemo, useRef } from 'react';
import type { Token } from '@/lib/rsvp';
import type { Chapter } from '@/lib/chaptersCloud';

interface Props {
  tokens: Token[];                  // chunked tokens (one per RSVP step)
  currentIndex: number;             // current chunk index
  chapters: Chapter[];
  chunkSize: number;
  onSeekChunk: (chunkIdx: number) => void;
  onClose: () => void;
}

export function LyricsView({ tokens, currentIndex, chapters, chunkSize, onSeekChunk, onClose }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLSpanElement>(null);

  // Map chunk-index -> chapter (by absolute word index).
  const chapterBoundaries = useMemo(() => {
    const map = new Map<number, Chapter>();
    if (chapters.length === 0) return map;
    chapters.forEach(c => {
      const chunkIdx = Math.floor(c.startPosition / chunkSize);
      map.set(chunkIdx, c);
    });
    return map;
  }, [chapters, chunkSize]);

  // Auto-scroll active word into view
  useEffect(() => {
    const el = activeRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [currentIndex]);

  return (
    <div className="fixed inset-0 z-50 bg-background animate-fade-up">
      {/* Close */}
      <button
        onClick={onClose}
        className="fixed top-6 right-6 z-10 px-4 py-2 rounded-full backdrop-blur-md border border-hairline text-text-2 hover:text-text-1 text-xs tracking-wide"
        style={{ background: 'hsl(var(--surface) / 0.7)' }}>
        Close lyrics
      </button>
      <div className="fixed top-6 left-6 z-10 font-mono text-[10px] tracking-[0.3em] uppercase text-text-3">
        Lyrics view · click a word to jump
      </div>

      {/* Fade masks */}
      <div className="pointer-events-none fixed top-0 left-0 right-0 h-32 z-[1]"
        style={{ background: 'linear-gradient(180deg, hsl(var(--background)) 0%, transparent 100%)' }} />
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 h-32 z-[1]"
        style={{ background: 'linear-gradient(0deg, hsl(var(--background)) 0%, transparent 100%)' }} />

      <div ref={containerRef} className="h-full overflow-y-auto px-6 py-32">
        <div className="max-w-3xl mx-auto leading-[2.1] text-[20px] text-text-3 font-display">
          {tokens.map((t, i) => {
            const isActive = i === currentIndex;
            const isPast = i < currentIndex;
            const chapter = chapterBoundaries.get(i);
            return (
              <span key={i}>
                {chapter && i !== 0 && (
                  <span className="block my-8 font-mono text-[10px] tracking-[0.3em] uppercase text-accent border-t border-hairline pt-6">
                    Ch {chapter.chapterNumber} · {chapter.title}
                  </span>
                )}
                <span
                  ref={isActive ? activeRef : undefined}
                  onClick={() => onSeekChunk(i)}
                  className={[
                    'cursor-pointer transition-colors duration-200 hover:text-text-1',
                    isActive ? 'text-text-1 font-medium' : isPast ? 'text-text-2' : 'text-text-3',
                  ].join(' ')}
                  style={isActive ? {
                    textShadow: '0 0 18px hsl(var(--accent) / 0.4)',
                    color: 'hsl(var(--accent))',
                  } : undefined}>
                  {t.word}
                </span>
                {t.paragraphBreak ? <span className="block h-6" /> : ' '}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
