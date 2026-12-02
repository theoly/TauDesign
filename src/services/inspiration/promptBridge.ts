import type { InspirationItem } from './types';
import { contentFingerprint } from './id';

const MAX_BRIEF_CHARS = 4000;

export function formatInspirationBrief(items: InspirationItem[]): string {
  if (!items.length) return '';
  const blocks = items.map((item, index) => {
    const hints = item.deviceHints?.length ? ` (${item.deviceHints.join('/')})` : '';
    const tagLine = item.tags.length ? `标签: ${item.tags.join(', ')}` : '';
    const brief = item.styleBrief?.trim() ?? '';
    return [
      `${index + 1}. «${item.title}»${hints}`,
      `URL: ${item.canonicalUrl}`,
      tagLine,
      brief ? `简报: ${brief}` : '',
      `出处: ${item.attribution.site}（仅作风格参考，勿复制版权物料）`,
    ]
      .filter(Boolean)
      .join('\n');
  });
  const header = '【外部设计参考（风格约束）】';
  let body = `${header}\n${blocks.join('\n\n')}`;
  if (body.length > MAX_BRIEF_CHARS) {
    body = `${body.slice(0, MAX_BRIEF_CHARS - 20)}\n…(已截断)`;
  }
  return body;
}

export function inspirationKnowledgeFingerprint(items: InspirationItem[]): string {
  return contentFingerprint(
    items.flatMap((i) => [i.id, i.previewFingerprint, i.processing.enrichedAt]),
  );
}

/** Parse `@inspiration:minimal landing` style mentions from chat text. */
export function parseInspirationMention(text: string): string | undefined {
  const m = text.match(/@inspiration:([a-z0-9][a-z0-9\s_-]*)/i);
  return m?.[1]?.trim();
}