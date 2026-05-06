// RSVP engine — pure logic, no React. Iterate independently.

export type Token = {
  word: string;
  /** Optimal Recognition Point index within the word (focal letter). */
  orp: number;
  /** Display duration multiplier vs base WPM cadence. */
  weight: number;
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
    // ORP focused on the longest sub-word
    let longest = slice[0];
    for (const t of slice) if (t.word.length > longest.word.length) longest = t;
    const offset = word.indexOf(longest.word);
    out.push({
      word,
      orp: offset + longest.orp,
      weight: Math.max(...slice.map(t => t.weight)),
      paragraphBreak: slice.some(t => t.paragraphBreak),
    });
  }
  return out;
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
