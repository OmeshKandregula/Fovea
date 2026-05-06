// Small "Sync quality" indicator + popover with debug-friendly chapter
// detection details so the user can verify front matter vs chapters are
// numbered correctly and consistently.
import { useMemo, useState } from 'react';
import { Activity, X } from 'lucide-react';
import { type Chapter, chapterLabel } from '@/lib/chaptersCloud';

interface Props {
  chapters: Chapter[];
  totalWords: number;
}

function diagnose(chapters: Chapter[], totalWords: number) {
  const issues: string[] = [];
  const numbered: { c: Chapter; n: number }[] = [];
  for (const c of chapters) {
    const lbl = chapterLabel(c);
    if (/^\d+$/.test(lbl)) numbered.push({ c, n: Number(lbl) });
  }
  // Are numbered chapters strictly 1..N contiguous?
  const seq = numbered.map(x => x.n);
  let contiguous = seq.length > 0 && seq[0] === 1;
  for (let i = 1; i < seq.length; i++) {
    if (seq[i] !== seq[i - 1] + 1) { contiguous = false; break; }
  }
  if (!contiguous && numbered.length > 0) issues.push(`Numbered chapters not contiguous (${seq.join(', ')})`);

  // Front matter / non-numbered preludes only at the start
  let firstNumberedIdx = chapters.findIndex(c => /^\d+$/.test(chapterLabel(c)));
  for (let i = 0; i < chapters.length; i++) {
    const isNum = /^\d+$/.test(chapterLabel(chapters[i]));
    if (!isNum && firstNumberedIdx >= 0 && i > firstNumberedIdx) {
      // Allow trailing labels like Epilogue / Acknowledgments
      const t = chapters[i].title.toLowerCase();
      if (!/(epilogue|conclusion|acknowledg|appendix|afterword)/.test(t)) {
        issues.push(`"${chapters[i].title}" appears after Chapter 1 but isn't numbered`);
      }
    }
  }

  // Tiny chapters likely indicate TOC bleed
  const tiny = chapters.filter(c => c.wordCount > 0 && c.wordCount < 25);
  if (tiny.length >= 3) issues.push(`${tiny.length} chapters under 25 words`);

  // Coverage
  const covered = chapters.reduce((acc, c) => acc + Math.max(0, c.endPosition - c.startPosition), 0);
  const coverage = totalWords > 0 ? covered / totalWords : 1;
  if (coverage < 0.95) issues.push(`Only ${Math.round(coverage * 100)}% of words covered`);

  let quality: 'good' | 'ok' | 'low' = 'good';
  if (issues.length === 0 && contiguous && numbered.length >= Math.max(1, chapters.length - 3)) {
    quality = 'good';
  } else if (issues.length <= 2) {
    quality = 'ok';
  } else {
    quality = 'low';
  }
  return { quality, issues, numbered: numbered.length, contiguous, coverage };
}

const QUALITY_STYLES: Record<'good' | 'ok' | 'low', { dot: string; label: string }> = {
  good: { dot: 'hsl(var(--success, 142 70% 45%))', label: 'Good' },
  ok:   { dot: 'hsl(45 90% 55%)',                  label: 'Fair' },
  low:  { dot: 'hsl(0 75% 60%)',                   label: 'Low'  },
};

export function SyncQualityBadge({ chapters, totalWords }: Props) {
  const [open, setOpen] = useState(false);
  const diag = useMemo(() => diagnose(chapters, totalWords), [chapters, totalWords]);
  if (chapters.length === 0) return null;
  const style = QUALITY_STYLES[diag.quality];

  return (
    <>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        title="Chapter sync quality"
        className="inline-flex items-center gap-1.5 rounded-full border border-hairline px-2 py-1 text-[10px] font-mono uppercase tracking-[0.18em] text-text-2 hover:text-text-1 transition-colors">
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: style.dot, boxShadow: `0 0 6px ${style.dot}` }} />
        Sync · {style.label}
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6"
          onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-background/70 backdrop-blur-sm" />
          <div
            className="relative w-full max-w-lg rounded-2xl border border-hairline overflow-hidden flex flex-col"
            style={{ background: 'hsl(240 12% 7%)', maxHeight: '80vh' }}
            onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent" />
                <span className="font-mono text-[10px] tracking-[0.3em] uppercase text-text-2">
                  Chapter sync · {style.label}
                </span>
              </div>
              <button onClick={() => setOpen(false)} className="text-text-3 hover:text-text-1">
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="px-5 py-4 border-b border-hairline grid grid-cols-3 gap-3 text-center shrink-0">
              <Stat label="Chapters" value={String(chapters.length)} />
              <Stat label="Numbered" value={String(diag.numbered)} />
              <Stat label="Coverage" value={`${Math.round(diag.coverage * 100)}%`} />
            </div>

            {diag.issues.length > 0 && (
              <div className="px-5 py-3 border-b border-hairline shrink-0">
                <div className="font-mono text-[9px] tracking-[0.3em] uppercase text-text-3 mb-1.5">Issues</div>
                <ul className="space-y-1 text-[12px] text-text-2">
                  {diag.issues.map((i, k) => <li key={k}>· {i}</li>)}
                </ul>
              </div>
            )}

            <div className="overflow-y-auto">
              <table className="w-full text-[11px] font-mono">
                <thead className="text-text-3 sticky top-0" style={{ background: 'hsl(240 12% 7%)' }}>
                  <tr className="border-b border-hairline">
                    <th className="text-left px-5 py-2 font-normal w-12">#</th>
                    <th className="text-left px-2 py-2 font-normal w-12">Lbl</th>
                    <th className="text-left px-2 py-2 font-normal">Title</th>
                    <th className="text-right px-2 py-2 font-normal">Start</th>
                    <th className="text-right px-5 py-2 font-normal">Words</th>
                  </tr>
                </thead>
                <tbody>
                  {chapters.map(c => {
                    const lbl = chapterLabel(c);
                    const isNum = /^\d+$/.test(lbl);
                    return (
                      <tr key={c.id} className="border-b border-hairline/60">
                        <td className="px-5 py-1.5 text-text-3 tabular-nums">{c.chapterNumber}</td>
                        <td className={`px-2 py-1.5 tabular-nums ${isNum ? 'text-accent' : 'text-text-2'}`}>{lbl}</td>
                        <td className="px-2 py-1.5 text-text-1 truncate max-w-[220px]" title={c.title}>{c.title}</td>
                        <td className="px-2 py-1.5 text-right text-text-3 tabular-nums">{c.startPosition}</td>
                        <td className="px-5 py-1.5 text-right text-text-2 tabular-nums">{c.wordCount}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-display text-lg text-text-1 tabular-nums">{value}</div>
      <div className="font-mono text-[9px] tracking-[0.25em] uppercase text-text-3 mt-0.5">{label}</div>
    </div>
  );
}
