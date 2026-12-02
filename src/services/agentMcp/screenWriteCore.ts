/**
 * Shared helpers for MCP upsert_screen: nid inject + soft tokenLint (accept + warn).
 */
import { NidEngine } from '../../utils/nidEngine';
import { parseHtmlCopy } from '../../utils/htmlDocument';
import { TokenLintEngine, type LintIssue, type LintReport } from '../../utils/tokenLint';
import type { DesignSystem } from '../../types/designSystem';
import type { DeviceProfile } from '../../styles/baseCss';

export type ScreenLintSummary = {
  complianceRate: number;
  totalNodes: number;
  issueCount: number;
  unknownClassCount: number;
  issues: Array<Pick<LintIssue, 'nid' | 'issueType' | 'rawSnippet' | 'description'>>;
};

export type NormalizeScreenHtmlResult =
  | { ok: true; html: string; injectedNids: boolean }
  | { ok: false; error: 'invalid_html'; detail: string };

/** Reject empty / unparsable HTML; inject data-nid when missing (engine-only, not content regex). */
export function normalizeScreenHtml(raw: string): NormalizeScreenHtmlResult {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { ok: false, error: 'invalid_html', detail: 'html is empty' };
  }
  try {
    const { doc } = parseHtmlCopy(trimmed);
    const bodyKids = doc.body?.children?.length ?? 0;
    const hasRoot = bodyKids > 0 || Boolean(doc.documentElement?.children?.length);
    if (!hasRoot && !trimmed.includes('<')) {
      return { ok: false, error: 'invalid_html', detail: 'html has no element nodes' };
    }
  } catch (e) {
    return {
      ok: false,
      error: 'invalid_html',
      detail: e instanceof Error ? e.message : String(e),
    };
  }
  const injectedNids = !trimmed.includes('data-nid=');
  const html = injectedNids ? NidEngine.injectNids(trimmed) : trimmed;
  return { ok: true, html, injectedNids };
}

export function lintScreenHtml(
  html: string,
  designSystem: DesignSystem,
  deviceProfile: DeviceProfile = 'pc',
): ScreenLintSummary {
  const report: LintReport = TokenLintEngine.scan(html, designSystem, deviceProfile);
  const unknownClassCount = report.issues.filter((i) => i.issueType === 'unknown_class').length;
  return {
    complianceRate: report.complianceRate,
    totalNodes: report.totalNodes,
    issueCount: report.issues.length,
    unknownClassCount,
    issues: report.issues.slice(0, 40).map((i) => ({
      nid: i.nid,
      issueType: i.issueType,
      rawSnippet: i.rawSnippet,
      description: i.description,
    })),
  };
}

export function newScreenId(): string {
  return `screen-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Simple canvas placement for headless create (no Live layout engine). */
export function nextHeadlessScreenPosition(
  screens: Record<string, { position?: { x: number; y: number } }>,
  screenOrder: string[],
  frameWidth: number,
): { x: number; y: number } {
  const count = screenOrder.length;
  const gap = 48;
  const col = count % 3;
  const row = Math.floor(count / 3);
  let maxY = 120;
  for (const id of screenOrder) {
    const p = screens[id]?.position;
    if (p && typeof p.y === 'number') maxY = Math.max(maxY, p.y);
  }
  return {
    x: 100 + col * (frameWidth + gap),
    y: count === 0 ? 120 : maxY + 40 + row * 20,
  };
}
