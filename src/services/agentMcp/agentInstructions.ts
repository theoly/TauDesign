/** Clipboard text for Agent MCP install + usage (stdio discovery proxy). */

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

function resolveProjectId(projectId?: string | null): string | null {
  const id = projectId?.trim();
  return id && id.length > 0 ? id : null;
}

function portValue(input: AgentInstructionsInput): string | null {
  if (typeof input.port === 'number') return String(input.port);
  return input.baseUrl?.match(/:(\d+)\/?$/)?.[1] ?? null;
}

/** Agent-facing workflow block. Host install uses stdio proxy (no Bearer / no fixed port). */
export function composeAgentInstructions(input: AgentInstructionsInput = {}): string {
  const locale = input.locale ?? 'en';
  const projectId = resolveProjectId(input.projectId);
  const nameLine =
    input.projectName?.trim() && projectId
      ? locale === 'zh-CN'
        ? `- 工程名称：${input.projectName.trim()}`
        : `- Project name: ${input.projectName.trim()}`
      : null;
  const projectIdLine =
    locale === 'zh-CN'
      ? projectId
        ? `- projectId：\`${projectId}\``
        : '- projectId：未指定 → 先 `list_projects` 按名称匹配，或 `create_project` 新建后使用返回的 id'
      : projectId
        ? `- projectId: \`${projectId}\``
        : '- projectId: not set → call `list_projects` (match by name) or `create_project` and use the returned id';
  const writeLine =
    locale === 'zh-CN'
      ? `- 写入开关（应用内）：${input.writeEnabled ? '已开启' : '关闭（只读；改稿前请在 设置→MCP 打开「允许写入」）'}`
      : `- Write switch (in app): ${input.writeEnabled ? 'ON' : 'OFF (read-only; enable Settings → MCP → Allow writes before edits)'}`;
  const mcpLine =
    locale === 'zh-CN'
      ? `- MCP 网关：${input.mcpEnabled === false ? '已关闭' : '预期已启用'}（须保持 TauDesign 桌面应用运行）`
      : `- MCP gateway: ${input.mcpEnabled === false ? 'disabled' : 'expected on'} (keep the TauDesign desktop app running)`;
  const transportLine =
    locale === 'zh-CN'
      ? '- 连接方式：Host 用 **stdio** `taudesign-mcp-proxy`（设置页一键复制）；代理自动读 discovery，**不必**手填 port / Bearer'
      : '- Transport: Host **stdio** `taudesign-mcp-proxy` (copy from Settings); proxy reads discovery — **no** hand-filled port / Bearer';
  const port = portValue(input);
  const portLine =
    locale === 'zh-CN'
      ? port
        ? `- 调试：当前网关端口 \`${port}\`（仅供排查；stdio 代理会自动跟随）`
        : '- 调试：网关端口未读取（不影响已配置的 stdio 代理）'
      : port
        ? `- Debug: gateway port \`${port}\` (optional; stdio proxy follows discovery)`
        : '- Debug: gateway port not read (stdio proxy still works once configured)';

  if (locale === 'zh-CN') {
    return [
      '## TauDesign MCP 约定',
      '',
      '你已（或即将）通过本机 MCP 连接 TauDesign（server 名通常为 `taudesign`）。',
      '',
      '### 目标工程',
      nameLine,
      projectIdLine,
      transportLine,
      mcpLine,
      writeLine,
      portLine,
      '',
      '### 锚定规则',
      '- 优先使用明确的 `projectId`（用户粘贴、`list_projects` 按名称匹配，或 `create_project` 返回值）。',
      '- 禁止猜测「最近更新的工程」，禁止用任意磁盘路径打开未注册工程。',
      '- 若该工程已在 TauDesign 画布打开，可省略 `projectId`。',
      '',
      '### 读流程',
      '1. `list_projects`（或 Resource `taudesign://projects`；空列表合法）',
      '2. `get_project_overview`（带 projectId）',
      '3. `get_screen`（projectId + screenId；HTML 含稳定 `data-nid`）',
      '4. 可选：`taudesign://project/{id}/tokens`、`…/selection`、`taudesign://contracts`',
      '',
      '### 写流程（仅 writeEnabled）',
      '1. 用 `ping` 确认 `writeEnabled`',
      '2. 从零：`create_project` → `upsert_screen`（完整 HTML，nid 注入 + History；非正则替换）→ 再用 `set_text_by_nid` / `set_override` / `apply_token_patch` 打磨',
      '3. 画框内禁止 Tailwind 任意类；`upsert_screen` 可能返回 `lint` 警告（仍接受写入）',
      '4. `deviceProfile`（`pc` / `mobile`）创建后不可修改',
      '5. 变更走 History（标签含 `[mcp]`），用户可在应用内 Undo',
      '',
      '### 安装提示',
      '- Host 配置请用设置页复制的 **command: taudesign-mcp-proxy**（一次即可）。',
      '- 应用退出后网关停止，代理返回 `mcp_unavailable`。',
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
    projectIdLine,
    transportLine,
    mcpLine,
    writeLine,
    portLine,
    '',
    '### Targeting',
    '- Prefer an explicit `projectId` (user paste, `list_projects` by name, or `create_project` result).',
    '- Do not guess the “most recently updated” project or open arbitrary disk paths.',
    '- If that project is open in the TauDesign canvas, you may omit `projectId`.',
    '',
    '### Read',
    '1. `list_projects` (or resource `taudesign://projects`; empty list is valid)',
    '2. `get_project_overview` with `projectId`',
    '3. `get_screen` with `projectId` + `screenId` (HTML has stable `data-nid`)',
    '4. Optional: `taudesign://project/{id}/tokens`, `…/selection`, `taudesign://contracts`',
    '',
    '### Write (only if writeEnabled)',
    '1. Confirm with `ping` that writeEnabled is true',
    '2. From scratch: `create_project` → `upsert_screen` (full HTML, nid inject + History; not regex replace) → polish with `set_text_by_nid` / `set_override` / `apply_token_patch`',
    '3. No Tailwind utilities inside frames; `upsert_screen` may return `lint` warnings (write still accepted)',
    '4. `deviceProfile` (`pc` / `mobile`) is immutable after create',
    '5. Edits go through History (`[mcp]` labels); the user can Undo in the app',
    '',
    '### Install note',
    '- Host config: copy **command: taudesign-mcp-proxy** from Settings (once).',
    '- When the app quits the proxy returns `mcp_unavailable`.',
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

export type AgentSetupPackInput = AgentInstructionsInput & {
  /** Host snippet (stdio command JSON from Settings). */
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
      `## 1. 将以下 **stdio** 配置加入 ${hostLabel}（MCP）`,
      '',
      '```' + fence,
      host,
      '```',
      '',
      '保存后刷新 MCP 列表，确认出现 `taudesign` tools。保持 TauDesign 桌面应用运行。',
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
    `## 1. Add this **stdio** config to ${hostLabel} MCP settings`,
    '',
    '```' + fence,
    host,
    '```',
    '',
    'Save and refresh MCP; confirm `taudesign` tools appear. Keep the TauDesign desktop app running.',
    '',
    '## 2. Paste this into the agent chat (or project rules)',
    '',
    instructions,
    '',
  ].join('\n');
}
