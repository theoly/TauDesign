import { afterEach, describe, expect, test } from 'bun:test';
import { applyHeadlessSetTextByNid } from '../src/services/agentMcp/headlessSession';
import { ProjectRepository, type ProjectDocument } from '../src/services/storage/projectRepository';
import { createProjectStorage } from '../src/services/storage/projectStorage';
import { readHistoryArchive } from '../src/services/storage/historyRepository';
import { useProjectStore } from '../src/stores/useProjectStore';
import { useHistoryStore } from '../src/stores/useHistoryStore';
import { neutralModernTheme } from '../src/utils/themePresets';

function sampleDoc(id: string): ProjectDocument {
  return {
    id,
    name: 'Headless',
    schemaVersion: 1,
    settings: {
      deviceProfile: 'pc',
      frameWidth: 1440,
      colorMode: 'light',
      lodBudget: 12,
    },
    designSystem: structuredClone(neutralModernTheme) as ProjectDocument['designSystem'],
    screens: {
      page: {
        id: 'page',
        name: 'Home',
        htmlContent:
          '<main data-nid="root0001"><p data-nid="txt00001">Hello</p><button data-nid="btn00001"><svg data-nid="svg00001"></svg></button></main>',
        position: { x: 0, y: 0 },
      },
    },
    screenOrder: ['page'],
    assets: {},
    components: {},
    overrides: {},
  };
}

describe('agent MCP headless set_text_by_nid', () => {
  const restore: Array<() => void> = [];
  afterEach(() => {
    while (restore.length) restore.pop()!();
  });

  test('writes disk HTML + history without touching UI store', async () => {
    const priorProject = useProjectStore.getState();
    const priorHistory = useHistoryStore.getState();
    restore.push(() => {
      useProjectStore.setState(priorProject, true);
      useHistoryStore.setState(priorHistory, true);
    });

    const projectId = `headless_${crypto.randomUUID()}`;
    const folderPath = `/synthetic/${projectId}`;
    // Seed via same storage key headless will use (bun: LocalStorageStorage)
    const storage = createProjectStorage(projectId, folderPath);
    const seed = new ProjectRepository(storage);
    await seed.save(sampleDoc(projectId));

    // UI store holds a different project — must stay untouched
    useProjectStore.setState({
      id: 'ui_other',
      screens: {
        x: {
          id: 'x',
          name: 'UI',
          position: { x: 0, y: 0 },
          htmlContent: '<div data-nid="keep0001">UI</div>',
        },
      },
      screenOrder: ['x'],
    } as never);
    useHistoryStore.getState().clear();

    const result = await applyHeadlessSetTextByNid({
      projectId,
      folderPath,
      screenId: 'page',
      nid: 'txt00001',
      text: 'World',
    });
    expect(result).toMatchObject({
      ok: true,
      label: '[mcp] 改文案 txt00001',
      projectId,
    });

    const reloaded = await new ProjectRepository(storage).load();
    expect(reloaded?.screens.page.htmlContent).toContain('World');
    expect(reloaded?.screens.page.htmlContent).not.toContain('>Hello<');

    const historyRaw = await storage.readText('history.json');
    const history = await readHistoryArchive(storage, projectId, historyRaw);
    expect(history?.past.at(-1)?.label).toBe('[mcp] 改文案 txt00001');

    expect(useProjectStore.getState().id).toBe('ui_other');
    expect(useProjectStore.getState().screens.x.htmlContent).toContain('UI');
    expect(useHistoryStore.getState().past).toHaveLength(0);
  });

  test('rejects non-editable nid', async () => {
    const projectId = `headless_${crypto.randomUUID()}`;
    const folderPath = `/synthetic/${projectId}`;
    const storage = createProjectStorage(projectId, folderPath);
    await new ProjectRepository(storage).save(sampleDoc(projectId));

    const result = await applyHeadlessSetTextByNid({
      projectId,
      folderPath,
      screenId: 'page',
      nid: 'btn00001',
      text: 'Nope',
    });
    expect(result).toMatchObject({ error: 'not_editable' });
  });
});
