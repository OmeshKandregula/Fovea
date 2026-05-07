// Spotify-lyrics-style full-text view. Current word glows and auto-scrolls
// into view. Click any word to seek (stays in lyrics). The Reader's bottom
// control bar remains visible on top of this overlay so all transport
// controls work identically to RSVP mode.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Token } from '@/lib/rsvp';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';

interface Props {
  tokens: Token[];
  currentIndex: number;
  chapters: Chapter[];
  chunkSize: number;
  currentChapter: Chapter | null;
  wordIndex: number;
  totalWords: number;
  documentId: string;
  documentTitle: string;
  wpm: number;
  /** Seek by chunk index. closeAfter exists for parity but lyrics view stays open. */
  onSeekChunk: (chunkIdx: number, closeAfter?: boolean) => void;
  onSeekWord: (wordIdx: number) => void;
  onClose: () => void;
}

const SENTENCE_END = /[.!?]["')\]]?$/;

// ── Per-word component ────────────────────────────────────────────────────────
// Memoized so only the 2 words that change state per tick re-render
// (the newly-active word and the word that just became past).
interface WordTokenProps {
  token: Token;
  absIdx: number;
  isActive: boolean;
  isPast: boolean;
  chapter: Chapter | undefined;
  isSentenceEnd: boolean;
  isRangeStart: boolean;
  onSeek: (idx: number) => void;
  activeRef: React.RefObject<HTMLSpanElement | null>;
}
const WordToken = memo(function WordToken({
  token, absIdx, isActive, isPast, chapter, isSentenceEnd, isRangeStart, onSeek, activeRef,
}: WordTokenProps) {
  return (
    <span>
      {chapter && !isRangeStart && (
        <span className="block mt-10 mb-6 font-mono text-[10px] tracking-[0.3em] uppercase text-accent border-t border-hairline pt-5">
          Ch {chapterLabel(chapter)} · {chapter.title}
        </span>
      )}
      <span
        ref={isActive ? activeRef : undefined}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSeek(absIdx);
        }}
        className={[
          'cursor-pointer transition-colors duration-200 hover:text-text-1 hover:bg-accent/10 rounded px-0.5',
          isActive ? 'font-medium' : isPast ? 'text-text-2' : 'text-text-3',
        ].join(' ')}
        style={isActive ? {
          color: 'hsl(var(--accent))',
          textShadow: '0 0 18px hsl(var(--accent) / 0.45)',
        } : undefined}>
        {token.word}
      </span>
      {token.paragraphBreak ? (
        <span className="block my-5 mx-auto h-px w-16 bg-foreground/[0.08]" aria-hidden />
      ) : isSentenceEnd ? (
        <span className="text-text-3/50">  </span>
      ) : (
        ' '
      )}
    </span>
  );
});

// ── LyricsView ────────────────────────────────────────────────────────────────
export const LyricsView = memo(function LyricsView({
  tokens, currentIndex, chapters, chunkSize, currentChapter,
  onSeekChunk,
}: Props) {
  const [scope, setScope] = useState<'chapter' | 'whole'>(currentChapter ? 'chapter' : 'whole');
  const activeRef = useRef<HTMLSpanElement>(null);

  const range = useMemo(() => {
    if (scope === 'chapter' && currentChapter) {
      const from = Math.floor(currentChapter.startPosition / chunkSize);
      const to = Math.ceil(currentChapter.endPosition / chunkSize);
      return { from: Math.max(0, from), to: Math.min(tokens.length, to) };
    }
    return { from: 0, to: tokens.length };
  }, [scope, currentChapter, chunkSize, tokens.length]);

  const chapterStartChunks = useMemo(() => {
    const map = new Map<number, Chapter>();
    chapters.forEach(c => { map.set(Math.floor(c.startPosition / chunkSize), c); });
    return map;
  }, [chapters, chunkSize]);

  const lastScrolledIdx = useRef(-1);
  const userScrollingUntil = useRef(0);
  useEffect(() => {
    if (Date.now() < userScrollingUntil.current) return;
    if (lastScrolledIdx.current === currentIndex) return;
    lastScrolledIdx.current = currentIndex;
    activeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [currentIndex, scope]);

  const handleSeek = useCallback((idx: number) => {
    userScrollingUntil.current = 0;
    onSeekChunk(idx, false);
  }, [onSeekChunk]);

  const visibleTokens = useMemo(
    () => tokens.slice(range.from, range.to),
    [tokens, range],
  );

  return (
    <div
      className="fixed inset-0 z-40 bg-background animate-fade-up"
      onPointerDown={(e) => e.stopPropagation()}>
      {/* Floating scope pill (top-center) */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-10 safe-top">
        <div className="inline-flex rounded-full border border-hairline overflow-hidden text-[11px] font-mono tracking-wider backdrop-blur-md"
          style={{ background: 'hsl(var(--surface) / 0.7)' }}>
          <button
            onClick={() => setScope('chapter')}
            disabled={!currentChapter}
            className={`px-3.5 py-1.5 transition-colors ${scope === 'chapter' ? 'text-background' : 'text-text-2 hover:text-text-1 disabled:opacity-40'}`}
            style={scope === 'chapter' ? { background: 'hsl(var(--text-1))' } : undefined}>
            Chapter
          </button>
          <button
            onClick={() => setScope('whole')}
            className={`px-3.5 py-1.5 transition-colors ${scope === 'whole' ? 'text-background' : 'text-text-2 hover:text-text-1'}`}
            style={scope === 'whole' ? { background: 'hsl(var(--text-1))' } : undefined}>
            Whole text
          </button>
        </div>
      </div>

      {/* Fade masks */}
      <div className="pointer-events-none fixed top-0 left-0 right-0 h-24 z-[1]"
        style={{ background: 'linear-gradient(180deg, hsl(var(--background)) 0%, transparent 100%)' }} />
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 h-48 z-[1]"
        style={{ background: 'linear-gradient(0deg, hsl(var(--background)) 0%, transparent 100%)' }} />

      <div
        className="h-full overflow-y-auto px-6 pt-20 pb-56"
        onWheel={() => { userScrollingUntil.current = Date.now() + 2500; }}
        onTouchMove={() => { userScrollingUntil.current = Date.now() + 2500; }}>
        <div className="max-w-3xl mx-auto leading-[2.1] text-[20px] font-display text-justify">
          {visibleTokens.map((t, i) => {
            const absIdx = range.from + i;
            return (
              <WordToken
                key={absIdx}
                token={t}
                absIdx={absIdx}
                isActive={absIdx === currentIndex}
                isPast={absIdx < currentIndex}
                chapter={scope === 'whole' ? chapterStartChunks.get(absIdx) : undefined}
                isSentenceEnd={SENTENCE_END.test(t.word)}
                isRangeStart={absIdx === range.from}
                onSeek={handleSeek}
                activeRef={activeRef}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
});
