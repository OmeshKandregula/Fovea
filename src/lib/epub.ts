// EPUB extraction using epubjs (client-side).
import ePub from 'epubjs';

export interface EpubResult {
  title: string;
  author?: string;
  coverDataUrl?: string;
  text: string;
  chapters: { title: string; wordOffset: number }[];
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

  // Walk spine items in order
  const parts: string[] = [];
  const chapters: EpubResult['chapters'] = [];
  let runningWords = 0;
  const items: any[] = (spine as any).items ?? (spine as any).spineItems ?? [];
  console.log('[epub] spine items:', items.length);

  // First pass: keep all sections (don't filter tiny ones if it would leave us empty)
  type Section = { title: string; text: string; words: number };
  const sections: Section[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let html = '';
    let docFromLoad: Document | null = null;
    try {
      const section: any = book.spine.get(item.href ?? item.idref ?? item.index ?? i);
      if (!section) continue;
      // Try multiple load strategies — epubjs API varies between EPUB versions
      try {
        const loaded = await section.load(book.load.bind(book));
        // .load() may return: a string, an HTMLElement, or a Document
        if (typeof loaded === 'string') {
          html = loaded;
        } else if (loaded instanceof Document) {
          docFromLoad = loaded;
        } else if (loaded && typeof (loaded as any).outerHTML === 'string') {
          html = (loaded as HTMLElement).outerHTML;
        } else if (loaded && typeof (loaded as any).innerHTML === 'string') {
          html = (loaded as HTMLElement).innerHTML;
        }
      } catch {
        /* fallthrough to archive */
      }
      if (!html && !docFromLoad && (book as any).archive?.getText) {
        try {
          const url = (item as any).href || (item as any).url;
          if (url) html = await (book as any).archive.getText(url);
        } catch { /* ignore */ }
      }
      (section as any)?.unload?.();
    } catch (e) {
      console.warn('[epub] section load failed', i, e);
      continue;
    }
    if (!html && !docFromLoad) continue;
    try {
      const doc = docFromLoad ?? new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('sup, .footnote, .footnotes, nav, script, style').forEach(el => el.remove());
      const titleEl = doc.querySelector('h1, h2, title');
      const title = titleEl?.textContent?.trim() || `Chapter ${sections.length + 1}`;
      const text = (doc.body?.textContent || doc.documentElement?.textContent || '').replace(/\s+/g, ' ').trim();
      const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
      if (words > 0) sections.push({ title, text, words });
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
    runningWords += s.words;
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

