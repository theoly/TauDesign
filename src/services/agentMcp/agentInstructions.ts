/** Clipboard text for Agent MCP install + usage (Sprint D). */

export type AgentInstructionsLocale = 'en' | 'zh-CN';

export type AgentInstructionsInput = {
  locale?: AgentInstructionsLocale;
  projectId?: string | null;
  projectName?: string | null;
  mcpEnabled?: boolean;
  writeEnabled?: boolean;
  baseUrl?: string | null;
  port?: number | null;
};

function resolveProjectId(projectId?: string | null): string {
  const id = projectId?.trim();
  return id && id.length > 0 ? id : 'YOUR_PROJECT_ID';
}

function endpointHint(input: AgentInstructionsInput): string {
  if (input.baseUrl?.trim()) {
    return `${input.baseUrl.replace(/\/$/, '')}/mcp`;
  }
  if (typeof input.port === 'number') {
    return `http://127.0.0.1:${input.port}/mcp`;
  }
  return 'http://127.0.0.1:<port>/mcp';
}

/** Agent-facing workflow block (no Bearer token — Host config is separate). */
export function composeAgentInstructions(input: AgentInstructionsInput = {}): string {
  const locale = input.locale ?? 'en';
  const projectId = resolveProjectId(input.projectId);
  const nameLine =
    input.projectName?.trim() && projectId !== 'YOUR_PROJECT_ID'
      ? locale === 'zh-CN'
        ? `- 工程名称：${input.projectName.trim()}`
        : `- Project name: ${input.projectName.trim()}`
      : null;
  const writeLine =
    locale === 'zh-CN'
      ? `- 写入开关（应用内）：${input.writeEnabled ? '已开启' : '关闭（只读；改稿前请在 设置→MCP 打开「允许写入」）'}`
      : `- Write switch (in app): ${input.writeEnabled ? 'ON' : 'OFF (read-only; enable Settings → MCP → Allow writes before edits)'}`;
  const portKnown = typeof input.port === 'number' || Boolean(input.baseUrl?.trim());
  const portValue =
    typeof input.port === 'number'
      ? String(input.port)
      : input.baseUrl?.match(/:(\d+)\/?$/)?.[1] ?? null;
  const portLine =
    locale === 'zh-CN'
      ? portKnown && portValue
        ? `- MCP 端口：\`${portValue}\`（已从本机网关读取）`
        : portKnown
          ? `- MCP 端点：\`${endpointHint(input)}\``
          : '- MCP 端口：**未确定**（请确认桌面应用已启动且 MCP 已启用）'
      : portKnown && portValue
        ? `- MCP port: \`${portValue}\` (read from local gateway)`
        : portKnown
          ? `- MCP endpoint: \`${endpointHint(input)}\``
          : '- MCP port: **undetermined** (start the desktop app with MCP enabled)';
  const mcpLine =
    locale === 'zh-CN'
      ? `- MCP 网关：${input.mcpEnabled === false ? '已关闭' : '预期已启用'}；端点：\`${endpointHint(input)}\``
      : `- MCP gateway: ${input.mcpEnabled === false ? 'disabled' : 'expected on'}; endpoint: \`${endpointHint(input)}\``;

  if (locale === 'zh-CN') {
    return [
      '## TauDesign MCP 约定',
      '',
      '你已（或即将）通过本机 MCP 连接 TauDesign（server 名通常为 `taudesign`）。',
      '',
      '### 目标工程',
      nameLine,
      `- projectId：\`${projectId}\``,
      portLine,
      mcpLine,
      writeLine,
      '',
      '### 锚定规则',
      '- 优先使用明确的 `projectId`（用户粘贴或 `list_projects` 按名称匹配）。',
      '- 禁止猜测「最近更新的工程」，禁止用任意磁盘路径打开未注册工程。',
      '- 若该工程已在 TauDesign 画布打开，可省略 `projectId`。',
      '',
      '### 读流程',
      '1. `list_projects`（或 Resource `taudesign://projects`）',
      '2. `get_project_overview`（带 projectId）',
      '3. `get_screen`（projectId + screenId；HTML 含稳定 `data-nid`）',
      '4. 可选：`taudesign://project/{id}/tokens`、`…/selection`、`taudesign://contracts`',
      '',
      '### 写流程（仅 writeEnabled）',
      '1. 用 `ping` 确认 `writeEnabled`',
      '2. 只用 `set_text_by_nid` / `set_override` / `apply_token_patch`',
      '3. 禁止整页 HTML 正则替换；画框内禁止 Tailwind 任意类',
      '4. `deviceProfile`（`pc` / `mobile`）不可修改',
      '5. 变更走 History（标签含 `[mcp]`），用户可在应用内 Undo',
      '',
      '### 安装提示',
      '- Host（Cursor / Claude Code 等）需单独粘贴 MCP 配置（含 Bearer Token）；本块不含密钥。',
      '- 请保持 TauDesign 桌面应用运行；退出后网关停止。',
    ]
      .filter((line): line is string => line !== null)
      .join('\n');
  }

  return [
    '## TauDesign MCP',
    '',
    'You are (or will be) connected to the local TauDesign MCP server (`taudesign`).',
    '',
    '### Project',
    nameLine,
    `- projectId: \`${projectId}\``,
    portLine,
    mcpLine,
    writeLine,
    '',
    '### Targeting',
    '- Prefer an explicit `projectId` (user paste, or `list_projects` matched by name).',
    '- Do not guess the “most recently updated” project or open arbitrary disk paths.',
    '- If that project is open in the TauDesign canvas, you may omit `projectId`.',
    '',
    '### Read',
    '1. `list_projects` (or resource `taudesign://projects`)',
    '2. `get_project_overview` with `projectId`',
    '3. `get_screen` with `projectId` + `screenId` (HTML has stable `data-nid`)',
    '4. Optional: `taudesign://project/{id}/tokens`, `…/selection`, `taudesign://contracts`',
    '',
    '### Write (only if writeEnabled)',
    '1. Confirm with `ping` that writeEnabled is true',
    '2. Use only `set_text_by_nid`, `set_override`, or `apply_token_patch`',
    '3. No whole-HTML regex replaces; no Tailwind utilities inside frames',
    '4. `deviceProfile` (`pc` / `mobile`) is immutable',
    '5. Edits go through History (`[mcp]` labels); the user can Undo in the app',
    '',
    '### Install note',
    '- Paste Host MCP config (Bearer token) separately; this block does not include secrets.',
    '- Keep the TauDesign desktop app running; the gateway stops when the app quits.',
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

export type AgentSetupPackInput = AgentInstructionsInput & {
  /** Preferred Host snippet (usually Cursor JSON with live url + token). */
  hostConfig: string;
  hostLabel?: string;
};

/** One-shot clipboard: Host MCP install config + agent instructions. */
export function composeMcpAgentSetupPack(input: AgentSetupPackInput): string {
  const locale = input.locale ?? 'en';
  const hostLabel = input.hostLabel ?? 'Cursor';
  const instructions = composeAgentInstructions(input);
  const host = input.hostConfig.trim();

  const fence = host.trimStart().startsWith('{') ? 'json' : 'text';

  if (locale === 'zh-CN') {
    return [
      '# TauDesign MCP — 安装与 Agent 指令',
      '',
      `## 1. 将以下配置加入 ${hostLabel}（MCP）`,
      '',
      '```' + fence,
      host,
      '```',
      '',
      '保存后刷新 MCP 列表，确认出现 `taudesign` tools。',
      '',
      '## 2. 将以下指令发给 Agent（或写入项目规则）',
      '',
      instructions,
      '',
    ].join('\n');
  }

  return [
    '# TauDesign MCP — install + agent instructions',
    '',
    `## 1. Add this to ${hostLabel} MCP settings`,
    '',
    '```' + fence,
    host,
    '```',
    '',
    'Save and refresh MCP; confirm `taudesign` tools appear.',
    '',
    '## 2. Paste this into the agent chat (or project rules)',
    '',
    instructions,
    '',
  ].join('\n');
}
