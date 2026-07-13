// Rule-based text cleaning shared by all importers.
// Removes page numbers, repeated headers/footers, footnote markers, etc.

const FOOTNOTE_RE = /\[\d{1,3}\]|\u00B9|\u00B2|\u00B3|[\u2070\u2074-\u2079]+/g;
const PAGE_NUM_LINE = /^\s*(?:Page\s+\d+(?:\s+of\s+\d+)?|\d{1,4})\s*$/i;
const STRIP_SECTION_HEADINGS = /^(References|Bibliography|Works Cited|Index|About the Author|Acknowledgements?|Acknowledgments?|Copyright|Table of Contents|Contents|Dedication|Epigraph)\s*$/i;

export interface CleanOptions {
  stripBibliography?: boolean;
  stripFootnotes?: boolean;
}

export interface CleanResult {
  text: string;
  removedWords: number;
}

export function ruleClean(raw: string, opts: CleanOptions = {}): CleanResult {
  const stripBib = opts.stripBibliography ?? true;
  const stripFn = opts.stripFootnotes ?? true;
  const beforeWords = countWords(raw);

  // Normalize line endings & collapse hyphenated line-end breaks
  let text = raw.replace(/\r\n/g, '\n').replace(/-\n(\w)/g, '$1');

  // Footnote markers inline
  if (stripFn) text = text.replace(FOOTNOTE_RE, '');

  const lines = text.split('\n');

  // Detect repeating headers/footers: same trimmed line appearing 3+ times
  const counts = new Map<string, number>();
  for (const l of lines) {
    const k = l.trim();
    if (k.length > 0 && k.length < 80) counts.set(k, (counts.get(k) || 0) + 1);
  }
  const repeats = new Set<string>();
  for (const [k, n] of counts) if (n >= 3 && /^[\w\s\-:.,'"]+$/.test(k)) repeats.add(k);

  // Walk lines, drop boilerplate sections
  const out: string[] = [];
  let dropping = false;
  for (const line of lines) {
    const l = line.trim();

    if (STRIP_SECTION_HEADINGS.test(l)) {
      // start dropping if it's a back-matter section
      if (stripBib && /^(References|Bibliography|Works Cited|Index)$/i.test(l)) { dropping = true; continue; }
      if (/^(About the Author|Acknowledgements?|Acknowledgments?|Copyright|Table of Contents|Contents|Dedication|Epigraph)$/i.test(l)) {
        dropping = true; continue;
      }
    }
    // a long paragraph break can re-enable content
    if (dropping) {
      // resume on next clearly-prose long paragraph
      if (l.length > 200) dropping = false; else continue;
    }

    if (PAGE_NUM_LINE.test(l)) continue;
    if (repeats.has(l)) continue;
    if (/^chapter\s+\w+\s*$/i.test(l) && out.length && /^chapter\s+\w+\s*$/i.test(out[out.length - 1] ?? '')) continue;

    out.push(line);
  }

  // Collapse excess blank lines, max 1 blank between paragraphs
  const collapsed = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  return { text: collapsed, removedWords: Math.max(0, beforeWords - countWords(collapsed)) };
}

export function countWords(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}
