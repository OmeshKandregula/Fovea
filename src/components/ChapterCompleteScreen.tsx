// Full-screen "Chapter complete" celebration shown when crossing a chapter boundary.
// Skippable on tap. Auto-advances after a short timeout.
import { useEffect, useState } from 'react';
import { Chapter, fmtTime } from '@/lib/chaptersCloud';
import { Coffee, ArrowRight } from 'lucide-react';
import { useStore } from '@/lib/store';

interface Props {
  chapter: Chapter;
  wordsRead: number;
  secondsTaken: number;
  hasNext: boolean;
  /** Optional one-line AI insight. */
  insight?: string;
  onNext: () => void;
  onBreak: () => void;
}

export function ChapterCompleteScreen({ chapter, wordsRead, secondsTaken, hasNext, insight, onNext, onBreak }: Props) {
  const wpm = useStore(s => s.settings.wpm);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setRevealed(true), 60);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-center bg-background/95 backdrop-blur-xl animate-fade-in"
      onClick={hasNext ? onNext : undefined}>
      <div className="text-center max-w-xl px-8" onClick={e => e.stopPropagation()}>
        <div className="font-mono text-[11px] tracking-[0.4em] uppercase text-accent mb-6 animate-fade-up">
          Chapter {chapter.chapterNumber} Complete
        </div>

        {/* Big ink-fill chapter number */}
        <div className="relative mx-auto mb-6" style={{ width: 'fit-content' }}>
          <div
            className="font-display font-medium text-[clamp(96px,18vw,180px)] leading-none text-foreground/10 select-none"
            style={{ letterSpacing: '-0.04em' }}>
            {String(chapter.chapterNumber).padStart(2, '0')}
          </div>
          {/* Ink reveal overlay */}
          <div
            className="absolute inset-0 font-display font-medium text-[clamp(96px,18vw,180px)] leading-none text-accent transition-[clip-path] ease-out"
            style={{
              letterSpacing: '-0.04em',
              clipPath: revealed ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)',
              transitionDuration: '1100ms',
              filter: 'drop-shadow(0 0 28px hsl(var(--accent) / 0.4))',
            }}>
            {String(chapter.chapterNumber).padStart(2, '0')}
          </div>
        </div>

        <h2 className="font-display text-2xl md:text-3xl font-normal italic text-text-1 mb-2 animate-fade-up" style={{ letterSpacing: '-0.015em' }}>
          {chapter.title}
        </h2>

        <div className="font-mono text-[11px] tracking-[0.2em] uppercase text-text-3 mt-5 mb-2">
          {wordsRead.toLocaleString()} words · {fmtTime(wordsRead, Math.max(60, Math.round(wordsRead / Math.max(1, secondsTaken / 60))))} · at this pace
        </div>

        {insight && (
          <p className="text-text-2 text-[14px] italic leading-relaxed max-w-md mx-auto mt-5 animate-fade-up" style={{ animationDelay: '300ms' }}>
            "{insight}"
          </p>
        )}

        <div className="flex gap-3 justify-center mt-9 animate-fade-up" style={{ animationDelay: '500ms' }}>
          {hasNext ? (
            <button onClick={onNext}
              className="inline-flex items-center gap-2 px-7 py-3 rounded-full font-medium text-sm transition-transform hover:scale-[1.02]"
              style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
              Next Chapter <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button onClick={onNext}
              className="inline-flex items-center gap-2 px-7 py-3 rounded-full font-medium text-sm"
              style={{ background: 'hsl(var(--accent))', color: 'hsl(var(--background))' }}>
              Finish book →
            </button>
          )}
          <button onClick={onBreak}
            className="inline-flex items-center gap-2 px-7 py-3 rounded-full text-sm border border-hairline text-text-2 hover:text-text-1">
            <Coffee className="w-4 h-4" /> Take a break
          </button>
        </div>

        {hasNext && (
          <div className="mt-6 font-mono text-[10px] tracking-[0.3em] uppercase text-text-3">
            Tap anywhere to continue
          </div>
        )}
      </div>
    </div>
  );
}

interface BookCompleteProps {
  title: string;
  author?: string;
  wordsRead: number;
  totalSeconds: number;
  avgWpm: number;
  daysToFinish: number;
  onClose: () => void;
}

export function BookCompleteScreen({ title, author, wordsRead, totalSeconds, avgWpm, daysToFinish, onClose }: BookCompleteProps) {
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

  const hours = (totalSeconds / 3600).toFixed(1);

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-background animate-fade-in overflow-hidden">
      {/* Confetti */}
      {!lowStim && confetti.map((p, i) => (
        <span key={i} className="absolute w-2 h-3 animate-fade-up"
          style={{
            left: `${p.x}%`, top: `${p.y}%`, background: p.c,
            transform: `rotate(${p.r}deg)`,
            animationDelay: `${i * 18}ms`,
            animationDuration: '1.4s',
          }} />
      ))}

      <div className="relative z-10 text-center max-w-2xl px-8">
        <div className="font-mono text-[11px] tracking-[0.4em] uppercase text-accent mb-6">Book Complete</div>
        <h1 className="font-display text-5xl md:text-7xl font-medium leading-[1.0] m-0" style={{ letterSpacing: '-0.03em' }}>
          You finished <em className="italic font-normal">{title}</em>.
        </h1>
        {author && <div className="text-text-2 italic font-display text-lg mt-3">by {author}</div>}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mt-12 border-y border-hairline py-8">
          <Stat label="Words" value={wordsRead.toLocaleString()} />
          <Stat label="Hours" value={hours} />
          <Stat label="Avg WPM" value={String(avgWpm)} />
          <Stat label="Days" value={String(daysToFinish)} />
        </div>

        <button onClick={onClose}
          className="mt-10 px-7 py-3 rounded-full font-medium text-sm"
          style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
          Back to library
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-mono text-[9px] tracking-[0.25em] uppercase text-text-3 mb-1.5">{label}</div>
      <div className="font-display text-3xl text-text-1" style={{ letterSpacing: '-0.02em' }}>{value}</div>
    </div>
  );
}
