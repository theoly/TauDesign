import type { InspirationItem, InspirationSearchHit, InspirationSearchQuery } from './types';
import { hashEmbed, cosineSimilarity } from './embed';

function termScore(text: string, q: string): number {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = text.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (hay.includes(term)) score += 1;
  }
  return score;
}

export function searchInspiration(items: InspirationItem[], query: InspirationSearchQuery): InspirationSearchHit[] {
  const limit = query.limit ?? 12;
  const q = query.q?.trim() ?? '';
  let pool = items;
  if (query.category) pool = pool.filter((item) => item.categories.includes(query.category!));
  if (query.sourceId) pool = pool.filter((item) => item.sourceId === query.sourceId);

  const queryEmbed = q ? hashEmbed(q) : undefined;
  const hits: InspirationSearchHit[] = [];

  for (const item of pool) {
    const lexical =
      termScore(item.title, q) * 3 +
      termScore(item.tags.join(' '), q) * 2 +
      termScore(item.styleBrief ?? '', q);
    const semantic = queryEmbed && item.embedding ? cosineSimilarity(queryEmbed, item.embedding) * 5 : 0;
    const categoryBoost = query.category && item.categories.includes(query.category) ? 0.5 : 0;
    const score = lexical + semantic + categoryBoost;
    if (!q && !query.category && !query.sourceId) {
      hits.push({ item, score: item.processing.fetchedAt ? Date.parse(item.processing.fetchedAt) / 1e13 : 0 });
    } else if (score > 0 || (!q && (query.category || query.sourceId))) {
      hits.push({ item, score });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}