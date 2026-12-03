import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { parseHtmlCopy } from '../../utils/htmlDocument';
import { inspectText, setTextByNid } from '../../utils/textNode';
import { useProjectStore } from '../../stores/useProjectStore';
import { getMcpInvoke, isDesktopRuntime } from './runtime';
import { reportMcpWriteBegin, reportMcpWriteResult } from './mcpActivity';
import { applyLiveSetOverride, applyLiveTokenPatch, type StyleWriteResult } from './styleWrite';
import {
  lintScreenHtml,
  normalizeScreenHtml,
  type ScreenLintSummary,
} from './screenWriteCore';

export const MCP_LIVE_WRITE_EVENT = 'mcp-live-write';

export type LiveWriteRequest = {
  requestId: string;
  projectId: string;
  op?: 'set_text_by_nid' | 'set_override' | 'apply_token_patch' | 'upsert_screen';
  screenId?: string;
  nid?: string;
  text?: string;
  html?: string;
  name?: string;
  declarations?: Record<string, string>;
  escaped?: boolean;
  patch?: unknown;
};

export type LiveWriteResult =
  | {
      ok: true;
      projectId: string;
      screenId?: string;
      nid?: string;
      text?: string;
      label: string;
      created?: boolean;
      lint?: ScreenLintSummary;
    }
  | {
      error: string;
      detail?: string;
      reason?: string;
      projectId?: string;
    };

/** Pure apply helper (also used by unit tests). */
export function applyLiveSetTextByNid(input: {
  projectId: string;
  screenId: string;
  nid: string;
  text: string;
}): LiveWriteResult {
  const state = useProjectStore.getState();
  if (!state.id || state.id !== input.projectId) {
    return {
      error: 'not_found',
      detail: 'UI project does not match request projectId',
      projectId: input.projectId,
    };
  }
  const screen = state.screens[input.screenId];
  if (!screen) {
    return { error: 'not_found', detail: `screen not found: ${input.screenId}` };
  }

  const copy = parseHtmlCopy(screen.htmlContent);
  const el = copy.doc.querySelector(`[data-nid="${cssEscape(input.nid)}"]`);
  if (!el) {
    return { error: 'not_found', detail: `nid not found: ${input.nid}` };
  }
  const info = inspectText(el);
  if (!info.editable) {
    return {
      error: 'not_editable',
      reason: info.reason,
      detail: info.reason ?? 'element is not editable',
      projectId: input.projectId,
    };
  }

  const nextHtml = setTextByNid(screen.htmlContent, input.nid, input.text);
  if (!nextHtml) {
    return {
      error: 'not_editable',
      detail: 'setTextByNid returned null (no change or blocked)',
      projectId: input.projectId,
    };
  }

  const label = `[mcp] 改文案 ${input.nid}`;
  state.updateScreenHtml(input.screenId, nextHtml, label);
  return {
    ok: true,
    projectId: input.projectId,
    screenId: input.screenId,
    nid: input.nid,
    text: input.text,
    label,
  };
}

function cssEscape(v: string): string {
  return v.replace(/["\\]/g, '\\$&');
}

/** Live upsert: addScreen or updateScreenHtml with soft lint warnings. */
export function applyLiveUpsertScreen(input: {
  projectId: string;
  html: string;
  screenId?: string;
  name?: string;
}): LiveWriteResult {
  const state = useProjectStore.getState();
  if (!state.id || state.id !== input.projectId) {
    return {
      error: 'not_found',
      detail: 'UI project does not match request projectId',
      projectId: input.projectId,
    };
  }
  const normalized = normalizeScreenHtml(input.html);
  if (!normalized.ok) {
    return { error: normalized.error, detail: normalized.detail, projectId: input.projectId };
  }
  const deviceProfile = state.settings.deviceProfile === 'mobile' ? 'mobile' : 'pc';
  const lint = lintScreenHtml(normalized.html, state.designSystem, deviceProfile);
  const requestedId = input.screenId?.trim();
  const exists = Boolean(requestedId && state.screens[requestedId]);

  if (exists && requestedId) {
    const name = input.name?.trim();
    const label = `[mcp] 更新页面 HTML: ${requestedId}`;
    if (name) {
      state.updateScreen(requestedId, { name, htmlContent: normalized.html }, label);
    } else {
      state.updateScreenHtml(requestedId, normalized.html, label);
    }
    return {
      ok: true,
      projectId: input.projectId,
      screenId: requestedId,
      label,
      created: false,
      lint,
    };
  }

  const name =
    input.name?.trim() || `Screen ${Object.keys(state.screens).length + 1}`;
  const label = `[mcp] 新建画框: ${name}`;
  const id = state.addScreen(
    { name, htmlContent: normalized.html, position: { x: 0, y: 0 } },
    requestedId || undefined,
    { historyLabel: label },
  );
  return {
    ok: true,
    projectId: input.projectId,
    screenId: id,
    label,
    created: true,
    lint,
  };
}

function dispatchLive(req: LiveWriteRequest): LiveWriteResult | StyleWriteResult {
  const op = req.op ?? 'set_text_by_nid';
  if (op === 'set_override') {
    if (!req.screenId || !req.nid || !req.declarations) {
      return { error: 'invalid_patch', detail: 'screenId, nid, declarations required' };
    }
    return applyLiveSetOverride({
      projectId: req.projectId,
      screenId: req.screenId,
      nid: req.nid,
      declarations: req.declarations,
      escaped: req.escaped,
    });
  }
  if (op === 'apply_token_patch') {
    return applyLiveTokenPatch({ projectId: req.projectId, patch: req.patch ?? {} });
  }
  if (op === 'upsert_screen') {
    if (req.html === undefined) {
      return { error: 'invalid_patch', detail: 'html required' };
    }
    return applyLiveUpsertScreen({
      projectId: req.projectId,
      html: req.html,
      screenId: req.screenId,
      name: req.name,
    });
  }
  if (!req.screenId || !req.nid || req.text === undefined) {
    return { error: 'invalid_patch', detail: 'screenId, nid, text required' };
  }
  return applyLiveSetTextByNid({
    projectId: req.projectId,
    screenId: req.screenId,
    nid: req.nid,
    text: req.text,
  });
}

/** Complete must use Tauri arg name `input` and surface IPC failures (else Rust bridge_timeout). */
async function complete(requestId: string, result: LiveWriteResult | StyleWriteResult): Promise<void> {
  const invoke = getMcpInvoke();
  if (!invoke) {
    throw new Error('mcp_complete_live_write unavailable (no Tauri invoke)');
  }
  await invoke('mcp_complete_live_write', { input: { requestId, result } });
}

/** Listen for Rust live-write RPCs. */
export function startLiveWriteBridge(): () => void {
  if (!isDesktopRuntime()) return () => undefined;
  let unlisten: UnlistenFn | undefined;
  let cancelled = false;

  void listen<LiveWriteRequest>(MCP_LIVE_WRITE_EVENT, (event) => {
    const req = event.payload;
    if (!req?.requestId) return;
    const op = req.op ?? 'set_text_by_nid';
    reportMcpWriteBegin({
      mode: 'live',
      op,
      projectId: req.projectId,
      screenId: req.screenId,
    });
    try {
      const result = dispatchLive(req);
      reportMcpWriteResult({ mode: 'live', op, projectId: req.projectId, result });
      void complete(req.requestId, result);
    } catch (error) {
      const fail = {
        error: 'internal',
        detail: error instanceof Error ? error.message : String(error),
      };
      reportMcpWriteResult({ mode: 'live', op, projectId: req.projectId, result: fail });
      void complete(req.requestId, fail);
    }
  }).then((fn) => {
    if (cancelled) fn();
    else unlisten = fn;
  });

  return () => {
    cancelled = true;
    unlisten?.();
  };
}
