export type InspirationAdapterKind = 'rss' | 'json_api' | 'manual';

export interface RssAdapterConfig {
  feedUrl: string;
  linkSelector?: string;
  imageFromEnclosure?: boolean;
}

export interface JsonApiAdapterConfig {
  endpoint: string;
  query?: Record<string, string | number>;
  itemsPath?: string;
  titleField: string;
  urlField: string;
  imageField?: string;
  publishedField?: string;
  authHeader?: 'Bearer' | 'Basic';
  authQueryParam?: string;
}

export interface ManualAdapterConfig {
  /** Path to a JSON file: RawListing[] */
  importPath?: string;
}

export type InspirationSourceConfig = RssAdapterConfig | JsonApiAdapterConfig | ManualAdapterConfig;

export interface InspirationSource {
  id: string;
  label: string;
  siteUrl: string;
  categories: string[];
  adapter: InspirationAdapterKind;
  enabled: boolean;
  rateLimitMs: number;
  config: InspirationSourceConfig;
  credentialsRef?: string;
  notes?: string;
}

export interface InspirationRegistryFile {
  version: number;
  updatedAt: string;
  sources: InspirationSource[];
  credentials?: Record<string, { env: string }>;
}

export interface RawListing {
  canonicalUrl: string;
  title: string;
  previewUrl?: string;
  publishedAt?: string;
  author?: string;
  description?: string;
}

export type InspirationProcessingStatus = 'pending' | 'ready' | 'failed';

export interface InspirationItem {
  id: string;
  canonicalUrl: string;
  title: string;
  sourceId: string;
  categories: string[];
  publishedAt?: string;
  previewPath?: string;
  previewFingerprint?: string;
  tags: string[];
  keywords: string[];
  palette?: string[];
  deviceHints?: Array<'pc' | 'mobile'>;
  styleBrief?: string;
  embedding?: number[];
  processing: {
    version: 1;
    fetchedAt: string;
    enrichedAt?: string;
    model?: string;
    status: InspirationProcessingStatus;
    error?: string;
  };
  attribution: { site: string; author?: string; license?: string };
}

export interface InspirationSearchQuery {
  q?: string;
  category?: string;
  sourceId?: string;
  limit?: number;
}

export interface InspirationSearchHit {
  item: InspirationItem;
  score: number;
}

export interface EnrichVisionResult {
  tags: string[];
  keywords: string[];
  styleBrief: string;
  palette?: string[];
  deviceHints?: Array<'pc' | 'mobile'>;
}