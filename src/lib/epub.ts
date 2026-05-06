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
  const items: any[] = (spine as any).items ?? [];

  for (const item of items) {
    try {
      const section = book.spine.get(item.href ?? item.idref);
      if (!section) continue;
      // @ts-expect-error epubjs types
      const html: string = await section.load(book.load.bind(book));
      const doc = new DOMParser().parseFromString(html, 'text/html');
      // Remove sup/footnote refs
      doc.querySelectorAll('sup, .footnote, .footnotes, nav').forEach(el => el.remove());
      const titleEl = doc.querySelector('h1, h2, title');
      const chapterTitle = titleEl?.textContent?.trim() || `Chapter ${chapters.length + 1}`;
      const text = (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
      const wc = text.split(/\s+/).filter(Boolean).length;

      // Skip very short sections (dividers, copyright pages)
      if (wc < 50) continue;

      chapters.push({ title: chapterTitle, wordOffset: runningWords });
      parts.push(`${chapterTitle}\n\n${text}`);
      runningWords += wc;
      // @ts-expect-error
      section.unload?.();
    } catch { /* skip section */ }
  }

  return {
    title: meta?.title || file.name.replace(/\.epub$/i, ''),
    author: meta?.creator,
    coverDataUrl,
    text: parts.join('\n\n'),
    chapters,
  };
}
