// Spotify-lyrics-style full-text view. The current word is highlighted and
// kept in view. Tap/click any word to seek (stays in this view). The reader's
// control bar stays on top of this overlay so transport works the same.
//
// Only a window of tokens (current ±1500) is rendered so long books don't
// freeze; the window re-centres as reading approaches its edges.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { chunkIndexForStart, type Token } from '@/lib/rsvp';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';

interface Props {
  tokens: Token[];
  currentIndex: number;
  /** Chapters sorted by startPosition. */
  chapters: Chapter[];
  chunkSize: number;
  currentChapter: Chapter | null;
  /** Seek by chunk index. */
  onSeekChunk: (chunkIdx: number) => void;
  onClose: () => void;
}

const SENTENCE_END = /[.!?]["')\]]?$/;
const HALF_WINDOW = 1500;
const EDGE = 300;

interface WordTokenProps {
  token: Token;
  absIdx: number;
  isActive: boolean;
  isPast: boolean;
  chapter: Chapter | undefined;
  isSentenceEnd: boolean;
  onSeek: (idx: number) => void;
  activeRef: React.RefObject<HTMLSpanElement | null>;
}

// Memoized so only the words whose state changes re-render per tick.
const WordToken = memo(function WordToken({
  token, absIdx, isActive, isPast, chapter, isSentenceEnd, onSeek, activeRef,
}: WordTokenProps) {
  return (
    <span>
      {chapter && (
        <span className="block mt-10 mb-6 font-mono text-[11px] tracking-[0.24em] uppercase text-accent border-t border-hairline-2 pt-5 font-normal">
          Ch {chapterLabel(chapter)} · {chapter.title}
        </span>
      )}
      <span
        ref={isActive ? activeRef : undefined}
        onClick={() => onSeek(absIdx)}
        className={[
          'cursor-pointer rounded px-0.5 transition-colors duration-150 hover:bg-accent/10',
          isActive ? 'font-medium' : isPast ? 'text-text-2' : 'text-text-3 hover:text-text-1',
        ].join(' ')}
        style={isActive ? { color: 'hsl(var(--accent))' } : undefined}>
        {token.word}
      </span>
      {token.paragraphBreak ? (
        <span className="block my-5 mx-auto h-px w-16 bg-foreground/[0.10]" aria-hidden />
      ) : isSentenceEnd ? (
        <span>{'  '}</span>
      ) : (
        ' '
      )}
    </span>
  );
});

export const LyricsView = memo(function LyricsView({
  tokens, currentIndex, chapters, chunkSize, currentChapter, onSeekChunk, onClose,
}: Props) {
  // Default to the current chapter: rendering a whole book is slow.
  const [scope, setScope] = useState<'chapter' | 'whole'>(currentChapter ? 'chapter' : 'whole');
  const activeRef = useRef<HTMLSpanElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const range = useMemo(() => {
    if (scope === 'chapter' && currentChapter) {
      const from = chunkIndexForStart(currentChapter.startPosition, chunkSize);
      const to = Math.ceil(currentChapter.endPosition / chunkSize);
      return { from: Math.max(0, Math.min(from, tokens.length)), to: Math.max(0, Math.min(tokens.length, to)) };
    }
    return { from: 0, to: tokens.length };
  }, [scope, currentChapter, chunkSize, tokens.length]);

  const centred = useCallback((i: number) => ({
    from: Math.max(range.from, Math.min(i, range.to) - HALF_WINDOW),
    to: Math.min(range.to, Math.max(i, range.from) + HALF_WINDOW),
  }), [range]);

  const [win, setWin] = useState(() => centred(currentIndex));

  // Re-centre when the scope changes or reading nears / leaves the window.
  useEffect(() => {
    setWin(w => {
      const outOfRange = w.from < range.from || w.to > range.to;
      const nearStart = currentIndex < w.from + EDGE && w.from > range.from;
      const nearEnd = currentIndex > w.to - EDGE && w.to < range.to;
      const outside = currentIndex < w.from || currentIndex >= w.to;
      return outOfRange || nearStart || nearEnd || outside ? centred(currentIndex) : w;
    });
  }, [currentIndex, range, centred]);

  const chapterStartChunks = useMemo(() => {
    const map = new Map<number, Chapter>();
    chapters.forEach(c => { if (c.startPosition > 0) map.set(chunkIndexForStart(c.startPosition, chunkSize), c); });
    return map;
  }, [chapters, chunkSize]);

  // Keep the active word in view, unless the user is scrolling by hand.
  const userScrollingUntil = useRef(0);
  useEffect(() => {
    if (Date.now() < userScrollingUntil.current) return;
    const el = activeRef.current, box = scrollRef.current;
    if (!el || !box) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const top = b.top + b.height * 0.25, bottom = b.top + b.height * 0.6;
    if (r.top < top || r.bottom > bottom) {
      el.scrollIntoView({ behavior: Math.abs(r.top - (b.top + b.height / 2)) > b.height ? 'auto' : 'smooth', block: 'center' });
    }
  }, [currentIndex, win, scope]);

  const markUserScroll = () => { userScrollingUntil.current = Date.now() + 2500; };

  const handleSeek = useCallback((idx: number) => {
    userScrollingUntil.current = 0;
    onSeekChunk(idx);
  }, [onSeekChunk]);

  const visibleTokens = useMemo(() => tokens.slice(win.from, win.to), [tokens, win]);

  return (
    <div className="fixed inset-0 z-40 bg-background flex flex-col animate-fade-in safe-x" role="region" aria-label="Full text">
      {/* Top bar */}
      <div className="shrink-0 safe-top relative z-10">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 px-3 sm:px-6 pt-3 pb-2">
          <button
            onClick={onClose}
            title="Back to word view (Esc)"
            aria-label="Back to word view"
            className="inline-flex items-center gap-2 h-10 px-3 rounded-full border border-hairline-2 text-text-2 hover:text-text-1 transition-colors"
            style={{ background: 'hsl(var(--surface) / 0.8)' }}>
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline text-[13px]">Word view</span>
          </button>
          <div className="flex justify-center">
            <div role="tablist" aria-label="Text scope" className="inline-flex rounded-full border border-hairline-2 overflow-hidden text-[11px] font-mono tracking-[0.14em] uppercase"
              style={{ background: 'hsl(var(--surface) / 0.8)' }}>
              <button
                role="tab"
                aria-selected={scope === 'chapter'}
                onClick={() => setScope('chapter')}
                disabled={!currentChapter}
                className={`h-9 px-4 transition-colors ${scope === 'chapter' ? '' : 'text-text-2 hover:text-text-1 disabled:opacity-40'}`}
                style={scope === 'chapter' ? { background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' } : undefined}>
                Chapter
              </button>
              <button
                role="tab"
                aria-selected={scope === 'whole'}
                onClick={() => setScope('whole')}
                className={`h-9 px-4 transition-colors ${scope === 'whole' ? '' : 'text-text-2 hover:text-text-1'}`}
                style={scope === 'whole' ? { background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' } : undefined}>
                Whole text
              </button>
            </div>
          </div>
          <div className="w-10 sm:w-[7.5rem]" aria-hidden />
        </div>
      </div>

      <div className="relative flex-1 min-h-0">
        {/* Fade masks */}
        <div className="pointer-events-none absolute top-0 left-0 right-0 h-12 z-[1]"
          style={{ background: 'linear-gradient(180deg, hsl(var(--background)) 0%, transparent 100%)' }} />
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-40 z-[1]"
          style={{ background: 'linear-gradient(0deg, hsl(var(--background)) 0%, transparent 100%)' }} />

        <div
          ref={scrollRef}
          className="h-full overflow-y-auto overscroll-contain px-5 sm:px-8 pt-8"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 13rem)' }}
          onWheel={markUserScroll}
          onTouchMove={markUserScroll}>
          <div className="max-w-2xl mx-auto leading-[2] text-[18px] sm:text-[20px] font-display">
            {win.from > range.from && (
              <div className="text-center mb-6">
                <button
                  onClick={() => setWin(w => ({ ...w, from: Math.max(range.from, w.from - HALF_WINDOW) }))}
                  className="h-9 px-4 rounded-full border border-hairline-2 font-mono text-[11px] tracking-[0.14em] uppercase text-text-2 hover:text-text-1">
                  Show earlier text
                </button>
              </div>
            )}
            {scope === 'chapter' && currentChapter && win.from === range.from && (
              <div className="mb-6 font-mono text-[11px] tracking-[0.24em] uppercase text-accent">
                Ch {chapterLabel(currentChapter)} · {currentChapter.title}
              </div>
            )}
            {visibleTokens.map((t, i) => {
              const absIdx = win.from + i;
              return (
                <WordToken
                  key={absIdx}
                  token={t}
                  absIdx={absIdx}
                  isActive={absIdx === currentIndex}
                  isPast={absIdx < currentIndex}
                  chapter={scope === 'whole' ? chapterStartChunks.get(absIdx) : undefined}
                  isSentenceEnd={SENTENCE_END.test(t.word)}
                  onSeek={handleSeek}
                  activeRef={activeRef}
                />
              );
            })}
            {win.to < range.to && (
              <div className="text-center mt-8">
                <button
                  onClick={() => setWin(w => ({ ...w, to: Math.min(range.to, w.to + HALF_WINDOW) }))}
                  className="h-9 px-4 rounded-full border border-hairline-2 font-mono text-[11px] tracking-[0.14em] uppercase text-text-2 hover:text-text-1">
                  Show more text
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
