import { extractClassWhitelist } from '../../utils/cssCompiler';
import { getBaseCss, type DeviceProfile } from '../../styles/baseCss';
import { useProjectStore } from '../../stores/useProjectStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
import { invokeMcp, isDesktopRuntime } from './runtime';

let liveRevision = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribe: (() => void) | null = null;

const DEBOUNCE_MS = 300;

function isDeviceProfile(value: string | undefined): value is DeviceProfile {
  return value === 'pc' || value === 'mobile';
}

/** Build MCP live-snapshot payload from the open project store. */
export function serializeLiveSnapshotFromStore(revision: number) {
  const state = useProjectStore.getState();
  const device = isDeviceProfile(state.settings.deviceProfile)
    ? state.settings.deviceProfile
    : 'pc';
  const classWhitelist = extractClassWhitelist(getBaseCss(device));

  const screens: Record<string, { id: string; name: string; htmlContent: string }> = {};
  for (const id of state.screenOrder) {
    const screen = state.screens[id];
    if (!screen) continue;
    screens[id] = {
      id: screen.id,
      name: screen.name,
      htmlContent: screen.htmlContent,
    };
  }

  return {
    revision,
    projectId: state.id,
    folderPath: state.folderPath ?? null,
    dirty: false,
    updatedAt: new Date().toISOString(),
    name: state.name,
    settings: state.settings,
    designSystem: state.designSystem,
    screenOrder: state.screenOrder,
    screens,
    overrides: state.overrides,
    selection: {
      activeScreenId: state.activeScreenId,
      selectedNid: state.selectedNid,
    },
    classWhitelist,
    whitelistPartial: classWhitelist.length === 0,
  };
}

export async function publishLiveSnapshotNow(): Promise<number | null> {
  if (!isDesktopRuntime()) return null;
  const { view, activeProjectId } = useWorkspaceStore.getState();
  if (view !== 'workspace' || !activeProjectId) return null;
  const project = useProjectStore.getState();
  if (!project.id || project.id !== activeProjectId) return null;

  liveRevision += 1;
  const payload = serializeLiveSnapshotFromStore(liveRevision);
  await invokeMcp('mcp_publish_live_snapshot', { input: payload });
  return liveRevision;
}

export function scheduleLiveSnapshotPublish(): void {
  if (!isDesktopRuntime()) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void publishLiveSnapshotNow();
  }, DEBOUNCE_MS);
}

export async function clearLiveSnapshotFile(): Promise<void> {
  if (!isDesktopRuntime()) return;
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  liveRevision = 0;
  await invokeMcp('mcp_clear_live_snapshot', {});
}

export function getLiveSnapshotRevision(): number {
  return liveRevision;
}

/** Subscribe once: open workspace project changes → debounced live snapshot. */
export function startLiveSnapshotBridge(): () => void {
  if (!isDesktopRuntime()) return () => undefined;
  if (unsubscribe) return unsubscribe;

  unsubscribe = useProjectStore.subscribe((state, prev) => {
    const { view, activeProjectId } = useWorkspaceStore.getState();
    if (view !== 'workspace' || !activeProjectId || state.id !== activeProjectId) return;

    const changed =
      state.screens !== prev.screens ||
      state.overrides !== prev.overrides ||
      state.designSystem !== prev.designSystem ||
      state.screenOrder !== prev.screenOrder ||
      state.activeScreenId !== prev.activeScreenId ||
      state.selectedNid !== prev.selectedNid ||
      state.settings !== prev.settings ||
      state.name !== prev.name;

    if (changed) scheduleLiveSnapshotPublish();
  });

  // Initial publish when bridge starts while already in workspace
  scheduleLiveSnapshotPublish();

  return () => {
    unsubscribe?.();
    unsubscribe = null;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };
}
