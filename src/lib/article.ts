// Article / Substack URL importer using Mozilla Readability + corsproxy.io
import { Readability } from '@mozilla/readability';

export interface ArticleResult {
  title: string;
  author?: string;
  text: string;
  sourceUrl: string;
  source: string; // display label e.g. "Substack" or domain
  /** Section markers from <h2>/<h3> headings in reading order. */
  sections: { title: string; level: 2 | 3; wordOffset: number }[];
}

const SUBSTACK_STRIP = [
  '.subscription-widget', '.subscription-widget-wrap',
  '.post-ufi', '.share-dialog', '.comment-input',
  '.subscribe-widget', '.button-wrapper',
  'footer', 'nav', 'aside',
  '[class*="subscribe" i]', '[class*="share" i]', '[class*="cta" i]',
];

export async function extractArticle(url: string): Promise<ArticleResult> {
  const u = new URL(url);
  const proxied = `https://corsproxy.io/?${encodeURIComponent(url)}`;
  const html = await fetch(proxied).then(r => {
    if (!r.ok) throw new Error(`Failed to fetch (${r.status})`);
    return r.text();
  });

  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Make relative URLs absolute (Readability needs this)
  const base = doc.createElement('base');
  base.href = url;
  doc.head.prepend(base);

  const isSubstack = /substack\.com$/.test(u.hostname) || doc.querySelector('meta[content*="Substack" i]');
  if (isSubstack) {
    SUBSTACK_STRIP.forEach(sel => doc.querySelectorAll(sel).forEach(el => el.remove()));
  }

  const reader = new Readability(doc);
  const parsed = reader.parse();
  if (!parsed) throw new Error('Could not extract readable content from this URL.');

  // Convert HTML to plain text with paragraph breaks preserved
  const tmp = document.createElement('div');
  tmp.innerHTML = parsed.content || '';
  tmp.querySelectorAll('script, style, sup').forEach(el => el.remove());
  const blocks: string[] = [];
  const sections: ArticleResult['sections'] = [];
  let runningWords = 0;
  tmp.querySelectorAll('p, h1, h2, h3, h4, li, blockquote').forEach(el => {
    const t = (el.textContent || '').trim();
    if (!t) return;
    const tag = el.tagName.toLowerCase();
    if (tag === 'h2' || tag === 'h3') {
      sections.push({ title: t, level: tag === 'h2' ? 2 : 3, wordOffset: runningWords });
    }
    blocks.push(t);
    runningWords += t.split(/\s+/).filter(Boolean).length;
  });
  const text = blocks.join('\n\n').replace(/\s+\n/g, '\n');

  return {
    title: parsed.title || u.hostname,
    author: parsed.byline || undefined,
    text,
    sourceUrl: url,
    source: isSubstack ? 'Substack' : u.hostname.replace(/^www\./, ''),
    sections,
  };
}
