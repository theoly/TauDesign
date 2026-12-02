# Agent MCP Bridge 任务清单

> 创建时间: 2026-03-02 | 修订: 取消 BR-01/BR-02 → registry + projectId 模型  
> 依据: [spec.md](./spec.md) · [dispatch.md](./dispatch.md) · PRD D36

| 任务 ID | 任务描述 | 涉及文件/模块 | 潜在影响/波及范围 | 前置依赖 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| T-MCP-01 | PRD D36 + spec/task/check 初版归档 | `doc/prd.md`, `doc/agent-mcp/*` | 文档 | 无 | [x] ✅ 2026-03-02 |
| T-MCP-01b | 废止 BR-01/02；修订 spec 审核纪要 §14；同步 task/check | `doc/agent-mcp/*` | 目标锚定模型 | T-MCP-01 | [x] ✅ 2026-03-02 |
| T-MCP-01c | 工程列表「复制项目 ID」 | `ProjectManager.tsx`, i18n | 管理页菜单 | 无 | [x] ✅ 2026-03-02 |
| T-MCP-02 | Rust MCP Gateway：`mcp/` 模块、默认启动、loopback、Bearer、discovery、总开关 | `src-tauri/src/mcp/*`, `lib.rs` | Tauri 生命周期 | T-MCP-01b | [x] ✅ d6c80ae 已合并 |
| T-MCP-02a | openInUi / `mcp_set_ui_context`；backToManager 清空；A0 Host 门禁 | bridge + discovery | 锚定语义 | T-MCP-02 | [x] ✅ 命令已有；Host SSE 门禁待实测 |
| T-MCP-03 | MCP 最小协议子集 initialize / resources / tools（含 ping）；Host 实测 | `mcp/protocol.rs` | Host 兼容 | T-MCP-02a | [x] ✅ POST JSON-RPC；SSE 若 Host 需要再补 |
| T-MCP-04 | registry 镜像 `project-registry.json`（启动+列表变更） | `registryMirror.ts` + Rust 读 | 与 localStorage 双写 | T-MCP-02 | [x] ✅ FE 侧 034048d；待 Rust `mcp_publish_registry` |
| T-MCP-05 | 只读：`list_projects` + by projectId disk/live Resources | bridge + disk | — | T-MCP-03, T-MCP-04 | [ ] 待开始 |
| T-MCP-06 | Tools P0：`ping` / `list_projects` / `get_project_overview` / `get_screen`；`project_id_required` | bridge | — | T-MCP-05 | [ ] 待开始 |
| T-MCP-07 | 设置页：默认开、写入关、Token、Host 配置复制、active 展示 | `McpSettings.tsx` | 设置路由 | T-MCP-02 | [x] ✅ a17e571 已合并 |
| T-MCP-08 | Phase A 验收（含未打开画布、凭 id 读取） | check.md / test.md | — | T-MCP-06, T-MCP-07 | [ ] 待开始 |
| T-MCP-09 | HeadlessProjectSession（隔离 Store）+ `set_text_by_nid` + writeEnabled + History/lock | `headlessSession.ts` | C-5 / 落盘 | T-MCP-08 | [ ] 待开始 |
| T-MCP-10 | selection resource（仅 openInUi） | bridge | — | T-MCP-09 | [ ] 待开始 |
| T-MCP-11 | Phase B 验收 | check.md / test.md | — | T-MCP-09 | [ ] 待开始 |
| T-MCP-12 | `set_override` + sanitize | bridge | L4 | T-MCP-11 | [ ] 待开始 |
| T-MCP-13 | `apply_token_patch` + tokenLint | bridge | 主题 | T-MCP-12 | [ ] 待开始 |
| T-MCP-14 | 全量 test + type-check + build；归档 test.md | — | CI | 阶段性 | [ ] 待开始 |
