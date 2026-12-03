import { create } from 'zustand';
import { useProjectStore } from './useProjectStore';

export type McpActivityOp =
  | 'set_text_by_nid'
  | 'set_override'
  | 'apply_token_patch'
  | 'upsert_screen'
  | 'create_project';

export type McpActivityPhase = 'idle' | 'running' | 'success' | 'error';
export type McpActivityMode = 'live' | 'headless';

export type McpActivityToast = {
  id: number;
  text: string;
  kind: 'success' | 'error' | 'info';
};

type BeginInput = {
  mode: McpActivityMode;
  op: McpActivityOp;
  projectId: string;
  screenId?: string | null;
  label?: string | null;
  message: string;
};

type FinishSuccessInput = {
  mode: McpActivityMode;
  op: McpActivityOp;
  projectId: string;
  screenId?: string | null;
  label?: string | null;
  message: string;
  /** Live writes with a screenId center the viewport (default true). */
  panToScreen?: boolean;
};

type FinishErrorInput = {
  mode: McpActivityMode;
  op: McpActivityOp;
  projectId?: string | null;
  screenId?: string | null;
  message: string;
};

interface McpActivityState {
  phase: McpActivityPhase;
  mode: McpActivityMode | null;
  op: McpActivityOp | null;
  projectId: string | null;
  screenId: string | null;
  label: string | null;
  message: string | null;
  toast: McpActivityToast | null;
  /** Collapsed success count for toast throttle. */
  burstCount: number;
  begin: (input: BeginInput) => void;
  finishSuccess: (input: FinishSuccessInput) => void;
  finishError: (input: FinishErrorInput) => void;
  clearToast: () => void;
  reset: () => void;
}

const TOAST_THROTTLE_MS = 300;
const SUCCESS_HOLD_MS = 1600;
let toastSeq = 0;
let lastSuccessAt = 0;
let lastSuccessProjectId: string | null = null;
let holdTimer: ReturnType<typeof setTimeout> | null = null;

function clearHoldTimer() {
  if (holdTimer) {
    clearTimeout(holdTimer);
    holdTimer = null;
  }
}

function scheduleIdle() {
  clearHoldTimer();
  holdTimer = setTimeout(() => {
    holdTimer = null;
    const cur = useMcpActivityStore.getState();
    if (cur.phase === 'success' || cur.phase === 'error') {
      useMcpActivityStore.setState({
        phase: 'idle',
        mode: null,
        op: null,
        projectId: null,
        screenId: null,
        label: null,
        message: null,
        burstCount: 0,
      });
    }
  }, SUCCESS_HOLD_MS);
}

const initial = {
  phase: 'idle' as McpActivityPhase,
  mode: null as McpActivityMode | null,
  op: null as McpActivityOp | null,
  projectId: null as string | null,
  screenId: null as string | null,
  label: null as string | null,
  message: null as string | null,
  toast: null as McpActivityToast | null,
  burstCount: 0,
};

export const useMcpActivityStore = create<McpActivityState>((set, get) => ({
  ...initial,

  begin: (input) => {
    clearHoldTimer();
    set({
      phase: 'running',
      mode: input.mode,
      op: input.op,
      projectId: input.projectId,
      screenId: input.screenId ?? null,
      label: input.label ?? null,
      message: input.message,
      burstCount: 0,
    });
  },

  finishSuccess: (input) => {
    const now = Date.now();
    const sameBurst =
      lastSuccessProjectId === input.projectId && now - lastSuccessAt < TOAST_THROTTLE_MS;
    lastSuccessAt = now;
    lastSuccessProjectId = input.projectId;
    const burstCount = sameBurst ? get().burstCount + 1 : 1;

    const toastText =
      burstCount > 1 ? `${input.message}（已应用 ${burstCount} 次）` : input.message;

    set({
      phase: 'success',
      mode: input.mode,
      op: input.op,
      projectId: input.projectId,
      screenId: input.screenId ?? null,
      label: input.label ?? null,
      message: toastText,
      burstCount,
      toast: { id: ++toastSeq, text: toastText, kind: 'success' },
    });

    const shouldPan =
      input.mode === 'live' &&
      input.panToScreen !== false &&
      Boolean(input.screenId) &&
      input.op !== 'apply_token_patch';
    if (shouldPan && input.screenId) {
      try {
        useProjectStore.getState().panToScreen(input.screenId, { center: true });
      } catch {
        /* viewport pan is best-effort */
      }
    }

    scheduleIdle();
  },

  finishError: (input) => {
    set({
      phase: 'error',
      mode: input.mode,
      op: input.op,
      projectId: input.projectId ?? null,
      screenId: input.screenId ?? null,
      label: null,
      message: input.message,
      burstCount: 0,
      toast: { id: ++toastSeq, text: input.message, kind: 'error' },
    });
    scheduleIdle();
  },

  clearToast: () => set({ toast: null }),

  reset: () => {
    clearHoldTimer();
    lastSuccessAt = 0;
    lastSuccessProjectId = null;
    set({ ...initial });
  },
}));

/** Map bridge op string to activity op. */
export function normalizeMcpOp(op: string | undefined): McpActivityOp {
  switch (op) {
    case 'set_override':
    case 'apply_token_patch':
    case 'upsert_screen':
    case 'create_project':
      return op;
    default:
      return 'set_text_by_nid';
  }
}

export function runningMessageForOp(op: McpActivityOp, mode: McpActivityMode): string {
  if (mode === 'headless') {
    switch (op) {
      case 'upsert_screen':
        return 'Agent 正在写入画框（磁盘）…';
      case 'apply_token_patch':
        return 'Agent 正在应用 Token（磁盘）…';
      case 'set_override':
        return 'Agent 正在改样式（磁盘）…';
      case 'create_project':
        return 'Agent 正在创建工程…';
      default:
        return 'Agent 正在改文案（磁盘）…';
    }
  }
  switch (op) {
    case 'upsert_screen':
      return 'Agent 正在写入画框…';
    case 'apply_token_patch':
      return 'Agent 正在应用 Token…';
    case 'set_override':
      return 'Agent 正在改样式…';
    case 'create_project':
      return 'Agent 正在创建工程…';
    default:
      return 'Agent 正在改文案…';
  }
}

export function successMessageForResult(input: {
  mode: McpActivityMode;
  op: McpActivityOp;
  label?: string | null;
  created?: boolean;
  screenName?: string | null;
}): string {
  if (input.mode === 'headless') {
    return input.label
      ? `${input.label}（已写入磁盘，工程未打开）`
      : '[mcp] 已写入磁盘（工程未打开）';
  }
  if (input.op === 'upsert_screen') {
    const name = input.screenName?.trim();
    if (input.created) {
      return name ? `[mcp] 已新建「${name}」并居中` : '[mcp] 已新建画框并居中';
    }
    return name ? `[mcp] 已更新「${name}」并居中` : '[mcp] 已更新画框并居中';
  }
  if (input.label) return input.label;
  return '[mcp] 写入完成';
}

export function errorMessageForResult(error: string, detail?: string): string {
  const tip =
    error === 'not_editable'
      ? '仅可编辑纯文本节点'
      : error === 'write_disabled'
        ? '请在设置中开启 Agent 写入'
        : error === 'migrate_required'
          ? '请先迁移为文件夹工程'
          : detail || error;
  return `[mcp] 失败：${error}${tip && tip !== error ? ` — ${tip}` : ''}`;
}
