import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { parseHtmlCopy } from '../../utils/htmlDocument';
import { inspectText, setTextByNid } from '../../utils/textNode';
import { useProjectStore } from '../../stores/useProjectStore';
import { invokeMcp, isDesktopRuntime } from './runtime';
import { applyLiveSetOverride, applyLiveTokenPatch, type StyleWriteResult } from './styleWrite';

export const MCP_LIVE_WRITE_EVENT = 'mcp-live-write';

export type LiveWriteRequest = {
  requestId: string;
  projectId: string;
  op?: 'set_text_by_nid' | 'set_override' | 'apply_token_patch';
  screenId?: string;
  nid?: string;
  text?: string;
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

async function complete(requestId: string, result: LiveWriteResult | StyleWriteResult): Promise<void> {
  await invokeMcp('mcp_complete_live_write', { requestId, result });
}

/** Listen for Rust live-write RPCs. */
export function startLiveWriteBridge(): () => void {
  if (!isDesktopRuntime()) return () => undefined;
  let unlisten: UnlistenFn | undefined;
  let cancelled = false;

  void listen<LiveWriteRequest>(MCP_LIVE_WRITE_EVENT, (event) => {
    const req = event.payload;
    if (!req?.requestId) return;
    try {
      const result = dispatchLive(req);
      void complete(req.requestId, result);
    } catch (error) {
      void complete(req.requestId, {
        error: 'internal',
        detail: error instanceof Error ? error.message : String(error),
      });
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
