// Chapter detection across formats. Pure functions — no React, no Supabase.
// Output: an ordered list of chapters with start word index in the FINAL document text.
import type { PdfLine } from './pdf';

export type DetectionMethod = 'epub_native' | 'pdf_heuristic' | 'pdf_split' | 'html_heading' | 'single';

export interface DetectedChapter {
  title: string;
  /** Word index (0-based) into document text where chapter begins. */
  startPosition: number;
  level?: 1 | 2 | 3;
}

export interface DetectionResult {
  method: DetectionMethod;
  chapters: DetectedChapter[];
  /** Confidence 0–1; only meaningful for PDF heuristics. */
  confidence: number;
}

const SPLIT_TARGET = 3000;
const MIN_HIGH_CONFIDENCE = 3;
const CHAPTER_LINE_RE = /^(chapter|book)\b[\s.:#-]*([0-9ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i;

/** EPUB / article: caller already produced ordered offsets — just label them. */
export function fromOffsets(items: { title: string; wordOffset: number; level?: 1 | 2 | 3 }[], method: DetectionMethod): DetectionResult {
  const chapters = items
    .filter((c, i, a) => i === 0 || c.wordOffset > a[i - 1].wordOffset)
    .map((c, i) => ({
      title: c.title || `Chapter ${i + 1}`,
      startPosition: c.wordOffset,
      level: c.level,
    }));
  return { method, chapters, confidence: 1 };
}

export function isPoorChapterSplit(chapters: DetectedChapter[], totalWords: number): boolean {
  if (chapters.length <= 1) return true;
  const normalizedTitles = chapters.map(c => c.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()).filter(Boolean);
  const uniqueTitles = new Set(normalizedTitles);
  const spans = chapters.map((c, i) => (i + 1 < chapters.length ? chapters[i + 1].startPosition : totalWords) - c.startPosition);
  const largest = Math.max(...spans);
  return (chapters.length <= 2 && largest > totalWords * 0.85) || (uniqueTitles.size <= 1 && chapters.length > 1);
}

/** Detect chapters from PDF lines using typography + textual heuristics. */
export function detectPdfChapters(lines: PdfLine[], totalText: string): DetectionResult {
  if (lines.length === 0) {
    return splitEqual(totalText);
  }
  // Body font size = median
  const sizes = [...lines.map(l => l.size)].sort((a, b) => a - b);
  const bodySize = sizes[Math.floor(sizes.length / 2)];

  // Build cumulative word offsets per line (matches join structure of extractor)
  const wordOffsets: number[] = [];
  let cum = 0;
  for (const ln of lines) {
    wordOffsets.push(cum);
    cum += ln.text.split(/\s+/).filter(Boolean).length;
  }

  type Cand = { idx: number; score: number; title: string };
  const candidates: Cand[] = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const words = ln.text.split(/\s+/).filter(Boolean);
    if (words.length === 0 || words.length > 14) continue;
    let score = 0;
    // Keyword pattern
    if (CHAPTER_LINE_RE.test(ln.text)) {
      score += 8;
    } else if (/^(part|section|unit|module)\b[\s.:#-]*([0-9ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i.test(ln.text)) {
      score += 3;
    }
    // ALL CAPS + short
    const letters = ln.text.replace(/[^a-zA-Z]/g, '');
    if (letters.length >= 4 && letters === letters.toUpperCase() && words.length <= 8) {
      score += 2;
    }
    // Larger than body
    if (ln.size > bodySize * 1.25) score += 2;
    if (ln.size > bodySize * 1.6) score += 1;
    // Bold standalone
    if (ln.bold && words.length <= 8) score += 1;
    // Numeric prefix "1." "I." "One."
    if (/^([0-9]{1,2}|[ivxlcdm]{1,5}|one|two|three|four|five|six|seven|eight|nine|ten)\.?\s+\S/i.test(ln.text) && words.length <= 8) {
      score += 1;
    }
    // First line of a new page, short
    if (i > 0 && lines[i - 1].page !== ln.page && words.length <= 6) score += 1;

    if (CHAPTER_LINE_RE.test(ln.text) || score >= 4) candidates.push({ idx: i, score, title: ln.text.trim() });
  }

  // Filter: keep only high-confidence (score >= 3) for primary detection
  const high = candidates.filter(c => c.score >= 3);
  if (high.length < MIN_HIGH_CONFIDENCE) {
    return splitEqual(totalText);
  }

  // Dedupe consecutive (avoid headers/footers picked twice)
  const seen = new Set<string>();
  const chapters: DetectedChapter[] = [];
  for (const c of high) {
    const key = c.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    chapters.push({ title: c.title, startPosition: wordOffsets[c.idx] });
  }
  // Ensure first chapter starts at 0
  if (chapters.length > 0 && chapters[0].startPosition > 0) {
    chapters.unshift({ title: 'Front matter', startPosition: 0 });
  }
  return {
    method: 'pdf_heuristic',
    chapters,
    confidence: Math.min(1, high.length / Math.max(8, chapters.length)),
  };
}

/** Equal-segment fallback: ~SPLIT_TARGET words per part. */
export function splitEqual(text: string): DetectionResult {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const parts = Math.max(1, Math.round(words / SPLIT_TARGET));
  const per = Math.ceil(words / parts);
  const chapters: DetectedChapter[] = [];
  for (let i = 0; i < parts; i++) {
    chapters.push({ title: `Part ${i + 1}`, startPosition: i * per });
  }
  return { method: 'pdf_split', chapters, confidence: 0 };
}

/** A document that's just one chunk (very short text, etc.). */
export function singleChapter(title: string): DetectionResult {
  return { method: 'single', chapters: [{ title, startPosition: 0 }], confidence: 1 };
}
