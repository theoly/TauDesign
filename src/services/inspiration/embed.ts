/** Deterministic bag-of-terms embedding for local search (Phase 0). Replace with provider API in Phase 1. */
const DIM = 64;

function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const chunks = lower.match(/[a-z0-9][a-z0-9_-]{1,}|[\u3400-\u9fff]+/g) ?? [];
  return [...new Set(chunks)];
}

function hashToken(term: string): number {
  let h = 2166136261;
  for (let i = 0; i < term.length; i++) {
    h = Math.imul(h ^ term.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function hashEmbed(text: string): number[] {
  const vec = new Array<number>(DIM).fill(0);
  for (const term of tokenize(text)) {
    const slot = hashToken(term) % DIM;
    vec[slot] += 1;
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}