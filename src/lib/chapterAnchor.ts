// Re-anchor detected chapter offsets against the FINAL tokenized text so
// chapter positions stay accurate after cleanup, AI rewrites, and whitespace
// normalization.
import { tokenize } from './rsvp';
import type { DetectedChapter } from './chapters';

const norm = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Build a normalized word array from the final document text. */
function normalizedWords(text: string): string[] {
  return tokenize(text).map(t => norm(t.word)).filter(Boolean);
}

/** Find the first token index >= `from` where the title's word sequence appears. */
function findTitle(words: string[], titleWords: string[], from: number, searchWindow = 4000): number {
  if (titleWords.length === 0) return -1;
  const end = Math.min(words.length - titleWords.length, from + searchWindow);
  outer: for (let i = Math.max(0, from); i <= end; i++) {
    for (let j = 0; j < titleWords.length; j++) {
      if (words[i + j] !== titleWords[j]) continue outer;
    }
    return i;
  }
  // Fallback: search the entire doc (handles big drift)
  if (from > 0) return findTitle(words, titleWords, 0, words.length);
  return -1;
}

/**
 * Snap each detected chapter's startPosition to its actual location in
 * `finalText`. Returns chapters in order, with monotonically increasing
 * positions and the first chapter forced to 0.
 */
export function reanchorChapters(detected: DetectedChapter[], finalText: string): DetectedChapter[] {
  if (detected.length === 0) return detected;
  const words = normalizedWords(finalText);
  const total = words.length;

  const out: DetectedChapter[] = [];
  let cursor = 0;
  for (let i = 0; i < detected.length; i++) {
    const c = detected[i];
    // Generic titles ("Part 1", "Front matter") usually aren't in the body —
    // keep their original offset (clamped & monotonically increasing).
    const generic = /^(part|chapter|section|front matter|prologue|epilogue)\b/i.test(c.title.trim()) &&
                    c.title.trim().split(/\s+/).length <= 3;
    let pos: number;
    if (generic) {
      pos = Math.max(cursor, Math.min(c.startPosition, total));
    } else {
      const titleWords = norm(c.title).split(' ').filter(Boolean).slice(0, 8);
      const found = findTitle(words, titleWords, Math.max(cursor, c.startPosition - 200));
      pos = found >= 0 ? found : Math.max(cursor, Math.min(c.startPosition, total));
    }
    // First chapter must start at 0 so nothing is unreachable.
    if (i === 0) pos = 0;
    // Strictly increasing
    if (pos <= cursor && i > 0) pos = Math.min(total, cursor + 1);
    out.push({ ...c, startPosition: pos });
    cursor = pos;
  }
  return out;
}
