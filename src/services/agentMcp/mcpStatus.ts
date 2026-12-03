import type { McpStatus } from './types';
import { getMcpInvoke, isDesktopRuntime } from './runtime';

/** Fetch live gateway status (port / baseUrl / flags). Throws on desktop invoke failure. */
export async function fetchMcpStatus(): Promise<McpStatus> {
  if (!isDesktopRuntime()) {
    throw new Error('MCP gateway is only available in the desktop app');
  }
  const invoke = getMcpInvoke();
  if (!invoke) {
    throw new Error('MCP gateway is only available in the desktop app');
  }
  return invoke<McpStatus>('mcp_status', {});
}

export function mcpPortFromStatus(status: McpStatus | null | undefined): number | null {
  if (!status) return null;
  if (typeof status.port === 'number') return status.port;
  const fromUrl = status.baseUrl?.match(/:(\d+)\/?$/)?.[1];
  if (fromUrl) {
    const n = Number(fromUrl);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
