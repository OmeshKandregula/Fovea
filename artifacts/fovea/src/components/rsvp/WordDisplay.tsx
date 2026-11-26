import { memo, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import type { Token } from '@/lib/rsvp';

interface Props {
  token: Token | null;
  fontSizeClass: string;
  fontFamilyClass: string;
  letterSpacing?: number; // em
  highSpeed?: boolean; // disables heavy effects above ~600 wpm
}

/**
 * RSVP word with the ORP (focal) letter pinned to the horizontal centre.
 *
 * Layout is measured with offsetLeft/offsetWidth (untransformed layout
 * values), so the shift is computed absolutely for every word rather than
 * accumulated from the previous frame. Very long words are scaled down so they
 * never overflow the screen on phones.
 */
export const WordDisplay = memo(function WordDisplay({ token, fontSizeClass, fontFamilyClass, letterSpacing = -0.03, highSpeed = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const focalRef = useRef<HTMLSpanElement>(null);
  const [layout, setLayout] = useState({ shift: 0, scale: 1 });
  const [measureTick, setMeasureTick] = useState(0);

  // Re-measure when the container resizes (rotation, iPad split view) and
  // once web fonts finish loading (glyph widths change).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const bump = () => setMeasureTick(t => t + 1);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(bump) : null;
    ro?.observe(el);
    document.fonts?.ready.then(bump).catch(() => {});
    return () => ro?.disconnect();
  }, []);

  useLayoutEffect(() => {
    const wrap = wrapRef.current, row = rowRef.current, focal = focalRef.current;
    if (!wrap || !row || !focal) return;
    const rowWidth = row.offsetWidth;
    const focalCenter = focal.offsetLeft + focal.offsetWidth / 2;
    const shift = rowWidth / 2 - focalCenter;
    // Furthest extent of the word from the focal anchor, either side.
    const extent = Math.max(focalCenter, rowWidth - focalCenter, 1);
    const half = wrap.clientWidth / 2 - 8;
    const scale = half > 0 ? Math.min(1, half / extent) : 1;
    setLayout(prev => (Math.abs(prev.shift - shift) < 0.25 && Math.abs(prev.scale - scale) < 0.002 ? prev : { shift, scale }));
  }, [token?.word, token?.orp, fontSizeClass, fontFamilyClass, letterSpacing, measureTick]);

  const accentStyle: React.CSSProperties = {
    color: 'hsl(var(--accent))',
    textShadow: highSpeed ? undefined : '0 0 28px hsl(var(--accent) / 0.28)',
  };

  let content: React.ReactNode;
  if (!token) {
    content = <span ref={focalRef} className="text-text-3">—</span>;
  } else if (token.word.includes(' ')) {
    // Chunk mode: emphasise the sub-word that contains the ORP letter.
    const words = token.word.split(' ');
    let chunkLeft = '', chunkFocal = token.word, chunkRight = '', focalStart = 0;
    let cum = 0;
    for (let i = 0; i < words.length; i++) {
      const start = cum;
      const end = cum + words[i].length;
      if (token.orp >= start && token.orp < end) {
        chunkLeft = words.slice(0, i).join(' ') + (i ? ' ' : '');
        chunkFocal = words[i];
        chunkRight = (i < words.length - 1 ? ' ' : '') + words.slice(i + 1).join(' ');
        focalStart = start;
        break;
      }
      cum = end + 1; // +1 for space
    }
    const orpInFocal = token.orp - focalStart;
    content = (
      <>
        <span className="text-text-2">{chunkLeft}</span>
        <span className="text-text-1">
          {chunkFocal.slice(0, orpInFocal)}
          <span ref={focalRef} style={accentStyle}>{chunkFocal.charAt(orpInFocal)}</span>
          {chunkFocal.slice(orpInFocal + 1)}
        </span>
        <span className="text-text-2">{chunkRight}</span>
      </>
    );
  } else {
    const w = token.word;
    content = (
      <>
        <span className="text-text-1">{w.slice(0, token.orp)}</span>
        <span ref={focalRef} style={accentStyle}>{w.charAt(token.orp)}</span>
        <span className="text-text-1">{w.slice(token.orp + 1)}</span>
      </>
    );
  }

  return (
    <div ref={wrapRef} className="relative w-full flex items-center justify-center select-none py-5 overflow-hidden" aria-live="off">
      {/* Focal guides: short ticks above and below the pinned letter */}
      <div aria-hidden className="absolute left-1/2 top-0 -translate-x-1/2 w-px h-3 rounded-full" style={{ background: 'hsl(var(--accent) / 0.35)' }} />
      <div aria-hidden className="absolute left-1/2 bottom-0 -translate-x-1/2 w-px h-3 rounded-full" style={{ background: 'hsl(var(--accent) / 0.35)' }} />
      <div style={{ transform: `scale(${layout.scale})`, transformOrigin: 'center center' }}>
        <div
          ref={rowRef}
          className={`${fontSizeClass} ${fontFamilyClass} relative font-medium whitespace-pre flex items-baseline`}
          style={{
            letterSpacing: `${letterSpacing}em`,
            lineHeight: 1.1,
            transform: `translateX(${layout.shift}px)`,
          }}>
          {content}
        </div>
      </div>
    </div>
  );
});

interface PlayerOptions {
  tokens: Token[];
  initialIndex?: number;
  wpm: number;
  speedRamp: boolean;
  /**
   * When true, the internal cadence timer is suspended so an outside source
   * (e.g. TTS boundary events) can drive `seek` for audio/visual sync.
   * `playing` still reflects user intent, and reaching the end still stops.
   */
  externalDrive?: boolean;
}

/** Stateful RSVP player; isolated from layout. */
export function useRsvpPlayer({ tokens, initialIndex = 0, wpm, speedRamp, externalDrive = false }: PlayerOptions) {
  const [index, setIndex] = useState(() => Math.max(0, Math.min(tokens.length, initialIndex)));
  const [playing, setPlaying] = useState(false);
  const [showBreak, setShowBreak] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const breakTimerRef = useRef<number | null>(null);
  // wpm / ramp live in refs so changing speed (e.g. dragging the WPM slider)
  // doesn't cancel and restart the current word's timer — which froze the
  // display while dragging. The new speed applies from the next word.
  const wpmRef = useRef(wpm);
  wpmRef.current = wpm;
  const rampRef = useRef(speedRamp);
  rampRef.current = speedRamp;
  const lenRef = useRef(tokens.length);
  lenRef.current = tokens.length;

  // Restart the speed ramp on every play transition (including resume).
  // Declared before the timer effect so it runs first in the same commit.
  useEffect(() => {
    if (playing) startedAtRef.current = Date.now();
  }, [playing]);

  useEffect(() => {
    if (!playing) return;
    // End-of-text check runs before the externalDrive early return so TTS-driven
    // playback also stops at the end of the book.
    if (index >= tokens.length) { setPlaying(false); return; }
    if (externalDrive) return;
    const tok = tokens[index];
    const elapsed = (Date.now() - startedAtRef.current) / 1000;
    const base = Math.max(30, wpmRef.current);
    const ewpm = rampRef.current && elapsed < 30 ? base * (0.7 + 0.3 * (elapsed / 30)) : base;
    // weight is the token's duration in word units (sum over the chunk's
    // words in chunk mode), so 2-3 word chunks don't run 2-3x too fast.
    const delay = (60000 / ewpm) * (tok.weight || (tok.words ?? 1));
    const t = window.setTimeout(() => {
      if (tok.paragraphBreak) {
        setShowBreak(true);
        if (breakTimerRef.current) window.clearTimeout(breakTimerRef.current);
        breakTimerRef.current = window.setTimeout(() => setShowBreak(false), 320);
      }
      setIndex(i => i + 1);
    }, delay);
    return () => window.clearTimeout(t);
  }, [index, playing, tokens, externalDrive]);

  useEffect(() => () => { if (breakTimerRef.current) window.clearTimeout(breakTimerRef.current); }, []);

  const play = useCallback(() => setPlaying(true), []);
  const pause = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => setPlaying(p => !p), []);
  const seek = useCallback((i: number) => setIndex(Math.max(0, Math.min(lenRef.current, Math.round(i)))), []);
  const step = useCallback((d: number) => setIndex(i => Math.max(0, Math.min(lenRef.current, i + d))), []);

  return { index, playing, showBreak, token: tokens[index] ?? null, play, pause, toggle, seek, step };
}

export type RsvpPlayer = ReturnType<typeof useRsvpPlayer>;
