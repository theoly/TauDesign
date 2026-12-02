import { mkdir, readFile, writeFile, appendFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { InspirationItem } from './types';
import { catalogIndexPath, previewsDir, itemMetaDir } from './paths';

export interface CatalogStoreOptions {
  root: string;
}

export async function ensureCatalogDirs(root: string): Promise<void> {
  await mkdir(previewsDir(root), { recursive: true });
  await mkdir(join(root, 'items'), { recursive: true });
}

export async function readCatalog(root: string): Promise<InspirationItem[]> {
  const path = catalogIndexPath(root);
  if (!existsSync(path)) return [];
  const text = await readFile(path, 'utf8');
  const items: InspirationItem[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      items.push(JSON.parse(trimmed) as InspirationItem);
    } catch {
      // skip corrupt line — append-only recovery
    }
  }
  return dedupeById(items);
}

function dedupeById(items: InspirationItem[]): InspirationItem[] {
  const map = new Map<string, InspirationItem>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return [...map.values()];
}

export async function writeCatalog(root: string, items: InspirationItem[]): Promise<void> {
  await ensureCatalogDirs(root);
  const body = dedupeById(items)
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((item) => JSON.stringify(item))
  .join('\n');
  await writeFile(catalogIndexPath(root), body ? `${body}\n` : '', 'utf8');
}

export async function upsertCatalogItems(
  root: string,
  incoming: InspirationItem[],
): Promise<InspirationItem[]> {
  const current = await readCatalog(root);
  const map = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    map.set(item.id, item);
  }
  const merged = [...map.values()];
  await writeCatalog(root, merged);
  return merged;
}

export async function appendCatalogLine(root: string, item: InspirationItem): Promise<void> {
  await ensureCatalogDirs(root);
  await appendFile(catalogIndexPath(root), `${JSON.stringify(item)}\n`, 'utf8');
}

export async function savePreviewBytes(
  root: string,
  fingerprint: string,
  ext: string,
  bytes: Uint8Array,
): Promise<string> {
  await ensureCatalogDirs(root);
  const rel = join('previews', `${fingerprint}.${ext}`);
  const abs = join(root, rel);
  await writeFile(abs, bytes);
  return rel;
}

export async function writeItemMeta(root: string, item: InspirationItem): Promise<void> {
  const dir = itemMetaDir(root, item.id);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'meta.json'), `${JSON.stringify(item, null, 2)}\n`, 'utf8');
}

export async function listItemMetaIds(root: string): Promise<string[]> {
  const itemsRoot = join(root, 'items');
  if (!existsSync(itemsRoot)) return [];
  const entries = await readdir(itemsRoot, { withFileTypes: true });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name);
}