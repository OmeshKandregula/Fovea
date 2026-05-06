// Scan already-cleaned book text for in-line chapter/part headings when the
// source format (EPUB with one giant section, plain text dump, etc.) didn't
// hand us structural offsets. This is what saves books like "How To Be A 3% Man"
// where the EPUB ships as a single spine item but contains "Part I:" .. "Part X:"
// headings inside the prose.
import { tokenize } from './rsvp';
import type { DetectedChapter, DetectionResult } from './chapters';

const ROMAN = 'M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})';
const HEADING_RE = new RegExp(
  String.raw`(?:^|(?<=[\s.!?"'\u201D\u2019\)\]\}\u2014\u2013-]))` +
    String.raw`(Chapter|Book|Part|Section)\s+` +
    `(\\d{1,3}|${ROMAN}|One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve|Thirteen|Fourteen|Fifteen|Sixteen|Seventeen|Eighteen|Nineteen|Twenty)` +
    String.raw`\b[\s.:\-\u2014\u2013]+([^\n]{0,80})`,
  'gi',
);

const NAMED_RE = /(?:^|(?<=[\s.!?"'\u201D\u2019\)\]\}\u2014\u2013-]))(Prologue|Epilogue|Introduction|Foreword|Preface|Acknowledgements?|Conclusion|Afterword)\b/gi;

const ROMAN_VALUES: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15, XVI: 16, XVII: 17, XVIII: 18, XIX: 19, XX: 20, XXI: 21, XXII: 22, XXIII: 23, XXIV: 24, XXV: 25, XXVI: 26, XXVII: 27, XXVIII: 28, XXIX: 29, XXX: 30 };
const WORD_VALUES: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };

function parseNumber(raw: string): number | null {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw);
  const upper = raw.toUpperCase();
  if (ROMAN_VALUES[upper]) return ROMAN_VALUES[upper];
  const lower = raw.toLowerCase();
  if (WORD_VALUES[lower]) return WORD_VALUES[lower];
  return null;
}

interface RawHit { charIndex: number; kind: string; number: number | null; tail: string; raw: string; }

function scan(text: string): RawHit[] {
  const hits: RawHit[] = [];
  HEADING_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = HEADING_RE.exec(text))) {
    const kind = m[1];
    const num = parseNumber(m[2]);
    if (num == null) continue;
    hits.push({ charIndex: m.index, kind, number: num, tail: (m[3] || '').trim(), raw: `${kind} ${m[2]}` });
  }
  NAMED_RE.lastIndex = 0;
  while ((m = NAMED_RE.exec(text))) {
    hits.push({ charIndex: m.index, kind: m[1], number: null, tail: '', raw: m[1] });
  }
  hits.sort((a, b) => a.charIndex - b.charIndex);
  return hits;
}

/**
 * Pick the dominant heading kind (Chapter > Part > Section > Book) where the
 * numbers form an increasing sequence starting near 1. Returns the indexes of
 * the hits that belong to the canonical run plus optional named pre/postludes.
 */
function selectRun(hits: RawHit[]): RawHit[] {
  const groups = new Map<string, RawHit[]>();
  for (const h of hits) {
    if (h.number == null) continue;
    const k = h.kind.toLowerCase();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(h);
  }
  let best: RawHit[] = [];
  let bestSpan = 0;
  const priority = ['chapter', 'part', 'section', 'book'];
  for (const kind of priority) {
    const list = groups.get(kind);
    if (!list || list.length < 3) continue;
    // For each occurrence of "N=1" (or earliest entry), build a strictly
    // increasing run and keep the one with the largest character span — that
    // skips the table-of-contents which is densely packed at the front.
    const startPositions = list.map((h, i) => ({ h, i })).filter(x => x.h.number === 1);
    const seeds = startPositions.length ? startPositions.map(s => s.i) : [0];
    for (const startIdx of seeds) {
      const seq: RawHit[] = [];
      let last = 0;
      for (let i = startIdx; i < list.length; i++) {
        const n = list[i].number ?? -1;
        if (n > last) { seq.push(list[i]); last = n; }
      }
      if (seq.length < 3) continue;
      const span = seq[seq.length - 1].charIndex - seq[0].charIndex;
      // Prefer larger spans; on tie prefer more entries.
      if (span > bestSpan || (span === bestSpan && seq.length > best.length)) {
        best = seq;
        bestSpan = span;
      }
    }
    if (best.length >= 3) break;
  }
  if (best.length === 0) return [];
  const runStart = best[0].charIndex;
  const runEnd = best[best.length - 1].charIndex;
  const named = hits.filter(h => h.number == null && (h.charIndex < runStart || h.charIndex > runEnd));
  return [...named.filter(h => h.charIndex < runStart), ...best, ...named.filter(h => h.charIndex > runEnd)];
}

function charToWordIndex(text: string, charIdx: number): number {
  return tokenize(text.slice(0, charIdx)).length;
}

/**
 * Detect chapters from cleaned text. Returns null if no confident structure
 * was found (caller should fall back to splitEqual).
 */
export function detectChaptersFromText(text: string): DetectionResult | null {
  if (text.length < 4000) return null;
  const hits = scan(text);
  const run = selectRun(hits);
  if (run.length < 3) return null;
  const chapters: DetectedChapter[] = run.map((h, i) => {
    const tail = h.tail && h.tail.length <= 60 ? `: ${h.tail.replace(/[\s.:\-\u2014\u2013]+$/, '')}` : '';
    const title = h.number != null ? `${h.kind} ${h.number}${tail}` : h.kind;
    return { title, startPosition: charToWordIndex(text, h.charIndex) };
  });
  // Force the first chapter to start at 0 (front matter merges in).
  if (chapters[0].startPosition > 0) {
    chapters.unshift({ title: 'Front matter', startPosition: 0 });
  }
  return { method: 'html_heading', chapters, confidence: 0.7 };
}
