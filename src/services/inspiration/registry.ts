import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import type { InspirationRegistryFile, InspirationSource } from './types';
import { bundledDefaultSourcesPath, defaultInspirationCatalogRoot, sourcesRegistryPath } from './paths';

export async function loadRegistry(catalogRoot: string): Promise<InspirationRegistryFile> {
  const userPath = sourcesRegistryPath(catalogRoot);
  if (!existsSync(userPath)) {
    await seedRegistryFromBundle(catalogRoot);
  }
  const raw = await readFile(userPath, 'utf8');
  return JSON.parse(raw) as InspirationRegistryFile;
}

export async function seedRegistryFromBundle(catalogRoot: string): Promise<void> {
  await mkdir(catalogRoot, { recursive: true });
  const repoRoot = process.env.TAUDESIGN_REPO_ROOT ?? process.cwd();
  const bundle = bundledDefaultSourcesPath(repoRoot);
  if (existsSync(bundle)) {
    await copyFile(bundle, sourcesRegistryPath(catalogRoot));
    return;
  }
  const empty: InspirationRegistryFile = {
    version: 1,
    updatedAt: new Date().toISOString(),
    sources: [],
  };
  await writeFile(sourcesRegistryPath(catalogRoot), `${JSON.stringify(empty, null, 2)}\n`, 'utf8');
}

export async function saveRegistry(catalogRoot: string, registry: InspirationRegistryFile): Promise<void> {
  await mkdir(catalogRoot, { recursive: true });
  registry.updatedAt = new Date().toISOString();
  await writeFile(sourcesRegistryPath(catalogRoot), `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
}

export function resolveCredential(registry: InspirationRegistryFile, ref?: string): string | undefined {
  if (!ref || !registry.credentials?.[ref]) return undefined;
  const envName = registry.credentials[ref]!.env;
  return process.env[envName]?.trim() || undefined;
}

export function listSources(registry: InspirationRegistryFile, filter?: { category?: string; enabledOnly?: boolean }): InspirationSource[] {
  let rows = registry.sources;
  if (filter?.enabledOnly) rows = rows.filter((s) => s.enabled);
  if (filter?.category) rows = rows.filter((s) => s.categories.includes(filter.category!));
  return rows;
}

export function upsertSource(registry: InspirationRegistryFile, source: InspirationSource): InspirationRegistryFile {
  const next = registry.sources.filter((s) => s.id !== source.id).concat(source);
  return { ...registry, sources: next.sort((a, b) => a.id.localeCompare(b.id)) };
}

export function removeSource(registry: InspirationRegistryFile, id: string): InspirationRegistryFile {
  return { ...registry, sources: registry.sources.filter((s) => s.id !== id) };
}

export function defaultCatalogRoot(): string {
  return defaultInspirationCatalogRoot();
}