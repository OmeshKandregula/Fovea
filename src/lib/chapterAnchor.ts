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

function findBestTitle(units: Unit[], seq: string[], fromToken: number): number {
  if (seq.length === 0) return -1;
  let bestToken = -1;
  let bestScore = -Infinity;
  outer: for (let i = 0; i <= units.length - seq.length; i++) {
    if (units[i].tokenIndex < fromToken) continue;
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
    score += Math.min(20, tokenIndex / 5000);
    if (score > bestScore) {
      bestScore = score;
      bestToken = tokenIndex;
    }
  }
  return bestToken;
}

function isPrimaryTitle(title: string): boolean {
  const t = norm(title);
  return /^(chapter|book)\s+(\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/.test(t) ||
    /^(introduction|prologue|preface|epilogue|conclusion|acknowledgments|acknowledgements)$/.test(t);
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

  let cursor = 0;
  const anchored: T[] = detected.map((c, i) => {
    const words = titleWords(c.title);
    const found = findBestTitle(units, words, Math.max(0, cursor - 20));
    let pos = found >= 0 ? found : Math.max(cursor, Math.min(c.startPosition, total));
    if (i === 0 || /^front matter$/i.test(c.title.trim())) pos = 0;
    if (pos < cursor && i > 0) pos = cursor;
    cursor = pos;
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
  const filtered = primaryCount >= 2
    ? deduped.filter((c, i) => i === 0 || isPrimaryTitle(c.title))
    : deduped.filter((c, i) => i === 0 || !isStructuralNoise(c.title));

  return filtered.map((c, i) => ({
    ...c,
    startPosition: i === 0 ? 0 : Math.max(filtered[i - 1].startPosition + 1, Math.min(c.startPosition, total)),
  }));
}
