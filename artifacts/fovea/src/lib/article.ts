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

// Pages are fetched by Fovea's own server function (api/fetch-article on Vercel).
// Public CORS proxies are only a fallback, e.g. when running the dev server locally.
const FETCHERS = [
  (u: string) => `/api/fetch-article?url=${encodeURIComponent(u)}`,
  (u: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u: string) => `https://corsproxy.io/?${encodeURIComponent(u)}`,
];

async function fetchPage(url: string): Promise<string> {
  for (const makeUrl of FETCHERS) {
    try {
      const res = await fetch(makeUrl(url), { signal: AbortSignal.timeout(15000) });
      if (!res.ok) continue;
      const text = await res.text();
      if (text.length < 200) continue;
      return text;
    } catch {
      // try the next fetcher
    }
  }
  throw new Error("Couldn't load that page. Check the link, or copy the article text and use Paste text.");
}

/** Accepts "example.com/post" as well as full URLs. */
function normalizeUrl(input: string): URL {
  const trimmed = input.trim();
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw new Error();
    return u;
  } catch {
    throw new Error('That doesn’t look like a web address.');
  }
}

export async function extractArticle(input: string): Promise<ArticleResult> {
  const u = normalizeUrl(input);
  const url = u.toString();
  const html = await fetchPage(url);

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

  // Convert HTML to plain text with paragraph breaks preserved. Parse into an inert
  // document (DOMParser), never into the live page: the HTML comes from a third-party
  // site and could carry scripts or event handlers.
  const tmp = new DOMParser().parseFromString(parsed.content || '', 'text/html').body;
  tmp.querySelectorAll('script, style, sup').forEach(el => el.remove());
  const blocks: string[] = [];
  const sections: ArticleResult['sections'] = [];
  let runningWords = 0;
  const BLOCK_SEL = 'p, h1, h2, h3, h4, li, blockquote';
  tmp.querySelectorAll(BLOCK_SEL).forEach(el => {
    // Skip blocks nested in another matched block (e.g. <p> inside <li>) so text isn't repeated.
    if (el.parentElement?.closest(BLOCK_SEL)) return;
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
