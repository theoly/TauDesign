import type { InspirationItem, InspirationSource, RawListing } from '../types';
import { fetchSourceListings } from '../adapters';
import { upsertCatalogItems, savePreviewBytes, writeItemMeta } from '../catalogStore';
import { fetchHttpBytes } from '../fetchHttp';
import { canonicalItemId, contentFingerprint } from '../id';
import type { InspirationRegistryFile } from '../types';

export interface SyncOptions {
  catalogRoot: string;
  registry: InspirationRegistryFile;
  sources: InspirationSource[];
  dryRun?: boolean;
  downloadImages?: boolean;
}

export interface SyncReport {
  fetched: number;
  upserted: number;
  skipped: number;
  errors: Array<{ sourceId: string; message: string }>;
}

function rawToItem(listing: RawListing, source: InspirationSource): InspirationItem {
  const now = new Date().toISOString();
  return {
    id: canonicalItemId(listing.canonicalUrl),
    canonicalUrl: listing.canonicalUrl,
    title: listing.title,
    sourceId: source.id,
    categories: [...source.categories],
    publishedAt: listing.publishedAt,
    tags: [],
    keywords: [],
    processing: { version: 1, fetchedAt: now, status: 'pending' },
    attribution: {
      site: source.label,
      author: listing.author,
      license: '© respective owners — reference only',
    },
  };
}

async function attachPreview(root: string, item: InspirationItem, previewUrl?: string): Promise<InspirationItem> {
  if (!previewUrl) return item;
  try {
    const { bytes, ext } = await fetchHttpBytes(previewUrl);
    const fp = contentFingerprint([previewUrl, bytes.length, ext]);
    const rel = await savePreviewBytes(root, fp, ext, bytes);
    return { ...item, previewPath: rel, previewFingerprint: fp };
  } catch (error) {
    return {
      ...item,
      processing: {
        ...item.processing,
        status: 'pending',
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

export async function syncSources(options: SyncOptions): Promise<SyncReport> {
  const report: SyncReport = { fetched: 0, upserted: 0, skipped: 0, errors: [] };
  const batch: InspirationItem[] = [];

  for (const source of options.sources) {
    try {
      await delay(source.rateLimitMs);
      const listings = await fetchSourceListings(source, options.registry);
      report.fetched += listings.length;
      for (const listing of listings) {
        let item = rawToItem(listing, source);
        if (options.downloadImages && listing.previewUrl && !options.dryRun) {
          item = await attachPreview(options.catalogRoot, item, listing.previewUrl);
        }
        batch.push(item);
      }
    } catch (error) {
      report.errors.push({
        sourceId: source.id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (options.dryRun) {
    report.upserted = batch.length;
    return report;
  }

  const merged = await upsertCatalogItems(options.catalogRoot, batch);
  report.upserted = batch.length;
  for (const item of batch) {
    await writeItemMeta(options.catalogRoot, merged.find((m) => m.id === item.id) ?? item);
  }
  return report;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}