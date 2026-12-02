import { publishRegistryMirror } from './registryMirror';
import { invokeMcp, isDesktopRuntime } from './runtime';
import type { McpUiContext } from './types';

let liveRevision = 0;

export type McpLiveSnapshotNotify = {
  revision?: number;
  projectId: string;
  folderPath?: string | null;
  dirty?: boolean;
  updatedAt?: string;
};

export async function setMcpUiContext(ctx: McpUiContext): Promise<void> {
  if (!isDesktopRuntime()) return;
  await invokeMcp('mcp_set_ui_context', { ...ctx });
}

export async function clearLiveSnapshot(): Promise<void> {
  if (!isDesktopRuntime()) return;
  liveRevision = 0;
  await invokeMcp('mcp_clear_live_snapshot', {});
}

/**
 * Notify Rust of a new live snapshot revision (Sprint A3 fills body via store serialize).
 * IPC may carry metadata only until the gateway writes live-snapshot.json.
 */
export async function publishLiveSnapshot(
  notify: McpLiveSnapshotNotify,
): Promise<number | null> {
  if (!isDesktopRuntime()) return null;
  liveRevision = notify.revision ?? liveRevision + 1;
  await invokeMcp('mcp_publish_live_snapshot', {
    revision: liveRevision,
    projectId: notify.projectId,
    folderPath: notify.folderPath ?? null,
    dirty: notify.dirty ?? false,
    updatedAt: notify.updatedAt ?? new Date().toISOString(),
  });
  return liveRevision;
}

export function getLiveSnapshotRevision(): number {
  return liveRevision;
}

/** Registry mirror + UI context after workspace navigation or registry refresh. */
export function agentMcpSync(
  view: 'manager' | 'workspace',
  activeProjectId: string | null,
): void {
  void publishRegistryMirror();
  void setMcpUiContext({
    openInUi: view === 'workspace',
    uiOpenProjectId: view === 'workspace' ? activeProjectId : null,
  });
}