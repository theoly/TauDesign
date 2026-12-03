import { invoke as tauriInvoke, isTauri } from '@tauri-apps/api/core';
import { isDesktopRuntime } from '../storage/folderPicker';

type Invoke = <T>(cmd: string, args: Record<string, unknown>) => Promise<T>;

/** No-op on web; returns null when Tauri invoke is unavailable. */
export function getMcpInvoke(): Invoke | null {
  if (!isDesktopRuntime()) return null;
  try {
    if (isTauri()) {
      return tauriInvoke as Invoke;
    }
  } catch {
    /* missing __TAURI_INTERNALS__ */
  }
  const w = globalThis as unknown as {
    __TAURI_INTERNALS__?: { invoke?: Invoke };
    __TAURI__?: { core?: { invoke?: Invoke } };
  };
  if (w.__TAURI__?.core?.invoke) {
    return w.__TAURI__.core.invoke;
  }
  if (w.__TAURI_INTERNALS__?.invoke) {
    return (cmd, args) => w.__TAURI_INTERNALS__!.invoke!(cmd, args);
  }
  return tauriInvoke as Invoke;
}

export async function invokeMcp<T>(
  command: string,
  args: Record<string, unknown>,
): Promise<T | null> {
  const invoke = getMcpInvoke();
  if (!invoke) return null;
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    console.warn(`[agent-mcp] ${command} failed`, error);
    return null;
  }
}

export { isDesktopRuntime };