// Tiny seek-by-position input. Accepts a raw word index ("1234") or an
// mm:ss / h:mm:ss timestamp that's converted to a word index using the
// current WPM. Returns 0-based absolute word index via onJump.
import { useState } from 'react';
import { CornerDownLeft } from 'lucide-react';

interface Props {
  totalWords: number;
  wpm: number;
  onJump: (wordIndex: number) => void;
  /** Compact pill version for headers; otherwise inline form */
  compact?: boolean;
}

function parseInput(raw: string, wpm: number): number | null {
  const v = raw.trim();
  if (!v) return null;
  // mm:ss or h:mm:ss
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(v)) {
    const parts = v.split(':').map(Number);
    const sec = parts.length === 3
      ? parts[0] * 3600 + parts[1] * 60 + parts[2]
      : parts[0] * 60 + parts[1];
    return Math.max(0, Math.round((sec / 60) * Math.max(60, wpm)));
  }
  // raw word index
  if (/^\d+$/.test(v)) return Math.max(0, Number(v));
  return null;
}

export function JumpToWord({ totalWords, wpm, onJump, compact }: Props) {
  const [val, setVal] = useState('');
  const [err, setErr] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInput(val, wpm);
    if (n == null) { setErr(true); return; }
    onJump(Math.min(totalWords - 1, n));
    setErr(false);
    setVal('');
  };

  return (
    <form
      onSubmit={submit}
      onPointerDown={(e) => e.stopPropagation()}
      className={`inline-flex items-center gap-1 rounded-full border ${err ? 'border-destructive/60' : 'border-hairline'} ${compact ? 'px-2 py-1' : 'px-2.5 py-1.5'} bg-background/40`}
      title="Jump to word index or mm:ss timestamp">
      <input
        value={val}
        onChange={(e) => { setVal(e.target.value); setErr(false); }}
        placeholder="word # or mm:ss"
        inputMode="numeric"
        className={`bg-transparent outline-none font-mono text-text-1 placeholder:text-text-3/60 ${compact ? 'w-24 text-[11px]' : 'w-32 text-xs'}`}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <button type="submit" className="text-text-3 hover:text-accent transition-colors p-0.5">
        <CornerDownLeft className="w-3 h-3" />
      </button>
    </form>
  );
}
