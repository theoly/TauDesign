# Agent MCP Bridge 验收清单

> 依据: [spec.md](./spec.md)（BR-01/BR-02 已废止）

## UI 前置

- [x] **CHK-MCP-U01** 工程列表 `⋯` → 复制项目 ID，剪贴板为该工程 `id`（2026-03-02 已实现）

## Phase A — 只读 + projectId

- [x] **CHK-MCP-A01** 应用启动后（默认）discovery 含 port/token；绑定 `127.0.0.1` — 单测 `discovery_write_contains_port_and_token` + `bind_finds_a_port_in_range`（Host 启动实测仍见 A08）
- [x] **CHK-MCP-A02** 设置关闭 MCP → 连接失败 `mcp_disabled`；无 Bearer → 401；非 loopback → 403 — `disabled_gateway_returns_mcp_disabled` / `bearer_missing_or_wrong` / `non_loopback_rejected`
- [x] **CHK-MCP-A03** UI 停在工程管理页（无打开工程）：`list_projects` 仍返回注册表；不传 id 的 overview → `project_id_required`（**不是** `no_open_project`） — 单测：`resolve_requires_id_when_not_open_in_ui` / `overview_without_id_is_tool_error`（Host E2E 仍待 A08）
- [x] **CHK-MCP-A04** 使用复制的 `projectId` 可读 `screens/{id}` HTML（含 `data-nid`），`source` 可为 `disk` — 单测：`overview_reads_disk_project`
- [x] **CHK-MCP-A05** UI 打开同工程后 overview/`get_screen` 可为 `source: memory` 且含未保存修改 — 单测 `prefer_matching_project_only` + FE live bridge；Host 实测待 A08
- [x] **CHK-MCP-A06** `taudesign://active` 无打开工程时返回 `activeProjectId: null`（成功，非错误） — protocol 已实现；Host 实测待 A08
- [x] **CHK-MCP-A07** tokens 含白名单；device 只读出现在 overview — 缓存非空时 `whitelistPartial:false`；缺缓存仍允许 partial
- [ ] **CHK-MCP-A08** 至少一家 Host（Cursor 或 Claude Code）连上并凭 projectId 读到工程 — **Host 手工**（步骤见 test.md；HTTP 冒烟已覆盖 initialize/tools/list）
- [x] **CHK-MCP-A09** 未知 projectId → `not_found`；不扫盘打开任意路径 — registry 白名单 + `validate_project_root`

## Phase B — 写入

- [x] **CHK-MCP-B01** `writeEnabled=false` → `write_disabled` — 单测 `set_text_write_disabled`
- [ ] **CHK-MCP-B02** 打开态写文案：画布可见 + Undo — Live bridge + 单测已接线；**桌面手工**（见 test.md）
- [x] **CHK-MCP-B08** Live 写活动反馈：`begin`→running；成功后 toast +（有 screenId 时）调用 `panToScreen` — `test/agent_mcp_activity.test.ts`
- [x] **CHK-MCP-B09** Headless 写成功：活动文案标明磁盘/未打开；不强制打开工程 — 同单测
- [x] **CHK-MCP-B03** **未打开**工程：headless `set_text_by_nid` 成功后再次 disk 读可见；再打开工程 History 可 Undo（或等价可回放） — `test/agent_mcp_headless.test.ts`（history `[mcp]`；不污染 UI store）
- [x] **CHK-MCP-B04** 不可编辑 nid → `not_editable` — `test/agent_mcp_text.test.ts` + headless
- [x] **CHK-MCP-B05** 写响应回显 `projectId`；label 含 `[mcp]` — 单测 label / ok payload
- [x] **CHK-MCP-B06** 无 folderPath 未迁移工程写入 → `migrate_required` — `set_text_migrate_required_without_folder`
- [x] **CHK-MCP-B07** selection：仅 openInUi 有值 — `taudesign://project/{id}/selection`；非打开态 `selection: null`

## Phase C — 样式/Token

- [x] **CHK-MCP-C01** `set_override` sanitize + Undo — `sanitizeOverrideDeclarations` + Live/Headless History `[mcp] 改样式`
- [x] **CHK-MCP-C02** lint / invalid_patch — literal color → `lint_fail`；坏 declarations → `invalid_patch`
- [x] **CHK-MCP-C03** 无法改 device（D8） — `applyTokenPatchToDesignSystem` 拒绝 `deviceProfile`

## Phase F — 从零建工程 / 整页 upsert

- [x] **CHK-MCP-F01** 删除 `project-registry.json` 后启动网关：`list_projects` 返回空列表（非 `registry_stale`） — `ensure_registry_mirror` + `overview_reads_disk_project` 空库断言
- [x] **CHK-MCP-F02** `create_project` + `writeEnabled`：返回 `projectId`/`folderPath`；registry 可见；默认不抢占画布 — `createFolderProject` 单测；`openInUi:false`
- [x] **CHK-MCP-F03** `upsert_screen` 新建：HTML 含 `data-nid`；History `[mcp] 新建画框` — headless + live 单测
- [x] **CHK-MCP-F04** `upsert_screen` 更新同 `screenId`：正文替换；`lint` 可并存 — headless update 单测 + `lintScreenHtml`
- [x] **CHK-MCP-F05** `writeEnabled=false` → `create_project` / `upsert_screen` 均 `write_disabled` — protocol 单测
- [x] **CHK-MCP-F06** Agent 指令无 `YOUR_PROJECT_ID`；引导 `list_projects` / `create_project` — `agent_mcp_agent_instructions.test.ts`

## 回归守门

- [x] **CHK-MCP-R01** `pnpm test` 全绿 — 4138 pass / 0 fail
- [x] **CHK-MCP-R02** `pnpm run type-check` 通过
- [x] **CHK-MCP-R03** `pnpm build` 通过
- [x] **CHK-MCP-R04** 未引入前端直连第三方 AI（D1） — MCP 读写仅 loopback / Tauri IPC
