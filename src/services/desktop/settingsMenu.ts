import { listen } from '@tauri-apps/api/event';
import { isDesktopRuntime } from '../storage/folderPicker';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

export const SETTINGS_MENU_EVENT = 'menu:open-settings';
export const OPEN_SETTINGS_EVENT = 'app:open-settings';

export type SettingsTab = 'general' | 'provider' | 'quick_prompts' | 'project' | 'mcp';
export type SettingsScope = 'general' | 'project';

export type OpenSettingsDetail = {
  tab?: SettingsTab;
  /** general = project list / app menu without open project; project = workspace settings */
  scope?: SettingsScope;
};

export interface SettingsMenuBridge {
  listen: (callback: () => void) => Promise<() => void>;
}

export function resolveSettingsScope(): SettingsScope {
  const { view, activeProjectId } = useWorkspaceStore.getState();
  return view === 'workspace' && activeProjectId ? 'project' : 'general';
}

/** Open the shared settings modal from FE (header, project list, etc.). */
export function openAppSettings(detail: OpenSettingsDetail = {}): void {
  window.dispatchEvent(new CustomEvent<OpenSettingsDetail>(OPEN_SETTINGS_EVENT, { detail }));
}

/**
 * Native TauDesign / File 「设置…」— always enabled (unlike project-only File items).
 * Scope is resolved at click time from workspace view.
 */
export function bindSettingsMenu(
  onOpen: (detail: OpenSettingsDetail) => void,
  bridge?: SettingsMenuBridge,
): () => void {
  if (!bridge && !isDesktopRuntime()) return () => {};
  const native = bridge ?? {
    listen: (callback: () => void) => listen(SETTINGS_MENU_EVENT, callback),
  };
  let disposed = false;
  let unlisten: (() => void) | undefined;
  void native
    .listen(() => {
      if (disposed) return;
      const scope = resolveSettingsScope();
      onOpen({ scope, tab: scope === 'general' ? 'general' : 'provider' });
    })
    .then((cleanup) => {
      if (disposed) {
        cleanup();
        return;
      }
      unlisten = cleanup;
    })
    .catch((error) => console.warn('无法注册设置菜单:', error));
  return () => {
    disposed = true;
    unlisten?.();
  };
}
