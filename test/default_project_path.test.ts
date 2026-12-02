import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  joinAbsolute,
  previewProjectFolderUnderDefault,
  projectFolderUnderDefault,
  safeProjectFolderSegment,
} from '../src/services/storage/defaultProjectPath';
import { defaultMcpProjectFolder } from '../src/services/agentMcp/createProjectCore';
import {
  APP_PREFERENCES_KEY,
  useAppPreferencesStore,
} from '../src/stores/useAppPreferencesStore';
import { dispatchCreateProject } from '../src/services/agentMcp/createProjectWrite';
import { removeMeta } from '../src/utils/projectRegistry';

describe('default project path helpers', () => {
  test('safe segment strips unsafe chars', () => {
    expect(safeProjectFolderSegment('  My App!!  ')).toBe('My-App');
    expect(safeProjectFolderSegment('中文项目')).toBe('中文项目');
  });

  test('joinAbsolute respects Windows-style roots', () => {
    expect(joinAbsolute('C:\\Users\\me\\Docs', 'TauDesign')).toBe('C:\\Users\\me\\Docs\\TauDesign');
    expect(joinAbsolute('/Users/me/Documents', 'TauDesign')).toBe('/Users/me/Documents/TauDesign');
  });

  test('preview path uses name without id suffix', () => {
    expect(previewProjectFolderUnderDefault('/tmp/projects', 'Demo')).toBe('/tmp/projects/Demo.aidesign');
  });

  test('projectFolderUnderDefault appends short id when provided', () => {
    expect(projectFolderUnderDefault('/tmp/projects', 'Demo', 'proj_abc123xyz')).toBe(
      '/tmp/projects/Demo-abc123xyz.aidesign',
    );
  });

  test('MCP helper matches Settings parent + unique suffix', () => {
    expect(defaultMcpProjectFolder('/tmp/projects', 'Demo App', 'proj_deadbeef01')).toBe(
      '/tmp/projects/Demo-App-deadbeef01.aidesign',
    );
  });
});

describe('useAppPreferencesStore defaultProjectPath', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppPreferencesStore.setState({ defaultProjectPath: null });
  });

  afterEach(() => {
    localStorage.clear();
    useAppPreferencesStore.setState({ defaultProjectPath: null });
  });

  test('persists and restores defaultProjectPath', () => {
    useAppPreferencesStore.getState().setDefaultProjectPath('/Users/me/Documents/TauDesign');
    expect(useAppPreferencesStore.getState().defaultProjectPath).toBe(
      '/Users/me/Documents/TauDesign',
    );
    const raw = localStorage.getItem(APP_PREFERENCES_KEY);
    expect(raw).toContain('TauDesign');
    useAppPreferencesStore.getState().setDefaultProjectPath('  ');
    expect(useAppPreferencesStore.getState().defaultProjectPath).toBeNull();
  });
});

describe('MCP create_project uses defaultProjectPath', () => {
  const created: string[] = [];

  afterEach(() => {
    for (const id of created.splice(0)) removeMeta(id);
    useAppPreferencesStore.setState({ defaultProjectPath: null });
    localStorage.clear();
  });

  test('resolves folder under preference when folderPath omitted', async () => {
    useAppPreferencesStore.getState().setDefaultProjectPath('/synthetic/default-root');
    const projectId = `proj_pref_${crypto.randomUUID().slice(0, 8)}`;
    created.push(projectId);
    const expected = defaultMcpProjectFolder('/synthetic/default-root', 'Pref Project', projectId);

    const result = await dispatchCreateProject({
      name: 'Pref Project',
      deviceProfile: 'pc',
      projectId,
      openInUi: false,
    });

    expect(result).toMatchObject({
      ok: true,
      projectId,
      folderPath: expected,
    });
  });

  test('errors when neither folderPath nor defaultProjectPath is set', async () => {
    useAppPreferencesStore.setState({ defaultProjectPath: null });
    const result = await dispatchCreateProject({
      name: 'No Path',
      deviceProfile: 'mobile',
    });
    expect(result).toMatchObject({ error: 'invalid_patch' });
    expect(String((result as { detail?: string }).detail)).toMatch(/folderPath|default project path/);
  });

  test('falls back to appDataDir/taudesign/projects when prefs unset', async () => {
    useAppPreferencesStore.setState({ defaultProjectPath: null });
    const projectId = `proj_appdata_${crypto.randomUUID().slice(0, 8)}`;
    created.push(projectId);
    const result = await dispatchCreateProject({
      name: 'Legacy Root',
      deviceProfile: 'pc',
      projectId,
      appDataDir: '/synthetic/appdata',
      openInUi: false,
    });
    expect(result).toMatchObject({
      ok: true,
      projectId,
      folderPath: defaultMcpProjectFolder(
        '/synthetic/appdata/taudesign/projects',
        'Legacy Root',
        projectId,
      ),
    });
  });
});
