import { listProjects, type ProjectMeta } from '../../utils/projectRegistry';
import { invokeMcp, isDesktopRuntime } from './runtime';
import type { McpRegistryProject } from './types';
import { publishWhitelistCaches } from './whitelistCache';

let registryRevision = 0;

/** Whitelist fields for MCP list_projects (no coverImage / previewHtml). */
export function projectMetaToMcpRegistry(meta: ProjectMeta): McpRegistryProject {
  const row: McpRegistryProject = {
    id: meta.id,
    name: meta.name,
    deviceProfile: meta.deviceProfile,
    frameWidth: meta.frameWidth,
    updatedAt: meta.updatedAt,
    screenCount: meta.screenCount,
  };
  if (meta.folderPath) {
    row.folderPath = meta.folderPath;
  }
  return row;
}

export function getRegistryMirrorRevision(): number {
  return registryRevision;
}

/** Read local workspace registry and publish mirror to Rust gateway (desktop only). */
export async function publishRegistryMirror(): Promise<number | null> {
  if (!isDesktopRuntime()) return null;
  registryRevision += 1;
  const projects = listProjects().map(projectMetaToMcpRegistry);
  await invokeMcp('mcp_publish_registry', { input: { revision: registryRevision, projects } });
  // A2.1: keep disk tokens whitelist warm for Agent reads without opening each project
  void publishWhitelistCaches();
  return registryRevision;
}