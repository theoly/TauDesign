import { describe, expect, test } from 'bun:test';
import {
  composeAgentInstructions,
  composeMcpAgentSetupPack,
} from '../src/services/agentMcp/agentInstructions';

describe('agent_mcp agent instructions', () => {
  test('embeds explicit projectId and write/mcp flags (zh)', () => {
    const text = composeAgentInstructions({
      locale: 'zh-CN',
      projectId: 'proj_demo',
      projectName: 'Demo',
      writeEnabled: false,
      mcpEnabled: true,
      baseUrl: 'http://127.0.0.1:41737',
    });
    expect(text).toContain('proj_demo');
    expect(text).toContain('Demo');
    expect(text).toContain('http://127.0.0.1:41737/mcp');
    expect(text).toContain('MCP 端口：`41737`');
    expect(text).toContain('关闭（只读');
    expect(text).toContain('set_text_by_nid');
    expect(text).not.toContain('YOUR_PROJECT_ID');
  });

  test('marks port undetermined when missing', () => {
    const text = composeAgentInstructions({ locale: 'en', projectId: 'p1' });
    expect(text).toContain('MCP port: **undetermined**');
  });

  test('falls back to YOUR_PROJECT_ID when missing', () => {
    const text = composeAgentInstructions({ locale: 'en', projectId: '  ' });
    expect(text).toContain('YOUR_PROJECT_ID');
    expect(text).toContain('writeEnabled');
  });

  test('setup pack includes host config and instructions', () => {
    const host = JSON.stringify(
      {
        mcpServers: {
          taudesign: {
            url: 'http://127.0.0.1:41739/mcp',
            headers: { Authorization: 'Bearer deadbeef' },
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
      baseUrl: 'http://127.0.0.1:41739',
    });
    expect(pack).toContain('Bearer deadbeef');
    expect(pack).toContain('41739');
    expect(pack).toContain('projectId: `p1`');
    expect(pack).toContain('```json');
    expect(pack).toContain('Write switch (in app): ON');
  });
});
