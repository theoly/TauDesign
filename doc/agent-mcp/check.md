# Agent MCP Bridge 验收清单

> 依据: [spec.md](./spec.md)（BR-01/BR-02 已废止）

## UI 前置

- [x] **CHK-MCP-U01** 工程列表 `⋯` → 复制项目 ID，剪贴板为该工程 `id`（2026-03-02 已实现）

## Phase A — 只读 + projectId

- [ ] **CHK-MCP-A01** 应用启动后（默认）discovery 含 port/token；绑定 `127.0.0.1`
- [ ] **CHK-MCP-A02** 设置关闭 MCP → 连接失败 `mcp_disabled`；无 Bearer → 401；非 loopback → 403
- [ ] **CHK-MCP-A03** UI 停在工程管理页（无打开工程）：`list_projects` 仍返回注册表；不传 id 的 overview → `project_id_required`（**不是** `no_open_project`）
- [ ] **CHK-MCP-A04** 使用复制的 `projectId` 可读 `screens/{id}` HTML（含 `data-nid`），`source` 可为 `disk`
- [ ] **CHK-MCP-A05** UI 打开同工程后 overview/`get_screen` 可为 `source: memory` 且含未保存修改
- [ ] **CHK-MCP-A06** `taudesign://active` 无打开工程时返回 `activeProjectId: null`（成功，非错误）
- [ ] **CHK-MCP-A07** tokens 含白名单；device 只读出现在 overview
- [ ] **CHK-MCP-A08** 至少一家 Host（Cursor 或 Claude Code）连上并凭 projectId 读到工程
- [ ] **CHK-MCP-A09** 未知 projectId → `not_found`；不扫盘打开任意路径

## Phase B — 写入

- [ ] **CHK-MCP-B01** `writeEnabled=false` → `write_disabled`
- [ ] **CHK-MCP-B02** 打开态写文案：画布可见 + Undo
- [ ] **CHK-MCP-B03** **未打开**工程：headless `set_text_by_nid` 成功后再次 disk 读可见；再打开工程 History 可 Undo（或等价可回放）
- [ ] **CHK-MCP-B04** 不可编辑 nid → `not_editable`
- [ ] **CHK-MCP-B05** 写响应回显 `projectId`；label 含 `[mcp]`
- [ ] **CHK-MCP-B06** 无 folderPath 未迁移工程写入 → `migrate_required`
- [ ] **CHK-MCP-B07** selection：仅 openInUi 有值

## Phase C — 样式/Token

- [ ] **CHK-MCP-C01** `set_override` sanitize + Undo
- [ ] **CHK-MCP-C02** lint / invalid_patch
- [ ] **CHK-MCP-C03** 无法改 device（D8）

## 回归守门

- [ ] **CHK-MCP-R01** `pnpm test` 全绿
- [ ] **CHK-MCP-R02** `pnpm run type-check` 通过
- [ ] **CHK-MCP-R03** `pnpm build` 通过
- [ ] **CHK-MCP-R04** 未引入前端直连第三方 AI（D1）
