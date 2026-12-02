const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

export interface FetchBytesResult {
  bytes: Uint8Array;
  mime: string;
  ext: string;
}

function extFromMime(mime: string): string {
  if (mime.includes('jpeg')) return 'jpg';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('avif')) return 'avif';
  return 'bin';
}

function blockedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return true;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local')) return true;
    if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return true;
    return false;
  } catch {
    return true;
  }
}

export async function fetchHttpBytes(url: string): Promise<FetchBytesResult> {
  if (blockedUrl(url)) throw new Error(`URL blocked by SSRF policy: ${url}`);
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    headers: { Accept: 'image/*,application/rss+xml,application/json,text/xml' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const mime = (res.headers.get('content-type') ?? 'application/octet-stream').split(';')[0]!.trim();
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error(`Response too large (${buf.length} bytes)`);
  if (mime.startsWith('image/') && !ALLOWED_IMAGE.has(mime)) {
    throw new Error(`Disallowed image mime: ${mime}`);
  }
  return { bytes: buf, mime, ext: extFromMime(mime) };
}

export async function fetchHttpText(url: string): Promise<string> {
  if (blockedUrl(url)) throw new Error(`URL blocked by SSRF policy: ${url}`);
  const res = await fetch(url, { method: 'GET', redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error('Response too large');
  return text;
}