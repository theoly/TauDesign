import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import {
  createFolderProject,
  defaultMcpProjectFolder,
  newProjectId,
  type CreateProjectResult,
} from './createProjectCore';
import { getMcpInvoke, isDesktopRuntime } from './runtime';
import { syncCreatedProjectToUi } from './projectCreatedSync';
import { useAppPreferencesStore } from '../../stores/useAppPreferencesStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

export const MCP_CREATE_PROJECT_EVENT = 'mcp-create-project';

export type CreateProjectRequest = {
  requestId: string;
  /** When set by Rust after native create, FE only syncs/opens — does not recreate. */
  op?: string;
  name?: string;
  deviceProfile?: 'pc' | 'mobile';
  folderPath?: string | null;
  /** Legacy gateway field; used only when folderPath and default project path are both unset. */
  appDataDir?: string | null;
  openInUi?: boolean;
  projectId?: string;
};

/** Complete must surface IPC failures — silent null leaves Rust waiting until bridge_timeout. */
async function complete(
  requestId: string,
  result: CreateProjectResult | { error: string; detail?: string },
): Promise<void> {
  const invoke = getMcpInvoke();
  if (!invoke) {
    throw new Error('mcp_complete_live_write unavailable (no Tauri invoke)');
  }
  await invoke('mcp_complete_live_write', { input: { requestId, result } });
}

function joinUnderAppDataProjects(appDataDir: string, name: string, projectId: string): string {
  const base = appDataDir.replace(/[/\\]+$/, '');
  const sep = base.includes('\\') && !base.includes('/') ? '\\' : '/';
  return defaultMcpProjectFolder(`${base}${sep}taudesign${sep}projects`, name, projectId);
}

export async function dispatchCreateProject(
  req: Omit<CreateProjectRequest, 'requestId'>,
): Promise<CreateProjectResult | { error: string; detail?: string }> {
  // Rust already wrote disk+registry; FE only syncs UI / opens.
  if (req.op === 'open_created_project') {
    const projectId = req.projectId?.trim();
    const folderPath = req.folderPath?.trim();
    const name = req.name?.trim() || 'Untitled';
    const deviceProfile = req.deviceProfile === 'mobile' ? 'mobile' : 'pc';
    if (!projectId || !folderPath) {
      return { error: 'invalid_patch', detail: 'projectId and folderPath required' };
    }
    syncCreatedProjectToUi({
      projectId,
      name,
      deviceProfile,
      folderPath,
      openInUi: Boolean(req.openInUi),
    });
    return {
      ok: true,
      projectId,
      name,
      deviceProfile,
      folderPath,
      openInUi: Boolean(req.openInUi),
      label: `[mcp] 新建工程: ${name}`,
    };
  }

  const name = req.name?.trim();
  if (!name) return { error: 'invalid_patch', detail: 'name required' };
  const deviceProfile = req.deviceProfile;
  if (deviceProfile !== 'pc' && deviceProfile !== 'mobile') {
    return { error: 'invalid_patch', detail: 'deviceProfile must be pc or mobile' };
  }

  const projectId = req.projectId?.trim() || newProjectId();
  let folderPath = req.folderPath?.trim() || '';
  if (!folderPath) {
    const prefs = useAppPreferencesStore.getState();
    const root =
      prefs.defaultProjectPath?.trim() || (await prefs.ensureDefaultProjectPath()) || null;
    if (root) {
      folderPath = defaultMcpProjectFolder(root, name, projectId);
    } else if (req.appDataDir?.trim()) {
      folderPath = joinUnderAppDataProjects(req.appDataDir.trim(), name, projectId);
    } else {
      return {
        error: 'invalid_patch',
        detail:
          'folderPath required (set Settings → default project path, or pass folderPath)',
      };
    }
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
    } catch {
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
      let result: CreateProjectResult | { error: string; detail?: string } = {
        error: 'internal',
        detail: 'create_project did not run',
      };
      try {
        result = await dispatchCreateProject(req);
      } catch (error) {
        result = {
          error: 'internal',
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      try {
        await complete(req.requestId, result);
      } catch (error) {
        console.warn('[agent-mcp] mcp_complete_live_write failed', error);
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
