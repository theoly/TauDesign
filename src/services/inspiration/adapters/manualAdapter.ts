import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import type { ManualAdapterConfig, RawListing } from '../types';

export async function fetchManualListings(config: ManualAdapterConfig): Promise<RawListing[]> {
  const path = config.importPath;
  if (!path || !existsSync(path)) {
    throw new Error('manual adapter requires config.importPath to an existing JSON file');
  }
  const raw = await readFile(path, 'utf8');
  const data = JSON.parse(raw) as unknown;
  if (!Array.isArray(data)) throw new Error('manual import must be RawListing[]');
  return data as RawListing[];
}