/// <reference lib="dom" />
/// <reference lib="es2022" />
// Fetches a public web page for Fovea's article importer, so the browser doesn't have
// to rely on third-party CORS proxies. Runs as a Vercel serverless function.

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 12_000;

function isBlockedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return h.includes(':');
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function text(status: number, body: string): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}

export async function GET(request: Request): Promise<Response> {
  // Only serve the Fovea site itself (browsers always send Origin or Referer here).
  const self = new URL(request.url);
  const origin = request.headers.get('origin') ?? request.headers.get('referer') ?? '';
  if (origin) {
    try {
      if (new URL(origin).host !== self.host) return text(403, 'Forbidden');
    } catch {
      return text(403, 'Forbidden');
    }
  }

  const raw = self.searchParams.get('url');
  if (!raw) return text(400, 'Missing url');
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return text(400, 'Invalid url');
  }
  if (!/^https?:$/.test(target.protocol) || isBlockedHost(target.hostname)) return text(400, 'URL not allowed');

  try {
    const res = await fetch(target, {
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; FoveaReader/1.0; +https://tryfovea.vercel.app)',
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      },
    });
    if (isBlockedHost(new URL(res.url).hostname)) return text(400, 'URL not allowed');
    if (!res.ok) return text(502, `Upstream responded ${res.status}`);
    const type = res.headers.get('content-type') ?? '';
    if (type && !/html|xml|text\/plain/i.test(type)) return text(415, 'Not a web page');

    const reader = res.body?.getReader();
    if (!reader) return text(502, 'Empty response');
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); return text(413, 'Page too large'); }
      chunks.push(value);
    }
    const body = new Uint8Array(size);
    let offset = 0;
    for (const c of chunks) { body.set(c, offset); offset += c.byteLength; }
    return new Response(body, {
      status: 200,
      headers: { 'content-type': type || 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    });
  } catch {
    return text(502, 'Could not fetch page');
  }
}
