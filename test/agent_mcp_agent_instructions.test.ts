import { describe, expect, test } from 'bun:test';
import {
  composeAgentInstructions,
  composeMcpAgentSetupPack,
} from '../src/services/agentMcp/agentInstructions';

describe('agent_mcp agent instructions', () => {
  test('embeds projectId, stdio transport, and optional debug port (zh)', () => {
    const text = composeAgentInstructions({
      locale: 'zh-CN',
      projectId: 'proj_demo',
      projectName: 'Demo',
      writeEnabled: false,
      mcpEnabled: true,
      baseUrl: 'http://127.0.0.1:41737',
      port: 41737,
    });
    expect(text).toContain('proj_demo');
    expect(text).toContain('Demo');
    expect(text).toContain('taudesign-mcp-proxy');
    expect(text).toContain('不必**手填 port / Bearer');
    expect(text).toContain('调试：当前网关端口 `41737`');
    expect(text).toContain('关闭（只读');
    expect(text).toContain('set_text_by_nid');
    expect(text).not.toContain('YOUR_PROJECT_ID');
    expect(text).not.toContain('Authorization');
  });

  test('notes missing debug port without blocking stdio guidance', () => {
    const text = composeAgentInstructions({ locale: 'en', projectId: 'p1' });
    expect(text).toContain('gateway port not read');
    expect(text).toContain('taudesign-mcp-proxy');
    expect(text).not.toContain('**undetermined**');
  });

  test('guides list_projects or create_project when projectId missing', () => {
    const text = composeAgentInstructions({ locale: 'en', projectId: '  ' });
    expect(text).not.toContain('YOUR_PROJECT_ID');
    expect(text).toContain('create_project');
    expect(text).toContain('list_projects');
    expect(text).toContain('writeEnabled');
    expect(text).toContain('upsert_screen');
  });

  test('setup pack prefers stdio host config', () => {
    const host = JSON.stringify(
      {
        mcpServers: {
          taudesign: {
            command: '/tmp/taudesign-mcp-proxy',
            args: [],
          },
        },
      },
      null,
      2,
    );
    const pack = composeMcpAgentSetupPack({
      locale: 'en',
      hostConfig: host,
      hostLabel: 'Cursor',
      projectId: 'p1',
      writeEnabled: true,
      port: 41739,
    });
    expect(pack).toContain('taudesign-mcp-proxy');
    expect(pack).toContain('**stdio**');
    expect(pack).toContain('projectId: `p1`');
    expect(pack).toContain('```json');
    expect(pack).toContain('Write switch (in app): ON');
    expect(pack).not.toContain('Authorization');
    expect(pack).not.toContain('"url"');
  });
});
