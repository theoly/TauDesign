import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { applyHeadlessSetTextByNid, applyHeadlessUpsertScreen } from './headlessSession';
import type { LiveWriteResult } from './liveWrite';
import { applyHeadlessSetOverride, applyHeadlessTokenPatch, type StyleWriteResult } from './styleWrite';
import { getMcpInvoke, isDesktopRuntime } from './runtime';
import { reportMcpWriteBegin, reportMcpWriteResult } from './mcpActivity';

export const MCP_HEADLESS_WRITE_EVENT = 'mcp-headless-write';

export type HeadlessWriteRequest = {
  requestId: string;
  projectId: string;
  folderPath: string;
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

/** Complete must use Tauri arg name `input` and surface IPC failures (else Rust bridge_timeout). */
async function complete(
  requestId: string,
  result: LiveWriteResult | StyleWriteResult,
): Promise<void> {
  const invoke = getMcpInvoke();
  if (!invoke) {
    throw new Error('mcp_complete_live_write unavailable (no Tauri invoke)');
  }
  await invoke('mcp_complete_live_write', { input: { requestId, result } });
}

async function dispatchHeadless(
  req: HeadlessWriteRequest,
): Promise<LiveWriteResult | StyleWriteResult> {
  if (!req.folderPath?.trim()) {
    return {
      error: 'migrate_required',
      detail: 'project has no folderPath; migrate before headless write',
      projectId: req.projectId,
    };
  }
  const op = req.op ?? 'set_text_by_nid';
  if (op === 'set_override') {
    if (!req.screenId || !req.nid || !req.declarations) {
      return { error: 'invalid_patch', detail: 'screenId, nid, declarations required' };
    }
    return applyHeadlessSetOverride({
      projectId: req.projectId,
      folderPath: req.folderPath,
      screenId: req.screenId,
      nid: req.nid,
      declarations: req.declarations,
      escaped: req.escaped,
    });
  }
  if (op === 'apply_token_patch') {
    return applyHeadlessTokenPatch({
      projectId: req.projectId,
      folderPath: req.folderPath,
      patch: req.patch ?? {},
    });
  }
  if (op === 'upsert_screen') {
    if (req.html === undefined) {
      return { error: 'invalid_patch', detail: 'html required' };
    }
    return applyHeadlessUpsertScreen({
      projectId: req.projectId,
      folderPath: req.folderPath,
      html: req.html,
      screenId: req.screenId,
      name: req.name,
    });
  }
  if (!req.screenId || !req.nid || req.text === undefined) {
    return { error: 'invalid_patch', detail: 'screenId, nid, text required' };
  }
  return applyHeadlessSetTextByNid({
    projectId: req.projectId,
    folderPath: req.folderPath,
    screenId: req.screenId,
    nid: req.nid,
    text: req.text,
  });
}

/** Listen for Rust headless-write RPCs (closed / non-UI projects). */
export function startHeadlessWriteBridge(): () => void {
  if (!isDesktopRuntime()) return () => undefined;
  let unlisten: UnlistenFn | undefined;
  let cancelled = false;

  void listen<HeadlessWriteRequest>(MCP_HEADLESS_WRITE_EVENT, (event) => {
    const req = event.payload;
    if (!req?.requestId) return;
    const op = req.op ?? 'set_text_by_nid';
    reportMcpWriteBegin({
      mode: 'headless',
      op,
      projectId: req.projectId,
      screenId: req.screenId,
    });
    void (async () => {
      try {
        const result = await dispatchHeadless(req);
        reportMcpWriteResult({ mode: 'headless', op, projectId: req.projectId, result });
        await complete(req.requestId, result);
      } catch (error) {
        const fail = {
          error: 'internal',
          detail: error instanceof Error ? error.message : String(error),
          projectId: req.projectId,
        };
        reportMcpWriteResult({ mode: 'headless', op, projectId: req.projectId, result: fail });
        await complete(req.requestId, fail);
      }
    })();
  }).then((fn) => {
    if (cancelled) fn();
    else unlisten = fn;
  });

  return () => {
    cancelled = true;
    unlisten?.();
  };
}
