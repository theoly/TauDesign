# Agent MCP Bridge 任务清单

> 创建时间: 2026-03-02 | 修订: 取消 BR-01/BR-02 → registry + projectId 模型  
> 依据: [spec.md](./spec.md) · [dispatch.md](./dispatch.md) · PRD D36

| 任务 ID | 任务描述 | 涉及文件/模块 | 潜在影响/波及范围 | 前置依赖 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| T-MCP-01 | PRD D36 + spec/task/check 初版归档 | `doc/prd.md`, `doc/agent-mcp/*` | 文档 | 无 | [x] ✅ 2026-03-02 |
| T-MCP-01b | 废止 BR-01/02；修订 spec 审核纪要 §14；同步 task/check | `doc/agent-mcp/*` | 目标锚定模型 | T-MCP-01 | [x] ✅ 2026-03-02 |
| T-MCP-01c | 工程列表「复制项目 ID」 | `ProjectManager.tsx`, i18n | 管理页菜单 | 无 | [x] ✅ 2026-03-02 |
| T-MCP-02 | Rust MCP Gateway：`mcp/` 模块、默认启动、loopback、Bearer、discovery、总开关 | `src-tauri/src/mcp/*`, `lib.rs` | Tauri 生命周期 | T-MCP-01b | [x] ✅ d6c80ae 已合并 |
| T-MCP-02a | openInUi / `mcp_set_ui_context`；backToManager 清空；A0 Host 门禁 | bridge + discovery | 锚定语义 | T-MCP-02 | [x] ✅ Streamable HTTP+SSE+Session 已补 |
| T-MCP-03 | MCP 最小协议子集 initialize / resources / tools（含 ping）；Host 实测 | `mcp/protocol.rs` + gateway | Host 兼容 | T-MCP-02a | [x] ✅ POST/GET `/mcp`；Host 手工验收仍待 |
| T-MCP-04 | registry 镜像 `project-registry.json`（启动+列表变更） | `registryMirror.ts` + Rust 读 | 与 localStorage 双写 | T-MCP-02 | [x] ✅ FE publish + Rust 落盘 |
| T-MCP-05 | 只读：`list_projects` + by projectId disk/live Resources | `mcp/project_read.rs` + `live_snapshot.rs` | — | T-MCP-03, T-MCP-04 | [x] ✅ disk + memory prefer |
| T-MCP-05b | A2.1 whitelist-cache | FE `whitelistCache.ts` + `mcp_publish_whitelist` | — | T-MCP-05 | [x] ✅ |
| T-MCP-06 | Tools P0：`ping` / `list_projects` / `get_project_overview` / `get_screen`；`project_id_required` | `mcp/protocol.rs` | — | T-MCP-05 | [x] ✅ `cargo test mcp::` 12 pass |
| T-MCP-06b | A3 live bridge 订阅/防抖 | `liveSnapshot.ts` + App bridge | — | T-MCP-05 | [x] ✅ 300ms debounce |
| T-MCP-07 | 设置页：默认开、写入关、Token、Host 配置复制、active 展示 | `McpSettings.tsx` | 设置路由 | T-MCP-02 | [x] ✅ a17e571 已合并 |
| T-MCP-08 | Phase A 验收（含未打开画布、凭 id 读取） | check.md / test.md | — | T-MCP-06, T-MCP-07 | [x] ✅ 自动化齐；A08 Host 手工另列 |
| T-MCP-08b | HTTP 冒烟 initialize + tools/list + Session | `gateway.rs` | P0-5 | T-MCP-03 | [x] ✅ `http_initialize_and_tools_list_smoke` |
| T-MCP-09a | B1 Live `set_text_by_nid` + writeEnabled + FE bridge | `write_bridge` / `liveWrite.ts` | C-5 | T-MCP-08 | [x] ✅ write_disabled + Live 路径；单测 |
| T-MCP-09 | HeadlessProjectSession（隔离 Store）+ headless 写 + lock | `headlessSession.ts` | C-5 / 落盘 | T-MCP-09a | [x] ✅ `applyHeadlessSetTextByNid` + `mcp-headless-write` |
| T-MCP-10 | selection resource（仅 openInUi） | `…/selection` resource | — | T-MCP-09 | [x] ✅ 非 openInUi → selection null |
| T-MCP-11 | Phase B 验收 | check.md / test.md | — | T-MCP-09, T-MCP-10 | [x] ✅ 单测齐；B02 桌面手工另列 |
| T-MCP-12 | `set_override` + sanitize | `styleWrite*` + protocol | L4 | T-MCP-11 | [x] ✅ lint_fail / spacing sanitize |
| T-MCP-13 | `apply_token_patch` + D8 门禁 | `styleWriteCore` + protocol | 主题 | T-MCP-12 | [x] ✅ deviceProfile 拒绝 |
| T-MCP-14 | 全量 test + type-check + build；归档 test.md | — | CI | 阶段性 | [x] ✅ 4124 pass + build |
| T-MCP-15 | Sprint D：一键复制安装包 + Agent 指令 | `agentInstructions.ts` + McpSettings / ProjectManager | UX | T-MCP-14 | [x] ✅ 含单测；指标日志未做 |
| T-MCP-16 | Sprint E：stdio discovery proxy + loopback 免 Bearer | `stdio_proxy.rs` + bin + package | Host 稳定配置 | T-MCP-15 | [x] ✅ mcp:: 23；macOS 嵌入 sidecar |
| T-MCP-17 | Sprint F：registry 冷启动空镜像；`create_project` / `upsert_screen` | `project_read` / protocol / `createProject*` / `screenWriteCore` / Live+Headless | 从零出稿 | T-MCP-16 | [x] ✅ 4138 pass；mcp:: 25 |
| T-MCP-18 | 画布 MCP 活动反馈：loading / panToScreen / toast | `useMcpActivityStore` + live/headless bridge + Header/Canvas | UX | T-MCP-17 | [x] ✅ B08/B09 单测 |
