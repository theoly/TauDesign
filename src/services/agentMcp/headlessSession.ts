/**
 * Isolated disk edit session for MCP writes when the project is not openInUi (Sprint B2).
 * Must NOT touch useProjectStore / useHistoryStore global stacks.
 */
import { prepareHistoryCommit } from '../../stores/useHistoryStore';
import { projectDocumentHistory } from '../storage/projectAuthoring';
import {
  readHistoryArchive,
  type HistorySnapshot,
} from '../storage/historyRepository';
import { ProjectRepository, type ProjectDocument } from '../storage/projectRepository';
import { createProjectStorage } from '../storage/projectStorage';
import { parseHtmlCopy } from '../../utils/htmlDocument';
import { inspectText, setTextByNid } from '../../utils/textNode';
import { mergeInspectorDeclarations, isEscapedInspectorValue } from '../../utils/inspectorStyle';
import type { DesignSystem } from '../../types/designSystem';
import type { StyleOverride } from '../../types/project';
import type { LiveWriteResult } from './liveWrite';
import {
  applyTokenPatchToDesignSystem,
  sanitizeOverrideDeclarations,
  type StyleWriteResult,
} from './styleWriteCore';
import {
  lintScreenHtml,
  newScreenId,
  nextHeadlessScreenPosition,
  normalizeScreenHtml,
  type ScreenLintSummary,
} from './screenWriteCore';

const EMPTY_HISTORY: HistorySnapshot = { past: [], future: [], checkpoints: [] };

const projectQueues = new Map<string, Promise<unknown>>();

/** Serialize headless mutations per projectId (FE-side gate). */
export function enqueueHeadless<T>(projectId: string, work: () => Promise<T>): Promise<T> {
  const prior = projectQueues.get(projectId) ?? Promise.resolve();
  const next = prior.catch(() => undefined).then(work);
  projectQueues.set(projectId, next);
  void next.finally(() => {
    if (projectQueues.get(projectId) === next) projectQueues.delete(projectId);
  });
  return next;
}

export class HeadlessProjectSession {
  private constructor(
    readonly projectId: string,
    readonly folderPath: string,
    private readonly repo: ProjectRepository,
    private readonly storage: ReturnType<typeof createProjectStorage>,
  ) {}

  static async open(projectId: string, folderPath: string): Promise<HeadlessProjectSession> {
    const storage = createProjectStorage(projectId, folderPath);
    const repo = new ProjectRepository(storage);
    await repo.acquireLock();
    return new HeadlessProjectSession(projectId, folderPath, repo, storage);
  }

  async close(): Promise<void> {
    await this.repo.releaseLock();
  }

  async setTextByNid(screenId: string, nid: string, text: string): Promise<LiveWriteResult> {
    const doc = await this.repo.load();
    if (!doc || doc.id !== this.projectId) {
      return {
        error: 'not_found',
        detail: 'project document missing or id mismatch',
        projectId: this.projectId,
      };
    }

    const screen = doc.screens[screenId];
    if (!screen || typeof screen.htmlContent !== 'string') {
      return { error: 'not_found', detail: `screen not found: ${screenId}`, projectId: this.projectId };
    }

    const html = screen.htmlContent;
    const copy = parseHtmlCopy(html);
    const el = copy.doc.querySelector(`[data-nid="${cssEscape(nid)}"]`);
    if (!el) {
      return { error: 'not_found', detail: `nid not found: ${nid}`, projectId: this.projectId };
    }
    const info = inspectText(el);
    if (!info.editable) {
      return {
        error: 'not_editable',
        reason: info.reason,
        detail: info.reason ?? 'element is not editable',
        projectId: this.projectId,
      };
    }

    const nextHtml = setTextByNid(html, nid, text);
    if (!nextHtml) {
      return {
        error: 'not_editable',
        detail: 'setTextByNid returned null',
        projectId: this.projectId,
      };
    }

    const prevScreen = structuredClone(screen);
    const nextScreen = { ...screen, htmlContent: nextHtml };
    doc.screens[screenId] = nextScreen;
    doc.savedAt = Date.now();

    const history = await loadHistorySnapshot(this.storage, doc);
    const label = `[mcp] 改文案 ${nid}`;
    const nextHistory = prepareHistoryCommit(
      history,
      label,
      [{ op: 'replace', path: ['screens', screenId], value: nextScreen }],
      [{ op: 'replace', path: ['screens', screenId], value: prevScreen }],
    );

    await this.repo.save(doc, { history: nextHistory });
    return {
      ok: true,
      projectId: this.projectId,
      screenId,
      nid,
      text,
      label,
    };
  }

  async setOverride(
    screenId: string,
    nid: string,
    declarations: Record<string, string>,
    escaped?: boolean,
  ): Promise<StyleWriteResult> {
    const sanitized = sanitizeOverrideDeclarations(declarations);
    if (!('ok' in sanitized)) {
      return { error: sanitized.error, detail: sanitized.detail, projectId: this.projectId };
    }
    const doc = await this.repo.load();
    if (!doc || doc.id !== this.projectId) {
      return { error: 'not_found', detail: 'project missing', projectId: this.projectId };
    }
    const screen = doc.screens[screenId];
    if (!screen || typeof screen.htmlContent !== 'string') {
      return { error: 'not_found', detail: `screen not found: ${screenId}` };
    }
    const copy = parseHtmlCopy(screen.htmlContent);
    if (!copy.doc.querySelector(`[data-nid="${cssEscape(nid)}"]`)) {
      return { error: 'not_found', detail: `nid not found: ${nid}` };
    }

    const key = `${screenId}:${nid}`;
    const overrides = {
      ...((doc.overrides as Record<string, StyleOverride> | undefined) ?? {}),
    };
    const prev = overrides[key];
    const mergedDeclarations = mergeInspectorDeclarations(
      prev?.declarations ?? {},
      sanitized.declarations,
    );
    const escapedKeys = new Set(
      prev?.escapedProperties ?? (prev?.escaped ? Object.keys(prev.declarations) : []),
    );
    const escapedFlag =
      escaped ??
      Object.entries(sanitized.declarations).some(([prop, value]) =>
        isEscapedInspectorValue(prop, value),
      );
    for (const [prop, val] of Object.entries(sanitized.declarations)) {
      escapedKeys.delete(prop);
      if (
        escapedFlag &&
        val &&
        (isEscapedInspectorValue(prop, val) ||
          (!/color|radius|shadow/.test(prop) && !val.includes('var(')))
      ) {
        escapedKeys.add(prop);
      }
    }
    for (const prop of [...escapedKeys]) if (!mergedDeclarations[prop]) escapedKeys.delete(prop);

    const hasDeclarations = Object.keys(mergedDeclarations).length > 0;
    const newOverride: StyleOverride = {
      nid,
      declarations: mergedDeclarations,
      escaped: escapedKeys.size > 0,
      escapedProperties: Array.from(escapedKeys),
    };
    if (hasDeclarations) overrides[key] = newOverride;
    else delete overrides[key];
    doc.overrides = overrides;
    doc.savedAt = Date.now();

    const history = await loadHistorySnapshot(this.storage, doc);
    const label = `[mcp] 改样式 ${nid}`;
    const nextHistory = prepareHistoryCommit(
      history,
      label,
      hasDeclarations
        ? [{ op: 'replace', path: ['overrides', key], value: newOverride }]
        : [{ op: 'remove', path: ['overrides', key] }],
      prev
        ? [{ op: 'replace', path: ['overrides', key], value: prev }]
        : [{ op: 'remove', path: ['overrides', key] }],
    );
    await this.repo.save(doc, { history: nextHistory });
    return { ok: true, projectId: this.projectId, screenId, nid, label };
  }

  async applyTokenPatch(patch: unknown): Promise<StyleWriteResult> {
    const doc = await this.repo.load();
    if (!doc || doc.id !== this.projectId) {
      return { error: 'not_found', detail: 'project missing', projectId: this.projectId };
    }
    const current = doc.designSystem as unknown as DesignSystem;
    if (!current?.tokens) {
      return {
        error: 'invalid_patch',
        detail: 'designSystem.tokens missing',
        projectId: this.projectId,
      };
    }
    const merged = applyTokenPatchToDesignSystem(current, patch);
    if (!('ok' in merged)) {
      return { error: merged.error, detail: merged.detail, projectId: this.projectId };
    }
    const prevDs = structuredClone(current);
    doc.designSystem = merged.next as unknown as Record<string, unknown>;
    doc.savedAt = Date.now();
    const history = await loadHistorySnapshot(this.storage, doc);
    const label = `[mcp] 应用 Token 补丁`;
    const nextHistory = prepareHistoryCommit(
      history,
      label,
      [{ op: 'replace', path: ['designSystem'], value: merged.next }],
      [{ op: 'replace', path: ['designSystem'], value: prevDs }],
    );
    await this.repo.save(doc, { history: nextHistory });
    return { ok: true, projectId: this.projectId, label };
  }

  async upsertScreen(input: {
    html: string;
    screenId?: string;
    name?: string;
  }): Promise<LiveWriteResult & { created?: boolean; lint?: ScreenLintSummary }> {
    const normalized = normalizeScreenHtml(input.html);
    if (!normalized.ok) {
      return { error: normalized.error, detail: normalized.detail, projectId: this.projectId };
    }

    const doc = await this.repo.load();
    if (!doc || doc.id !== this.projectId) {
      return {
        error: 'not_found',
        detail: 'project document missing or id mismatch',
        projectId: this.projectId,
      };
    }

    const deviceProfile =
      (doc.settings?.deviceProfile as 'pc' | 'mobile' | undefined) === 'mobile' ? 'mobile' : 'pc';
    const frameWidth = Number(doc.settings?.frameWidth) || (deviceProfile === 'pc' ? 1440 : 390);
    const ds = doc.designSystem as unknown as DesignSystem;
    const lint = lintScreenHtml(normalized.html, ds, deviceProfile);

    const screens = { ...(doc.screens as Record<string, Record<string, unknown>>) };
    const screenOrder = [...(doc.screenOrder ?? Object.keys(screens))];
    const requestedId = input.screenId?.trim();
    const exists = Boolean(requestedId && screens[requestedId]);
    const screenId = exists ? requestedId! : requestedId || newScreenId();
    const name =
      input.name?.trim() ||
      (exists ? String(screens[screenId]?.name ?? 'Screen') : `Screen ${screenOrder.length + 1}`);

    const history = await loadHistorySnapshot(this.storage, doc);

    if (exists) {
      const prevScreen = structuredClone(screens[screenId]);
      const nextScreen = {
        ...screens[screenId],
        id: screenId,
        name,
        htmlContent: normalized.html,
        entry: `screens/${screenId}.html`,
      };
      screens[screenId] = nextScreen;
      doc.screens = screens;
      doc.savedAt = Date.now();
      const label = `[mcp] 更新页面 HTML: ${screenId}`;
      const nextHistory = prepareHistoryCommit(
        history,
        label,
        [{ op: 'replace', path: ['screens', screenId], value: nextScreen }],
        [{ op: 'replace', path: ['screens', screenId], value: prevScreen }],
      );
      await this.repo.save(doc, { history: nextHistory });
      return { ok: true, projectId: this.projectId, screenId, label, created: false, lint };
    }

    const position = nextHeadlessScreenPosition(
      screens as Record<string, { position?: { x: number; y: number } }>,
      screenOrder,
      frameWidth,
    );
    const nextScreen = {
      id: screenId,
      name,
      htmlContent: normalized.html,
      position,
      entry: `screens/${screenId}.html`,
    };
    const prevOrder = [...screenOrder];
    screens[screenId] = nextScreen;
    screenOrder.push(screenId);
    doc.screens = screens;
    doc.screenOrder = screenOrder;
    doc.savedAt = Date.now();
    const label = `[mcp] 新建画框: ${name}`;
    const nextHistory = prepareHistoryCommit(
      history,
      label,
      [
        { op: 'add', path: ['screens', screenId], value: nextScreen },
        { op: 'replace', path: ['screenOrder'], value: screenOrder },
      ],
      [
        { op: 'remove', path: ['screens', screenId] },
        { op: 'replace', path: ['screenOrder'], value: prevOrder },
      ],
    );
    await this.repo.save(doc, { history: nextHistory });
    return { ok: true, projectId: this.projectId, screenId, label, created: true, lint };
  }
}

async function loadHistorySnapshot(
  storage: ReturnType<typeof createProjectStorage>,
  doc: ProjectDocument,
): Promise<HistorySnapshot> {
  try {
    const raw = projectDocumentHistory(storage, doc);
    return (await readHistoryArchive(storage, doc.id, raw)) ?? EMPTY_HISTORY;
  } catch {
    return EMPTY_HISTORY;
  }
}

function cssEscape(v: string): string {
  return v.replace(/["\\]/g, '\\$&');
}

/** One-shot apply used by the MCP bridge listener. */
export async function applyHeadlessSetTextByNid(input: {
  projectId: string;
  folderPath: string;
  screenId: string;
  nid: string;
  text: string;
}): Promise<LiveWriteResult> {
  return enqueueHeadless(input.projectId, async () => {
    const session = await HeadlessProjectSession.open(input.projectId, input.folderPath);
    try {
      return await session.setTextByNid(input.screenId, input.nid, input.text);
    } finally {
      await session.close().catch(() => undefined);
    }
  });
}

export async function applyHeadlessUpsertScreen(input: {
  projectId: string;
  folderPath: string;
  html: string;
  screenId?: string;
  name?: string;
}): Promise<LiveWriteResult & { created?: boolean; lint?: ScreenLintSummary }> {
  return enqueueHeadless(input.projectId, async () => {
    const session = await HeadlessProjectSession.open(input.projectId, input.folderPath);
    try {
      return await session.upsertScreen({
        html: input.html,
        screenId: input.screenId,
        name: input.name,
      });
    } finally {
      await session.close().catch(() => undefined);
    }
  });
}
