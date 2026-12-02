import { afterEach, describe, expect, test } from 'bun:test';
import {
  createFolderProject,
  defaultMcpProjectFolder,
} from '../src/services/agentMcp/createProjectCore';
import { applyHeadlessUpsertScreen } from '../src/services/agentMcp/headlessSession';
import { applyLiveUpsertScreen } from '../src/services/agentMcp/liveWrite';
import {
  lintScreenHtml,
  normalizeScreenHtml,
} from '../src/services/agentMcp/screenWriteCore';
import { ProjectRepository } from '../src/services/storage/projectRepository';
import { createProjectStorage } from '../src/services/storage/projectStorage';
import { readHistoryArchive } from '../src/services/storage/historyRepository';
import { useProjectStore } from '../src/stores/useProjectStore';
import { useHistoryStore } from '../src/stores/useHistoryStore';
import { listProjects, removeMeta } from '../src/utils/projectRegistry';
import { neutralModernTheme } from '../src/utils/themePresets';

describe('agent MCP screenWriteCore', () => {
  test('rejects empty html', () => {
    const r = normalizeScreenHtml('   ');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('invalid_html');
  });

  test('injects nids when missing', () => {
    const r = normalizeScreenHtml('<div class="p-4"><h1 class="text-xl">Hi</h1></div>');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.injectedNids).toBe(true);
      expect(r.html).toContain('data-nid=');
    }
  });

  test('lint returns unknown_class warnings without blocking shape', () => {
    const lint = lintScreenHtml(
      '<div data-nid="a1b2c3d4" class="not-a-real-class p-4">x</div>',
      structuredClone(neutralModernTheme),
      'pc',
    );
    expect(lint.unknownClassCount).toBeGreaterThan(0);
    expect(lint.issueCount).toBeGreaterThan(0);
  });
});

describe('agent MCP create_project + upsert_screen headless', () => {
  const restore: Array<() => void> = [];
  const createdIds: string[] = [];

  afterEach(() => {
    while (restore.length) restore.pop()!();
    for (const id of createdIds.splice(0)) removeMeta(id);
  });

  test('default folder path nests under appData/taudesign/projects', () => {
    const path = defaultMcpProjectFolder('/tmp/appdata', 'My App', 'proj_abc123xyz');
    expect(path).toContain('/tmp/appdata/taudesign/projects/');
    expect(path.endsWith('.aidesign')).toBe(true);
  });

  test('createFolderProject registers meta and upsert writes HTML + history', async () => {
    const priorProject = useProjectStore.getState();
    const priorHistory = useHistoryStore.getState();
    restore.push(() => {
      useProjectStore.setState(priorProject, true);
      useHistoryStore.setState(priorHistory, true);
    });

    const projectId = `mcp_create_${crypto.randomUUID().slice(0, 8)}`;
    createdIds.push(projectId);
    const folderPath = `/synthetic/${projectId}`;

    const created = await createFolderProject({
      name: 'MCP Demo',
      deviceProfile: 'pc',
      folderPath,
      projectId,
      openInUi: false,
    });
    expect(created).toMatchObject({
      ok: true,
      projectId,
      folderPath,
      openInUi: false,
    });
    expect(listProjects().some((p) => p.id === projectId && p.folderPath === folderPath)).toBe(
      true,
    );

    useProjectStore.setState({ id: 'ui_other' } as never);
    useHistoryStore.getState().clear();

    const upsert = await applyHeadlessUpsertScreen({
      projectId,
      folderPath,
      name: 'Home',
      html: '<main class="col gap-4 p-6"><h1 class="text-2xl">Welcome</h1></main>',
    });
    expect(upsert).toMatchObject({ ok: true, created: true, projectId });
    expect(upsert.ok && upsert.screenId).toBeTruthy();
    expect(upsert.ok && upsert.label).toContain('[mcp] 新建画框');
    expect(upsert.ok && upsert.lint).toBeTruthy();

    const storage = createProjectStorage(projectId, folderPath);
    const reloaded = await new ProjectRepository(storage).load();
    const screenId = upsert.ok ? upsert.screenId! : '';
    expect(reloaded?.screens[screenId]?.htmlContent).toContain('data-nid=');
    expect(reloaded?.screens[screenId]?.htmlContent).toContain('Welcome');

    const historyRaw = await storage.readText('history.json');
    const history = await readHistoryArchive(storage, projectId, historyRaw);
    expect(history?.past.at(-1)?.label).toContain('[mcp] 新建画框');

    const update = await applyHeadlessUpsertScreen({
      projectId,
      folderPath,
      screenId,
      html: '<main data-nid="root0001"><p data-nid="txt00001">Updated</p></main>',
    });
    expect(update).toMatchObject({ ok: true, created: false, screenId });
    const again = await new ProjectRepository(storage).load();
    expect(again?.screens[screenId]?.htmlContent).toContain('Updated');

    expect(useProjectStore.getState().id).toBe('ui_other');
    expect(useHistoryStore.getState().past).toHaveLength(0);
  });
});

describe('agent MCP live upsert_screen', () => {
  const restore: Array<() => void> = [];
  afterEach(() => {
    while (restore.length) restore.pop()!();
  });

  test('adds screen on matching open project with [mcp] history label', () => {
    const priorProject = useProjectStore.getState();
    const priorHistory = useHistoryStore.getState();
    restore.push(() => {
      useProjectStore.setState(priorProject, true);
      useHistoryStore.setState(priorHistory, true);
    });

    useHistoryStore.getState().clear();
    useProjectStore.setState({
      id: 'live_proj',
      name: 'Live',
      screens: {},
      screenOrder: [],
      overrides: {},
      settings: {
        deviceProfile: 'pc',
        frameWidth: 1440,
        colorMode: 'light',
        lodBudget: 12,
      },
      designSystem: structuredClone(neutralModernTheme),
    } as never);

    const result = applyLiveUpsertScreen({
      projectId: 'live_proj',
      name: 'Landing',
      html: '<section class="p-8"><h1 class="text-xl">Hello</h1></section>',
    });
    expect(result).toMatchObject({ ok: true, created: true, projectId: 'live_proj' });
    if (!result.ok) return;
    expect(result.screenId).toBeTruthy();
    expect(useProjectStore.getState().screens[result.screenId!]?.htmlContent).toContain(
      'data-nid=',
    );
    expect(useHistoryStore.getState().past.at(-1)?.label).toBe(`[mcp] 新建画框: Landing`);
  });
});
