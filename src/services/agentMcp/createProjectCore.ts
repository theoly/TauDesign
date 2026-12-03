/**
 * MCP create_project: disk + registry without necessarily opening the canvas (openInUi=false).
 */
import { ProjectRepository, type ProjectDocument } from '../storage/projectRepository';
import { createProjectStorage } from '../storage/projectStorage';
import { createProjectAuthoringSession } from '../storage/projectAuthoring';
import { isDesktopRuntime } from '../storage/folderPicker';
import { designSystemOriginFor } from '../../utils/designSystemIdentity';
import { defaultReferenceDevice } from '../../utils/referenceDevice';
import { defaultTheme } from '../../utils/themePresets';
import { upsertMeta, type ProjectMeta } from '../../utils/projectRegistry';
import { publishRegistryMirror } from './registryMirror';
import { getMcpInvoke } from './runtime';
import type { DesignSystem } from '../../types/designSystem';

export type CreateProjectInput = {
  name: string;
  deviceProfile: 'pc' | 'mobile';
  /** Absolute folder for the *.aidesign project. Required for MCP headless writes. */
  folderPath: string;
  /** Prefer caller-supplied id so Rust/FE stay aligned. */
  projectId?: string;
  designSystem?: DesignSystem;
  openInUi?: boolean;
};

export type CreateProjectResult =
  | {
      ok: true;
      projectId: string;
      name: string;
      deviceProfile: 'pc' | 'mobile';
      folderPath: string;
      openInUi: boolean;
      label: string;
    }
  | { ok: false; error: string; detail?: string };

function safeSegment(name: string): string {
  const s = name
    .trim()
    .replace(/[^\w\u4e00-\u9fff-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return s || 'project';
}

/**
 * Default under `{defaultProjectPath}/{safe}-{short}.aidesign`.
 * `defaultProjectPath` is the app preference parent directory (not appData).
 */
export function defaultMcpProjectFolder(
  defaultProjectPath: string,
  name: string,
  projectId: string,
): string {
  const short = projectId.replace(/^proj_/, '').slice(0, 12);
  const base = defaultProjectPath.replace(/[/\\]+$/, '');
  const sep = base.includes('\\') && !base.includes('/') ? '\\' : '/';
  return `${base}${sep}${safeSegment(name)}-${short}.aidesign`;
}

export function newProjectId(): string {
  return `proj_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
}

export function buildEmptyProjectDocument(input: {
  id: string;
  name: string;
  deviceProfile: 'pc' | 'mobile';
  designSystem?: DesignSystem;
}): ProjectDocument {
  const now = Date.now();
  const ds = structuredClone(input.designSystem ?? defaultTheme);
  const referenceDevice = defaultReferenceDevice(input.deviceProfile);
  const frameWidth = input.deviceProfile === 'pc' ? 1440 : 390;
  const viewportGuideHeight = Math.round(
    (referenceDevice.height * frameWidth) / referenceDevice.width,
  );
  const origin = designSystemOriginFor(ds, {
    kind: 'project',
    sourceId: ds.id,
    sourceName: ds.name,
    updatedAt: now,
  });
  return {
    id: input.id,
    name: input.name.trim() || 'Untitled',
    schemaVersion: 1,
    createdAt: now,
    savedAt: now,
    settings: {
      deviceProfile: input.deviceProfile,
      frameWidth,
      viewportGuideHeight,
      referenceDevice,
      showViewportGuide: true,
      colorMode: 'light',
      lodBudget: 12,
      useCustomNavigation: false,
    },
    designSystem: ds as unknown as Record<string, unknown>,
    designSystemOrigin: origin as unknown as Record<string, unknown>,
    screens: {},
    screenOrder: [],
    assets: {},
    components: {},
    overrides: {},
    decisions: [],
  };
}

/**
 * Persist a new folder project and register it. Does not touch Live canvas unless caller opens it.
 */
export async function createFolderProject(input: CreateProjectInput): Promise<CreateProjectResult> {
  const name = input.name?.trim();
  if (!name) {
    return { ok: false, error: 'invalid_patch', detail: 'name required' };
  }
  if (input.deviceProfile !== 'pc' && input.deviceProfile !== 'mobile') {
    return { ok: false, error: 'invalid_patch', detail: 'deviceProfile must be pc or mobile' };
  }
  const folderPath = input.folderPath?.trim();
  if (!folderPath) {
    return { ok: false, error: 'invalid_patch', detail: 'folderPath required' };
  }

  const projectId = input.projectId?.trim() || newProjectId();
  const doc = buildEmptyProjectDocument({
    id: projectId,
    name,
    deviceProfile: input.deviceProfile,
    designSystem: input.designSystem,
  });

  if (isDesktopRuntime()) {
    try {
      const invoke = getMcpInvoke();
      if (invoke) {
        await invoke('project_prepare_root', { root: folderPath });
      }
    } catch (e) {
      return {
        ok: false,
        error: 'internal',
        detail: e instanceof Error ? e.message : String(e),
      };
    }
  }

  const storage = createProjectStorage(projectId, folderPath);
  const authoring = createProjectAuthoringSession(storage);
  const repo = new ProjectRepository(storage, authoring);
  try {
    await repo.acquireLock();
    await repo.save(doc);
  } catch (e) {
    await repo.releaseLock().catch(() => undefined);
    return {
      ok: false,
      error: 'internal',
      detail: e instanceof Error ? e.message : String(e),
    };
  }
  await repo.releaseLock().catch(() => undefined);

  const meta: ProjectMeta = {
    storageVersion: 'managed-v1',
    id: projectId,
    name: doc.name,
    deviceProfile: input.deviceProfile,
    frameWidth: Number(doc.settings.frameWidth) || (input.deviceProfile === 'pc' ? 1440 : 390),
    referenceViewportHeight: Number(doc.settings.viewportGuideHeight) || undefined,
    createdAt: doc.createdAt ?? Date.now(),
    updatedAt: doc.savedAt ?? Date.now(),
    screenCount: 0,
    folderPath,
  };
  upsertMeta(meta);
  await publishRegistryMirror();

  const label = `[mcp] 新建工程: ${doc.name}`;
  return {
    ok: true,
    projectId,
    name: doc.name,
    deviceProfile: input.deviceProfile,
    folderPath,
    openInUi: Boolean(input.openInUi),
    label,
  };
}
