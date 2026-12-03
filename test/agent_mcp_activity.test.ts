import { afterEach, describe, expect, test } from 'bun:test';
import {
  errorMessageForResult,
  normalizeMcpOp,
  runningMessageForOp,
  successMessageForResult,
  useMcpActivityStore,
} from '../src/stores/useMcpActivityStore';
import { reportMcpWriteBegin, reportMcpWriteResult } from '../src/services/agentMcp/mcpActivity';
import { useProjectStore } from '../src/stores/useProjectStore';

describe('MCP activity feedback', () => {
  afterEach(() => {
    useMcpActivityStore.getState().reset();
  });

  test('CHK-MCP-B08: begin marks running then success pans to screen', () => {
    const pans: string[] = [];
    const original = useProjectStore.getState().panToScreen;
    useProjectStore.setState({
      screens: {
        'scr-1': {
          id: 'scr-1',
          name: '引导页',
          position: { x: 100, y: 120 },
          htmlContent: '<div data-nid="a1">hi</div>',
        } as never,
      },
      screenOrder: ['scr-1'],
      panToScreen: ((id: string) => {
        pans.push(id);
      }) as typeof original,
    });

    reportMcpWriteBegin({
      mode: 'live',
      op: 'upsert_screen',
      projectId: 'proj_x',
      screenId: 'scr-1',
    });
    expect(useMcpActivityStore.getState().phase).toBe('running');
    expect(useMcpActivityStore.getState().message).toContain('画框');

    reportMcpWriteResult({
      mode: 'live',
      op: 'upsert_screen',
      projectId: 'proj_x',
      result: { ok: true, screenId: 'scr-1', label: '[mcp] 新建画框: 引导页', created: true },
    });

    const st = useMcpActivityStore.getState();
    expect(st.phase).toBe('success');
    expect(st.toast?.kind).toBe('success');
    expect(st.message).toContain('居中');
    expect(pans).toEqual(['scr-1']);

    useProjectStore.setState({ panToScreen: original });
  });

  test('CHK-MCP-B09: headless success does not pan', () => {
    const pans: string[] = [];
    const original = useProjectStore.getState().panToScreen;
    useProjectStore.setState({
      panToScreen: ((id: string) => {
        pans.push(id);
      }) as typeof original,
    });

    reportMcpWriteBegin({
      mode: 'headless',
      op: 'upsert_screen',
      projectId: 'proj_y',
      screenId: 's1',
    });
    reportMcpWriteResult({
      mode: 'headless',
      op: 'upsert_screen',
      projectId: 'proj_y',
      result: { ok: true, screenId: 's1', label: '[mcp] 新建画框: A', created: true },
    });

    expect(useMcpActivityStore.getState().message).toContain('磁盘');
    expect(pans).toEqual([]);
    useProjectStore.setState({ panToScreen: original });
  });

  test('error path surfaces hint-style message', () => {
    reportMcpWriteBegin({
      mode: 'live',
      op: 'set_text_by_nid',
      projectId: 'proj_z',
      screenId: 's1',
    });
    reportMcpWriteResult({
      mode: 'live',
      op: 'set_text_by_nid',
      projectId: 'proj_z',
      result: { error: 'not_editable', detail: 'blocked' },
    });
    expect(useMcpActivityStore.getState().phase).toBe('error');
    expect(useMcpActivityStore.getState().toast?.text).toContain('not_editable');
  });

  test('helpers normalize ops and messages', () => {
    expect(normalizeMcpOp(undefined)).toBe('set_text_by_nid');
    expect(normalizeMcpOp('upsert_screen')).toBe('upsert_screen');
    expect(runningMessageForOp('upsert_screen', 'live')).toContain('画框');
    expect(successMessageForResult({ mode: 'live', op: 'upsert_screen', created: true, screenName: '首页' })).toContain(
      '首页',
    );
    expect(errorMessageForResult('write_disabled')).toContain('开启');
  });
});
