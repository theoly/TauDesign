import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { EnrichVisionResult, InspirationItem } from '../types';
import { hashEmbed } from '../embed';
import { upsertCatalogItems, writeItemMeta } from '../catalogStore';

const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'https', 'http', 'www', 'com']);

function heuristicTags(item: InspirationItem, description?: string): { tags: string[]; keywords: string[]; styleBrief: string } {
  const corpus = [item.title, item.canonicalUrl, description ?? '', ...item.categories].join(' ');
  const terms = [
    ...new Set(
      corpus
        .toLowerCase()
        .match(/[a-z][a-z0-9-]{2,}|[\u3400-\u9fff]{2,}/g)
        ?.filter((t) => !STOP.has(t)) ?? [],
    ),
  ].slice(0, 12);
  const tags = terms.slice(0, 6);
  const styleBrief = [
    `Reference: ${item.title}`,
    `Site: ${item.attribution.site}`,
    `Categories: ${item.categories.join(', ')}`,
    terms.length ? `Motifs: ${terms.join(', ')}` : '',
    'Use for layout density, typography rhythm, and color temperature only — do not reproduce copyrighted artwork.',
  ]
    .filter(Boolean)
    .join('\n');
  return { tags, keywords: terms, styleBrief };
}

export interface EnrichOptions {
  catalogRoot: string;
  vision?: EnrichVisionResult;
  visionModel?: string;
  itemIds?: string[];
}

export async function enrichCatalog(options: EnrichOptions): Promise<number> {
  const { readCatalog } = await import('../catalogStore');
  const catalog = await readCatalog(options.catalogRoot);
  const targets = options.itemIds?.length
    ? catalog.filter((item) => options.itemIds!.includes(item.id))
    : catalog.filter((item) => item.processing.status !== 'ready');

  const updated: InspirationItem[] = [];
  for (const item of targets) {
    let description: string | undefined;
    const metaPath = join(options.catalogRoot, 'items', item.id, 'meta.json');
    try {
      const meta = JSON.parse(await readFile(metaPath, 'utf8')) as InspirationItem;
      description = meta.styleBrief;
    } catch {
      /* optional */
    }

    const base = options.vision
      ? {
          tags: options.vision.tags,
          keywords: options.vision.keywords,
          styleBrief: options.vision.styleBrief,
          palette: options.vision.palette,
          deviceHints: options.vision.deviceHints,
        }
      : heuristicTags(item, description);

    const textForEmbed = [item.title, base.styleBrief, base.tags.join(' '), item.categories.join(' ')].join('\n');
    const next: InspirationItem = {
      ...item,
      ...base,
      embedding: hashEmbed(textForEmbed),
      processing: {
        ...item.processing,
        status: 'ready',
        enrichedAt: new Date().toISOString(),
        model: options.visionModel ?? 'heuristic-v1',
      },
    };
    updated.push(next);
    await writeItemMeta(options.catalogRoot, next);
  }

  if (updated.length) await upsertCatalogItems(options.catalogRoot, updated);
  return updated.length;
}