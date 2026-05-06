import { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { Token } from '@/lib/rsvp';

interface Props {
  token: Token | null;
  fontSizeClass: string;
  fontFamilyClass: string;
  letterSpacing?: number; // em
  highSpeed?: boolean; // disables heavy effects above ~600 wpm
}

/**
 * RSVP word with ORP letter pinned to a fixed screen anchor.
 * The word is rendered, the ORP letter is measured, and the entire row is
 * translated horizontally so the focal letter sits on the central guide.
 * In chunk mode (multi-word), the focal sub-word is subtly emphasised so the
 * eye still has a single landing zone even at high WPM.
 */
export function WordDisplay({ token, fontSizeClass, fontFamilyClass, letterSpacing = -0.03, highSpeed = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const focalRef = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    if (!wrapRef.current || !focalRef.current) return;
    const wrap = wrapRef.current.getBoundingClientRect();
    const focal = focalRef.current.getBoundingClientRect();
    const focalCenter = focal.left + focal.width / 2;
    const anchor = wrap.left + wrap.width / 2;
    setShift(prev => prev + (anchor - focalCenter));
  }, [token?.word, token?.orp, fontSizeClass, fontFamilyClass, letterSpacing]);

  if (!token) {
    return <div className={`${fontSizeClass} ${fontFamilyClass} font-display text-text-3`}>—</div>;
  }

  // For chunk mode, find the longest sub-word and split around it for emphasis.
  const isChunk = token.word.includes(' ');
  const chars = [...token.word];
  const before = chars.slice(0, token.orp).join('');
  const focal = chars[token.orp] ?? '';
  const after = chars.slice(token.orp + 1).join('');

  // chunk-mode: split before/after on the chunk-word boundary that contains the ORP
  let chunkLeft = '', chunkFocal = before + focal + after, chunkRight = '';
  if (isChunk) {
    const words = token.word.split(' ');
    let cum = 0;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const start = cum;
      const end = cum + w.length;
      if (token.orp >= start && token.orp <= end) {
        chunkLeft = words.slice(0, i).join(' ') + (i ? ' ' : '');
        chunkFocal = w;
        chunkRight = (i < words.length - 1 ? ' ' : '') + words.slice(i + 1).join(' ');
        break;
      }
      cum = end + 1; // +1 for space
    }
  }

  return (
    <div ref={wrapRef} className="relative w-full flex items-center justify-center select-none">
      {/* center guide */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-px h-32 bg-foreground/[0.03]" />
      <div
        className={`${fontSizeClass} ${fontFamilyClass} font-display font-medium tabular-nums whitespace-pre flex items-baseline`}
        style={{
          letterSpacing: `${letterSpacing}em`,
          lineHeight: 1,
          transform: `translateX(${shift}px)`,
          transition: highSpeed
            ? 'transform 40ms linear'
            : 'transform 90ms cubic-bezier(0.2, 0.8, 0.2, 1)',
          willChange: 'transform',
        }}>
        {isChunk ? (
          <>
            <span className="text-text-2/80">{chunkLeft}</span>
            <span className="text-foreground">
              {chunkFocal.split('').map((c, i) => {
                const isOrp = i === token.orp - chunkLeft.length;
                if (isOrp) return <span key={i} ref={focalRef} className="text-orp animate-orp-glow">{c}</span>;
                return <span key={i}>{c}</span>;
              })}
            </span>
            <span className="text-text-2/80">{chunkRight}</span>
          </>
        ) : (
          <>
            <span className="text-foreground">{before}</span>
            <span ref={focalRef} className="text-orp animate-orp-glow">{focal}</span>
            <span className="text-foreground">{after}</span>
          </>
        )}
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

/** Stateful RSVP player; isolated from layout.
 * When `externalDrive` is true, the internal cadence timer is suspended so an
 * outside source (e.g. TTS word boundary events) can drive `seek` for perfect
 * audio/visual sync. `playing` still reflects user intent.
 */
export function useRsvpPlayer({ tokens, initialIndex = 0, wpm, speedRamp, externalDrive = false }: Omit<PlayerProps, 'fontSizeClass' | 'fontFamilyClass'> & { externalDrive?: boolean }) {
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
    if (!playing || externalDrive) { if (timerRef.current) window.clearTimeout(timerRef.current); return; }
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
  }, [index, playing, tokens, effectiveWpm, externalDrive]);

  const play = useCallback(() => { startedAtRef.current = Date.now(); setPlaying(true); }, []);
  const pause = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => setPlaying(p => !p), []);
  const seek = useCallback((i: number) => setIndex(Math.max(0, Math.min(tokens.length, i))), [tokens.length]);
  const step = useCallback((d: number) => seek(index + d), [index, seek]);

  return { index, playing, showBreak, token: tokens[index] ?? null, play, pause, toggle, seek, step };
}
