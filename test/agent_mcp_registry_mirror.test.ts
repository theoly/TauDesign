import { describe, expect, test } from 'bun:test';
import { projectMetaToMcpRegistry } from '../src/services/agentMcp/registryMirror';
import type { ProjectMeta } from '../src/utils/projectRegistry';

describe('agent_mcp registry mirror', () => {
  test('projectMetaToMcpRegistry omits cover and preview fields', () => {
    const meta: ProjectMeta = {
      id: 'p1',
      name: 'Demo',
      deviceProfile: 'pc',
      frameWidth: 1440,
      createdAt: 1,
      updatedAt: 2,
      screenCount: 3,
      folderPath: '/tmp/x.aidesign',
      coverImage: 'data:image/png;base64,xxx',
      previewHtml: '<div>preview</div>',
      previewCss: '.x{}',
    };
    const row = projectMetaToMcpRegistry(meta);
    expect(row).toEqual({
      id: 'p1',
      name: 'Demo',
      deviceProfile: 'pc',
      frameWidth: 1440,
      folderPath: '/tmp/x.aidesign',
      updatedAt: 2,
      screenCount: 3,
    });
    expect('coverImage' in row).toBe(false);
    expect('previewHtml' in row).toBe(false);
  });
});