import { afterEach, describe, expect, test } from 'bun:test';
import {
  bindSettingsMenu,
  openAppSettings,
  OPEN_SETTINGS_EVENT,
  resolveSettingsScope,
} from '../src/services/desktop/settingsMenu';
import { useWorkspaceStore } from '../src/stores/useWorkspaceStore';

const initial = useWorkspaceStore.getState();
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

afterEach(() => useWorkspaceStore.setState(initial));

describe('settings menu bridge', () => {
  test('resolveSettingsScope follows workspace view', () => {
    useWorkspaceStore.setState({ view: 'manager', activeProjectId: null });
    expect(resolveSettingsScope()).toBe('general');
    useWorkspaceStore.setState({ view: 'workspace', activeProjectId: 'p1' });
    expect(resolveSettingsScope()).toBe('project');
  });

  test('native settings opens with scope from current view and stays available without a project', async () => {
    useWorkspaceStore.setState({ view: 'manager', activeProjectId: null });
    const opens: Array<{ scope?: string; tab?: string }> = [];
    let handler = () => {};
    let cleaned = 0;
    const stop = bindSettingsMenu((detail) => opens.push(detail), {
      listen: async (callback) => {
        handler = callback;
        return () => {
          cleaned++;
        };
      },
    });
    await flush();
    handler();
    expect(opens).toEqual([{ scope: 'general', tab: 'provider' }]);

    useWorkspaceStore.setState({ view: 'workspace', activeProjectId: 'proj' });
    handler();
    expect(opens[1]).toEqual({ scope: 'project', tab: 'provider' });

    stop();
    handler();
    expect(opens).toHaveLength(2);
    expect(cleaned).toBe(1);
  });

  test('openAppSettings dispatches detail', () => {
    let received: unknown;
    const onOpen = (event: Event) => {
      received = (event as CustomEvent).detail;
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpen);
    try {
      openAppSettings({ scope: 'project', tab: 'mcp' });
      expect(received).toEqual({ scope: 'project', tab: 'mcp' });
    } finally {
      window.removeEventListener(OPEN_SETTINGS_EVENT, onOpen);
    }
  });

  test('browser without bridge is a no-op', () => {
    expect(() => bindSettingsMenu(() => {})()).not.toThrow();
  });
});
