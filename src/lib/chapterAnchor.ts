// Re-anchor detected chapter offsets against the FINAL tokenized text so
// chapter positions stay accurate after cleanup, AI rewrites, and whitespace
// normalization. PDF extraction often sees the table of contents as chapters;
// this module deliberately prefers the real in-book occurrence over TOC hits.
import { tokenize } from './rsvp';
import type { DetectedChapter } from './chapters';

type ChapterLike = DetectedChapter & { id?: string; endPosition?: number; wordCount?: number };
type Unit = { word: string; tokenIndex: number };

const norm = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();

const titleWords = (title: string) => norm(title).split(' ').filter(Boolean).slice(0, 12);

function normalizedUnits(text: string): Unit[] {
  const units: Unit[] = [];
  tokenize(text).forEach((t, tokenIndex) => {
    for (const part of norm(t.word).split(' ')) {
      if (part) units.push({ word: part, tokenIndex });
    }
  });
  return units;
}

function headingDensity(units: Unit[], start: number, window = 90): number {
  const headingWords = new Set(['chapter', 'section', 'part', 'book', 'worksheet', 'contents', 'introduction', 'acknowledgments']);
  let count = 0;
  const end = Math.min(units.length, start + window);
  for (let i = start; i < end; i++) if (headingWords.has(units[i].word)) count++;
  return count;
}

function findBestTitle(units: Unit[], seq: string[], expectedToken: number): number {
  if (seq.length === 0) return -1;
  let bestToken = -1;
  let bestScore = -Infinity;
  const genericShort = seq.length <= 2 && /^(chapter|book|section|part)$/.test(seq[0] ?? '');
  outer: for (let i = 0; i <= units.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) {
      if (units[i + j].word !== seq[j]) continue outer;
    }
    const tokenIndex = units[i].tokenIndex;
    const density = headingDensity(units, i + seq.length);
    // TOC entries are dense with more headings immediately after them. Real
    // chapter starts are followed by prose, dialogue, or body text.
    let score = 100 - density * 30;
    if (density >= 4) score -= 120;
    if (tokenIndex < 600 && units.length > 3000 && density >= 2) score -= 80;
    if (genericShort) score -= Math.abs(tokenIndex - expectedToken) / 150;
    if (score > bestScore) {
      bestScore = score;
      bestToken = tokenIndex;
    }
  }
  return bestToken;
}

function isPrimaryTitle(title: string): boolean {
  const t = norm(title);
  if (/\bsee page\b/.test(t)) return false;
  return /^(chapter|book)\s+(\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/.test(t) ||
    /^(introduction|prologue|preface|epilogue|conclusion|acknowledgments|acknowledgements)$/.test(t);
}

function chapterNumber(title: string): number | null {
  const words: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
    eighteen: 18, nineteen: 19, twenty: 20,
  };
  const match = norm(title).match(/^(chapter|book)\s+(\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/);
  if (!match) return null;
  const raw = match[2];
  if (/^\d+$/.test(raw)) return Number(raw);
  if (words[raw]) return words[raw];
  const roman: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20 };
  return roman[raw] ?? null;
}

function isStructuralNoise(title: string): boolean {
  const t = norm(title);
  if (!t) return true;
  if (/^(contents|table of contents|dedication|also by|overview|worksheet|section|part)\b/.test(t)) return true;
  if (/^(c|\d+|\d+ principles|5|chapter \d+ see page)\b/.test(t)) return true;
  if (/^[\W_]+$/.test(title.trim())) return true;
  return false;
}

function betterDuplicate<T extends ChapterLike>(a: T, b: T): T {
  const aw = titleWords(a.title).length;
  const bw = titleWords(b.title).length;
  const ap = isPrimaryTitle(a.title) ? 1 : 0;
  const bp = isPrimaryTitle(b.title) ? 1 : 0;
  if (ap !== bp) return bp > ap ? b : a;
  return bw > aw ? b : a;
}

/**
 * Snap detected chapter starts to their actual location in `finalText`, remove
 * table-of-contents duplicates, and drop worksheet/subheading noise when real
 * book chapters are available.
 */
export function reanchorChapters<T extends ChapterLike>(detected: T[], finalText: string): T[] {
  if (detected.length === 0) return detected;
  const units = normalizedUnits(finalText);
  const total = tokenize(finalText).length;

  const anchored: T[] = detected.map((c, i) => {
    const words = titleWords(c.title);
    const found = findBestTitle(units, words, c.startPosition);
    let pos = found >= 0 ? found : Math.min(c.startPosition, total);
    if (i === 0 || /^front matter$/i.test(c.title.trim())) pos = 0;
    return { ...c, startPosition: pos };
  }).sort((a, b) => a.startPosition - b.startPosition);

  const deduped: T[] = [];
  for (const c of anchored) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.startPosition - c.startPosition) <= 12) {
      deduped[deduped.length - 1] = { ...betterDuplicate(prev, c), startPosition: Math.min(prev.startPosition, c.startPosition) };
    } else {
      deduped.push(c);
    }
  }

  const primaryCount = deduped.filter(c => isPrimaryTitle(c.title)).length;
  const numbered = deduped.map((c, i) => ({ c, i, num: chapterNumber(c.title) })).filter(x => x.num != null) as Array<{ c: T; i: number; num: number }>;
  let mainRun = new Set<number>();
  let mainRunSpan = Infinity;
  for (let s = 0; s < numbered.length; s++) {
    if (numbered[s].num !== 1) continue;
    const run: number[] = [];
    let next = 1;
    for (let j = s; j < numbered.length; j++) {
      if (numbered[j].num === next) {
        run.push(numbered[j].i);
        next++;
      }
    }
    const span = run.length > 1 ? deduped[run[run.length - 1]].startPosition - deduped[run[0]].startPosition : Infinity;
    if (run.length > mainRun.size || (run.length === mainRun.size && span < mainRunSpan)) {
      mainRun = new Set(run);
      mainRunSpan = span;
    }
  }
  const runStart = mainRun.size ? Math.min(...[...mainRun].map(i => deduped[i].startPosition)) : Infinity;
  const runEnd = mainRun.size ? Math.max(...[...mainRun].map(i => deduped[i].startPosition)) : -1;
  const filtered = mainRun.size >= 3
    ? deduped.filter((c, i) => i === 0 || mainRun.has(i) || (chapterNumber(c.title) == null && isPrimaryTitle(c.title) && (c.startPosition < runStart || c.startPosition > runEnd)))
    : primaryCount >= 2
    ? deduped.filter((c, i) => i === 0 || isPrimaryTitle(c.title))
    : deduped.filter((c, i) => i === 0 || !isStructuralNoise(c.title));

  return filtered.map((c, i) => ({
    ...c,
    startPosition: i === 0 ? 0 : Math.max(filtered[i - 1].startPosition + 1, Math.min(c.startPosition, total)),
  }));
}
