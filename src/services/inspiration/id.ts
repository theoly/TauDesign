export function canonicalItemId(canonicalUrl: string): string {
  let normalized = canonicalUrl.trim();
  try {
    const url = new URL(normalized);
    url.hostname = url.hostname.toLowerCase();
    normalized = url.toString();
  } catch {
    normalized = normalized.toLowerCase();
  }
  const data = new TextEncoder().encode(normalized);
  let h = 0x811c9dc5;
  for (const byte of data) {
    h ^= byte;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0') + hashHex(normalized).slice(0, 16);
}

function hashHex(value: string): string {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0').repeat(2);
}

export function contentFingerprint(parts: Array<string | number | undefined>): string {
  const payload = JSON.stringify(parts);
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h = Math.imul(h ^ payload.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}