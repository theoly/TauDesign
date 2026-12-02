import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { applyHeadlessSetTextByNid } from './headlessSession';
import type { LiveWriteResult } from './liveWrite';
import { applyHeadlessSetOverride, applyHeadlessTokenPatch, type StyleWriteResult } from './styleWrite';
import { invokeMcp, isDesktopRuntime } from './runtime';

export const MCP_HEADLESS_WRITE_EVENT = 'mcp-headless-write';

export type HeadlessWriteRequest = {
  requestId: string;
  projectId: string;
  folderPath: string;
  op?: 'set_text_by_nid' | 'set_override' | 'apply_token_patch';
  screenId?: string;
  nid?: string;
  text?: string;
  declarations?: Record<string, string>;
  escaped?: boolean;
  patch?: unknown;
};

async function complete(
  requestId: string,
  result: LiveWriteResult | StyleWriteResult,
): Promise<void> {
  await invokeMcp('mcp_complete_live_write', { requestId, result });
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
    void (async () => {
      try {
        const result = await dispatchHeadless(req);
        await complete(req.requestId, result);
      } catch (error) {
        await complete(req.requestId, {
          error: 'internal',
          detail: error instanceof Error ? error.message : String(error),
          projectId: req.projectId,
        });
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
