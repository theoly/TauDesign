/** Shared DTOs for Agent MCP bridge (align with Rust serde structs). */

export type McpUiContext = {
  openInUi: boolean;
  uiOpenProjectId: string | null;
};

export type McpRegistryProject = {
  id: string;
  name: string;
  deviceProfile: 'pc' | 'mobile';
  frameWidth: number;
  folderPath?: string;
  updatedAt: number;
  screenCount: number;
};

export type McpRegistryMirror = {
  revision: number;
  projects: McpRegistryProject[];
};

export type McpStatus = {
  enabled: boolean;
  writeEnabled: boolean;
  port: number | null;
  baseUrl: string | null;
  /** Truncated token for UI display only */
  tokenPreview: string | null;
  openInUi: boolean;
  uiOpenProjectId: string | null;
  registryRevision: number | null;
};

export type McpClientConfigs = {
  cursor: string;
  claudeCode: string;
  codex: string;
};
