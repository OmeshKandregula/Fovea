// Full-screen "Chapter complete" interstitial shown when playback naturally
// crosses a chapter boundary, plus the end-of-book celebration.
import { useEffect, useState } from 'react';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';
import { fmtDuration } from '@/lib/rsvp';
import { Coffee, ArrowRight } from 'lucide-react';
import { useStore } from '@/lib/store';

interface Props {
  chapter: Chapter;
  /** Words actually read in this chapter during this session. */
  wordsRead: number;
  /** Seconds actually spent reading this chapter during this session. */
  secondsTaken: number;
  hasNext: boolean;
  /** Optional one-line AI insight. */
  insight?: string;
  onNext: () => void;
  onBreak: () => void;
}

export function ChapterCompleteScreen({ chapter, wordsRead, secondsTaken, hasNext, insight, onNext, onBreak }: Props) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setRevealed(true), 60);
    return () => window.clearTimeout(t);
  }, []);

  const label = chapterLabel(chapter);
  const numeric = /^\d+$/.test(label);
  const big = numeric ? label.padStart(2, '0') : String(chapter.chapterNumber).padStart(2, '0');
  const pace = secondsTaken >= 20 && wordsRead > 0 ? Math.round(wordsRead / (secondsTaken / 60)) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Chapter ${label} complete`}
      className="fixed inset-0 z-[80] overflow-y-auto bg-background/95 backdrop-blur-xl animate-fade-in safe-top safe-bottom safe-x"
      onClick={hasNext ? onNext : undefined}>
      <div className="min-h-full grid place-items-center px-6 py-10">
        <div className="text-center max-w-xl" onClick={e => e.stopPropagation()}>
          <div className="font-mono text-[11px] tracking-[0.3em] uppercase text-accent mb-5 animate-fade-up">
            {numeric ? `Chapter ${label} complete` : 'Section complete'}
          </div>

          {/* Big ink-fill chapter number */}
          <div className="relative mx-auto mb-5" style={{ width: 'fit-content' }}>
            <div
              className="font-display font-medium text-[clamp(80px,18vw,168px)] leading-none text-foreground/10 select-none"
              style={{ letterSpacing: '-0.04em' }}>
              {big}
            </div>
            <div
              aria-hidden
              className="absolute inset-0 font-display font-medium text-[clamp(80px,18vw,168px)] leading-none text-accent transition-[clip-path] ease-out"
              style={{
                letterSpacing: '-0.04em',
                clipPath: revealed ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)',
                transitionDuration: '1100ms',
              }}>
              {big}
            </div>
          </div>

          <h2 className="font-display text-2xl md:text-3xl font-normal italic text-text-1 mb-2 animate-fade-up" style={{ letterSpacing: '-0.015em' }}>
            {chapter.title}
          </h2>

          {wordsRead > 0 && (
            <div className="font-mono text-[11px] tracking-[0.16em] uppercase text-text-2 mt-4">
              {wordsRead.toLocaleString()} words
              {secondsTaken > 0 && <> · {fmtDuration(secondsTaken)}</>}
              {pace && <> · {pace} wpm</>}
            </div>
          )}

          {insight && (
            <p className="text-text-2 text-[14px] italic leading-relaxed max-w-md mx-auto mt-5 animate-fade-up" style={{ animationDelay: '300ms' }}>
              "{insight}"
            </p>
          )}

          <div className="flex flex-wrap gap-3 justify-center mt-8 animate-fade-up" style={{ animationDelay: '400ms' }}>
            <button onClick={onNext}
              className="inline-flex items-center gap-2 h-11 px-7 rounded-full font-medium text-sm transition-transform hover:scale-[1.02]"
              style={hasNext
                ? { background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }
                : { background: 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))' }}>
              {hasNext ? <>Next chapter <ArrowRight className="w-4 h-4" /></> : <>Finish book <ArrowRight className="w-4 h-4" /></>}
            </button>
            <button onClick={onBreak}
              className="inline-flex items-center gap-2 h-11 px-7 rounded-full text-sm border border-hairline-2 text-text-2 hover:text-text-1">
              <Coffee className="w-4 h-4" /> Take a break
            </button>
          </div>

          {hasNext && (
            <div className="mt-6 font-mono text-[10px] tracking-[0.24em] uppercase text-text-3">
              Tap anywhere to continue · Esc to pause
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface BookCompleteProps {
  title: string;
  author?: string;
  /** Words in the document. */
  totalWords: number;
  /** Seconds actually spent reading in this session (omitted if unknown / tiny). */
  sessionSeconds?: number;
  /** Words actually read in this session. */
  sessionWords?: number;
  onClose: () => void;
  /** Dismiss the celebration to see the recap / quiz. */
  onRecap?: () => void;
}

export function BookCompleteScreen({ title, author, totalWords, sessionSeconds, sessionWords, onClose, onRecap }: BookCompleteProps) {
  const lowStim = useStore(s => s.settings.lowStim);
  const [confetti, setConfetti] = useState<{ x: number; y: number; r: number; c: string }[]>([]);

  useEffect(() => {
    if (lowStim) return;
    const palette = ['hsl(var(--accent))', 'hsl(var(--fire))', 'hsl(var(--success))', 'hsl(45 80% 60%)'];
    const pieces = Array.from({ length: 80 }).map(() => ({
      x: 50 + (Math.random() - 0.5) * 80,
      y: 50 + (Math.random() - 0.5) * 60,
      r: Math.random() * 360,
      c: palette[Math.floor(Math.random() * palette.length)],
    }));
    setConfetti(pieces);
  }, [lowStim]);

  const stats: { label: string; value: string }[] = [{ label: 'Words in book', value: totalWords.toLocaleString() }];
  if (sessionSeconds && sessionSeconds >= 60) stats.push({ label: 'Read this session', value: fmtDuration(sessionSeconds) });
  if (sessionSeconds && sessionSeconds >= 60 && sessionWords && sessionWords > 0) {
    stats.push({ label: 'Session pace', value: `${Math.round(sessionWords / (sessionSeconds / 60))} wpm` });
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Book complete"
      className="fixed inset-0 z-[80] overflow-y-auto bg-background animate-fade-in safe-top safe-bottom safe-x">
      {!lowStim && (
        <div aria-hidden className="fixed inset-0 overflow-hidden pointer-events-none">
          {confetti.map((p, i) => (
            <span key={i} className="absolute w-2 h-3 animate-fade-up"
              style={{
                left: `${p.x}%`, top: `${p.y}%`, background: p.c,
                transform: `rotate(${p.r}deg)`,
                animationDelay: `${i * 18}ms`,
                animationDuration: '1.4s',
              }} />
          ))}
        </div>
      )}

      <div className="relative z-10 min-h-full grid place-items-center px-6 py-12">
        <div className="text-center max-w-2xl">
          <div className="font-mono text-[11px] tracking-[0.3em] uppercase text-accent mb-6">Book complete</div>
          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-medium leading-[1.05] m-0 text-text-1" style={{ letterSpacing: '-0.03em' }}>
            You finished <em className="italic font-normal">{title}</em>.
          </h1>
          {author && <div className="text-text-2 italic font-display text-lg mt-3">by {author}</div>}

          <div className={`grid gap-6 mt-10 border-y border-hairline-2 py-7 ${stats.length === 1 ? 'grid-cols-1' : stats.length === 2 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'}`}>
            {stats.map(s => <Stat key={s.label} label={s.label} value={s.value} />)}
          </div>

          <div className="flex flex-wrap gap-3 justify-center mt-9">
            <button onClick={onClose}
              className="h-11 px-7 rounded-full font-medium text-sm"
              style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
              Back to library
            </button>
            {onRecap && (
              <button onClick={onRecap}
                className="h-11 px-7 rounded-full text-sm border border-hairline-2 text-text-2 hover:text-text-1">
                Recap &amp; quiz
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-mono text-[10px] tracking-[0.22em] uppercase text-text-3 mb-1.5">{label}</div>
      <div className="font-display text-3xl text-text-1" style={{ letterSpacing: '-0.02em' }}>{value}</div>
    </div>
  );
}
