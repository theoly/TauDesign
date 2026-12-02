import type { InspirationRegistryFile } from '../types';
import type { InspirationSource, RawListing } from '../types';
import { fetchJsonApiListings } from './jsonApiAdapter';
import { fetchManualListings } from './manualAdapter';
import { fetchRssListings } from './rssAdapter';

export async function fetchSourceListings(
  source: InspirationSource,
  registry: InspirationRegistryFile,
): Promise<RawListing[]> {
  switch (source.adapter) {
    case 'rss':
      return fetchRssListings(source, source.config as import('../types').RssAdapterConfig);
    case 'json_api':
      return fetchJsonApiListings(source, source.config as import('../types').JsonApiAdapterConfig, registry);
    case 'manual':
      return fetchManualListings(source.config as import('../types').ManualAdapterConfig);
    default:
      throw new Error(`Unknown adapter: ${(source as InspirationSource).adapter}`);
  }
}