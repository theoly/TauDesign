/**
 * Phase C MCP writes: Live set_override + apply_token_patch; headless wrappers.
 */
import { isEscapedInspectorValue } from '../../utils/inspectorStyle';
import { useHistoryStore } from '../../stores/useHistoryStore';
import { useProjectStore } from '../../stores/useProjectStore';
import { designSystemOriginFor } from '../../utils/designSystemIdentity';
import { parseHtmlCopy } from '../../utils/htmlDocument';
import { enqueueHeadless, HeadlessProjectSession } from './headlessSession';
import {
  applyTokenPatchToDesignSystem,
  sanitizeOverrideDeclarations,
  type StyleWriteResult,
} from './styleWriteCore';

export type { StyleWriteResult };
export { sanitizeOverrideDeclarations, applyTokenPatchToDesignSystem } from './styleWriteCore';

export function applyLiveSetOverride(input: {
  projectId: string;
  screenId: string;
  nid: string;
  declarations: Record<string, string>;
  escaped?: boolean;
}): StyleWriteResult {
  const state = useProjectStore.getState();
  if (!state.id || state.id !== input.projectId) {
    return { error: 'not_found', detail: 'UI project mismatch', projectId: input.projectId };
  }
  if (!state.screens[input.screenId]) {
    return { error: 'not_found', detail: `screen not found: ${input.screenId}` };
  }
  const copy = parseHtmlCopy(state.screens[input.screenId].htmlContent);
  if (!copy.doc.querySelector(`[data-nid="${cssEscape(input.nid)}"]`)) {
    return { error: 'not_found', detail: `nid not found: ${input.nid}` };
  }
  const sanitized = sanitizeOverrideDeclarations(input.declarations);
  if (!('ok' in sanitized)) {
    return { error: sanitized.error, detail: sanitized.detail, projectId: input.projectId };
  }

  const escaped =
    input.escaped ??
    Object.entries(sanitized.declarations).some(([prop, value]) =>
      isEscapedInspectorValue(prop, value),
    );
  const label = `[mcp] 改样式 ${input.nid}`;
  state.setOverride(input.screenId, input.nid, sanitized.declarations, escaped, label);
  return {
    ok: true,
    projectId: input.projectId,
    screenId: input.screenId,
    nid: input.nid,
    label,
  };
}

export function applyLiveTokenPatch(input: {
  projectId: string;
  patch: unknown;
}): StyleWriteResult {
  const state = useProjectStore.getState();
  if (!state.id || state.id !== input.projectId) {
    return { error: 'not_found', detail: 'UI project mismatch', projectId: input.projectId };
  }
  const merged = applyTokenPatchToDesignSystem(state.designSystem, input.patch);
  if (!('ok' in merged)) {
    return { error: merged.error, detail: merged.detail, projectId: input.projectId };
  }

  const label = `[mcp] 应用 Token 补丁`;
  const prevDs = state.designSystem;
  const prevOrigin = state.designSystemOrigin;
  const nextOrigin = designSystemOriginFor(
    merged.next,
    {
      kind: 'project_override',
      sourceId: merged.next.id,
      sourceName: merged.next.name,
      updatedAt: Date.now(),
    },
    prevOrigin,
  );
  useHistoryStore.getState().commit(
    label,
    [
      { op: 'replace', path: ['designSystem'], value: merged.next },
      { op: 'replace', path: ['designSystemOrigin'], value: nextOrigin },
    ],
    [
      { op: 'replace', path: ['designSystem'], value: prevDs },
      { op: 'replace', path: ['designSystemOrigin'], value: prevOrigin },
    ],
  );
  useProjectStore.setState({ designSystem: merged.next, designSystemOrigin: nextOrigin });
  useProjectStore.getState().saveProject();
  return { ok: true, projectId: input.projectId, label };
}

export async function applyHeadlessSetOverride(input: {
  projectId: string;
  folderPath: string;
  screenId: string;
  nid: string;
  declarations: Record<string, string>;
  escaped?: boolean;
}): Promise<StyleWriteResult> {
  return enqueueHeadless(input.projectId, async () => {
    const session = await HeadlessProjectSession.open(input.projectId, input.folderPath);
    try {
      return await session.setOverride(
        input.screenId,
        input.nid,
        input.declarations,
        input.escaped,
      );
    } finally {
      await session.close().catch(() => undefined);
    }
  });
}

export async function applyHeadlessTokenPatch(input: {
  projectId: string;
  folderPath: string;
  patch: unknown;
}): Promise<StyleWriteResult> {
  return enqueueHeadless(input.projectId, async () => {
    const session = await HeadlessProjectSession.open(input.projectId, input.folderPath);
    try {
      return await session.applyTokenPatch(input.patch);
    } finally {
      await session.close().catch(() => undefined);
    }
  });
}

function cssEscape(v: string): string {
  return v.replace(/["\\]/g, '\\$&');
}
