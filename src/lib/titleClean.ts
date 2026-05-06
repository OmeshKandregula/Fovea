/**
 * Best-effort book title from a messy filename like:
 *   "Wayne, Corey - How to Be a 3% Man (2017, Publisher) - libgen.li.epub"
 * → "How to Be a 3% Man"
 */
export function cleanBookTitle(name: string): string {
  if (!name) return name;
  let s = name.replace(/\.(epub|pdf|txt|mobi|azw3?)$/i, '');
  // Strip parens/brackets content (years, publishers, formats)
  s = s.replace(/[\(\[\{][^\)\]\}]*[\)\]\}]/g, ' ');
  // Drop common source/format suffix words
  s = s.replace(/\b(libgen(?:\.\w+)?|z-?lib(?:rary)?|annas?[- ]?archive|epub|ebook|retail|kindle|pdf|mobi)\b[^-]*/gi, ' ');
  // Replace underscores with spaces
  s = s.replace(/[_]+/g, ' ');
  // Split on " - " separators and pick the most title-like part
  const parts = s.split(/\s[-–—]\s/).map(p => p.trim()).filter(Boolean);
  const isAuthor = (p: string) =>
    /^[A-Z][a-zA-Z'’-]+,\s+[A-Z]/.test(p) || // "Last, First"
    /^[A-Z]\.\s?[A-Z]\./.test(p);
  let candidates = parts.filter(p => !isAuthor(p));
  if (candidates.length === 0) candidates = parts;
  let title = candidates.sort((a, b) => b.length - a.length)[0] || s;
  return title.replace(/\s+/g, ' ').trim() || name;
}
