import { describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { canonicalItemId, contentFingerprint } from '../src/services/inspiration/id';
import { hashEmbed, cosineSimilarity } from '../src/services/inspiration/embed';
import { searchInspiration } from '../src/services/inspiration/search';
import { formatInspirationBrief, parseInspirationMention } from '../src/services/inspiration/promptBridge';
import { upsertCatalogItems, readCatalog } from '../src/services/inspiration/catalogStore';
import { enrichCatalog } from '../src/services/inspiration/pipeline/enrichItem';
import type { InspirationItem } from '../src/services/inspiration/types';

function sampleItem(overrides: Partial<InspirationItem> = {}): InspirationItem {
  const url = overrides.canonicalUrl ?? 'https://example.com/a';
  return {
    id: canonicalItemId(url),
    canonicalUrl: url,
    title: overrides.title ?? 'Minimal SaaS Landing',
    sourceId: 'test',
    categories: overrides.categories ?? ['landing', 'minimal'],
    tags: overrides.tags ?? [],
    keywords: overrides.keywords ?? [],
    processing: {
      version: 1,
      fetchedAt: new Date().toISOString(),
      status: 'pending',
    },
    attribution: { site: 'Test' },
    ...overrides,
  };
}

describe('inspiration catalog', () => {
  test('canonicalItemId is stable', () => {
    const a = canonicalItemId('https://AWWWARDS.com/foo');
    const b = canonicalItemId('https://awwwards.com/foo');
    expect(a).toBe(b);
  });

  test('hashEmbed is normalized', () => {
    const a = hashEmbed('minimal landing');
    const norm = Math.sqrt(a.reduce((s, v) => s + v * v, 0));
    expect(norm).toBeCloseTo(1, 5);
    expect(cosineSimilarity(a, a)).toBeCloseTo(1, 5);
  });

  test('search ranks minimal landing', () => {
    const items = [
      sampleItem({ title: 'Brutalist poster', categories: ['brutalist'], canonicalUrl: 'https://ex.com/1' }),
      sampleItem({ title: 'Minimal SaaS landing', tags: ['minimal', 'bento'], canonicalUrl: 'https://ex.com/2' }),
    ];
    const hits = searchInspiration(items, { q: 'minimal landing', limit: 5 });
    expect(hits[0]?.item.title).toContain('Minimal');
  });

  test('formatInspirationBrief includes attribution', () => {
    const brief = formatInspirationBrief([sampleItem()]);
    expect(brief).toContain('外部设计参考');
    expect(brief).toContain('版权');
  });

  test('parseInspirationMention', () => {
    expect(parseInspirationMention('帮我做 @inspiration:dark dashboard 页面')).toBe('dark dashboard');
  });

  test('catalog upsert dedupes by id', async () => {
    const root = await mkdtemp(join(tmpdir(), 'insp-'));
    try {
      const item = sampleItem();
      await upsertCatalogItems(root, [item]);
      const item2 = { ...item, title: 'Renamed' };
      await upsertCatalogItems(root, [item2]);
      const catalog = await readCatalog(root);
      expect(catalog).toHaveLength(1);
      expect(catalog[0]?.title).toBe('Renamed');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test('enrich marks items ready with embedding', async () => {
    const root = await mkdtemp(join(tmpdir(), 'insp-'));
    try {
      const item = sampleItem();
      await upsertCatalogItems(root, [item]);
      const count = await enrichCatalog({ catalogRoot: root });
      expect(count).toBe(1);
      const [ready] = await readCatalog(root);
      expect(ready?.processing.status).toBe('ready');
      expect(ready?.embedding?.length).toBe(64);
      expect(contentFingerprint([ready!.id])).toHaveLength(8);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});