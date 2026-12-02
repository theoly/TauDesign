import type { InspirationSource, RawListing, RssAdapterConfig } from '../types';
import { fetchHttpText } from '../fetchHttp';

function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function pickTag(block: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(re);
  if (!m) return undefined;
  return decodeEntities(m[1]!.trim());
}

function pickLink(block: string): string | undefined {
  const atom = block.match(/<link[^>]+href=['"]([^'"]+)['"][^>]*\/?>/i);
  if (atom) return atom[1];
  return pickTag(block, 'link');
}

function pickEnclosureImage(block: string): string | undefined {
  const enc = block.match(/<enclosure[^>]+url=['"]([^'"]+)['"][^>]+type=['"]image\/[^'"]+['"]/i);
  return enc?.[1];
}

function pickMediaContent(block: string): string | undefined {
  const media = block.match(/<media:content[^>]+url=['"]([^'"]+)['"]/i);
  return media?.[1];
}

export async function fetchRssListings(source: InspirationSource, config: RssAdapterConfig): Promise<RawListing[]> {
  const xml = await fetchHttpText(config.feedUrl);
  const items = xml.split(/<item[\s>]/i).slice(1);
  const listings: RawListing[] = [];
  for (const chunk of items) {
    const block = `<item ${chunk}`;
    const title = pickTag(block, 'title');
    const link = pickLink(block);
    if (!title || !link) continue;
    const description = pickTag(block, 'description');
    const pubDate = pickTag(block, 'pubDate');
    const previewUrl =
      (config.imageFromEnclosure ? pickEnclosureImage(block) : undefined) ??
      pickMediaContent(block);
    listings.push({
      canonicalUrl: link,
      title,
      previewUrl,
      publishedAt: pubDate ? new Date(pubDate).toISOString() : undefined,
      description,
    });
  }
  return listings;
}