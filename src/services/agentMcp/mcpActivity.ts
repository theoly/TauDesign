/**
 * Report MCP write lifecycle to the desktop activity store (loading / toast / pan).
 * Never throws — UI feedback must not break tool completion.
 */
import {
  errorMessageForResult,
  normalizeMcpOp,
  runningMessageForOp,
  successMessageForResult,
  useMcpActivityStore,
  type McpActivityMode,
  type McpActivityOp,
} from '../../stores/useMcpActivityStore';
import { useProjectStore } from '../../stores/useProjectStore';

export function reportMcpWriteBegin(input: {
  mode: McpActivityMode;
  op?: string;
  projectId: string;
  screenId?: string | null;
}): void {
  try {
    const op = normalizeMcpOp(input.op);
    useMcpActivityStore.getState().begin({
      mode: input.mode,
      op,
      projectId: input.projectId,
      screenId: input.screenId,
      message: runningMessageForOp(op, input.mode),
    });
  } catch {
    /* ignore */
  }
}

export function reportMcpWriteResult(input: {
  mode: McpActivityMode;
  op?: string;
  projectId: string;
  result: {
    ok?: true;
    error?: string;
    detail?: string;
    screenId?: string;
    label?: string;
    created?: boolean;
  };
}): void {
  try {
    const op = normalizeMcpOp(input.op);
    const store = useMcpActivityStore.getState();
    if ('error' in input.result && input.result.error) {
      store.finishError({
        mode: input.mode,
        op,
        projectId: input.projectId,
        screenId: input.result.screenId ?? null,
        message: errorMessageForResult(input.result.error, input.result.detail),
      });
      return;
    }
    const screenId = input.result.screenId ?? null;
    let screenName: string | null = null;
    if (screenId && input.mode === 'live') {
      screenName = useProjectStore.getState().screens[screenId]?.name ?? null;
    }
    store.finishSuccess({
      mode: input.mode,
      op,
      projectId: input.projectId,
      screenId,
      label: input.result.label ?? null,
      message: successMessageForResult({
        mode: input.mode,
        op,
        label: input.result.label,
        created: input.result.created,
        screenName,
      }),
      panToScreen: op !== 'apply_token_patch',
    });
  } catch {
    /* ignore */
  }
}

export type { McpActivityMode, McpActivityOp };
