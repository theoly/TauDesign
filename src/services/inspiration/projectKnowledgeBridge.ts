import type { InspirationItem } from './types';
import { formatInspirationBrief, inspirationKnowledgeFingerprint } from './promptBridge';
import { searchInspiration } from './search';

/**
 * Browser-safe hook: pass preloaded catalog items from a Tauri command or settings panel.
 * Phase 1 wires this into `buildProjectKnowledgeBundle` when `parseInspirationMention` matches.
 */
export function buildInspirationKnowledgeAddon(
  catalog: InspirationItem[],
  query: string,
  options?: { category?: string; limit?: number },
): { text: string; fingerprint: string; itemIds: string[] } | undefined {
  const q = query.trim();
  if (!q) return undefined;
  const hits = searchInspiration(catalog, { q, category: options?.category, limit: options?.limit ?? 4 });
  if (!hits.length) return undefined;
  const items = hits.map((h) => h.item);
  return {
    text: formatInspirationBrief(items),
    fingerprint: inspirationKnowledgeFingerprint(items),
    itemIds: items.map((i) => i.id),
  };
}