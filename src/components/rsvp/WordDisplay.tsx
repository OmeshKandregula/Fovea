import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Token } from '@/lib/rsvp';

interface Props {
  token: Token | null;
  fontSizeClass: string;
  fontFamilyClass: string;
}

/** Renders a single RSVP word with the ORP letter pinned to a fixed screen position. */
export function WordDisplay({ token, fontSizeClass, fontFamilyClass }: Props) {
  if (!token) {
    return <div className={`${fontSizeClass} ${fontFamilyClass} text-muted-foreground`}>—</div>;
  }
  const before = token.word.slice(0, token.orp);
  const focal = token.word[token.orp] ?? '';
  const after = token.word.slice(token.orp + 1);

  return (
    <div className="relative w-full flex items-center justify-center select-none">
      {/* Center crosshair guides */}
      <div className="absolute left-1/2 top-0 -translate-x-1/2 w-px h-3 bg-orp/40" />
      <div className="absolute left-1/2 bottom-0 -translate-x-1/2 w-px h-3 bg-orp/40" />
      <div className={`${fontSizeClass} ${fontFamilyClass} font-medium tracking-tight tabular-nums flex items-baseline`}>
        <span className="text-foreground/90 text-right" style={{ width: '6ch' }}>{before}</span>
        <span className="text-orp">{focal}</span>
        <span className="text-foreground/90 text-left" style={{ width: '6ch' }}>{after}</span>
      </div>
    </div>
  );
}

interface PlayerProps {
  tokens: Token[];
  initialIndex?: number;
  wpm: number;
  speedRamp: boolean;
  fontSizeClass: string;
  fontFamilyClass: string;
  onIndexChange?: (i: number) => void;
  onComplete?: () => void;
}

/** Stateful RSVP player; isolated from layout. */
export function useRsvpPlayer({ tokens, initialIndex = 0, wpm, speedRamp }: Omit<PlayerProps, 'fontSizeClass' | 'fontFamilyClass'>) {
  const [index, setIndex] = useState(initialIndex);
  const [playing, setPlaying] = useState(false);
  const [showBreak, setShowBreak] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const timerRef = useRef<number | null>(null);

  const effectiveWpm = useCallback(() => {
    if (!speedRamp || !playing) return wpm;
    const elapsed = (Date.now() - startedAtRef.current) / 1000;
    if (elapsed >= 30) return wpm;
    return wpm * (0.7 + 0.3 * (elapsed / 30));
  }, [wpm, speedRamp, playing]);

  useEffect(() => {
    if (!playing) { if (timerRef.current) window.clearTimeout(timerRef.current); return; }
    if (index >= tokens.length) { setPlaying(false); return; }
    const tok = tokens[index];
    const base = 60000 / effectiveWpm();
    const delay = base * tok.weight;
    timerRef.current = window.setTimeout(() => {
      if (tok.paragraphBreak) {
        setShowBreak(true);
        window.setTimeout(() => setShowBreak(false), 250);
      }
      setIndex(i => i + 1);
    }, delay);
    return () => { if (timerRef.current) window.clearTimeout(timerRef.current); };
  }, [index, playing, tokens, effectiveWpm]);

  const play = useCallback(() => { startedAtRef.current = Date.now(); setPlaying(true); }, []);
  const pause = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => setPlaying(p => !p), []);
  const seek = useCallback((i: number) => setIndex(Math.max(0, Math.min(tokens.length, i))), [tokens.length]);
  const step = useCallback((d: number) => seek(index + d), [index, seek]);

  return { index, playing, showBreak, token: tokens[index] ?? null, play, pause, toggle, seek, step };
}
