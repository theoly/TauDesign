import { describe, expect, test, beforeEach } from 'bun:test';
import { applyLiveSetTextByNid } from '../src/services/agentMcp/liveWrite';
import { useProjectStore } from '../src/stores/useProjectStore';

const SAMPLE = `<div data-nid="root0001"><p data-nid="txt00001">Hello</p><button data-nid="btn00001"><svg data-nid="svg00001"></svg></button></div>`;

describe('agent MCP live set_text_by_nid', () => {
  beforeEach(() => {
    useProjectStore.setState({
      id: 'proj_test',
      name: 'Test',
      screens: {
        'screen-1': {
          id: 'screen-1',
          name: 'Home',
          position: { x: 0, y: 0 },
          htmlContent: SAMPLE,
        },
      },
      screenOrder: ['screen-1'],
      activeScreenId: 'screen-1',
      selectedNid: null,
      overrides: {},
    } as never);
  });

  test('edits editable text node with [mcp] history path', () => {
    const result = applyLiveSetTextByNid({
      projectId: 'proj_test',
      screenId: 'screen-1',
      nid: 'txt00001',
      text: 'World',
    });
    expect(result).toMatchObject({ ok: true, text: 'World', label: '[mcp] 改文案 txt00001' });
    const html = useProjectStore.getState().screens['screen-1'].htmlContent;
    expect(html).toContain('World');
    expect(html).not.toContain('>Hello<');
  });

  test('rejects container with children as not_editable', () => {
    const result = applyLiveSetTextByNid({
      projectId: 'proj_test',
      screenId: 'screen-1',
      nid: 'btn00001',
      text: 'Click',
    });
    expect(result).toMatchObject({ error: 'not_editable' });
  });

  test('rejects wrong projectId', () => {
    const result = applyLiveSetTextByNid({
      projectId: 'other',
      screenId: 'screen-1',
      nid: 'txt00001',
      text: 'X',
    });
    expect(result).toMatchObject({ error: 'not_found' });
  });
});
