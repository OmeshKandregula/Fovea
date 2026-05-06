// EPUB extraction using epubjs (client-side).
import ePub from 'epubjs';

export interface EpubResult {
  title: string;
  author?: string;
  coverDataUrl?: string;
  text: string;
  chapters: { title: string; wordOffset: number }[];
}

function isObjectString(value: string): boolean {
  return /^\s*\[object\s+[A-Za-z]+(?:Element|Document)?\]\s*$/i.test(value);
}

function parseHtmlDocument(html: string): Document {
  return new DOMParser().parseFromString(html, /<html|<body|<xhtml/i.test(html) ? 'text/html' : 'application/xhtml+xml');
}

function normalizeLoadedSection(loaded: unknown): { html: string; doc: Document | null } {
  if (typeof loaded === 'string') return { html: isObjectString(loaded) ? '' : loaded, doc: null };
  if (loaded && typeof Document !== 'undefined' && loaded instanceof Document) return { html: '', doc: loaded };
  if (loaded && typeof XMLSerializer !== 'undefined' && (loaded as any).nodeType) {
    const ownerDoc = (loaded as any).ownerDocument;
    if (ownerDoc && ownerDoc.documentElement) return { html: '', doc: ownerDoc };
    try {
      const html = new XMLSerializer().serializeToString(loaded as Node);
      return { html: isObjectString(html) ? '' : html, doc: null };
    } catch { /* ignore */ }
  }
  return { html: '', doc: null };
}

function sectionTitle(doc: Document, fallbackNumber: number): string {
  const raw = doc.querySelector('h1, h2, h3, title')?.textContent?.replace(/\s+/g, ' ').trim();
  return raw && !isObjectString(raw) ? raw : `Chapter ${fallbackNumber}`;
}

function textFromDocument(doc: Document): string {
  doc.querySelectorAll('sup, .footnote, .footnotes, nav, script, style, svg').forEach(el => el.remove());
  const body = doc.body ?? doc.documentElement;
  return (body?.textContent ?? '').replace(/\[object\s+HTMLHtmlElement\]/gi, ' ').replace(/\s+/g, ' ').trim();
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export async function extractEpub(file: File): Promise<EpubResult> {
  const buf = await file.arrayBuffer();
  const book = ePub(buf as any);
  await book.ready;

  const meta: any = await book.loaded.metadata;
  const spine: any = await book.loaded.spine;

  // Cover
  let coverDataUrl: string | undefined;
  try {
    const url = await (book as any).coverUrl?.();
    if (url) {
      const blob = await fetch(url).then(r => r.blob());
      coverDataUrl = await new Promise<string>((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.readAsDataURL(blob);
      });
    }
  } catch { /* no cover */ }

  // Walk spine items in order. Use Section.render() first: epubjs .load()
  // returns an Element, and coercing that Element is exactly how
  // "[object HTMLHtmlElement]" ended up in imported books.
  const parts: string[] = [];
  const chapters: EpubResult['chapters'] = [];
  let runningWords = 0;
  const items: any[] = (spine as any).spineItems ?? (spine as any).items ?? [];
  console.log('[epub] spine items:', items.length);

  type Section = { title: string; text: string; words: number; totalWords: number };
  const sections: Section[] = [];

  for (let i = 0; i < items.length; i++) {
    const section: any = (spine as any).spineItems?.[i] ?? book.spine.get(i);
    if (!section) continue;

    let html = '';
    let docFromLoad: Document | null = null;
    const request = (book as any).load?.bind(book);
    try {
      try {
        const rendered = await section.render(request);
        if (typeof rendered === 'string' && !isObjectString(rendered)) html = rendered;
      } catch {
        /* fall through to load/archive */
      }

      if (!html) {
        try {
          const loaded = await section.load(request);
          const normalized = normalizeLoadedSection(loaded);
          html = normalized.html;
          docFromLoad = normalized.doc;
        } catch {
          /* fall through to archive */
        }
      }

      if (!html && !docFromLoad && (book as any).archive?.getText) {
        const candidates = [section.url, section.href && `/${section.href}`, section.href]
          .filter(Boolean) as string[];
        for (const url of candidates) {
          try {
            const raw = await (book as any).archive.getText(url);
            if (typeof raw === 'string' && raw.trim() && !isObjectString(raw)) { html = raw; break; }
          } catch { /* try next */ }
        }
      }
    } catch (e) {
      console.warn('[epub] section load failed', i, e);
    } finally {
      (section as any)?.unload?.();
    }

    if (!html && !docFromLoad) continue;
    try {
      const doc = docFromLoad ?? parseHtmlDocument(html);
      const title = sectionTitle(doc, sections.length + 1);
      const text = textFromDocument(doc);
      if (!text || isObjectString(text)) continue;
      const words = countWords(text);
      const totalWords = countWords(`${title}\n\n${text}`);
      if (words > 0) sections.push({ title, text, words, totalWords });
    } catch (e) {
      console.warn('[epub] parse failed', i, e);
    }
  }

  console.log('[epub] sections extracted:', sections.length, 'total words:', sections.reduce((a, s) => a + s.words, 0));

  // If we have several sections, drop tiny dividers; otherwise keep everything
  const totalWords = sections.reduce((a, s) => a + s.words, 0);
  const keepAll = sections.length <= 3 || totalWords < 2000;
  for (const s of sections) {
    if (!keepAll && s.words < 50) continue;
    chapters.push({ title: s.title, wordOffset: runningWords });
    parts.push(`${s.title}\n\n${s.text}`);
    runningWords += s.totalWords;
  }

  if (runningWords === 0) {
    throw new Error('No readable text found in EPUB. The file may be DRM-protected or image-only.');
  }

  return {
    title: (meta?.title && String(meta.title).trim()) || cleanFilenameTitle(file.name),
    author: meta?.creator,
    coverDataUrl,
    text: parts.join('\n\n'),
    chapters,
  };
}

/**
 * Best-effort book title from a messy filename like:
 *   "Wayne, Corey - How to Be a 3% Man (2017, Publisher) - libgen.li.epub"
 * → "How to Be a 3% Man"
 */
function cleanFilenameTitle(name: string): string {
  let s = name.replace(/\.epub$/i, '');
  // Remove parens/brackets content (years, publishers, formats)
  s = s.replace(/[\(\[\{][^\)\]\}]*[\)\]\}]/g, ' ');
  // Drop common source suffixes
  s = s.replace(/\b(libgen|z-?lib|annas[- ]?archive|epub|ebook|retail|kindle)\b[^-]*/gi, ' ');
  // Split on " - " — assume the longest segment with letters is the title
  const parts = s.split(/\s[-–—]\s/).map(p => p.trim()).filter(Boolean);
  let title = parts.sort((a, b) => b.length - a.length)[0] || s;
  // If it looks like "Last, First Middle" (author), drop and try next
  if (/^[A-Z][a-z]+,\s+[A-Z]/.test(title) && parts.length > 1) {
    title = parts.filter(p => p !== title).sort((a, b) => b.length - a.length)[0] || title;
  }
  return title.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || name;
}

