/**
 * Rust native create_project emits mcp-project-created so the WebView can
 * upsert localStorage registry + optionally open the project — without being
 * on the critical path for the MCP tool response.
 */
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { isDesktopRuntime } from './runtime';
import { upsertMeta, type ProjectMeta } from '../../utils/projectRegistry';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
import { publishRegistryMirror } from './registryMirror';

export const MCP_PROJECT_CREATED_EVENT = 'mcp-project-created';

export type McpProjectCreatedPayload = {
  projectId?: string;
  name?: string;
  deviceProfile?: 'pc' | 'mobile';
  folderPath?: string;
  openInUi?: boolean;
};

export function syncCreatedProjectToUi(payload: McpProjectCreatedPayload): void {
  const id = payload.projectId?.trim();
  const folderPath = payload.folderPath?.trim();
  const name = payload.name?.trim() || 'Untitled';
  const deviceProfile = payload.deviceProfile === 'mobile' ? 'mobile' : 'pc';
  if (!id || !folderPath) return;

  const meta: ProjectMeta = {
    storageVersion: 'managed-v1',
    id,
    name,
    deviceProfile,
    frameWidth: deviceProfile === 'mobile' ? 390 : 1440,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    screenCount: 0,
    folderPath,
  };
  upsertMeta(meta);
  void publishRegistryMirror();
  useWorkspaceStore.getState().refresh();

  if (payload.openInUi) {
    try {
      useWorkspaceStore.getState().openProject(id);
    } catch (e) {
      console.warn('[agent-mcp] open created project failed', e);
    }
  }
}

export function startProjectCreatedSync(): () => void {
  if (!isDesktopRuntime()) return () => undefined;
  let unlisten: UnlistenFn | undefined;
  let cancelled = false;

  void listen<McpProjectCreatedPayload>(MCP_PROJECT_CREATED_EVENT, (event) => {
    try {
      syncCreatedProjectToUi(event.payload ?? {});
    } catch (e) {
      console.warn('[agent-mcp] mcp-project-created sync failed', e);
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
