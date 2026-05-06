// Spotify-lyrics-style full-text view. Current word glows and auto-scrolls
// into view. Click any word to seek + return to RSVP. Visual sentence /
// paragraph break markers. Toggle between "Current chapter" and "Whole text".
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Token } from '@/lib/rsvp';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';
import { ChapterScrubber } from './ChapterScrubber';
import { ChapterDrawer } from './ChapterDrawer';
import { BookScrubber } from './BookScrubber';
import { JumpToWord } from './JumpToWord';
import { ArrowLeft } from 'lucide-react';

interface Props {
  tokens: Token[];                  // chunked tokens (one per RSVP step)
  currentIndex: number;             // current chunk index
  chapters: Chapter[];
  chunkSize: number;
  /** chapter the user is currently in (for default scope) */
  currentChapter: Chapter | null;
  /** absolute word index for the scrubber (chunk index * chunkSize) */
  wordIndex: number;
  /** total words in document (for the chapter drawer) */
  totalWords: number;
  documentId: string;
  documentTitle: string;
  wpm: number;
  /** Seek by chunk index. If `closeAfter` is true, lyrics view should close. */
  onSeekChunk: (chunkIdx: number, closeAfter?: boolean) => void;
  /** Seek by absolute word index (used by scrubber + drawer). */
  onSeekWord: (wordIdx: number) => void;
  onClose: () => void;
}

const SENTENCE_END = /[.!?]["')\]]?$/;

export function LyricsView({
  tokens, currentIndex, chapters, chunkSize, currentChapter,
  wordIndex, totalWords, documentId, documentTitle, wpm,
  onSeekChunk, onSeekWord, onClose,
}: Props) {
  const [scope, setScope] = useState<'chapter' | 'whole'>(currentChapter ? 'chapter' : 'whole');
  const activeRef = useRef<HTMLSpanElement>(null);

  // Resolve visible token range [from, to)
  const range = useMemo(() => {
    if (scope === 'chapter' && currentChapter) {
      const from = Math.floor(currentChapter.startPosition / chunkSize);
      const to = Math.ceil(currentChapter.endPosition / chunkSize);
      return { from: Math.max(0, from), to: Math.min(tokens.length, to) };
    }
    return { from: 0, to: tokens.length };
  }, [scope, currentChapter, chunkSize, tokens.length]);

  // Map chunk-index -> chapter (for chapter headings in whole-text mode)
  const chapterStartChunks = useMemo(() => {
    const map = new Map<number, Chapter>();
    chapters.forEach(c => { map.set(Math.floor(c.startPosition / chunkSize), c); });
    return map;
  }, [chapters, chunkSize]);

  // Auto-scroll active word into view, but only when the index actually
  // moves and the user isn't actively scrolling. Otherwise scrollIntoView
  // fights the user's wheel/touch and the page feels frozen.
  const lastScrolledIdx = useRef(-1);
  const userScrollingUntil = useRef(0);
  useEffect(() => {
    if (Date.now() < userScrollingUntil.current) return;
    if (lastScrolledIdx.current === currentIndex) return;
    lastScrolledIdx.current = currentIndex;
    activeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [currentIndex, scope]);

  const visibleTokens = tokens.slice(range.from, range.to);

  return (
    <div className="fixed inset-0 z-50 bg-background animate-fade-up">
      {/* Top bar */}
      <div className="fixed top-0 left-0 right-0 z-10 px-6 pt-4 pb-3 safe-top backdrop-blur-md flex flex-col gap-3"
        style={{ background: 'hsl(var(--background) / 0.8)' }}>
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={onClose}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-hairline text-text-2 hover:text-text-1 text-[11px] tracking-wide">
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to RSVP
          </button>
          <div className="font-mono text-[10px] tracking-[0.3em] uppercase text-text-3 hidden sm:block">
            Click a word to jump
          </div>
          <div className="flex items-center gap-2">
            {/* Chapters drawer */}
            <ChapterDrawer
              documentId={documentId}
              documentTitle={documentTitle}
              position={wordIndex}
              totalWords={totalWords}
              wpm={wpm}
              onSeek={(w) => { onSeekWord(w); }}
            />
            {/* Scope toggle */}
            <div className="inline-flex rounded-full border border-hairline overflow-hidden text-[11px] font-mono tracking-wider">
              <button
                onClick={() => setScope('chapter')}
                disabled={!currentChapter}
                className={`px-3 py-1.5 transition-colors ${scope === 'chapter' ? 'text-background' : 'text-text-2 hover:text-text-1 disabled:opacity-40'}`}
                style={scope === 'chapter' ? { background: 'hsl(var(--text-1))' } : undefined}>
                Chapter
              </button>
              <button
                onClick={() => setScope('whole')}
                className={`px-3 py-1.5 transition-colors ${scope === 'whole' ? 'text-background' : 'text-text-2 hover:text-text-1'}`}
                style={scope === 'whole' ? { background: 'hsl(var(--text-1))' } : undefined}>
                Whole text
              </button>
            </div>
          </div>
        </div>
        {/* Scrubbers: current chapter (if any) + whole-book Audible-style timeline */}
        {currentChapter && (
          <ChapterScrubber chapter={currentChapter} wordIndex={wordIndex} wpm={wpm} onSeek={onSeekWord} />
        )}
        <BookScrubber chapters={chapters} totalWords={totalWords} wordIndex={wordIndex} wpm={wpm} onSeek={onSeekWord} />
        <div className="flex items-center justify-between gap-3">
          <div className="font-mono text-[9px] tracking-[0.3em] uppercase text-text-3 hidden md:block">
            Space play/pause · ←/→ ±10% WPM · Esc back
          </div>
          <JumpToWord totalWords={totalWords} wpm={wpm} onJump={onSeekWord} compact />
        </div>
      </div>

      {/* Fade masks */}
      <div className="pointer-events-none fixed top-56 left-0 right-0 h-20 z-[1]"
        style={{ background: 'linear-gradient(180deg, hsl(var(--background)) 0%, transparent 100%)' }} />
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 h-32 z-[1]"
        style={{ background: 'linear-gradient(0deg, hsl(var(--background)) 0%, transparent 100%)' }} />

      <div
        className="h-full overflow-y-auto px-6 pt-72 pb-32"
        onWheel={() => { userScrollingUntil.current = Date.now() + 2500; }}
        onTouchMove={() => { userScrollingUntil.current = Date.now() + 2500; }}>
        <div className="max-w-3xl mx-auto leading-[2.1] text-[20px] font-display">
          {visibleTokens.map((t, i) => {
            const absIdx = range.from + i;
            const isActive = absIdx === currentIndex;
            const isPast = absIdx < currentIndex;
            const chapter = scope === 'whole' ? chapterStartChunks.get(absIdx) : undefined;
            const isSentenceEnd = SENTENCE_END.test(t.word);

            return (
              <span key={absIdx}>
                {chapter && absIdx !== range.from && (
                  <span className="block mt-10 mb-6 font-mono text-[10px] tracking-[0.3em] uppercase text-accent border-t border-hairline pt-5">
                    Ch {chapterLabel(chapter)} · {chapter.title}
                  </span>
                )}
                <span
                  ref={isActive ? activeRef : undefined}
                  onPointerDown={(e) => { e.stopPropagation(); }}
                  onClick={(e) => {
                    e.stopPropagation();
                    // Seek to this word AND return to RSVP so the user can keep reading.
                    onSeekChunk(absIdx, true);
                  }}
                  className={[
                    'cursor-pointer transition-colors duration-200 hover:text-text-1 hover:bg-accent/10 rounded px-0.5',
                    isActive ? 'font-medium' : isPast ? 'text-text-2' : 'text-text-3',
                  ].join(' ')}
                  style={isActive ? {
                    color: 'hsl(var(--accent))',
                    textShadow: '0 0 18px hsl(var(--accent) / 0.45)',
                  } : undefined}>
                  {t.word}
                </span>
                {t.paragraphBreak ? (
                  <span className="block my-5 mx-auto h-px w-16 bg-foreground/[0.08]" aria-hidden />
                ) : isSentenceEnd ? (
                  <span className="text-text-3/50">  </span>
                ) : (
                  ' '
                )}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
