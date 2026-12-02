import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import {
  createFolderProject,
  defaultMcpProjectFolder,
  newProjectId,
  type CreateProjectResult,
} from './createProjectCore';
import { invokeMcp, isDesktopRuntime } from './runtime';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

export const MCP_CREATE_PROJECT_EVENT = 'mcp-create-project';

export type CreateProjectRequest = {
  requestId: string;
  name?: string;
  deviceProfile?: 'pc' | 'mobile';
  folderPath?: string | null;
  appDataDir?: string | null;
  openInUi?: boolean;
  projectId?: string;
};

async function complete(requestId: string, result: CreateProjectResult | { error: string; detail?: string }): Promise<void> {
  await invokeMcp('mcp_complete_live_write', { requestId, result });
}

export async function dispatchCreateProject(
  req: Omit<CreateProjectRequest, 'requestId'>,
): Promise<CreateProjectResult | { error: string; detail?: string }> {
  const name = req.name?.trim();
  if (!name) return { error: 'invalid_patch', detail: 'name required' };
  const deviceProfile = req.deviceProfile;
  if (deviceProfile !== 'pc' && deviceProfile !== 'mobile') {
    return { error: 'invalid_patch', detail: 'deviceProfile must be pc or mobile' };
  }

  const projectId = req.projectId?.trim() || newProjectId();
  let folderPath = req.folderPath?.trim() || '';
  if (!folderPath) {
    const appData = req.appDataDir?.trim();
    if (!appData) {
      return { error: 'invalid_patch', detail: 'folderPath or appDataDir required' };
    }
    folderPath = defaultMcpProjectFolder(appData, name, projectId);
  }

  const created = await createFolderProject({
    name,
    deviceProfile,
    folderPath,
    projectId,
    openInUi: Boolean(req.openInUi),
  });
  if (!('ok' in created) || !created.ok) {
    return created;
  }

  if (req.openInUi) {
    try {
      useWorkspaceStore.getState().openProject(created.projectId);
    } catch (e) {
      return {
        ok: true,
        projectId: created.projectId,
        name: created.name,
        deviceProfile: created.deviceProfile,
        folderPath: created.folderPath,
        openInUi: false,
        label: created.label,
      };
    }
  }

  return created;
}

/** Listen for Rust create_project RPCs. */
export function startCreateProjectBridge(): () => void {
  if (!isDesktopRuntime()) return () => undefined;
  let unlisten: UnlistenFn | undefined;
  let cancelled = false;

  void listen<CreateProjectRequest>(MCP_CREATE_PROJECT_EVENT, (event) => {
    const req = event.payload;
    if (!req?.requestId) return;
    void (async () => {
      try {
        const result = await dispatchCreateProject(req);
        await complete(req.requestId, result);
      } catch (error) {
        await complete(req.requestId, {
          error: 'internal',
          detail: error instanceof Error ? error.message : String(error),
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
