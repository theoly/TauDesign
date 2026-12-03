/**
 * App-level default parent directory for new folder projects.
 * Concrete project roots are `{default}/{safeName}[-shortId].aidesign`.
 */

import { documentDir, join } from '@tauri-apps/api/path';
import { isDesktopRuntime } from './folderPicker';

export const DEFAULT_PROJECTS_DIR_NAME = 'TauDesign';

/** Sanitize a project name into a filesystem segment. */
export function safeProjectFolderSegment(name: string): string {
  const s = name
    .trim()
    .replace(/[^\w\u4e00-\u9fff-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return s || 'project';
}

function pathSep(base: string): '/' | '\\' {
  return base.includes('\\') && !base.includes('/') ? '\\' : '/';
}

/** Join absolute base with relative segments (sync; for tests / display). */
export function joinAbsolute(base: string, ...parts: string[]): string {
  const sep = pathSep(base);
  const trimEnd = (s: string) => s.replace(/[/\\]+$/, '');
  const trimPart = (s: string) => s.replace(/^[/\\]+|[/\\]+$/g, '');
  return [trimEnd(base), ...parts.map(trimPart).filter(Boolean)].join(sep);
}

/**
 * Resolve a new project folder under the default parent.
 * When `projectId` is set, append a short unique suffix to avoid collisions.
 */
export function projectFolderUnderDefault(
  defaultRoot: string,
  name: string,
  projectId?: string,
): string {
  const safe = safeProjectFolderSegment(name);
  const short = projectId
    ? `-${projectId.replace(/^proj_/, '').slice(0, 12)}`
    : '';
  return joinAbsolute(defaultRoot, `${safe}${short}.aidesign`);
}

/** Preview path shown in the new-project dialog (no unique suffix yet). */
export function previewProjectFolderUnderDefault(defaultRoot: string, name: string): string {
  return projectFolderUnderDefault(defaultRoot, name);
}

/** Suggest `{Documents}/TauDesign` on desktop; null when unavailable. */
export async function suggestDefaultProjectPath(): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  try {
    const docs = await documentDir();
    if (!docs?.trim()) return null;
    return await join(docs, DEFAULT_PROJECTS_DIR_NAME);
  } catch (e) {
    console.warn('[defaultProjectPath] documentDir failed', e);
    return null;
  }
}
