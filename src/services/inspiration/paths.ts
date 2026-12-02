import { join } from 'node:path';
import { homedir } from 'node:os';

export function defaultInspirationCatalogRoot(): string {
  const override = process.env.TAUDESIGN_INSPIRATION_DIR?.trim();
  if (override) return override;
  return join(homedir(), '.taudesign', 'inspiration-catalog');
}

export function catalogIndexPath(root: string): string {
  return join(root, 'catalog.jsonl');
}

export function sourcesRegistryPath(root: string): string {
  return join(root, 'sources.json');
}

export function previewsDir(root: string): string {
  return join(root, 'previews');
}

export function itemMetaDir(root: string, itemId: string): string {
  return join(root, 'items', itemId);
}

export function bundledDefaultSourcesPath(repoRoot: string): string {
  return join(repoRoot, 'config', 'inspiration', 'sources.json');
}