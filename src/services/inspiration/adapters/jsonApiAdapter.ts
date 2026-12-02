import type { InspirationSource, JsonApiAdapterConfig, RawListing } from '../types';
import { fetchHttpText } from '../fetchHttp';
import { resolveCredential } from '../registry';
import type { InspirationRegistryFile } from '../types';

function getByPath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  let cur: unknown = obj;
  for (const key of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export async function fetchJsonApiListings(
  source: InspirationSource,
  config: JsonApiAdapterConfig,
  registry: InspirationRegistryFile,
): Promise<RawListing[]> {
  const token = source.credentialsRef ? resolveCredential(registry, source.credentialsRef) : undefined;
  if (source.credentialsRef && !token) {
    throw new Error(`Missing API credential for source "${source.id}" (${source.credentialsRef})`);
  }
  const url = new URL(config.endpoint);
  for (const [key, value] of Object.entries(config.query ?? {})) {
    url.searchParams.set(key, String(value));
  }
  if (config.authQueryParam && token) {
    url.searchParams.set(config.authQueryParam, token);
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (config.authHeader === 'Bearer' && token) headers.Authorization = `Bearer ${token}`;
  if (blockedLocal(url)) throw new Error(`URL blocked: ${url.toString()}`);

  const res = await fetch(url, { headers, method: 'GET' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.toString()}`);
  const json = (await res.json()) as unknown;
  const list = getByPath(json, config.itemsPath ?? '') ?? json;
  if (!Array.isArray(list)) throw new Error(`Expected array at itemsPath for ${source.id}`);
  const listings: RawListing[] = [];
  for (const row of list) {
    const title = String(getByPath(row, config.titleField) ?? '').trim();
    const link = String(getByPath(row, config.urlField) ?? '').trim();
    if (!title || !link) continue;
    const image = config.imageField ? String(getByPath(row, config.imageField) ?? '').trim() : undefined;
    const published = config.publishedField ? getByPath(row, config.publishedField) : undefined;
    listings.push({
      canonicalUrl: link,
      title,
      previewUrl: image || undefined,
      publishedAt: published ? new Date(String(published)).toISOString() : undefined,
    });
  }
  return listings;
}

function blockedLocal(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return host === 'localhost' || host.startsWith('127.');
}