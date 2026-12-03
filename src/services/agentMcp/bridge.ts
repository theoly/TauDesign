import { publishRegistryMirror } from './registryMirror';
import {
  clearLiveSnapshotFile,
  getLiveSnapshotRevision as getLiveRev,
  publishLiveSnapshotNow,
  scheduleLiveSnapshotPublish,
  startLiveSnapshotBridge,
} from './liveSnapshot';
import { invokeMcp, isDesktopRuntime } from './runtime';
import type { McpUiContext } from './types';

export type McpLiveSnapshotNotify = {
  revision?: number;
  projectId: string;
  folderPath?: string | null;
  dirty?: boolean;
  updatedAt?: string;
};

export async function setMcpUiContext(ctx: McpUiContext): Promise<void> {
  if (!isDesktopRuntime()) return;
  await invokeMcp('mcp_set_ui_context', { context: { ...ctx } });
}

export async function clearLiveSnapshot(): Promise<void> {
  await clearLiveSnapshotFile();
}

/**
 * Publish current in-memory project as live-snapshot.json (debounced path preferred).
 * `notify` is retained for call-site compatibility; body always comes from the store.
 */
export async function publishLiveSnapshot(
  _notify?: McpLiveSnapshotNotify,
): Promise<number | null> {
  return publishLiveSnapshotNow();
}

export function getLiveSnapshotRevision(): number {
  return getLiveRev();
}

export { scheduleLiveSnapshotPublish, startLiveSnapshotBridge };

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
  if (view === 'workspace' && activeProjectId) {
    scheduleLiveSnapshotPublish();
  }
}
