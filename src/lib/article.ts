// Article / Substack URL importer using Mozilla Readability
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

// Ordered list of CORS proxy templates. {URL} is replaced with the encoded target.
const PROXY_TEMPLATES = [
  (u: string) => `https://corsproxy.io/?${encodeURIComponent(u)}`,
  (u: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u: string) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
];

async function fetchViaProxy(url: string): Promise<string> {
  let lastErr: unknown;
  for (const makeUrl of PROXY_TEMPLATES) {
    try {
      const res = await fetch(makeUrl(url), { signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (text.length < 200) throw new Error('Response too short');
      return text;
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(`All proxies failed. Last error: ${lastErr instanceof Error ? lastErr.message : lastErr}`);
}

export async function extractArticle(url: string): Promise<ArticleResult> {
  const u = new URL(url);
  const html = await fetchViaProxy(url);

  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Make relative URLs absolute (Readability needs this)
  const base = doc.createElement('base');
  base.href = url;
  doc.head.prepend(base);

  const isSubstack = /substack\.com$/.test(u.hostname) || !!doc.querySelector('meta[content*="Substack" i]');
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

  if (!text.trim()) throw new Error('Article extracted but no readable text was found.');

  return {
    title: parsed.title || u.hostname,
    author: parsed.byline || undefined,
    text,
    sourceUrl: url,
    source: isSubstack ? 'Substack' : u.hostname.replace(/^www\./, ''),
    sections,
  };
}
