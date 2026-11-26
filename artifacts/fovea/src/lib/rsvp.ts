// RSVP engine — pure logic, no React. Iterate independently.

export type Token = {
  word: string;
  /** Optimal Recognition Point index within the word (focal letter). */
  orp: number;
  /**
   * Display duration in "word units" at the base WPM cadence. For a single
   * word this is ~1 (longer for punctuation / paragraph ends); for a chunk it
   * is the SUM of its words' weights, so 2-3 word chunks read at the same
   * overall WPM as single words.
   */
  weight: number;
  /** Number of source words in this token (1 for single-word mode). */
  words?: number;
  /** True when this token is followed by paragraph break. */
  paragraphBreak?: boolean;
};

/** Compute ORP index — roughly the 30% mark, biased earlier in long words. */
export function computeOrp(word: string): number {
  const len = word.length;
  if (len <= 1) return 0;
  if (len <= 3) return 1;
  if (len <= 5) return 1;
  if (len <= 9) return 2;
  if (len <= 13) return 3;
  return 4;
}

const SENTENCE_END = /[.!?]["')\]]?$/;
const CLAUSE_END = /[,;:]["')\]]?$/;

export function tokenize(text: string): Token[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const tokens: Token[] = [];
  paragraphs.forEach((para, pIdx) => {
    const words = para.trim().split(/\s+/).filter(Boolean);
    words.forEach((w, i) => {
      let weight = 1;
      if (w.length > 8) weight *= 1.2;
      if (CLAUSE_END.test(w)) weight = Math.max(weight, 1.5);
      if (SENTENCE_END.test(w)) weight = Math.max(weight, 2.5);
      const isLastInPara = i === words.length - 1 && pIdx < paragraphs.length - 1;
      if (isLastInPara) weight = Math.max(weight, 3.5);
      tokens.push({
        word: w,
        orp: computeOrp(w),
        weight,
        paragraphBreak: isLastInPara,
      });
    });
  });
  return tokens;
}

/** Group tokens into chunks of N words, recomputing ORP on the longest word. */
export function chunkTokens(tokens: Token[], size: 1 | 2 | 3): Token[] {
  if (size === 1) return tokens;
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i += size) {
    const slice = tokens.slice(i, i + size);
    const word = slice.map(t => t.word).join(' ');
    // ORP focused on the longest sub-word. Offset is computed from cumulative
    // lengths (indexOf would match an earlier substring, e.g. "a an").
    let longestIdx = 0;
    slice.forEach((t, j) => { if (t.word.length > slice[longestIdx].word.length) longestIdx = j; });
    let offset = 0;
    for (let j = 0; j < longestIdx; j++) offset += slice[j].word.length + 1;
    out.push({
      word,
      orp: offset + slice[longestIdx].orp,
      // Total duration of the chunk = sum of its words' durations, so chunk
      // mode reads at the same overall WPM as single-word mode.
      weight: slice.reduce((acc, t) => acc + t.weight, 0),
      words: slice.length,
      paragraphBreak: slice.some(t => t.paragraphBreak),
    });
  }
  return out;
}

/**
 * Chunk index for the start of a chapter / section at `wordPos`. Uses ceil so
 * the seek never lands in the previous chapter's final chunk.
 */
export const chunkIndexForStart = (wordPos: number, chunkSize: number) =>
  Math.ceil(Math.max(0, wordPos) / Math.max(1, chunkSize));

/**
 * Prefix sums of token weights: prefix[i] = total weight of tokens [0, i).
 * `(prefix[b] - prefix[a]) * 60 / wpm` is the reading time in seconds between
 * word a and word b, including punctuation / paragraph pauses.
 */
export function weightPrefix(tokens: Token[]): Float64Array {
  const out = new Float64Array(tokens.length + 1);
  for (let i = 0; i < tokens.length; i++) out[i + 1] = out[i] + tokens[i].weight;
  return out;
}

/** Seconds to read from word `from` to word `to` at `wpm`, using a weight prefix. */
export function secondsBetween(prefix: Float64Array, from: number, to: number, wpm: number): number {
  const n = prefix.length - 1;
  const a = Math.max(0, Math.min(n, Math.floor(from)));
  const b = Math.max(0, Math.min(n, Math.floor(to)));
  return (Math.max(0, prefix[b] - prefix[a]) * 60) / Math.max(60, wpm);
}

/** Format seconds as m:ss or h:mm:ss. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${h}:${m.toString().padStart(2, '0')}:${r.toString().padStart(2, '0')}`
    : `${m}:${r.toString().padStart(2, '0')}`;
}

/** Short human duration: "45 sec", "12 min", "1 h 05 min". */
export function fmtDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} sec`;
  const mins = Math.round(s / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h} h ${m.toString().padStart(2, '0')} min`;
}

/** Base ms per word from WPM. */
export const wpmToMs = (wpm: number) => 60000 / wpm;

/** Find sentence boundaries (token indexes that end sentences). */
export function sentenceIndexes(tokens: Token[]): number[] {
  const out: number[] = [];
  tokens.forEach((t, i) => { if (SENTENCE_END.test(t.word) || t.paragraphBreak) out.push(i); });
  return out;
}

/** Estimated minutes to read the full document at given WPM. */
export const estimateMinutes = (wordCount: number, wpm: number) => Math.max(1, Math.round(wordCount / wpm));
